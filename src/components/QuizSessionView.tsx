import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  Flag,
  LayoutGrid,
  NotebookPen,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  ExamHistoryRecord,
  Question,
  SessionConfig,
  SrsRating,
  UserData,
} from '../types';
import {
  checkObjectiveAnswer,
  formatAnswerLabel,
  isObjectiveType,
  parseOptionLetter,
  TYPE_LABELS,
} from '../lib/quiz';
import { formatNextReviewLabel } from '../lib/srs';
import { getOrInitProgress } from '../lib/storage';
import { triggerFeedback } from '../lib/feedback';
import { useSwipeNavigation, useWakeLock } from '../lib/hooks';
import { MarkdownView } from './MarkdownView';

interface QuizSessionViewProps {
  session: SessionConfig;
  userData: UserData;
  onExit: () => void;
  onObjectiveAnswer: (bankId: string, questionId: string, isCorrect: boolean) => void;
  onSubjectiveDone: (bankId: string, questionId: string) => void;
  onRateSrs: (bankId: string, questionId: string, rating: SrsRating) => void;
  onToggleBookmark: (bankId: string, questionId: string) => void;
  onToggleWrongBook: (bankId: string, questionId: string) => void;
  onSaveNote: (bankId: string, questionId: string, note: string) => void;
  onUpdateSequentialCursor: (bankId: string, index: number) => void;
  onSaveExamHistory?: (record: ExamHistoryRecord) => void;
}

type AnswerValue = string | string[] | boolean;

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function QuizSessionView({
  session,
  userData,
  onExit,
  onObjectiveAnswer,
  onSubjectiveDone,
  onRateSrs,
  onToggleBookmark,
  onToggleWrongBook,
  onSaveNote,
  onUpdateSequentialCursor,
  onSaveExamHistory,
}: QuizSessionViewProps) {
  const { mode, bankId, questions } = session;
  const isExam = mode === 'exam';
  const isStudy = mode === 'study';
  const isReview = mode === 'review';

  const [currentIdx, setCurrentIdx] = useState<number>(session.startIndex ?? 0);
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [draftMulti, setDraftMulti] = useState<Record<string, string[]>>({});
  const [subjectiveInputs, setSubjectiveInputs] = useState<Record<string, string>>({});
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [showCorrectExpMap, setShowCorrectExpMap] = useState<Record<string, boolean>>({});
  const [flaggedMap, setFlaggedMap] = useState<Record<string, boolean>>({});
  const [srsRatedMap, setSrsRatedMap] = useState<Record<string, SrsRating>>({});

  // Study mode cloze mask
  const [maskAnswers, setMaskAnswers] = useState<boolean>(isStudy);
  const [unmaskedIds, setUnmaskedIds] = useState<Record<string, boolean>>({});

  // Drawers & modals
  const [showSheet, setShowSheet] = useState<boolean>(false);
  const [showNoteEditor, setShowNoteEditor] = useState<boolean>(false);
  const [noteDraft, setNoteDraft] = useState<string>('');

  // Exam timer & submission
  const [examSubmitted, setExamSubmitted] = useState<boolean>(false);
  const [examStartedAt] = useState<number>(() => Date.now());
  const [examElapsedSec, setExamElapsedSec] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState<number | null>(
    isExam && session.examDurationMinutes ? session.examDurationMinutes * 60 : null
  );
  const [reportTab, setReportTab] = useState<'all_obj' | 'wrong_obj' | 'subjective'>('all_obj');

  const currentQ: Question | undefined = questions[currentIdx];

  // Keep screen awake in study mode if enabled
  useWakeLock(userData.settings.keepScreenAwake && isStudy && !examSubmitted);

  // Swipe left/right to navigate between questions
  const swipeHandlers = useSwipeNavigation({
    enabled: !examSubmitted && !showSheet,
    onSwipeLeft: () => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)),
    onSwipeRight: () => setCurrentIdx((i) => Math.max(0, i - 1)),
  });

  // PC Keyboard Shortcuts for fast desktop practicing / studying / exams
  useEffect(() => {
    if (examSubmitted || !currentQ) return;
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

      if (key === 'Escape' && showSheet) {
        setShowSheet(false);
        return;
      }
      if (showSheet) return;

      if (key === 'ArrowLeft') {
        e.preventDefault();
        setCurrentIdx((i) => Math.max(0, i - 1));
        return;
      }
      if (key === 'ArrowRight') {
        e.preventDefault();
        setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
        return;
      }

      const realBId =
        bankId !== 'mixed'
          ? bankId
          : currentQ.id.startsWith('hdfs-')
            ? 'hdfs-final'
            : currentQ.id.startsWith('py-')
              ? 'python-crawler-final'
              : currentQ.id.startsWith('calc-')
                ? 'calculus-final'
                : currentQ.id.startsWith('java-')
                  ? 'java-final'
                  : bankId;

      if (lower === 's' && !isExam) {
        e.preventDefault();
        onToggleBookmark(realBId, currentQ.id);
        return;
      }
      if (lower === 'f' && isExam) {
        e.preventDefault();
        setFlaggedMap((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }));
        return;
      }

      // Option selection: A-D or 1-4
      const optIdxMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, '1': 0, '2': 1, '3': 2, '4': 3 };
      if (!isStudy && lower in optIdxMap) {
        const idx = optIdxMap[lower];
        if ((currentQ.type === 'single' || currentQ.type === 'multiple') && currentQ.options && currentQ.options[idx]) {
          e.preventDefault();
          const { letter } = parseOptionLetter(currentQ.options[idx], idx);
          if (currentQ.type === 'single') {
            if (isExam || answers[currentQ.id] === undefined) {
              setAnswers((prev) => ({ ...prev, [currentQ.id]: letter }));
              if (!isExam) {
                const ok = checkObjectiveAnswer(currentQ, letter);
                onObjectiveAnswer(realBId, currentQ.id, ok);
                triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
                if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
                  window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
                }
              }
            }
          } else {
            if (isExam || answers[currentQ.id] === undefined) {
              const cur = isExam
                ? ((answers[currentQ.id] as string[] | undefined) ?? [])
                : (draftMulti[currentQ.id] ?? []);
              const next = cur.includes(letter) ? cur.filter((l) => l !== letter) : [...cur, letter].sort();
              if (isExam) setAnswers((prev) => ({ ...prev, [currentQ.id]: next }));
              else setDraftMulti((prev) => ({ ...prev, [currentQ.id]: next }));
            }
          }
          return;
        }
        if (currentQ.type === 'boolean' && (lower === '1' || lower === '2' || lower === 'a' || lower === 'b')) {
          e.preventDefault();
          const val = lower === '1' || lower === 'a';
          if (isExam || answers[currentQ.id] === undefined) {
            setAnswers((prev) => ({ ...prev, [currentQ.id]: val }));
            if (!isExam) {
              const ok = checkObjectiveAnswer(currentQ, val);
              onObjectiveAnswer(realBId, currentQ.id, ok);
              triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
              if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
                window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
              }
            }
          }
          return;
        }
      }

      // Space / Enter: confirm multi / reveal subjective / unmask in study / next question
      if (key === 'Enter' || key === ' ') {
        if (isStudy && maskAnswers && !unmaskedIds[currentQ.id]) {
          e.preventDefault();
          setUnmaskedIds((prev) => ({ ...prev, [currentQ.id]: true }));
          return;
        }
        if (!isExam && !isStudy && currentQ.type === 'multiple' && answers[currentQ.id] === undefined) {
          const picked = draftMulti[currentQ.id] ?? [];
          if (picked.length > 0) {
            e.preventDefault();
            setAnswers((prev) => ({ ...prev, [currentQ.id]: picked }));
            const ok = checkObjectiveAnswer(currentQ, picked);
            onObjectiveAnswer(realBId, currentQ.id, ok);
            triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
            if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
              window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
            }
            return;
          }
        }
        if (!isExam && !isStudy && !isObjectiveType(currentQ.type) && !revealedMap[currentQ.id]) {
          e.preventDefault();
          setRevealedMap((prev) => ({ ...prev, [currentQ.id]: true }));
          onSubjectiveDone(realBId, currentQ.id);
          return;
        }
        if (key === 'Enter' && currentIdx < questions.length - 1) {
          e.preventDefault();
          setCurrentIdx((i) => Math.min(questions.length - 1, i + 1));
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    examSubmitted,
    currentQ,
    currentIdx,
    questions.length,
    showSheet,
    isExam,
    isStudy,
    bankId,
    answers,
    draftMulti,
    revealedMap,
    maskAnswers,
    unmaskedIds,
    userData.settings,
    onObjectiveAnswer,
    onSubjectiveDone,
    onToggleBookmark,
  ]);

  // Track sequential cursor
  useEffect(() => {
    if (session.strategy === 'sequential' && bankId !== 'mixed') {
      onUpdateSequentialCursor(bankId, currentIdx);
    }
  }, [currentIdx, session.strategy, bankId, onUpdateSequentialCursor]);

  // Sync note editor when switching question
  useEffect(() => {
    if (!currentQ) return;
    const realBankId = currentQ.id.startsWith('hdfs-')
      ? 'hdfs-final'
      : currentQ.id.startsWith('py-')
        ? 'python-crawler-final'
        : currentQ.id.startsWith('calc-')
          ? 'calculus-final'
          : currentQ.id.startsWith('java-')
            ? 'java-final'
            : bankId;
    const prog = getOrInitProgress(userData, realBankId, currentQ.id);
    setNoteDraft(prog.note);
    setShowNoteEditor(false);
  }, [currentIdx, currentQ?.id]);

  // Exam countdown timer
  useEffect(() => {
    if (!isExam || examSubmitted) return;
    const timer = window.setInterval(() => {
      setExamElapsedSec(Math.floor((Date.now() - examStartedAt) / 1000));
      setRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          window.clearInterval(timer);
          handleSubmitExam();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isExam, examSubmitted]);

  const resolveBankId = (q: Question): string => {
    if (bankId !== 'mixed') return bankId;
    if (q.id.startsWith('hdfs-')) return 'hdfs-final';
    if (q.id.startsWith('py-')) return 'python-crawler-final';
    if (q.id.startsWith('calc-')) return 'calculus-final';
    if (q.id.startsWith('java-')) return 'java-final';
    return bankId;
  };

  const handleSubmitExam = () => {
    if (examSubmitted) return;
    const elapsed = Math.floor((Date.now() - examStartedAt) / 1000);
    setExamElapsedSec(elapsed);

    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    let earnedScore = 0;
    let maxScore = 0;
    const wrongQuestionIds: string[] = [];

    for (const q of questions) {
      if (isObjectiveType(q.type)) {
        const unitScore =
          session.examScores?.[q.type as 'single' | 'multiple' | 'boolean'] ??
          (q.type === 'multiple' ? 2 : 1);
        maxScore += unitScore;
        const ans = answers[q.id];
        if (ans === undefined || (Array.isArray(ans) && ans.length === 0)) {
          unanswered++;
          wrongQuestionIds.push(q.id);
        } else {
          const ok = checkObjectiveAnswer(q, ans);
          onObjectiveAnswer(resolveBankId(q), q.id, ok);
          if (ok) {
            correct++;
            earnedScore += unitScore;
          } else {
            wrong++;
            wrongQuestionIds.push(q.id);
          }
        }
      }
    }

    const totalObj = correct + wrong + unanswered;
    if (onSaveExamHistory && totalObj > 0) {
      onSaveExamHistory({
        id: `exam_${Date.now()}`,
        bankId: session.bankId,
        bankTitle: session.bankTitle,
        timestamp: Date.now(),
        earnedScore,
        maxScore,
        accuracy: Math.round((correct / totalObj) * 100),
        elapsedSec: elapsed,
        correct,
        wrong,
        unanswered,
        wrongQuestionIds,
      });
    }

    setExamSubmitted(true);
    setShowSheet(false);
  };

  // Exam report statistics
  const examReport = useMemo(() => {
    if (!examSubmitted) return null;
    const objQs = questions.filter((q) => isObjectiveType(q.type));
    const subjQs = questions.filter((q) => !isObjectiveType(q.type));

    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    let earnedScore = 0;
    let maxScore = 0;

    for (const q of objQs) {
      const unitScore =
        (session.examScores?.[q.type as 'single' | 'multiple' | 'boolean'] ??
          (q.type === 'multiple' ? 2 : 1));
      maxScore += unitScore;
      const ans = answers[q.id];
      if (ans === undefined || (Array.isArray(ans) && ans.length === 0)) {
        unanswered++;
      } else if (checkObjectiveAnswer(q, ans)) {
        correct++;
        earnedScore += unitScore;
      } else {
        wrong++;
      }
    }

    const accuracy = objQs.length > 0 ? Math.round((correct / objQs.length) * 100) : 0;
    return { objQs, subjQs, correct, wrong, unanswered, earnedScore, maxScore, accuracy };
  }, [examSubmitted, questions, answers, session.examScores]);

  if (!currentQ) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
        <p className="text-slate-500">当前没有符合条件的题目</p>
        <button
          onClick={onExit}
          className="mt-4 px-5 py-2.5 rounded-2xl bg-indigo-600 text-white text-sm font-semibold"
        >
          返回首页
        </button>
      </div>
    );
  }

  // ===== EXAM RESULT REPORT VIEW =====
  if (isExam && examSubmitted && examReport) {
    const displayedObj =
      reportTab === 'wrong_obj'
        ? examReport.objQs.filter((q) => !checkObjectiveAnswer(q, answers[q.id]))
        : examReport.objQs;

    return (
      <div className="min-h-screen pb-12">
        <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
            <button
              onClick={onExit}
              className="flex items-center gap-1 text-sm font-semibold text-indigo-600 dark:text-indigo-400"
            >
              <ArrowLeft className="w-4 h-4" />
              返回首页
            </button>
            <span className="text-sm font-bold">考试成绩报告</span>
            <span className="text-xs text-slate-400 tabular-nums">{formatTimer(examElapsedSec)}</span>
          </div>
        </header>

        <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-4 space-y-4">
          {/* Score Hero */}
          <section className="rounded-3xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white p-5 shadow-lg shadow-indigo-500/20">
            <p className="text-xs text-indigo-100">{session.bankTitle} · 客观题自动评分</p>
            <div className="flex items-baseline gap-2 mt-2">
              <span className="text-4xl font-extrabold tabular-nums">{examReport.earnedScore}</span>
              <span className="text-base text-indigo-200">/ {examReport.maxScore} 分</span>
              <span className="ml-auto text-sm font-semibold bg-white/15 px-3 py-1 rounded-full">
                正确率 {examReport.accuracy}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2 mt-4 text-center">
              <div className="rounded-2xl bg-white/12 py-2">
                <div className="text-base font-bold text-emerald-300">{examReport.correct}</div>
                <div className="text-[11px] text-indigo-100">答对</div>
              </div>
              <div className="rounded-2xl bg-white/12 py-2">
                <div className="text-base font-bold text-rose-300">{examReport.wrong}</div>
                <div className="text-[11px] text-indigo-100">答错</div>
              </div>
              <div className="rounded-2xl bg-white/12 py-2">
                <div className="text-base font-bold text-amber-200">{examReport.unanswered}</div>
                <div className="text-[11px] text-indigo-100">未答</div>
              </div>
              <div className="rounded-2xl bg-white/12 py-2">
                <div className="text-base font-bold">{examReport.subjQs.length}</div>
                <div className="text-[11px] text-indigo-100">主观题</div>
              </div>
            </div>

            {examReport.subjQs.length > 0 && (
              <p className="text-[11px] text-indigo-100/90 mt-3">
                * 简答题与编程题不计入上方客观题分数，请切换至“主观题解析”标签自行对照参考答案与解析。
              </p>
            )}
          </section>

          {/* Report Tabs */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-200/70 dark:bg-white/10">
            <button
              onClick={() => setReportTab('all_obj')}
              className={`py-2 rounded-xl text-xs font-semibold transition ${
                reportTab === 'all_obj'
                  ? 'bg-white dark:bg-[#1e2028] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              全部客观题 ({examReport.objQs.length})
            </button>
            <button
              onClick={() => setReportTab('wrong_obj')}
              className={`py-2 rounded-xl text-xs font-semibold transition ${
                reportTab === 'wrong_obj'
                  ? 'bg-white dark:bg-[#1e2028] text-rose-600 dark:text-rose-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              只看错题 ({examReport.wrong + examReport.unanswered})
            </button>
            <button
              onClick={() => setReportTab('subjective')}
              className={`py-2 rounded-xl text-xs font-semibold transition ${
                reportTab === 'subjective'
                  ? 'bg-white dark:bg-[#1e2028] text-indigo-600 dark:text-indigo-400 shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              主观题解析 ({examReport.subjQs.length})
            </button>
          </div>

          {/* Report Question Cards */}
          {reportTab === 'subjective' ? (
            examReport.subjQs.length === 0 ? (
              <div className="ios-card rounded-3xl p-8 text-center text-sm text-slate-400">
                本次考试未抽取简答题或编程题
              </div>
            ) : (
              <div className="space-y-3.5">
                {examReport.subjQs.map((q, i) => (
                  <div key={q.id} className="ios-card rounded-3xl p-4.5 space-y-3">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300">
                        {TYPE_LABELS[q.type]} #{i + 1}
                      </span>
                      {q.module && (
                        <span className="text-xs text-slate-400">{q.module}</span>
                      )}
                    </div>
                    <MarkdownView content={q.question} className="text-sm leading-relaxed font-medium" />
                    {subjectiveInputs[q.id]?.trim() && (
                      <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3 text-xs">
                        <div className="font-semibold text-slate-500 mb-1">你的作答记录：</div>
                        <div className="whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                          {subjectiveInputs[q.id]}
                        </div>
                      </div>
                    )}
                    <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 p-3.5 space-y-2 border border-emerald-200/60 dark:border-emerald-500/20">
                      <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">参考答案</div>
                      <MarkdownView content={String(q.answer)} className="text-sm leading-relaxed" />
                      {q.scoringNote && (
                        <p className="text-xs text-emerald-700/80 dark:text-emerald-300/80 pt-1 border-t border-emerald-200/50 dark:border-emerald-500/20">
                          评分参考：{q.scoringNote}
                        </p>
                      )}
                    </div>
                    {q.explanation && (
                      <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span className="font-bold text-slate-700 dark:text-slate-200">解析：</span>
                        <MarkdownView content={q.explanation} inline />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )
          ) : displayedObj.length === 0 ? (
            <div className="ios-card rounded-3xl p-8 text-center text-sm text-emerald-600 dark:text-emerald-400 font-medium">
              太棒了，客观题全部答对！
            </div>
          ) : (
            <div className="space-y-3.5">
              {displayedObj.map((q) => {
                const userAns = answers[q.id];
                const ok = checkObjectiveAnswer(q, userAns);
                const userAnsText =
                  userAns === undefined
                    ? '未作答'
                    : q.type === 'boolean'
                      ? userAns
                        ? '正确（√）'
                        : '错误（×）'
                      : Array.isArray(userAns)
                        ? userAns.join('、')
                        : String(userAns);

                return (
                  <div key={q.id} className="ios-card rounded-3xl p-4.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300">
                          {TYPE_LABELS[q.type]} · 原第 {q.number} 题
                        </span>
                      </div>
                      {ok ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600">
                          <CheckCircle2 className="w-3.5 h-3.5" /> 正确
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                          <XCircle className="w-3.5 h-3.5" /> 错误
                        </span>
                      )}
                    </div>
                    <MarkdownView content={q.question} className="text-sm font-medium leading-relaxed" />
                    <div className="flex flex-wrap gap-3 text-xs pt-1">
                      <span>
                        你的答案：
                        <strong className={ok ? 'text-emerald-600' : 'text-rose-600'}>{userAnsText}</strong>
                      </span>
                      <span>
                        正确答案：<strong className="text-emerald-600">{formatAnswerLabel(q)}</strong>
                      </span>
                    </div>
                    {q.explanation && (
                      <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        <span className="font-bold text-slate-700 dark:text-slate-200">解析：</span>
                        <MarkdownView content={q.explanation} inline />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </main>
      </div>
    );
  }

  // ===== ACTIVE QUESTION SESSION VIEW =====
  const realBankId = resolveBankId(currentQ);
  const progress = getOrInitProgress(userData, realBankId, currentQ.id);
  const userAns = answers[currentQ.id];
  const isObj = isObjectiveType(currentQ.type);
  const isAnswered = userAns !== undefined;
  const isCorrect = isObj && isAnswered ? checkObjectiveAnswer(currentQ, userAns) : false;
  const isSubjectiveRevealed = !!revealedMap[currentQ.id];

  // Whether to display the answer/explanation block right now
  const showAnswerPanel =
    !isExam &&
    (isStudy ||
      (isObj && isAnswered && (!isCorrect || !!showCorrectExpMap[currentQ.id])) ||
      (!isObj && isSubjectiveRevealed));

  // In Study Mode with mask enabled, hide answer body until user taps to peek
  const isMaskedNow = isStudy && maskAnswers && !unmaskedIds[currentQ.id];

  const handleSelectSingle = (letter: string) => {
    if (isStudy) return;
    if (!isExam && isAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: letter }));

    if (!isExam) {
      const ok = checkObjectiveAnswer(currentQ, letter);
      onObjectiveAnswer(realBankId, currentQ.id, ok);
      triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
      if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
        window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
      }
    }
  };

  const handleToggleMulti = (letter: string) => {
    if (isStudy) return;
    if (!isExam && isAnswered) return;
    const current = isExam
      ? ((answers[currentQ.id] as string[] | undefined) ?? [])
      : (draftMulti[currentQ.id] ?? []);
    const next = current.includes(letter)
      ? current.filter((l) => l !== letter)
      : [...current, letter].sort();

    if (isExam) {
      setAnswers((prev) => ({ ...prev, [currentQ.id]: next }));
    } else {
      setDraftMulti((prev) => ({ ...prev, [currentQ.id]: next }));
    }
  };

  const handleConfirmMulti = () => {
    const picked = draftMulti[currentQ.id] ?? [];
    if (picked.length === 0) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: picked }));
    const ok = checkObjectiveAnswer(currentQ, picked);
    onObjectiveAnswer(realBankId, currentQ.id, ok);
    triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
    if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
      window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
    }
  };

  const handleSelectBoolean = (val: boolean) => {
    if (isStudy) return;
    if (!isExam && isAnswered) return;
    setAnswers((prev) => ({ ...prev, [currentQ.id]: val }));

    if (!isExam) {
      const ok = checkObjectiveAnswer(currentQ, val);
      onObjectiveAnswer(realBankId, currentQ.id, ok);
      triggerFeedback(ok ? 'correct' : 'wrong', userData.settings);
      if (ok && userData.settings.autoNextOnCorrect && currentIdx < questions.length - 1) {
        window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 550);
      }
    }
  };

  const handleCompleteSubjective = () => {
    setRevealedMap((prev) => ({ ...prev, [currentQ.id]: true }));
    onSubjectiveDone(realBankId, currentQ.id);
  };

  const handleRateMemory = (rating: SrsRating) => {
    onRateSrs(realBankId, currentQ.id, rating);
    setSrsRatedMap((prev) => ({ ...prev, [currentQ.id]: rating }));
    if (isReview && currentIdx < questions.length - 1) {
      window.setTimeout(() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1)), 280);
    }
  };

  const progressPct = Math.round(((currentIdx + 1) / questions.length) * 100);

  return (
    <div className="min-h-screen flex flex-col pb-24">
      {/* Top Frosted Bar */}
      <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-13 flex items-center justify-between gap-2">
          <button
            onClick={onExit}
            className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200 active:scale-95"
          >
            <ArrowLeft className="w-4.5 h-4.5" />
            退出
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 truncate max-w-[140px]">
              {session.sourceLabel || session.bankTitle}
            </span>
            <span className="text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
              {currentIdx + 1} / {questions.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {isExam && remainingSec !== null && (
              <span
                className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums px-2 py-1 rounded-xl ${
                  remainingSec < 300
                    ? 'bg-rose-100 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300'
                    : 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                {formatTimer(remainingSec)}
              </span>
            )}
            {isStudy && (
              <button
                onClick={() => {
                  setMaskAnswers((v) => !v);
                  setUnmaskedIds({});
                }}
                className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-xl transition ${
                  maskAnswers
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'
                }`}
              >
                {maskAnswers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                {maskAnswers ? '遮挡中' : '全展开'}
              </button>
            )}
            {isExam && (
              <button
                onClick={() => {
                  const answeredCount = questions.filter((q) => {
                    if (isObjectiveType(q.type)) {
                      const a = answers[q.id];
                      return a !== undefined && (!Array.isArray(a) || a.length > 0);
                    }
                    return !!subjectiveInputs[q.id]?.trim();
                  }).length;
                  const msg =
                    answeredCount < questions.length
                      ? `还有 ${questions.length - answeredCount} 题未作答，确认交卷吗？`
                      : '确认现在交卷并查看成绩报告吗？';
                  if (window.confirm(msg)) handleSubmitExam();
                }}
                className="text-xs font-bold px-3 py-1.5 rounded-xl bg-indigo-600 text-white active:scale-95"
              >
                交卷
              </button>
            )}
          </div>
        </div>
        {/* Thin progress line */}
        <div className="h-[2.5px] bg-slate-200/60 dark:bg-white/5">
          <div
            className="h-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </header>

      {/* Main Question Workspace (Single column mobile, 2-column split with live Answer Sheet on PC) */}
      <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-4 lg:pt-6 lg:flex lg:items-start lg:gap-6">
      <main
        {...swipeHandlers}
        className="flex-1 min-w-0 max-w-3xl mx-auto lg:mx-0 w-full space-y-4"
      >
        <article className="ios-card rounded-3xl p-5 space-y-4">
          {/* Meta row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              {TYPE_LABELS[currentQ.type]}
            </span>
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-400">
              第 {currentQ.number} 题
            </span>
            {currentQ.module && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-slate-100 text-slate-500 dark:bg-white/8 dark:text-slate-400">
                {currentQ.module}
              </span>
            )}
            {progress.inWrongBook && !isExam && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300">
                错题 ×{Math.max(1, progress.wrongCount)}
              </span>
            )}
            {flaggedMap[currentQ.id] && isExam && (
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
                已标记
              </span>
            )}
          </div>

          {/* Question stem */}
          <MarkdownView
            content={currentQ.question}
            className="text-[16px] font-medium leading-[1.65] text-slate-900 dark:text-slate-50"
          />

          {/* ===== SINGLE / MULTIPLE OPTIONS ===== */}
          {(currentQ.type === 'single' || currentQ.type === 'multiple') && currentQ.options && (
            <div className="space-y-2.5 pt-1">
              {currentQ.options.map((opt, idx) => {
                const { letter, body } = parseOptionLetter(opt, idx);
                const isMulti = currentQ.type === 'multiple';

                const selected = isMulti
                  ? isExam
                    ? ((userAns as string[] | undefined) ?? []).includes(letter)
                    : isAnswered
                      ? ((userAns as string[]) ?? []).includes(letter)
                      : (draftMulti[currentQ.id] ?? []).includes(letter)
                  : userAns === letter;

                const isCorrectOpt = isMulti
                  ? Array.isArray(currentQ.answer) && currentQ.answer.includes(letter)
                  : currentQ.answer === letter;

                let stateStyle =
                  'border-slate-200/90 dark:border-white/10 bg-slate-50/70 dark:bg-white/4 text-slate-800 dark:text-slate-100';
                let badgeStyle =
                  'bg-white dark:bg-white/10 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-white/15';

                if (isStudy && !isMaskedNow && isCorrectOpt) {
                  stateStyle =
                    'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-950 dark:text-emerald-100';
                  badgeStyle = 'bg-emerald-500 text-white border-emerald-500';
                } else if (!isExam && !isStudy && isAnswered) {
                  if (isCorrectOpt && (!isCorrect || selected)) {
                    stateStyle =
                      'border-emerald-500 bg-emerald-50/80 dark:bg-emerald-500/15 text-emerald-950 dark:text-emerald-100';
                    badgeStyle = 'bg-emerald-500 text-white border-emerald-500';
                  } else if (selected && !isCorrectOpt) {
                    stateStyle =
                      'border-rose-500 bg-rose-50/80 dark:bg-rose-500/15 text-rose-950 dark:text-rose-100';
                    badgeStyle = 'bg-rose-500 text-white border-rose-500';
                  }
                } else if (selected) {
                  stateStyle =
                    'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-500/18 text-indigo-950 dark:text-indigo-100';
                  badgeStyle = 'bg-indigo-600 text-white border-indigo-600';
                }

                return (
                  <button
                    key={letter}
                    onClick={() => (isMulti ? handleToggleMulti(letter) : handleSelectSingle(letter))}
                    className={`w-full text-left flex items-start gap-3 p-3.5 rounded-2xl border-[1.5px] transition active:scale-[0.99] ${stateStyle}`}
                  >
                    <span
                      className={`shrink-0 w-6.5 h-6.5 rounded-full text-xs font-bold flex items-center justify-center mt-0.5 transition ${badgeStyle}`}
                    >
                      {letter}
                    </span>
                    <MarkdownView content={body} inline className="text-[14.5px] leading-relaxed flex-1" />
                  </button>
                );
              })}

              {/* Confirm button for multiple-choice in non-exam & non-study */}
              {currentQ.type === 'multiple' && !isExam && !isStudy && !isAnswered && (
                <button
                  onClick={handleConfirmMulti}
                  disabled={(draftMulti[currentQ.id]?.length ?? 0) === 0}
                  className="w-full py-3 rounded-2xl bg-indigo-600 disabled:opacity-40 text-white text-sm font-semibold shadow-sm active:scale-[0.98] transition mt-1"
                >
                  确认提交多选答案
                </button>
              )}
            </div>
          )}

          {/* ===== BOOLEAN OPTIONS ===== */}
          {currentQ.type === 'boolean' && (
            <div className="grid grid-cols-2 gap-3 pt-1">
              {[
                { val: true, label: '正确（√）' },
                { val: false, label: '错误（×）' },
              ].map((opt) => {
                const selected = userAns === opt.val;
                const isCorrectOpt = currentQ.answer === opt.val;

                let cls =
                  'border-slate-200/90 dark:border-white/10 bg-slate-50/70 dark:bg-white/4 text-slate-800 dark:text-slate-100';
                if (isStudy && !isMaskedNow && isCorrectOpt) {
                  cls = 'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                } else if (!isExam && !isStudy && isAnswered) {
                  if (isCorrectOpt && (!isCorrect || selected)) {
                    cls =
                      'border-emerald-500 bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-300';
                  } else if (selected && !isCorrectOpt) {
                    cls = 'border-rose-500 bg-rose-50 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300';
                  }
                } else if (selected) {
                  cls = 'border-indigo-500 bg-indigo-50 dark:bg-indigo-500/18 text-indigo-700 dark:text-indigo-300';
                }

                return (
                  <button
                    key={String(opt.val)}
                    onClick={() => handleSelectBoolean(opt.val)}
                    className={`py-4 rounded-2xl border-[1.5px] font-bold text-[15px] transition active:scale-[0.98] ${cls}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* ===== SHORT ANSWER / CODING INPUT ===== */}
          {!isObj && !isStudy && (
            <div className="space-y-3 pt-1">
              <textarea
                rows={currentQ.type === 'coding' ? 6 : 3}
                value={subjectiveInputs[currentQ.id] ?? ''}
                onChange={(e) =>
                  setSubjectiveInputs((prev) => ({ ...prev, [currentQ.id]: e.target.value }))
                }
                placeholder={
                  isExam
                    ? '可选：在此写下你的答题要点或代码思路（交卷后对照参考答案，不自动计分）'
                    : '可选：在脑中默想后直接点下方按钮，或输入关键词/代码自测…'
                }
                className="w-full rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-3.5 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-y font-sans"
              />
              {!isExam && !isSubjectiveRevealed && (
                <button
                  onClick={handleCompleteSubjective}
                  className="w-full py-3 rounded-2xl bg-indigo-600 text-white text-sm font-semibold shadow-sm active:scale-[0.98] transition"
                >
                  完成并揭露参考答案与解析
                </button>
              )}
            </div>
          )}

          {/* ===== PRACTICE CORRECT COMPACT BANNER (explanation collapsed unless expanded) ===== */}
          {!isExam && !isStudy && isObj && isAnswered && isCorrect && (
            <div className="flex items-center justify-between rounded-2xl bg-emerald-50 dark:bg-emerald-500/12 border border-emerald-200/70 dark:border-emerald-500/20 px-4 py-3">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4.5 h-4.5" />
                回答正确！
              </div>
              <button
                onClick={() =>
                  setShowCorrectExpMap((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                }
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 underline underline-offset-2"
              >
                {showCorrectExpMap[currentQ.id] ? '收起解析' : '查看解析'}
              </button>
            </div>
          )}
        </article>

        {/* ===== ANSWER & EXPLANATION CARD ===== */}
        {showAnswerPanel && (
          <section className="ios-card rounded-3xl p-5 space-y-4">
            {/* Header row */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {!isStudy && isObj && !isCorrect ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-rose-600 dark:text-rose-400">
                    <XCircle className="w-4.5 h-4.5" />
                    回答错误 · 正确答案：{formatAnswerLabel(currentQ)}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-600 dark:text-emerald-400">
                    <Sparkles className="w-4 h-4" />
                    {isObj ? `正确答案：${formatAnswerLabel(currentQ)}` : '参考答案与解析'}
                  </span>
                )}
              </div>
              {isStudy && maskAnswers && (
                <button
                  onClick={() =>
                    setUnmaskedIds((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                  }
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400"
                >
                  {isMaskedNow ? '点击显示答案' : '重新遮挡'}
                </button>
              )}
            </div>

            {isMaskedNow ? (
              <button
                onClick={() => setUnmaskedIds((prev) => ({ ...prev, [currentQ.id]: true }))}
                className="w-full py-8 rounded-2xl bg-slate-100/80 dark:bg-white/5 border border-dashed border-slate-300 dark:border-white/15 flex flex-col items-center justify-center gap-1.5 text-slate-500 dark:text-slate-400 active:scale-[0.99] transition"
              >
                <Eye className="w-5 h-5 text-indigo-500" />
                <span className="text-sm font-semibold">先在脑中回想答案，点击此处展开</span>
              </button>
            ) : (
              <>
                {/* Key points pills (for short_answer / coding) */}
                {currentQ.keyPoints && currentQ.keyPoints.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-indigo-600 dark:text-indigo-300">核心采分点 / 速记要点</div>
                    <ul className="space-y-1.5">
                      {currentQ.keyPoints.map((kp, i) => (
                        <li
                          key={i}
                          className="flex items-start gap-2 text-xs leading-relaxed rounded-xl bg-indigo-50/70 dark:bg-indigo-500/12 text-indigo-950 dark:text-indigo-100 px-3 py-2"
                        >
                          <Check className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
                          <span>{kp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Subjective full reference answer */}
                {!isObj && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                      {currentQ.type === 'coding' ? '参考代码' : '完整参考答案'}
                    </div>
                    <MarkdownView
                      content={String(currentQ.answer)}
                      className="text-sm leading-relaxed text-slate-800 dark:text-slate-100"
                    />
                  </div>
                )}

                {currentQ.scoringNote && (
                  <div className="rounded-2xl bg-amber-50/80 dark:bg-amber-500/12 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-300">
                    <strong>评分参考：</strong>
                    {currentQ.scoringNote}
                  </div>
                )}

                {/* Detailed explanation */}
                {currentQ.explanation && (
                  <div className="rounded-2xl bg-slate-50 dark:bg-white/5 p-3.5 space-y-1">
                    <div className="text-xs font-bold text-slate-500 dark:text-slate-400">详细解析</div>
                    <MarkdownView
                      content={currentQ.explanation}
                      className="text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-200"
                    />
                  </div>
                )}
              </>
            )}

            {/* SRS Memory Rating Bar */}
            <div className="pt-2 border-t border-slate-100 dark:border-white/8 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                <span>记忆自评（自动加入遗忘曲线复习计划）</span>
                <span className="text-[11px]">{formatNextReviewLabel(progress.srs)}</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'again' as SrsRating, label: '忘记', sub: '10分钟后', color: 'rose' },
                  { id: 'hard' as SrsRating, label: '模糊', sub: '1天后', color: 'amber' },
                  { id: 'good' as SrsRating, label: '认识', sub: '延后复习', color: 'emerald' },
                ].map((btn) => {
                  const chosen = srsRatedMap[currentQ.id] === btn.id;
                  const clsMap = {
                    rose: chosen
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-rose-50 text-rose-700 border-rose-200/70 dark:bg-rose-500/12 dark:text-rose-300 dark:border-rose-500/20',
                    amber: chosen
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-amber-50 text-amber-700 border-amber-200/70 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/20',
                    emerald: chosen
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200/70 dark:bg-emerald-500/12 dark:text-emerald-300 dark:border-emerald-500/20',
                  }[btn.color];

                  return (
                    <button
                      key={btn.id}
                      onClick={() => handleRateMemory(btn.id)}
                      className={`py-2 rounded-2xl border text-center transition active:scale-95 ${clsMap}`}
                    >
                      <div className="text-xs font-bold">{btn.label}</div>
                      <div className="text-[10px] opacity-80">{btn.sub}</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* ===== PERSONAL NOTE / MNEMONIC CARD ===== */}
        {!isExam && (progress.note || showNoteEditor) && (
          <section className="ios-card rounded-3xl p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600 dark:text-amber-400">
                <NotebookPen className="w-3.5 h-3.5" />
                我的口诀 / 笔记
              </div>
              {!showNoteEditor && (
                <button
                  onClick={() => setShowNoteEditor(true)}
                  className="text-xs font-semibold text-indigo-600 dark:text-indigo-400"
                >
                  编辑
                </button>
              )}
            </div>
            {showNoteEditor ? (
              <div className="space-y-2">
                <textarea
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="记一句顺口溜、易混点提示…"
                  className="w-full rounded-xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 p-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                />
                <div className="flex justify-end gap-2">
                  <button
                    onClick={() => {
                      setNoteDraft(progress.note);
                      setShowNoteEditor(false);
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-white/10"
                  >
                    取消
                  </button>
                  <button
                    onClick={() => {
                      onSaveNote(realBankId, currentQ.id, noteDraft.trim());
                      setShowNoteEditor(false);
                    }}
                    className="px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-indigo-600 text-white"
                  >
                    保存笔记
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {progress.note}
              </p>
            )}
          </section>
        )}
      </main>

      {/* Desktop Right Sticky Sidebar: Live Answer Sheet + Keyboard Hints */}
      <aside className="hidden lg:flex flex-col w-72 xl:w-80 shrink-0 sticky top-20 space-y-4">
        <div className="ios-card rounded-3xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-500 dark:text-slate-400">
              实时答题卡（{currentIdx + 1} / {questions.length}）
            </h4>
            <span className="text-[11px] text-slate-400">点击题号跳转</span>
          </div>
          <div className="grid grid-cols-6 gap-1.5 max-h-[46vh] overflow-y-auto pr-1">
            {questions.map((q, idx) => {
              const isCur = idx === currentIdx;
              const ans = answers[q.id];
              const hasAns = isObjectiveType(q.type)
                ? ans !== undefined && (!Array.isArray(ans) || ans.length > 0)
                : !!revealedMap[q.id] || !!subjectiveInputs[q.id]?.trim();

              let pillCls = 'bg-slate-100 text-slate-600 hover:bg-slate-200/80 dark:bg-white/8 dark:text-slate-300 dark:hover:bg-white/15';
              if (isExam) {
                if (flaggedMap[q.id]) {
                  pillCls = 'bg-amber-100 text-amber-700 dark:bg-amber-500/25 dark:text-amber-200';
                } else if (hasAns) {
                  pillCls = 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200';
                }
              } else if (!isStudy && isObjectiveType(q.type) && hasAns) {
                pillCls = checkObjectiveAnswer(q, ans)
                  ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300'
                  : 'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300';
              } else if (hasAns) {
                pillCls = 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200';
              }

              return (
                <button
                  key={q.id}
                  onClick={() => setCurrentIdx(idx)}
                  className={`h-8 rounded-lg text-xs font-bold tabular-nums transition ${pillCls} ${
                    isCur ? 'ring-2 ring-indigo-600 ring-offset-1 dark:ring-offset-[#181a20]' : ''
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
        </div>

        {/* Keyboard shortcuts legend */}
        <div className="ios-card rounded-3xl p-4 space-y-2 text-[11px] text-slate-500 dark:text-slate-400">
          <div className="font-bold text-slate-700 dark:text-slate-200">键盘快捷键</div>
          <div className="grid grid-cols-2 gap-y-1.5 gap-x-2">
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">A-D</kbd> / <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">1-4</kbd> 选选项</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">←</kbd> <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">→</kbd> 切题</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">Enter</kbd> 确认/下题</span>
            <span><kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/10 font-mono">{isExam ? 'F' : 'S'}</kbd> {isExam ? '标记本题' : '收藏本题'}</span>
          </div>
        </div>
      </aside>
      </div>

      {/* ===== BOTTOM FROSTED ACTION BAR (THUMB-FRIENDLY) ===== */}
      <footer className="fixed bottom-0 inset-x-0 z-30 ios-glass border-t border-slate-200/70 dark:border-white/10 pb-safe">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-2.5 flex items-center justify-between gap-1.5">
          <button
            onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
            disabled={currentIdx === 0}
            className="flex items-center gap-0.5 px-3 py-2.5 rounded-2xl bg-slate-100 dark:bg-white/10 disabled:opacity-35 text-sm font-semibold active:scale-95 transition"
          >
            <ChevronLeft className="w-4 h-4" />
            上一题
          </button>

          <div className="flex items-center gap-1">
            {isExam ? (
              <button
                onClick={() =>
                  setFlaggedMap((prev) => ({ ...prev, [currentQ.id]: !prev[currentQ.id] }))
                }
                className={`p-2.5 rounded-2xl transition active:scale-95 ${
                  flaggedMap[currentQ.id]
                    ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                }`}
                aria-label="标记不确定"
              >
                <Flag className="w-4.5 h-4.5" />
              </button>
            ) : (
              <>
                <button
                  onClick={() => onToggleBookmark(realBankId, currentQ.id)}
                  className={`p-2.5 rounded-2xl transition active:scale-95 ${
                    progress.bookmarked
                      ? 'bg-amber-100 text-amber-600 dark:bg-amber-500/20 dark:text-amber-300'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                  aria-label="收藏本题"
                >
                  <Bookmark className={`w-4.5 h-4.5 ${progress.bookmarked ? 'fill-current' : ''}`} />
                </button>
                <button
                  onClick={() => setShowNoteEditor((v) => !v)}
                  className={`p-2.5 rounded-2xl transition active:scale-95 ${
                    progress.note || showNoteEditor
                      ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-500/20 dark:text-indigo-300'
                      : 'bg-slate-100 dark:bg-white/10 text-slate-600 dark:text-slate-300'
                  }`}
                  aria-label="写笔记"
                >
                  <NotebookPen className="w-4.5 h-4.5" />
                </button>
                {progress.inWrongBook && (
                  <button
                    onClick={() => onToggleWrongBook(realBankId, currentQ.id)}
                    className="p-2.5 rounded-2xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300 active:scale-95 transition"
                    aria-label="移出错题本"
                    title="移出错题本"
                  >
                    <Trash2 className="w-4.5 h-4.5" />
                  </button>
                )}
              </>
            )}

            <button
              onClick={() => setShowSheet(true)}
              className="p-2.5 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 active:scale-95 transition"
              aria-label="答题卡"
            >
              <LayoutGrid className="w-4.5 h-4.5" />
            </button>
          </div>

          {currentIdx < questions.length - 1 ? (
            <button
              onClick={() => setCurrentIdx((i) => Math.min(questions.length - 1, i + 1))}
              className="flex items-center gap-0.5 px-3.5 py-2.5 rounded-2xl bg-indigo-600 text-white text-sm font-semibold shadow-sm active:scale-95 transition"
            >
              下一题
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : isExam ? (
            <button
              onClick={() => {
                if (window.confirm('已到最后一题，确认交卷吗？')) handleSubmitExam();
              }}
              className="flex items-center gap-1 px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-sm font-semibold shadow-sm active:scale-95 transition"
            >
              交卷
            </button>
          ) : (
            <button
              onClick={onExit}
              className="flex items-center gap-1 px-4 py-2.5 rounded-2xl bg-emerald-600 text-white text-sm font-semibold shadow-sm active:scale-95 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              完成
            </button>
          )}
        </div>
      </footer>

      {/* ===== ANSWER SHEET DRAWER ===== */}
      {showSheet && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
          onClick={() => setShowSheet(false)}
        >
          <div
            className="w-full max-w-lg max-h-[75vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#181a20] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10">
              <h4 className="text-base font-bold">答题卡（共 {questions.length} 题）</h4>
              <button
                onClick={() => setShowSheet(false)}
                className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-5 grid grid-cols-6 sm:grid-cols-8 gap-2.5 pb-safe">
              {questions.map((q, idx) => {
                const isCur = idx === currentIdx;
                const ans = answers[q.id];
                const hasAns = isObjectiveType(q.type)
                  ? ans !== undefined && (!Array.isArray(ans) || ans.length > 0)
                  : !!revealedMap[q.id] || !!subjectiveInputs[q.id]?.trim();

                let pillCls = 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300';
                if (isExam) {
                  if (flaggedMap[q.id]) {
                    pillCls = 'bg-amber-100 text-amber-700 dark:bg-amber-500/25 dark:text-amber-200';
                  } else if (hasAns) {
                    pillCls = 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200';
                  }
                } else if (!isStudy && isObjectiveType(q.type) && hasAns) {
                  pillCls = checkObjectiveAnswer(q, ans)
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/25 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-700 dark:bg-rose-500/25 dark:text-rose-300';
                } else if (hasAns) {
                  pillCls = 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/25 dark:text-indigo-200';
                }

                return (
                  <button
                    key={q.id}
                    onClick={() => {
                      setCurrentIdx(idx);
                      setShowSheet(false);
                    }}
                    className={`h-10 rounded-xl text-xs font-bold tabular-nums transition ${pillCls} ${
                      isCur ? 'ring-2 ring-indigo-600 ring-offset-2 dark:ring-offset-[#181a20]' : ''
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
