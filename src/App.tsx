import { useCallback, useEffect, useState } from 'react';
import type {
  BankIndex,
  BankIndexItem,
  ExamHistoryRecord,
  Question,
  QuestionBank,
  SessionConfig,
  SessionMode,
  SpeedBankState,
  SrsRating,
  UserData,
  UserSettings,
} from './types';
import {
  appendExamHistory,
  applyObjectiveAnswer,
  applySrsRating,
  applySubjectiveCompleted,
  createEmptyUserData,
  getOrInitProgress,
  getSpeedBankState,
  loadUserData,
  makeProgressKey,
  saveUserData,
} from './lib/storage';
import { isDueForReview } from './lib/srs';
import { shuffle } from './lib/quiz';
import { HomeView } from './components/HomeView';
import { LaunchModal } from './components/LaunchModal';
import { QuizSessionView } from './components/QuizSessionView';
import { SpeedModeView } from './components/SpeedModeView';
import { CollectionView } from './components/CollectionView';
import { CheatSheetModal } from './components/CheatSheetModal';
import { ExamHistoryModal } from './components/ExamHistoryModal';
import { SearchModal } from './components/SearchModal';
import { SettingsModal } from './components/SettingsModal';

export function App() {
  const [bankIndex, setBankIndex] = useState<BankIndexItem[]>([]);
  const [loadedBanks, setLoadedBanks] = useState<Record<string, QuestionBank>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [userData, setUserData] = useState<UserData>(() => loadUserData());
  const [isDark, setIsDark] = useState(false);

  const [launchTarget, setLaunchTarget] = useState<{ bankId: string; mode: SessionMode } | null>(null);
  const [activeSession, setActiveSession] = useState<SessionConfig | null>(null);
  const [speedBankId, setSpeedBankId] = useState<string | null>(null);
  const [customSpeedDrill, setCustomSpeedDrill] = useState<{
    bankId: string;
    label: string;
    questions: Question[];
  } | null>(null);
  const [collectionView, setCollectionView] = useState<{
    kind: 'wrong' | 'bookmark';
    bankId?: string;
  } | null>(null);
  const [cheatSheetBankId, setCheatSheetBankId] = useState<string | null>(null);
  const [showExamHistory, setShowExamHistory] = useState(false);
  const [showSearch, setShowSearch] = useState(false);
  const [showSettings, setShowSettings] = useState(false);

  // Persist user data
  useEffect(() => {
    saveUserData(userData);
  }, [userData]);

  // Global desktop keyboard shortcuts: Ctrl+K (or / on Home) for Search, Esc to close modals
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;

      if (e.key === 'Escape') {
        if (showSearch) {
          setShowSearch(false);
          return;
        }
        if (showSettings) {
          setShowSettings(false);
          return;
        }
        if (showExamHistory) {
          setShowExamHistory(false);
          return;
        }
        if (cheatSheetBankId) {
          setCheatSheetBankId(null);
          return;
        }
        if (launchTarget) {
          setLaunchTarget(null);
          return;
        }
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        if (!activeSession && !speedBankId && !customSpeedDrill && !collectionView) {
          e.preventDefault();
          setShowSearch((v) => !v);
        }
        return;
      }

      if (
        !typing &&
        e.key === '/' &&
        !activeSession &&
        !speedBankId &&
        !customSpeedDrill &&
        !collectionView &&
        !showSearch &&
        !showSettings &&
        !showExamHistory &&
        !launchTarget
      ) {
        e.preventDefault();
        setShowSearch(true);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showSearch,
    showSettings,
    showExamHistory,
    cheatSheetBankId,
    launchTarget,
    activeSession,
    speedBankId,
    customSpeedDrill,
    collectionView,
  ]);

  // Apply theme (light / dark / paper / system) & font scale
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncTheme = () => {
      const dark =
        userData.settings.theme === 'dark' ||
        (userData.settings.theme === 'system' && media.matches);
      const paper = userData.settings.theme === 'paper';
      setIsDark(dark);
      document.documentElement.classList.toggle('dark', dark);
      document.documentElement.classList.toggle('paper', paper);
      document.documentElement.classList.toggle('font-large', userData.settings.fontSize === 'large');
    };
    syncTheme();
    media.addEventListener('change', syncTheme);
    return () => media.removeEventListener('change', syncTheme);
  }, [userData.settings.theme, userData.settings.fontSize]);

  // Fetch bank index + all banks
  useEffect(() => {
    let cancelled = false;
    async function loadAll() {
      try {
        const res = await fetch('./banks/index.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const idx = (await res.json()) as BankIndex;
        if (cancelled) return;
        setBankIndex(idx.banks);

        const entries = await Promise.all(
          idx.banks.map(async (item) => {
            const bRes = await fetch(`./banks/${item.file}`);
            if (!bRes.ok) throw new Error(`Failed to load ${item.file}`);
            const bank = (await bRes.json()) as QuestionBank;
            return [item.id, bank] as const;
          })
        );
        if (cancelled) return;
        setLoadedBanks(Object.fromEntries(entries));
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : '加载题库失败');
          setLoading(false);
        }
      }
    }
    loadAll();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleObjectiveAnswer = useCallback((bankId: string, questionId: string, isCorrect: boolean) => {
    setUserData((prev) => applyObjectiveAnswer(prev, bankId, questionId, isCorrect));
  }, []);

  const handleSubjectiveDone = useCallback((bankId: string, questionId: string) => {
    setUserData((prev) => applySubjectiveCompleted(prev, bankId, questionId));
  }, []);

  const handleRateSrs = useCallback((bankId: string, questionId: string, rating: SrsRating) => {
    setUserData((prev) => applySrsRating(prev, bankId, questionId, rating));
  }, []);

  const handleToggleBookmark = useCallback((bankId: string, questionId: string) => {
    setUserData((prev) => {
      const key = makeProgressKey(bankId, questionId);
      const cur = getOrInitProgress(prev, bankId, questionId);
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [key]: { ...cur, bookmarked: !cur.bookmarked },
        },
      };
    });
  }, []);

  const handleToggleWrongBook = useCallback((bankId: string, questionId: string) => {
    setUserData((prev) => {
      const key = makeProgressKey(bankId, questionId);
      const cur = getOrInitProgress(prev, bankId, questionId);
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [key]: { ...cur, inWrongBook: !cur.inWrongBook },
        },
      };
    });
  }, []);

  const handleSaveNote = useCallback((bankId: string, questionId: string, note: string) => {
    setUserData((prev) => {
      const key = makeProgressKey(bankId, questionId);
      const cur = getOrInitProgress(prev, bankId, questionId);
      return {
        ...prev,
        progress: {
          ...prev.progress,
          [key]: { ...cur, note },
        },
      };
    });
  }, []);

  const handleUpdateSequentialCursor = useCallback((bankId: string, index: number) => {
    setUserData((prev) => {
      if (prev.sequentialCursor[bankId] === index) return prev;
      return {
        ...prev,
        sequentialCursor: { ...prev.sequentialCursor, [bankId]: index },
      };
    });
  }, []);

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setUserData((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...patch },
    }));
  }, []);

  const handleUpdateSpeedState = useCallback((bankId: string, patch: Partial<SpeedBankState>) => {
    setUserData((prev) => {
      const cur = getSpeedBankState(prev, bankId);
      return {
        ...prev,
        speedProgress: {
          ...prev.speedProgress,
          [bankId]: { ...cur, ...patch },
        },
      };
    });
  }, []);

  const handleMarkGroupCleared = useCallback((bankId: string, groupIndex: number) => {
    setUserData((prev) => {
      const cur = getSpeedBankState(prev, bankId);
      if (cur.clearedGroups.includes(groupIndex)) return prev;
      return {
        ...prev,
        speedProgress: {
          ...prev.speedProgress,
          [bankId]: {
            ...cur,
            clearedGroups: [...cur.clearedGroups, groupIndex].sort((a, b) => a - b),
          },
        },
      };
    });
  }, []);

  const handleSaveExamHistory = useCallback((record: ExamHistoryRecord) => {
    setUserData((prev) => appendExamHistory(prev, record));
  }, []);

  const handleStartSpecial = (kind: 'wrong' | 'bookmark' | 'review', targetBankId?: string) => {
    if (kind === 'wrong' || kind === 'bookmark') {
      setCollectionView({ kind, bankId: targetBankId });
      return;
    }

    const now = Date.now();
    const banksToScan = targetBankId
      ? loadedBanks[targetBankId]
        ? [loadedBanks[targetBankId]]
        : []
      : Object.values(loadedBanks);

    const picked: Question[] = [];
    for (const bank of banksToScan) {
      for (const q of bank.questions) {
        const p = userData.progress[makeProgressKey(bank.id, q.id)];
        if (isDueForReview(p, now)) picked.push(q);
      }
    }

    if (picked.length === 0) return;

    setActiveSession({
      mode: 'review',
      bankId: targetBankId ?? 'mixed',
      bankTitle: targetBankId ? (loadedBanks[targetBankId]?.title ?? '题库') : '全部题库',
      questions: shuffle(picked),
      sourceLabel: '今日遗忘曲线复习',
    });
  };

  const handleRetryExamWrong = (rec: ExamHistoryRecord) => {
    const bank = loadedBanks[rec.bankId];
    if (!bank) return;
    const idSet = new Set(rec.wrongQuestionIds);
    const qs = bank.questions.filter((q) => idSet.has(q.id));
    if (qs.length === 0) return;
    setShowExamHistory(false);
    setActiveSession({
      mode: 'practice',
      bankId: bank.id,
      bankTitle: bank.title,
      questions: shuffle(qs),
      sourceLabel: '重刷模考错题',
    });
  };

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 text-slate-500">
        <div className="w-8 h-8 rounded-full border-3 border-indigo-600 border-t-transparent animate-spin" />
        <p className="text-sm font-medium">正在加载题库…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-2">
        <p className="text-base font-bold text-rose-600">题库加载失败</p>
        <p className="text-xs text-slate-500">{loadError}</p>
      </div>
    );
  }

  // Custom speed drill (launched from Wrong Book / Bookmarks)
  if (customSpeedDrill) {
    const virtualBank: QuestionBank = loadedBanks[customSpeedDrill.bankId] ?? {
      id: 'mixed',
      title: customSpeedDrill.label,
      updatedAt: '',
      questions: customSpeedDrill.questions,
    };
    return (
      <SpeedModeView
        bank={virtualBank}
        speedState={getSpeedBankState(userData, virtualBank.id)}
        settings={userData.settings}
        customDrill={{
          label: customSpeedDrill.label,
          questions: customSpeedDrill.questions,
        }}
        onUpdateSpeedState={handleUpdateSpeedState}
        onMarkGroupCleared={handleMarkGroupCleared}
        onObjectiveAnswer={handleObjectiveAnswer}
        onExit={() => setCustomSpeedDrill(null)}
      />
    );
  }

  // Regular per-bank Speed Mode
  if (speedBankId && loadedBanks[speedBankId]) {
    return (
      <>
        <SpeedModeView
          bank={loadedBanks[speedBankId]}
          speedState={getSpeedBankState(userData, speedBankId)}
          settings={userData.settings}
          onOpenCheatSheet={() => setCheatSheetBankId(speedBankId)}
          onUpdateSpeedState={handleUpdateSpeedState}
          onMarkGroupCleared={handleMarkGroupCleared}
          onObjectiveAnswer={handleObjectiveAnswer}
          onExit={() => setSpeedBankId(null)}
        />
        {cheatSheetBankId && loadedBanks[cheatSheetBankId]?.cheatSheet && (
          <CheatSheetModal
            cheatSheet={loadedBanks[cheatSheetBankId].cheatSheet!}
            onClose={() => setCheatSheetBankId(null)}
          />
        )}
      </>
    );
  }

  // Active Practice / Exam / Study / SRS Review Session
  if (activeSession) {
    return (
      <QuizSessionView
        session={activeSession}
        userData={userData}
        onExit={() => setActiveSession(null)}
        onObjectiveAnswer={handleObjectiveAnswer}
        onSubjectiveDone={handleSubjectiveDone}
        onRateSrs={handleRateSrs}
        onToggleBookmark={handleToggleBookmark}
        onToggleWrongBook={handleToggleWrongBook}
        onSaveNote={handleSaveNote}
        onUpdateSequentialCursor={handleUpdateSequentialCursor}
        onSaveExamHistory={handleSaveExamHistory}
      />
    );
  }

  // Visual Wrong Book / Bookmarks Management View
  if (collectionView) {
    return (
      <CollectionView
        kind={collectionView.kind}
        initialBankId={collectionView.bankId}
        loadedBanks={loadedBanks}
        userData={userData}
        onExit={() => setCollectionView(null)}
        onRemoveItem={(bId, qId) => {
          if (collectionView.kind === 'wrong') handleToggleWrongBook(bId, qId);
          else handleToggleBookmark(bId, qId);
        }}
        onStartPractice={(questions, bId, label, mode) => {
          setActiveSession({
            mode,
            bankId: bId,
            bankTitle: bId === 'mixed' ? '全部题库' : (loadedBanks[bId]?.title ?? '题库'),
            questions: shuffle(questions),
            sourceLabel: label,
          });
        }}
        onStartSpeedDrill={(questions, bId, label) => {
          setCustomSpeedDrill({ bankId: bId, label, questions });
        }}
      />
    );
  }

  return (
    <>
      <HomeView
        bankIndex={bankIndex}
        loadedBanks={loadedBanks}
        userData={userData}
        isDark={isDark}
        onToggleTheme={() =>
          handleUpdateSettings({ theme: isDark ? 'light' : 'dark' })
        }
        onOpenSearch={() => setShowSearch(true)}
        onOpenSettings={() => setShowSettings(true)}
        onOpenExamHistory={() => setShowExamHistory(true)}
        onOpenCheatSheet={(bId) => setCheatSheetBankId(bId)}
        onLaunchBank={(bankId, mode) => setLaunchTarget({ bankId, mode })}
        onOpenSpeedMode={(bankId) => setSpeedBankId(bankId)}
        onStartSpecial={handleStartSpecial}
      />

      {launchTarget && loadedBanks[launchTarget.bankId] && (
        <LaunchModal
          bank={loadedBanks[launchTarget.bankId]}
          mode={launchTarget.mode}
          userData={userData}
          onClose={() => setLaunchTarget(null)}
          onStart={(config) => {
            setLaunchTarget(null);
            setActiveSession(config);
          }}
        />
      )}

      {cheatSheetBankId && loadedBanks[cheatSheetBankId]?.cheatSheet && (
        <CheatSheetModal
          cheatSheet={loadedBanks[cheatSheetBankId].cheatSheet!}
          onClose={() => setCheatSheetBankId(null)}
        />
      )}

      {showExamHistory && (
        <ExamHistoryModal
          history={userData.examHistory}
          onRetryWrong={handleRetryExamWrong}
          onClose={() => setShowExamHistory(false)}
        />
      )}

      {showSearch && (
        <SearchModal
          loadedBanks={loadedBanks}
          userData={userData}
          onClose={() => setShowSearch(false)}
          onToggleBookmark={handleToggleBookmark}
        />
      )}

      {showSettings && (
        <SettingsModal
          userData={userData}
          onUpdateSettings={handleUpdateSettings}
          onImportData={(next) => setUserData(next)}
          onResetData={() => setUserData(createEmptyUserData())}
          onClose={() => setShowSettings(false)}
        />
      )}
    </>
  );
}

export default App;
