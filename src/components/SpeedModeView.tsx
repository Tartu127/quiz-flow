import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileText,
  HelpCircle,
  Play,
  RotateCcw,
  Shuffle,
  Sparkles,
  SunMedium,
  Trophy,
  Zap,
} from 'lucide-react';
import type { Question, QuestionBank, SpeedBankState, UserSettings } from '../types';
import {
  checkObjectiveAnswer,
  isObjectiveType,
  parseOptionLetter,
  shuffle,
  TYPE_LABELS,
} from '../lib/quiz';
import { triggerFeedback } from '../lib/feedback';
import { useWakeLock } from '../lib/hooks';
import { MarkdownView } from './MarkdownView';

interface SpeedModeViewProps {
  bank: QuestionBank;
  speedState: SpeedBankState;
  settings: UserSettings;
  customDrill?: {
    label: string;
    questions: Question[];
  };
  onOpenCheatSheet?: () => void;
  onUpdateSpeedState: (bankId: string, patch: Partial<SpeedBankState>) => void;
  onMarkGroupCleared: (bankId: string, groupIndex: number) => void;
  onObjectiveAnswer: (bankId: string, questionId: string, isCorrect: boolean) => void;
  onExit: () => void;
}

type Stage = 'map' | 'scan' | 'drill' | 'cleared' | 'subjective';

interface QueueItem {
  q: Question;
  instanceKey: number;
}

interface DisplayOption {
  displayLetter: string;
  origLetter: string;
  body: string;
}

function getCorrectAnswerBodies(q: Question): string[] {
  if (q.type === 'boolean') {
    return [q.answer ? '正确（√）' : '错误（×）'];
  }
  if (!q.options) return [String(q.answer)];
  const parsed = q.options.map((opt, idx) => parseOptionLetter(opt, idx));
  if (q.type === 'single') {
    const found = parsed.find((p) => p.letter === q.answer);
    return found ? [found.body] : [String(q.answer)];
  }
  if (q.type === 'multiple' && Array.isArray(q.answer)) {
    return parsed.filter((p) => (q.answer as string[]).includes(p.letter)).map((p) => p.body);
  }
  return [String(q.answer)];
}

export function SpeedModeView({
  bank,
  speedState,
  settings,
  customDrill,
  onOpenCheatSheet,
  onUpdateSpeedState,
  onMarkGroupCleared,
  onObjectiveAnswer,
  onExit,
}: SpeedModeViewProps) {
  const isCustom = !!customDrill;
  const objectiveQuestions = useMemo(
    () => (customDrill ? customDrill.questions : bank.questions.filter((q) => isObjectiveType(q.type))),
    [bank, customDrill]
  );
  const subjectiveQuestions = useMemo(
    () => (customDrill ? [] : bank.questions.filter((q) => !isObjectiveType(q.type))),
    [bank, customDrill]
  );

  const groups = useMemo(() => {
    if (customDrill) return [customDrill.questions];
    const size = Math.max(5, speedState.groupSize);
    const out: Question[][] = [];
    for (let i = 0; i < objectiveQuestions.length; i += size) {
      out.push(objectiveQuestions.slice(i, i + size));
    }
    return out;
  }, [objectiveQuestions, speedState.groupSize, customDrill]);

  const clearedSet = useMemo(() => new Set(speedState.clearedGroups), [speedState.clearedGroups]);
  const clearedSubjSet = useMemo(
    () => new Set(speedState.clearedSubjectiveIds ?? []),
    [speedState.clearedSubjectiveIds]
  );

  const nextUnclearedIdx = useMemo(() => {
    for (let i = 0; i < groups.length; i++) {
      if (!clearedSet.has(i)) return i;
    }
    return 0;
  }, [groups.length, clearedSet]);

  const [stage, setStage] = useState<Stage>(isCustom ? 'scan' : 'map');
  const [mapTab, setMapTab] = useState<'objective' | 'subjective'>('objective');
  const [activeGroupIdx, setActiveGroupIdx] = useState<number>(isCustom ? 0 : nextUnclearedIdx);

  // Scan stage state
  const [scanMasked, setScanMasked] = useState<boolean>(false);
  const [scanRevealed, setScanRevealed] = useState<Record<string, boolean>>({});
  const [scanExpOpen, setScanExpOpen] = useState<Record<string, boolean>>({});

  // Objective Drill stage state
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [streaks, setStreaks] = useState<Record<string, number>>({});
  const [pickedOrig, setPickedOrig] = useState<string | string[] | boolean | undefined>(undefined);
  const [draftMultiOrig, setDraftMultiOrig] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<'none' | 'correct' | 'wrong'>('none');
  const [showDrillExp, setShowDrillExp] = useState<boolean>(false);
  const [drillStartedAt, setDrillStartedAt] = useState<number>(0);
  const [drillDurationSec, setDrillDurationSec] = useState<number>(0);
  const [requeueCount, setRequeueCount] = useState<number>(0);
  const [firstTryWrongIds, setFirstTryWrongIds] = useState<Set<string>>(new Set());

  // Subjective Flashcards state
  const [subjQueue, setSubjQueue] = useState<QueueItem[]>([]);
  const [subjRevealedCount, setSubjRevealedCount] = useState<number>(0);
  const [subjShowFull, setSubjShowFull] = useState<boolean>(false);
  const [subjMasteredInRun, setSubjMasteredInRun] = useState<Set<string>>(new Set());

  const instanceCounterRef = useRef<number>(1);
  const autoNextTimerRef = useRef<number | null>(null);

  // Keep screen awake during Scan and Subjective flashcard memorization
  useWakeLock(settings.keepScreenAwake && (stage === 'scan' || stage === 'subjective'));

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    };
  }, []);

  const activeGroup = groups[activeGroupIdx] ?? [];
  const currentItem = queue[0];

  const resolveBankIdForQ = (q: Question): string => {
    if (bank.id !== 'mixed') return bank.id;
    if (q.id.startsWith('hdfs-')) return 'hdfs-final';
    if (q.id.startsWith('py-')) return 'python-crawler-final';
    if (q.id.startsWith('calc-')) return 'calculus-final';
    if (q.id.startsWith('java-')) return 'java-final';
    return bank.id;
  };

  const displayedOptions: DisplayOption[] = useMemo(() => {
    if (!currentItem || !currentItem.q.options) return [];
    const parsed = currentItem.q.options.map((opt, idx) => parseOptionLetter(opt, idx));
    const ordered = speedState.shuffleOptions ? shuffle(parsed) : parsed;
    return ordered.map((item, idx) => ({
      displayLetter: String.fromCharCode(65 + idx),
      origLetter: item.letter,
      body: item.body,
    }));
  }, [currentItem?.instanceKey, speedState.shuffleOptions]);

  // PC Keyboard Shortcuts for Speed Elimination Drill & Subjective Flashcards
  useEffect(() => {
    if (stage !== 'drill' && stage !== 'subjective') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key;
      const lower = key.toLowerCase();

      if (stage === 'subjective') {
        const curSubj = subjQueue[0];
        if (!curSubj) return;
        const sq = curSubj.q;
        const kps = sq.keyPoints ?? [];

        if (key === ' ' || key === 'Enter') {
          e.preventDefault();
          if (subjRevealedCount < kps.length) {
            triggerFeedback('tap', settings);
            setSubjRevealedCount((c) => c + 1);
          } else if (!subjShowFull) {
            setSubjShowFull(true);
          }
          return;
        }
        if (lower === '1' || key === 'ArrowLeft') {
          e.preventDefault();
          triggerFeedback('tap', settings);
          const rest = subjQueue.slice(1);
          const insertAt = Math.min(rest.length, 2);
          setSubjQueue([
            ...rest.slice(0, insertAt),
            { q: sq, instanceKey: instanceCounterRef.current++ },
            ...rest.slice(insertAt),
          ]);
          setSubjRevealedCount(0);
          setSubjShowFull(false);
          return;
        }
        if (lower === '2' || key === 'ArrowRight') {
          e.preventDefault();
          triggerFeedback('correct', settings);
          setSubjMasteredInRun((prev) => new Set(prev).add(sq.id));
          if (!clearedSubjSet.has(sq.id)) {
            onUpdateSpeedState(bank.id, {
              clearedSubjectiveIds: [...(speedState.clearedSubjectiveIds ?? []), sq.id],
            });
          }
          setSubjQueue(subjQueue.slice(1));
          setSubjRevealedCount(0);
          setSubjShowFull(false);
          return;
        }
        return;
      }

      // stage === 'drill'
      const cur = queue[0];
      if (!cur) return;
      const q = cur.q;

      if (feedback === 'wrong') {
        if (key === 'Enter' || key === ' ') {
          e.preventDefault();
          advanceAfterWrong();
        } else if (lower === 'h' && q.explanation) {
          e.preventDefault();
          setShowDrillExp((v) => !v);
        }
        return;
      }
      if (feedback !== 'none') return;

      const idxMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
      if (lower in idxMap) {
        const idx = idxMap[lower];
        if (q.type === 'single' && displayedOptions[idx]) {
          e.preventDefault();
          evaluateAnswer(displayedOptions[idx].origLetter);
          return;
        }
        if (q.type === 'multiple' && displayedOptions[idx]) {
          e.preventDefault();
          const orig = displayedOptions[idx].origLetter;
          setDraftMultiOrig((prev) =>
            prev.includes(orig) ? prev.filter((x) => x !== orig) : [...prev, orig].sort()
          );
          return;
        }
        if (q.type === 'boolean' && (lower === '1' || lower === '2' || lower === 'a' || lower === 'b')) {
          e.preventDefault();
          evaluateAnswer(lower === '1' || lower === 'a');
          return;
        }
      }

      if ((key === 'Enter' || key === ' ') && q.type === 'multiple' && draftMultiOrig.length > 0) {
        e.preventDefault();
        evaluateAnswer(draftMultiOrig);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    stage,
    queue,
    displayedOptions,
    feedback,
    draftMultiOrig,
    subjQueue,
    subjRevealedCount,
    subjShowFull,
    clearedSubjSet,
    settings,
    bank.id,
    speedState.clearedSubjectiveIds,
  ]);

  const openGroupScan = (groupIdx: number) => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    setActiveGroupIdx(groupIdx);
    setScanRevealed({});
    setScanExpOpen({});
    setStage('scan');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const startGroupDrill = (groupIdx: number) => {
    if (autoNextTimerRef.current) window.clearTimeout(autoNextTimerRef.current);
    const qs = groups[groupIdx] ?? [];
    if (qs.length === 0) return;

    const initialQueue: QueueItem[] = shuffle(qs).map((q) => ({
      q,
      instanceKey: instanceCounterRef.current++,
    }));

    setActiveGroupIdx(groupIdx);
    setQueue(initialQueue);
    setStreaks({});
    setPickedOrig(undefined);
    setDraftMultiOrig([]);
    setFeedback('none');
    setShowDrillExp(false);
    setDrillStartedAt(Date.now());
    setRequeueCount(0);
    setFirstTryWrongIds(new Set());
    setStage('drill');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const startSubjectiveFlashcards = (qs: Question[]) => {
    if (qs.length === 0) return;
    setSubjQueue(qs.map((q) => ({ q, instanceKey: instanceCounterRef.current++ })));
    setSubjRevealedCount(0);
    setSubjShowFull(false);
    setSubjMasteredInRun(new Set());
    setStage('subjective');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const advanceAfterCorrect = (q: Question, nextStreak: number) => {
    const rest = queue.slice(1);
    let nextQueue = rest;
    if (nextStreak < speedState.masteryThreshold) {
      const insertAt = Math.min(rest.length, 3);
      nextQueue = [
        ...rest.slice(0, insertAt),
        { q, instanceKey: instanceCounterRef.current++ },
        ...rest.slice(insertAt),
      ];
    }

    setPickedOrig(undefined);
    setDraftMultiOrig([]);
    setFeedback('none');
    setShowDrillExp(false);

    if (nextQueue.length === 0) {
      setQueue([]);
      setDrillDurationSec(Math.max(1, Math.round((Date.now() - drillStartedAt) / 1000)));
      if (!isCustom) onMarkGroupCleared(bank.id, activeGroupIdx);
      setStage('cleared');
    } else {
      setQueue(nextQueue);
    }
  };

  const advanceAfterWrong = () => {
    if (!currentItem) return;
    const rest = queue.slice(1);
    const insertAt = Math.min(rest.length, 3);
    const nextQueue = [
      ...rest.slice(0, insertAt),
      { q: currentItem.q, instanceKey: instanceCounterRef.current++ },
      ...rest.slice(insertAt),
    ];
    setPickedOrig(undefined);
    setDraftMultiOrig([]);
    setFeedback('none');
    setShowDrillExp(false);
    setQueue(nextQueue);
  };

  const evaluateAnswer = (ans: string | string[] | boolean) => {
    if (!currentItem || feedback !== 'none') return;
    const q = currentItem.q;
    const ok = checkObjectiveAnswer(q, ans);
    setPickedOrig(ans);
    onObjectiveAnswer(resolveBankIdForQ(q), q.id, ok);
    triggerFeedback(ok ? 'correct' : 'wrong', settings);

    if (ok) {
      const nextStreak = (streaks[q.id] ?? 0) + 1;
      setStreaks((prev) => ({ ...prev, [q.id]: nextStreak }));
      setFeedback('correct');
      autoNextTimerRef.current = window.setTimeout(() => {
        advanceAfterCorrect(q, nextStreak);
      }, 280);
    } else {
      setStreaks((prev) => ({ ...prev, [q.id]: 0 }));
      setRequeueCount((c) => c + 1);
      setFirstTryWrongIds((prev) => new Set(prev).add(q.id));
      setFeedback('wrong');
    }
  };

  const handleGroupSizeChange = (newSize: number) => {
    if (newSize === speedState.groupSize) return;
    if (speedState.clearedGroups.length > 0) {
      const ok = window.confirm('切换每组题量会重新划分关卡并重置本库极速通关标记，确定切换吗？');
      if (!ok) return;
    }
    onUpdateSpeedState(bank.id, { groupSize: newSize, clearedGroups: [] });
  };

  // =========================================================================
  // STAGE: SUBJECTIVE FLASHCARDS (大题 / 编程 / 计算题采分点速背)
  // =========================================================================
  if (stage === 'subjective') {
    const curSubj = subjQueue[0];
    if (!curSubj) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center px-5 py-10">
          <div className="ios-card rounded-3xl p-6 max-w-md w-full text-center space-y-5">
            <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-violet-500 to-indigo-600 text-white flex items-center justify-center mx-auto shadow-lg">
              <Trophy className="w-8 h-8" />
            </div>
            <div>
              <h2 className="text-2xl font-extrabold">大题采分点全部背熟！</h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                本轮 {subjMasteredInRun.size} 道大题已全部消除
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => startSubjectiveFlashcards(subjectiveQuestions)}
                className="py-3 rounded-2xl bg-indigo-600 text-white font-semibold text-xs flex items-center justify-center gap-1"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                再背一轮
              </button>
              <button
                onClick={() => setStage('map')}
                className="py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 font-semibold text-xs"
              >
                返回关卡地图
              </button>
            </div>
          </div>
        </div>
      );
    }

    const sq = curSubj.q;
    const kps = sq.keyPoints ?? [];
    const totalSubj = subjectiveQuestions.length;

    const handleSubjRate = (mastered: boolean) => {
      triggerFeedback(mastered ? 'correct' : 'tap', settings);
      const rest = subjQueue.slice(1);
      if (mastered) {
        setSubjMasteredInRun((prev) => new Set(prev).add(sq.id));
        if (!clearedSubjSet.has(sq.id)) {
          onUpdateSpeedState(bank.id, {
            clearedSubjectiveIds: [...(speedState.clearedSubjectiveIds ?? []), sq.id],
          });
        }
        setSubjQueue(rest);
      } else {
        const insertAt = Math.min(rest.length, 2);
        setSubjQueue([
          ...rest.slice(0, insertAt),
          { q: sq, instanceKey: instanceCounterRef.current++ },
          ...rest.slice(insertAt),
        ]);
      }
      setSubjRevealedCount(0);
      setSubjShowFull(false);
    };

    return (
      <div className="min-h-screen flex flex-col pb-28">
        <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <button
              onClick={() => setStage('map')}
              className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
              退出
            </button>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                大题采分点速背
              </span>
              <span className="text-xs font-bold text-slate-500 tabular-nums">
                剩余 {subjQueue.length} 题
              </span>
            </div>
            {settings.keepScreenAwake && (
              <span className="inline-flex items-center gap-0.5 text-[11px] text-amber-600 dark:text-amber-400">
                <SunMedium className="w-3.5 h-3.5" />
                常亮
              </span>
            )}
          </div>
        </header>

        <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-4 space-y-4">
          <article className="ios-card rounded-3xl p-5 space-y-4">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                {TYPE_LABELS[sq.type]} · 第 {sq.number} 题
              </span>
              {sq.module && (
                <span className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/8 text-slate-500">
                  {sq.module}
                </span>
              )}
              <span className="ml-auto text-[11px] text-emerald-600 font-semibold">
                本轮已背熟 {subjMasteredInRun.size}/{totalSubj}
              </span>
            </div>

            <MarkdownView
              content={sq.question}
              className="text-[15.5px] font-medium leading-relaxed text-slate-900 dark:text-slate-50"
            />

            {/* Progressive Key Points Reveal */}
            {kps.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-white/8">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-violet-600 dark:text-violet-300">
                    核心采分点（已揭晓 {Math.min(subjRevealedCount, kps.length)} / {kps.length}）
                  </span>
                  {subjRevealedCount < kps.length && (
                    <button
                      onClick={() => setSubjRevealedCount(kps.length)}
                      className="text-xs font-semibold text-indigo-600 dark:text-indigo-400"
                    >
                      全部展开
                    </button>
                  )}
                </div>

                <div className="space-y-1.5">
                  {kps.slice(0, subjRevealedCount).map((kp, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-2 rounded-2xl bg-violet-50/80 dark:bg-violet-500/14 px-3.5 py-2.5 text-xs leading-relaxed text-violet-950 dark:text-violet-100"
                    >
                      <span className="w-5 h-5 rounded-full bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                        {idx + 1}
                      </span>
                      <MarkdownView content={kp} inline className="flex-1" />
                    </div>
                  ))}
                </div>

                {subjRevealedCount < kps.length && (
                  <button
                    onClick={() => {
                      triggerFeedback('tap', settings);
                      setSubjRevealedCount((c) => c + 1);
                    }}
                    className="w-full py-3 rounded-2xl bg-violet-50 dark:bg-violet-500/15 border border-dashed border-violet-300 dark:border-violet-500/35 text-violet-700 dark:text-violet-300 text-xs font-bold active:scale-[0.99] transition"
                  >
                    点击揭晓第 {subjRevealedCount + 1} 条采分点
                  </button>
                )}
              </div>
            )}

            {/* Full Reference Answer / Code Toggle */}
            <div className="pt-1">
              {!subjShowFull ? (
                <button
                  onClick={() => {
                    setSubjShowFull(true);
                    setSubjRevealedCount(kps.length);
                  }}
                  className="w-full py-3 rounded-2xl bg-slate-100 dark:bg-white/8 text-slate-700 dark:text-slate-200 text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.99]"
                >
                  <Eye className="w-4 h-4" />
                  展开完整{sq.type === 'coding' ? '参考代码' : '参考答案'}与解析
                </button>
              ) : (
                <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-white/8">
                  <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 p-3.5 space-y-1.5">
                    <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      完整{sq.type === 'coding' ? '参考代码' : '参考答案'}
                    </div>
                    <MarkdownView content={String(sq.answer)} className="text-sm leading-relaxed" />
                  </div>
                  {sq.explanation && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      <strong>解析：</strong>
                      <MarkdownView content={sq.explanation} inline />
                    </div>
                  )}
                </div>
              )}
            </div>
          </article>
        </main>

        <footer className="fixed bottom-0 inset-x-0 z-30 ios-glass border-t border-slate-200/70 dark:border-white/10 pb-safe">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-2.5 grid grid-cols-2 gap-2.5">
            <button
              onClick={() => handleSubjRate(false)}
              className="py-3.5 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300 font-bold text-sm active:scale-[0.98] transition"
            >
              还没熟（回炉再背） <span className="hidden sm:inline text-xs opacity-60">[1]</span>
            </button>
            <button
              onClick={() => handleSubjRate(true)}
              className="py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-sm active:scale-[0.98] transition"
            >
              背熟了（消除 ✓） <span className="hidden sm:inline text-xs opacity-75">[2]</span>
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: GROUP LEVEL MAP
  // =========================================================================
  if (stage === 'map') {
    const clearedCount = speedState.clearedGroups.filter((idx) => idx < groups.length).length;
    const pct = groups.length > 0 ? Math.round((clearedCount / groups.length) * 100) : 0;

    return (
      <div className="min-h-screen pb-12">
        <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <button
              onClick={onExit}
              className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
              首页
            </button>
            <div className="flex items-center gap-1.5 text-sm font-bold">
              <Zap className="w-4 h-4 text-amber-500 fill-amber-500" />
              极速冲刺
            </div>
            {bank.cheatSheet && onOpenCheatSheet ? (
              <button
                onClick={onOpenCheatSheet}
                className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
              >
                <BookMarked className="w-3.5 h-3.5" />
                速查表
              </button>
            ) : (
              <span className="text-xs font-semibold text-slate-400">
                {clearedCount}/{groups.length} 组
              </span>
            )}
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-4">
          {/* Segmented Switch if subjective questions exist */}
          {subjectiveQuestions.length > 0 && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-white/10">
              <button
                onClick={() => setMapTab('objective')}
                className={`py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  mapTab === 'objective'
                    ? 'bg-white dark:bg-[#1e2028] text-orange-600 dark:text-orange-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5" />
                客观题闯关 ({objectiveQuestions.length})
              </button>
              <button
                onClick={() => setMapTab('subjective')}
                className={`py-2 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                  mapTab === 'subjective'
                    ? 'bg-white dark:bg-[#1e2028] text-violet-600 dark:text-violet-400 shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                大题速背卡 ({subjectiveQuestions.length})
              </button>
            </div>
          )}

          {mapTab === 'subjective' ? (
            <section className="space-y-3.5">
              <div className="rounded-3xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white p-5 shadow-lg shadow-violet-500/20">
                <p className="text-xs text-white/85">{bank.title}</p>
                <h2 className="text-xl font-extrabold mt-1">
                  大题采分点速背（已背熟 {clearedSubjSet.size}/{subjectiveQuestions.length}）
                </h2>
                <p className="text-xs text-violet-100 mt-1">
                  逐条揭晓核心采分点与代码骨架，不熟自动回炉，考前几分钟过完所有大题
                </p>
                <div className="flex gap-2.5 mt-4">
                  <button
                    onClick={() => {
                      const unmastered = subjectiveQuestions.filter((q) => !clearedSubjSet.has(q.id));
                      startSubjectiveFlashcards(unmastered.length > 0 ? unmastered : subjectiveQuestions);
                    }}
                    className="flex-1 py-2.5 rounded-2xl bg-white text-violet-700 font-bold text-sm shadow-xs active:scale-95 transition"
                  >
                    {clearedSubjSet.size < subjectiveQuestions.length ? '背未熟大题' : '全部重背一遍'}
                  </button>
                  <button
                    onClick={() => startSubjectiveFlashcards(subjectiveQuestions)}
                    className="px-4 py-2.5 rounded-2xl bg-white/15 text-white font-semibold text-xs active:scale-95 transition"
                  >
                    全量 {subjectiveQuestions.length} 题
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {subjectiveQuestions.map((sq) => {
                  const done = clearedSubjSet.has(sq.id);
                  return (
                    <button
                      key={sq.id}
                      onClick={() => startSubjectiveFlashcards([sq])}
                      className="w-full text-left ios-card rounded-2xl p-4 flex items-start justify-between gap-3 active:scale-[0.99] transition"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300">
                            {TYPE_LABELS[sq.type]} #{sq.number}
                          </span>
                          {sq.keyPoints && (
                            <span className="text-[11px] text-slate-400">
                              {sq.keyPoints.length} 个采分点
                            </span>
                          )}
                        </div>
                        <MarkdownView content={sq.question} className="text-sm font-medium line-clamp-2" />
                      </div>
                      {done && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />}
                    </button>
                  );
                })}
              </div>
            </section>
          ) : (
            <>
              {/* Hero Progress Card */}
              <section className="rounded-3xl bg-gradient-to-br from-amber-500 via-orange-500 to-rose-500 text-white p-5 shadow-lg shadow-orange-500/20">
                <p className="text-xs text-white/85 line-clamp-1">{bank.title}</p>
                <div className="flex items-end justify-between gap-3 mt-1.5">
                  <div>
                    <h2 className="text-2xl font-extrabold tracking-tight">
                      已通关 {clearedCount} / {groups.length} 组
                    </h2>
                    <p className="text-xs text-white/85 mt-1">
                      共 {objectiveQuestions.length} 道客观题 · 先扫纯答案，再错题回炉速测
                    </p>
                  </div>
                  <button
                    onClick={() => openGroupScan(nextUnclearedIdx)}
                    className="shrink-0 bg-white text-orange-600 font-bold text-sm px-4 py-2.5 rounded-2xl shadow-sm active:scale-95 transition flex items-center gap-1"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    第 {nextUnclearedIdx + 1} 组
                  </button>
                </div>
                <div className="h-2 rounded-full bg-white/25 overflow-hidden mt-4">
                  <div
                    className="h-full rounded-full bg-white transition-all duration-500"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </section>

              {/* Quick Cram Settings */}
              <section className="ios-card rounded-3xl p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">每组题量</span>
                  <div className="flex gap-1.5">
                    {[10, 15, 20, 30].map((size) => (
                      <button
                        key={size}
                        onClick={() => handleGroupSizeChange(size)}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition ${
                          speedState.groupSize === size
                            ? 'bg-orange-500 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                        }`}
                      >
                        {size} 题
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/8">
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <Shuffle className="w-3.5 h-3.5 text-orange-500" />
                      随机打乱选项顺序
                    </div>
                    <div className="text-[11px] text-slate-400">防止只背 ABCD 位置，强记答案内容</div>
                  </div>
                  <button
                    onClick={() =>
                      onUpdateSpeedState(bank.id, { shuffleOptions: !speedState.shuffleOptions })
                    }
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      speedState.shuffleOptions ? 'bg-orange-500' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        speedState.shuffleOptions ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-white/8">
                  <div>
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">组内消除条件</div>
                    <div className="text-[11px] text-slate-400">考前极速选 1 次，强化记忆选连对 2 次</div>
                  </div>
                  <div className="flex gap-1.5">
                    {([1, 2] as const).map((n) => (
                      <button
                        key={n}
                        onClick={() => onUpdateSpeedState(bank.id, { masteryThreshold: n })}
                        className={`px-3 py-1 rounded-xl text-xs font-bold transition ${
                          speedState.masteryThreshold === n
                            ? 'bg-orange-500 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                        }`}
                      >
                        {n === 1 ? '对 1 次' : '连对 2 次'}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* Group Grid */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    全部关卡（点击进入“先扫后测”）
                  </h3>
                  {clearedCount > 0 && (
                    <button
                      onClick={() => {
                        if (window.confirm('确定清空本库所有极速通关标记重新闯关吗？')) {
                          onUpdateSpeedState(bank.id, { clearedGroups: [] });
                        }
                      }}
                      className="text-xs text-slate-400 hover:text-rose-500"
                    >
                      重置进度
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
                  {groups.map((grp, idx) => {
                    const isCleared = clearedSet.has(idx);
                    const isNext = idx === nextUnclearedIdx && !isCleared;
                    const startNum = idx * speedState.groupSize + 1;
                    const endNum = startNum + grp.length - 1;

                    return (
                      <button
                        key={idx}
                        onClick={() => openGroupScan(idx)}
                        className={`ios-card rounded-2xl p-3.5 text-left transition active:scale-[0.97] border-[1.5px] ${
                          isCleared
                            ? 'border-emerald-400/70 dark:border-emerald-500/40'
                            : isNext
                              ? 'border-orange-500 ring-2 ring-orange-500/15'
                              : 'border-transparent'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-bold text-slate-900 dark:text-white">
                            第 {idx + 1} 组
                          </span>
                          {isCleared ? (
                            <CheckCircle2 className="w-4.5 h-4.5 text-emerald-500" />
                          ) : isNext ? (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-600 dark:bg-orange-500/20 dark:text-orange-300">
                              推荐
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs text-slate-400 mt-1">
                          第 {startNum}~{endNum} 题 · {grp.length} 题
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </main>
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: PURE ANSWER SCAN LIST
  // =========================================================================
  if (stage === 'scan') {
    return (
      <div className="min-h-screen pb-28">
        <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2">
            <button
              onClick={() => (isCustom ? onExit() : setStage('map'))}
              className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200"
            >
              <ArrowLeft className="w-4.5 h-4.5" />
              {isCustom ? '返回' : '关卡'}
            </button>
            <div className="text-center min-w-0">
              <div className="text-sm font-bold truncate">
                {isCustom ? customDrill!.label : `第 ${activeGroupIdx + 1} 组 · 极速扫题`}
              </div>
              <div className="text-[11px] text-slate-400">
                仅显示正确答案（{activeGroup.length} 题）
              </div>
            </div>
            <button
              onClick={() => {
                setScanMasked((v) => !v);
                setScanRevealed({});
              }}
              className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-xl transition ${
                scanMasked
                  ? 'bg-orange-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
              }`}
            >
              {scanMasked ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {scanMasked ? '遮挡中' : '遮答案'}
            </button>
          </div>
        </header>

        <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 space-y-3">
          <div className="rounded-2xl bg-orange-50/90 dark:bg-orange-500/12 border border-orange-200/60 dark:border-orange-500/20 px-3.5 py-2.5 text-xs text-orange-800 dark:text-orange-200 flex items-center justify-between gap-2">
            <span>已屏蔽错误干扰项，快速扫一遍题干与正确答案，然后立刻开测！</span>
            <button
              onClick={() => startGroupDrill(activeGroupIdx)}
              className="shrink-0 font-bold text-orange-600 dark:text-orange-300 underline underline-offset-2"
            >
              跳过直接测
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {activeGroup.map((q, idx) => {
            const correctBodies = getCorrectAnswerBodies(q);
            const hidden = scanMasked && !scanRevealed[q.id];
            const expOpen = !!scanExpOpen[q.id];

            return (
              <article key={q.id} className="ios-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300 tabular-nums">
                      {idx + 1} / {activeGroup.length}
                    </span>
                    <span className="text-[11px] font-semibold text-slate-400">
                      {TYPE_LABELS[q.type]}
                    </span>
                  </div>
                  {q.explanation && (
                    <button
                      onClick={() => setScanExpOpen((prev) => ({ ...prev, [q.id]: !prev[q.id] }))}
                      className={`p-1 rounded-lg transition ${
                        expOpen
                          ? 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/15'
                          : 'text-slate-400 hover:text-slate-600'
                      }`}
                      title="按需查看解析"
                    >
                      <HelpCircle className="w-4 h-4" />
                    </button>
                  )}
                </div>

                <MarkdownView
                  content={q.question}
                  className="text-[15px] font-medium leading-relaxed text-slate-900 dark:text-slate-100"
                />

                {hidden ? (
                  <button
                    onClick={() => setScanRevealed((prev) => ({ ...prev, [q.id]: true }))}
                    className="w-full py-2.5 px-3.5 rounded-xl bg-slate-100 dark:bg-white/6 border border-dashed border-slate-300 dark:border-white/15 text-xs font-semibold text-slate-500 dark:text-slate-400 text-left flex items-center gap-1.5 active:scale-[0.99]"
                  >
                    <Eye className="w-3.5 h-3.5 text-orange-500" />
                    点击显示正确答案
                  </button>
                ) : (
                  <div className="space-y-1.5">
                    {correctBodies.map((body, bIdx) => (
                      <div
                        key={bIdx}
                        onClick={() => {
                          if (scanMasked) {
                            setScanRevealed((prev) => ({ ...prev, [q.id]: false }));
                          }
                        }}
                        className="flex items-start gap-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/14 border border-emerald-200/70 dark:border-emerald-500/25 px-3 py-2 text-emerald-900 dark:text-emerald-100"
                      >
                        <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <MarkdownView content={body} inline className="text-[14px] font-semibold leading-snug" />
                      </div>
                    ))}
                  </div>
                )}

                {expOpen && q.explanation && (
                  <div className="rounded-xl bg-slate-50 dark:bg-white/5 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    <MarkdownView content={q.explanation} />
                  </div>
                )}
              </article>
            );
          })}
          </div>
        </main>

        <footer className="fixed bottom-0 inset-x-0 z-30 ios-glass border-t border-slate-200/70 dark:border-white/10 pb-safe">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-2.5">
            <button
              onClick={() => startGroupDrill(activeGroupIdx)}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 text-white font-bold text-[15px] shadow-md shadow-orange-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition"
            >
              <Zap className="w-4.5 h-4.5 fill-current" />
              扫完了，开始本组消消乐速测（{activeGroup.length} 题）
            </button>
          </div>
        </footer>
      </div>
    );
  }

  // =========================================================================
  // STAGE 4: GROUP CLEARED CELEBRATION
  // =========================================================================
  if (stage === 'cleared') {
    const firstTryCorrect = activeGroup.length - firstTryWrongIds.size;
    const firstTryPct =
      activeGroup.length > 0 ? Math.round((firstTryCorrect / activeGroup.length) * 100) : 100;
    const hasNextGroup = !isCustom && activeGroupIdx + 1 < groups.length;

    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-5 py-10">
        <div className="ios-card rounded-3xl p-6 max-w-md w-full text-center space-y-5">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white flex items-center justify-center mx-auto shadow-lg shadow-emerald-500/25">
            <Trophy className="w-8 h-8" />
          </div>

          <div>
            <div className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
              <Sparkles className="w-3.5 h-3.5" />
              {isCustom ? customDrill!.label : `第 ${activeGroupIdx + 1} 组`} 已全部消除
            </div>
            <h2 className="text-2xl font-extrabold mt-2">本轮速记通关！</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              已完成 {activeGroup.length} 题
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-slate-50 dark:bg-white/6 py-3">
              <div className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {firstTryPct}%
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">一次过率</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-white/6 py-3">
              <div className="text-lg font-extrabold text-orange-500 tabular-nums">{requeueCount}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">回炉次数</div>
            </div>
            <div className="rounded-2xl bg-slate-50 dark:bg-white/6 py-3">
              <div className="text-lg font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {drillDurationSec}s
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">本组用时</div>
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            {hasNextGroup && (
              <button
                onClick={() => openGroupScan(activeGroupIdx + 1)}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-orange-500 to-rose-500 text-white font-bold text-sm shadow-md shadow-orange-500/20 flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                进入下一关（第 {activeGroupIdx + 2} 组）
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => startGroupDrill(activeGroupIdx)}
                className="py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 font-semibold text-xs flex items-center justify-center gap-1 active:scale-95 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                再速测一遍
              </button>
              <button
                onClick={() => (isCustom ? onExit() : setStage('map'))}
                className="py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 font-semibold text-xs active:scale-95 transition"
              >
                {isCustom ? '返回列表' : '返回关卡地图'}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: ELIMINATION DRILL
  // =========================================================================
  if (!currentItem) return null;

  const q = currentItem.q;
  const eliminatedCount = activeGroup.filter(
    (item) => (streaks[item.id] ?? 0) >= speedState.masteryThreshold
  ).length;
  const pct = activeGroup.length > 0 ? Math.round((eliminatedCount / activeGroup.length) * 100) : 0;
  const curStreak = streaks[q.id] ?? 0;

  return (
    <div className="min-h-screen flex flex-col pb-24">
      <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-2">
          <button
            onClick={() => (isCustom ? onExit() : setStage('map'))}
            className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            <ArrowLeft className="w-4.5 h-4.5" />
            退出
          </button>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300 truncate max-w-[130px]">
              {isCustom ? customDrill!.label : `第 ${activeGroupIdx + 1} 组`}
            </span>
            <span className="text-xs font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
              已消除 {eliminatedCount}/{activeGroup.length}
            </span>
          </div>

          <button
            onClick={() => openGroupScan(activeGroupIdx)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-300 px-2 py-1 rounded-xl bg-slate-100 dark:bg-white/10"
          >
            <BookOpen className="w-3.5 h-3.5" />
            回看
          </button>
        </div>
        <div className="h-[3px] bg-slate-200/70 dark:bg-white/5">
          <div
            className="h-full bg-gradient-to-r from-emerald-500 to-teal-500 transition-all duration-300"
            style={{ width: `${pct}%` }}
          />
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-3.5">
        <article className="ios-card rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-500/15 dark:text-orange-300">
                {TYPE_LABELS[q.type]}
              </span>
              {firstTryWrongIds.has(q.id) && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                  回炉重考
                </span>
              )}
              {speedState.masteryThreshold === 2 && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                  进度 {curStreak}/2
                </span>
              )}
            </div>

            {feedback !== 'none' && q.explanation && (
              <button
                onClick={() => setShowDrillExp((v) => !v)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                {showDrillExp ? '收起解析' : '看解析'}
              </button>
            )}
          </div>

          <MarkdownView
            content={q.question}
            className="text-[16px] font-medium leading-[1.65] text-slate-900 dark:text-slate-50"
          />

          {(q.type === 'single' || q.type === 'multiple') && (
            <div className="space-y-2.5 pt-1">
              {displayedOptions.map((opt) => {
                const isMulti = q.type === 'multiple';
                const isCorrectOpt = isMulti
                  ? Array.isArray(q.answer) && q.answer.includes(opt.origLetter)
                  : q.answer === opt.origLetter;
                const isPicked = isMulti
                  ? feedback === 'none'
                    ? draftMultiOrig.includes(opt.origLetter)
                    : Array.isArray(pickedOrig) && pickedOrig.includes(opt.origLetter)
                  : pickedOrig === opt.origLetter;

                let stateStyle =
                  'border-slate-200/90 dark:border-white/10 bg-slate-50/70 dark:bg-white/4 text-slate-800 dark:text-slate-100';
                let badgeStyle =
                  'bg-white dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/15';

                if (feedback !== 'none') {
                  if (isCorrectOpt) {
                    stateStyle =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/18 text-emerald-950 dark:text-emerald-100';
                    badgeStyle = 'bg-emerald-500 text-white border-emerald-500';
                  } else if (isPicked && !isCorrectOpt) {
                    stateStyle =
                      'border-rose-500 bg-rose-50 dark:bg-rose-500/18 text-rose-950 dark:text-rose-100';
                    badgeStyle = 'bg-rose-500 text-white border-rose-500';
                  }
                } else if (isPicked) {
                  stateStyle =
                    'border-orange-500 bg-orange-50 dark:bg-orange-500/18 text-orange-950 dark:text-orange-100';
                  badgeStyle = 'bg-orange-500 text-white border-orange-500';
                }

                return (
                  <button
                    key={opt.origLetter}
                    disabled={feedback !== 'none'}
                    onClick={() => {
                      if (isMulti) {
                        setDraftMultiOrig((prev) =>
                          prev.includes(opt.origLetter)
                            ? prev.filter((x) => x !== opt.origLetter)
                            : [...prev, opt.origLetter].sort()
                        );
                      } else {
                        evaluateAnswer(opt.origLetter);
                      }
                    }}
                    className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl border-[1.5px] transition active:scale-[0.99] ${stateStyle}`}
                  >
                    <span
                      className={`shrink-0 w-6.5 h-6.5 rounded-full text-xs font-bold flex items-center justify-center mt-0.5 transition ${badgeStyle}`}
                    >
                      {opt.displayLetter}
                    </span>
                    <MarkdownView content={opt.body} inline className="text-[14.5px] leading-relaxed flex-1" />
                  </button>
                );
              })}

              {q.type === 'multiple' && feedback === 'none' && (
                <button
                  onClick={() => evaluateAnswer(draftMultiOrig)}
                  disabled={draftMultiOrig.length === 0}
                  className="w-full py-3 rounded-2xl bg-orange-500 disabled:opacity-40 text-white text-sm font-bold shadow-sm active:scale-[0.98] transition mt-1"
                >
                  确认多选答案
                </button>
              )}
            </div>
          )}

          {q.type === 'boolean' && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              {[
                { val: true, label: '正确（√）' },
                { val: false, label: '错误（×）' },
              ].map((opt) => {
                const isCorrectOpt = q.answer === opt.val;
                const isPicked = pickedOrig === opt.val;
                let cls =
                  'border-slate-200/90 dark:border-white/10 bg-slate-50/70 dark:bg-white/4 text-slate-800 dark:text-slate-100';
                if (feedback !== 'none') {
                  if (isCorrectOpt) {
                    cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/18 text-emerald-700 dark:text-emerald-300';
                  } else if (isPicked && !isCorrectOpt) {
                    cls = 'border-rose-500 bg-rose-50 dark:bg-rose-500/18 text-rose-700 dark:text-rose-300';
                  }
                }
                return (
                  <button
                    key={String(opt.val)}
                    disabled={feedback !== 'none'}
                    onClick={() => evaluateAnswer(opt.val)}
                    className={`py-4 rounded-2xl border-[1.5px] font-bold text-[15px] transition active:scale-[0.98] ${cls}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {showDrillExp && q.explanation && (
            <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              <MarkdownView content={q.explanation} />
            </div>
          )}
        </article>

        <div className="hidden lg:flex items-center justify-center gap-4 text-[11px] text-slate-400 pt-1">
          <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 font-mono shadow-2xs">1-4</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 font-mono shadow-2xs">A-D</kbd> 秒选答案</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 font-mono shadow-2xs">Enter</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 font-mono shadow-2xs">Space</kbd> 错题继续</span>
          <span><kbd className="px-1.5 py-0.5 rounded bg-white dark:bg-white/10 font-mono shadow-2xs">H</kbd> 偷看解析</span>
        </div>
      </main>

      {feedback === 'wrong' && (
        <footer className="fixed bottom-0 inset-x-0 z-30 ios-glass border-t border-rose-200/70 dark:border-rose-500/20 pb-safe">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-2.5">
            <button
              onClick={advanceAfterWrong}
              className="w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-[15px] shadow-md shadow-rose-600/20 active:scale-[0.98] transition"
            >
              记住了，继续（本题已加入回炉队列） <span className="hidden sm:inline text-xs opacity-75">[Enter]</span>
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
