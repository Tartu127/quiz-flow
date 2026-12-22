import { useMemo, useState } from 'react';
import { X, Play, Minus, Plus, Clock } from 'lucide-react';
import type {
  DrawStrategy,
  QuestionBank,
  QuestionType,
  SessionConfig,
  SessionMode,
  UserData,
} from '../types';
import { buildExamPaper, drawQuestions, TYPE_LABELS, TYPE_ORDER } from '../lib/quiz';

interface LaunchModalProps {
  bank: QuestionBank;
  mode: SessionMode;
  userData: UserData;
  onClose: () => void;
  onStart: (config: SessionConfig) => void;
}

const STRATEGY_OPTIONS: { value: DrawStrategy; label: string; desc: string }[] = [
  { value: 'random', label: '纯随机', desc: '全量打乱随机抽题' },
  { value: 'unseen_first', label: '优先未做', desc: '先抽没刷过的题' },
  { value: 'wrong_first', label: '高频错题', desc: '优先攻克易错题' },
  { value: 'sequential', label: '顺序通刷', desc: '按题号续刷不漏题' },
];

export function LaunchModal({ bank, mode, userData, onClose, onStart }: LaunchModalProps) {
  const modules = useMemo(() => {
    const set = new Set<string>();
    bank.questions.forEach((q) => q.module && set.add(q.module));
    return Array.from(set);
  }, [bank]);

  const availableTypes = useMemo(() => {
    const map: Partial<Record<QuestionType, number>> = {};
    for (const q of bank.questions) {
      map[q.type] = (map[q.type] ?? 0) + 1;
    }
    return map;
  }, [bank]);

  // Practice / Study state
  const [selectedModule, setSelectedModule] = useState<string>('ALL');
  const [selectedType, setSelectedType] = useState<QuestionType | 'ALL'>('ALL');
  const [strategy, setStrategy] = useState<DrawStrategy>(mode === 'study' ? 'sequential' : 'random');
  const [count, setCount] = useState<number>(20);

  // Exam state
  const [examCounts, setExamCounts] = useState<Partial<Record<QuestionType, number>>>(() => {
    if (bank.examConfig?.counts) {
      return { ...bank.examConfig.counts };
    }
    const defaults: Partial<Record<QuestionType, number>> = {};
    for (const t of TYPE_ORDER) {
      const avail = availableTypes[t] ?? 0;
      if (avail > 0) defaults[t] = Math.min(avail, t === 'short_answer' || t === 'coding' ? 2 : 15);
    }
    return defaults;
  });
  const [enableTimer, setEnableTimer] = useState<boolean>(true);
  const [durationMinutes, setDurationMinutes] = useState<number>(
    bank.examConfig?.durationMinutes ?? 60
  );

  const filteredPool = useMemo(() => {
    return bank.questions.filter((q) => {
      if (selectedModule !== 'ALL' && q.module !== selectedModule) return false;
      if (selectedType !== 'ALL' && q.type !== selectedType) return false;
      return true;
    });
  }, [bank, selectedModule, selectedType]);

  const examTotal = useMemo(
    () => Object.values(examCounts).reduce((sum, n) => sum + (n ?? 0), 0),
    [examCounts]
  );

  const handleStart = () => {
    if (mode === 'exam') {
      const questions = buildExamPaper(bank.questions, examCounts);
      if (questions.length === 0) return;
      onStart({
        mode: 'exam',
        bankId: bank.id,
        bankTitle: bank.title,
        questions,
        examDurationMinutes: enableTimer ? durationMinutes : undefined,
        examScores: bank.examConfig?.scores,
        sourceLabel: '模拟考试',
      });
      return;
    }

    const limit = strategy === 'sequential' ? filteredPool.length : count;
    const questions = drawQuestions(filteredPool, bank.id, userData, strategy, limit);
    if (questions.length === 0) return;

    const savedCursor =
      strategy === 'sequential' && selectedModule === 'ALL' && selectedType === 'ALL'
        ? Math.min(userData.sequentialCursor[bank.id] ?? 0, Math.max(0, questions.length - 1))
        : 0;

    onStart({
      mode,
      bankId: bank.id,
      bankTitle: bank.title,
      questions,
      strategy,
      sourceLabel:
        selectedModule !== 'ALL'
          ? selectedModule
          : selectedType !== 'ALL'
            ? TYPE_LABELS[selectedType]
            : mode === 'study'
              ? '背题模式'
              : '做题模式',
      startIndex: savedCursor,
    });
  };

  const titleMap: Record<SessionMode, string> = {
    practice: '开始做题',
    study: '开始背题',
    exam: '模拟考试配置',
    review: '今日复习',
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs">
      <div className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#181a20] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{titleMap[mode]}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 line-clamp-1">{bank.title}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-100 dark:bg-white/10 text-slate-500 dark:text-slate-300"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto px-5 py-4 space-y-5">
          {mode === 'exam' ? (
            <>
              <div className="rounded-2xl bg-indigo-50/80 dark:bg-indigo-500/12 px-3.5 py-2.5 text-xs text-indigo-700 dark:text-indigo-300 leading-relaxed">
                客观题交卷后自动统计得分；简答题与编程题不计入自动得分，交卷后在报告中集中展示参考答案与解析。
              </div>

              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  各题型随机抽题数量（共 {examTotal} 题）
                </div>
                {TYPE_ORDER.map((t) => {
                  const max = availableTypes[t] ?? 0;
                  if (max === 0) return null;
                  const val = examCounts[t] ?? 0;
                  return (
                    <div
                      key={t}
                      className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-white/5 px-3.5 py-2.5"
                    >
                      <div>
                        <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
                          {TYPE_LABELS[t]}
                        </span>
                        <span className="text-xs text-slate-400 ml-2">题库共 {max} 题</span>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button
                          onClick={() =>
                            setExamCounts((prev) => ({ ...prev, [t]: Math.max(0, (prev[t] ?? 0) - 1) }))
                          }
                          className="w-7 h-7 rounded-full bg-white dark:bg-white/10 shadow-xs flex items-center justify-center active:scale-90"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-sm font-bold tabular-nums">{val}</span>
                        <button
                          onClick={() =>
                            setExamCounts((prev) => ({
                              ...prev,
                              [t]: Math.min(max, (prev[t] ?? 0) + 1),
                            }))
                          }
                          className="w-7 h-7 rounded-full bg-white dark:bg-white/10 shadow-xs flex items-center justify-center active:scale-90"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Timer toggle */}
              <div className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-white/5 px-3.5 py-3">
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-500" />
                  <span className="text-sm font-medium">开启考试倒计时</span>
                </div>
                <div className="flex items-center gap-2">
                  {enableTimer && (
                    <select
                      value={durationMinutes}
                      onChange={(e) => setDurationMinutes(Number(e.target.value))}
                      className="text-xs font-semibold bg-white dark:bg-white/10 rounded-xl px-2.5 py-1.5 border border-slate-200 dark:border-white/10"
                    >
                      {[30, 45, 60, 90, 120].map((m) => (
                        <option key={m} value={m}>
                          {m} 分钟
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    onClick={() => setEnableTimer((v) => !v)}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 ${
                      enableTimer ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        enableTimer ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Strategy */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">抽题策略</div>
                <div className="grid grid-cols-2 gap-2">
                  {STRATEGY_OPTIONS.map((opt) => {
                    const active = strategy === opt.value;
                    return (
                      <button
                        key={opt.value}
                        onClick={() => setStrategy(opt.value)}
                        className={`text-left rounded-2xl p-3 border transition ${
                          active
                            ? 'border-indigo-500 bg-indigo-50/80 dark:bg-indigo-500/15'
                            : 'border-slate-200/80 dark:border-white/10 bg-slate-50/60 dark:bg-white/4'
                        }`}
                      >
                        <div
                          className={`text-sm font-semibold ${
                            active ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-800 dark:text-slate-100'
                          }`}
                        >
                          {opt.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Count selector (hidden in sequential) */}
              {strategy !== 'sequential' && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    本次题量（当前范围共 {filteredPool.length} 题）
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {[10, 20, 50, 0].map((n) => {
                      const active = count === n;
                      return (
                        <button
                          key={n}
                          onClick={() => setCount(n)}
                          className={`py-2 rounded-xl text-sm font-semibold transition ${
                            active
                              ? 'bg-indigo-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 dark:bg-white/8 dark:text-slate-300'
                          }`}
                        >
                          {n === 0 ? '全部' : `${n} 题`}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Type filter */}
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">题型筛选</div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setSelectedType('ALL')}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                      selectedType === 'ALL'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                    }`}
                  >
                    全部题型
                  </button>
                  {TYPE_ORDER.map((t) => {
                    if (!availableTypes[t]) return null;
                    const active = selectedType === t;
                    return (
                      <button
                        key={t}
                        onClick={() => setSelectedType(t)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                        }`}
                      >
                        {TYPE_LABELS[t]} ({availableTypes[t]})
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Module filter */}
              {modules.length > 1 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">知识模块</div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => setSelectedModule('ALL')}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                        selectedModule === 'ALL'
                          ? 'bg-indigo-600 text-white'
                          : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                      }`}
                    >
                      全部模块
                    </button>
                    {modules.map((m) => (
                      <button
                        key={m}
                        onClick={() => setSelectedModule(m)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                          selectedModule === m
                            ? 'bg-indigo-600 text-white'
                            : 'bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-3.5 border-t border-slate-100 dark:border-white/10 pb-safe">
          <button
            onClick={handleStart}
            disabled={mode === 'exam' ? examTotal === 0 : filteredPool.length === 0}
            className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold text-[15px] flex items-center justify-center gap-2 shadow-md shadow-indigo-600/20 active:scale-[0.98] transition"
          >
            <Play className="w-4 h-4 fill-current" />
            {mode === 'exam'
              ? `开始模拟考试（${examTotal} 题）`
              : `立即开始（${
                  strategy === 'sequential' || count === 0
                    ? filteredPool.length
                    : Math.min(count, filteredPool.length)
                } 题）`}
          </button>
        </div>
      </div>
    </div>
  );
}
