import {
  BookMarked,
  BookOpen,
  Bookmark,
  Brain,
  ClipboardCheck,
  Flame,
  Moon,
  PenLine,
  Search,
  Settings,
  Sun,
  TrendingUp,
  XCircle,
  Zap,
} from 'lucide-react';
import type { BankIndexItem, QuestionBank, SessionMode, UserData } from '../types';
import { getTodayKey, makeProgressKey } from '../lib/storage';
import { isDueForReview } from '../lib/srs';
import { TYPE_LABELS, TYPE_ORDER } from '../lib/quiz';

interface HomeViewProps {
  bankIndex: BankIndexItem[];
  loadedBanks: Record<string, QuestionBank>;
  userData: UserData;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  onOpenExamHistory: () => void;
  onOpenCheatSheet: (bankId: string) => void;
  onLaunchBank: (bankId: string, mode: SessionMode) => void;
  onOpenSpeedMode: (bankId: string) => void;
  onStartSpecial: (kind: 'wrong' | 'bookmark' | 'review', bankId?: string) => void;
}

export function HomeView({
  bankIndex,
  loadedBanks,
  userData,
  isDark,
  onToggleTheme,
  onOpenSearch,
  onOpenSettings,
  onOpenExamHistory,
  onOpenCheatSheet,
  onLaunchBank,
  onOpenSpeedMode,
  onStartSpecial,
}: HomeViewProps) {
  const todayCount = userData.dailyActivity[getTodayKey()] ?? 0;
  const now = Date.now();

  // Compute global stats across all loaded banks
  let totalQuestions = 0;
  let totalSeen = 0;
  let totalWrong = 0;
  let totalBookmarks = 0;
  let totalDue = 0;

  const bankStats: Record<
    string,
    { seen: number; correct: number; attempts: number; wrong: number; bookmarks: number; due: number }
  > = {};

  for (const item of bankIndex) {
    const bank = loadedBanks[item.id];
    totalQuestions += item.total;
    const stats = { seen: 0, correct: 0, attempts: 0, wrong: 0, bookmarks: 0, due: 0 };

    if (bank) {
      for (const q of bank.questions) {
        const p = userData.progress[makeProgressKey(item.id, q.id)];
        if (p) {
          if (p.attempts > 0) stats.seen++;
          stats.correct += p.correctCount;
          stats.attempts += p.correctCount + p.wrongCount;
          if (p.inWrongBook) stats.wrong++;
          if (p.bookmarked) stats.bookmarks++;
          if (isDueForReview(p, now)) stats.due++;
        }
      }
    }

    totalSeen += stats.seen;
    totalWrong += stats.wrong;
    totalBookmarks += stats.bookmarks;
    totalDue += stats.due;
    bankStats[item.id] = stats;
  }

  return (
    <div className="min-h-screen pb-12">
      {/* Top frosted navigation bar */}
      <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-indigo-700 flex items-center justify-center text-white shadow-sm">
              <Brain className="w-4.5 h-4.5" />
            </div>
            <div>
              <h1 className="text-[17px] font-bold tracking-tight leading-none">QuizFlow</h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">刷题 · 背题 · 记忆引擎</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              onClick={onOpenSearch}
              aria-label="搜索题库"
              className="h-9 px-2.5 sm:px-3.5 rounded-full flex items-center justify-center gap-2 bg-slate-100 hover:bg-slate-200/80 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-slate-200 active:scale-95 transition"
            >
              <Search className="w-4 h-4" />
              <span className="hidden sm:inline text-xs font-medium text-slate-500 dark:text-slate-300">
                搜索题库
              </span>
              <kbd className="hidden md:inline-block text-[10px] font-mono px-1.5 py-0.5 rounded bg-white dark:bg-white/10 text-slate-400 border border-slate-200/80 dark:border-white/10">
                Ctrl K
              </kbd>
            </button>
            <button
              onClick={onOpenExamHistory}
              aria-label="模考记录"
              className="relative w-9 h-9 rounded-full flex items-center justify-center bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 active:scale-95 transition"
            >
              <TrendingUp className="w-4.5 h-4.5" />
              {userData.examHistory.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-600 text-white text-[10px] font-bold flex items-center justify-center">
                  {userData.examHistory.length}
                </span>
              )}
            </button>
            <button
              onClick={onToggleTheme}
              aria-label="切换深浅色"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 active:scale-95 transition"
            >
              {isDark ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
            </button>
            <button
              onClick={onOpenSettings}
              aria-label="设置与备份"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-slate-100 dark:bg-white/10 text-slate-700 dark:text-slate-200 active:scale-95 transition"
            >
              <Settings className="w-4.5 h-4.5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-5 sm:space-y-6">
        {/* Hero Today & SRS Review Card */}
        <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-600 to-violet-600 text-white p-5 sm:p-6 shadow-lg shadow-indigo-500/20 lg:flex lg:items-center lg:justify-between lg:gap-6">
          <div className="flex items-start justify-between gap-3 lg:flex-1">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/15 px-2.5 py-1 rounded-full">
                <Flame className="w-3.5 h-3.5 text-amber-300" />
                今日已刷 {todayCount} 题
              </div>
              <h2 className="text-xl sm:text-2xl font-bold mt-2.5 tracking-tight">
                {totalDue > 0 ? `今日有 ${totalDue} 题待复习` : '今日复习已清空'}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100/90 mt-1">
                已覆盖 {totalSeen} / {totalQuestions} 题 · 基于遗忘曲线自动排期
              </p>
            </div>

            {totalDue > 0 && (
              <button
                onClick={() => onStartSpecial('review')}
                className="shrink-0 bg-white hover:bg-indigo-50 text-indigo-700 font-semibold text-sm px-4 py-2.5 rounded-2xl shadow-sm active:scale-95 transition"
              >
                开始复习
              </button>
            )}
          </div>

          {/* Quick 3-stat pills */}
          <div className="grid grid-cols-3 gap-2.5 mt-4 lg:mt-0 lg:w-88 shrink-0">
            <button
              onClick={() => onStartSpecial('wrong')}
              disabled={totalWrong === 0}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 disabled:opacity-60 px-3.5 py-2.5 transition active:scale-[0.98]"
            >
              <div className="flex items-center gap-1.5 text-xs text-indigo-100">
                <XCircle className="w-3.5 h-3.5 text-rose-300" />
                错题本
              </div>
              <div className="text-lg font-bold mt-0.5">{totalWrong}</div>
            </button>

            <button
              onClick={() => onStartSpecial('bookmark')}
              disabled={totalBookmarks === 0}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 disabled:opacity-60 px-3.5 py-2.5 transition active:scale-[0.98]"
            >
              <div className="flex items-center gap-1.5 text-xs text-indigo-100">
                <Bookmark className="w-3.5 h-3.5 text-amber-300" />
                收藏夹
              </div>
              <div className="text-lg font-bold mt-0.5">{totalBookmarks}</div>
            </button>

            <button
              onClick={() => onStartSpecial('review')}
              disabled={totalDue === 0}
              className="text-left rounded-2xl bg-white/12 hover:bg-white/18 disabled:opacity-60 px-3.5 py-2.5 transition active:scale-[0.98]"
            >
              <div className="flex items-center gap-1.5 text-xs text-indigo-100">
                <Brain className="w-3.5 h-3.5 text-emerald-300" />
                待复习
              </div>
              <div className="text-lg font-bold mt-0.5">{totalDue}</div>
            </button>
          </div>
        </section>

        {/* Question Banks List */}
        <section className="space-y-3.5">
          <div className="flex items-center justify-between px-1">
            <h3 className="text-sm font-semibold text-slate-500 dark:text-slate-400">
              我的题库（{bankIndex.length}）
            </h3>
            <span className="text-xs text-slate-400 dark:text-slate-500">点击下方模式开刷</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {bankIndex.map((item) => {
            const st = bankStats[item.id] ?? {
              seen: 0,
              correct: 0,
              attempts: 0,
              wrong: 0,
              bookmarks: 0,
              due: 0,
            };
            const coveragePct = item.total > 0 ? Math.round((st.seen / item.total) * 100) : 0;
            const accuracyPct = st.attempts > 0 ? Math.round((st.correct / st.attempts) * 100) : null;

            return (
              <article key={item.id} className="ios-card rounded-3xl p-4.5 space-y-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-[16px] font-bold text-slate-900 dark:text-white leading-snug">
                      {item.title}
                    </h4>
                    {item.subtitle && (
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.subtitle}</p>
                    )}
                  </div>
                  <span className="shrink-0 text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                    {item.total} 题
                  </span>
                </div>

                {/* Type pills */}
                <div className="flex flex-wrap gap-1.5">
                  {TYPE_ORDER.map((t) => {
                    const c = item.typeCounts[t];
                    if (!c) return null;
                    return (
                      <span
                        key={t}
                        className="text-[11px] font-medium px-2 py-0.5 rounded-lg bg-slate-100 text-slate-600 dark:bg-white/8 dark:text-slate-300"
                      >
                        {TYPE_LABELS[t]} {c}
                      </span>
                    );
                  })}
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      已刷 {st.seen}/{item.total}（{coveragePct}%）
                    </span>
                    <span>
                      {accuracyPct !== null ? `客观题正确率 ${accuracyPct}%` : '尚未作答'}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500"
                      style={{ width: `${coveragePct}%` }}
                    />
                  </div>
                </div>

                {/* Primary 4 Mode Buttons */}
                <div className="grid grid-cols-4 gap-2 pt-0.5">
                  <button
                    onClick={() => onLaunchBank(item.id, 'practice')}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-2xl bg-indigo-600 text-white text-[13px] font-semibold shadow-sm shadow-indigo-600/20 active:scale-[0.97] transition"
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    做题
                  </button>
                  <button
                    onClick={() => onOpenSpeedMode(item.id)}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-[13px] font-semibold shadow-sm shadow-orange-500/20 active:scale-[0.97] transition"
                  >
                    <Zap className="w-3.5 h-3.5 fill-current" />
                    极速
                  </button>
                  <button
                    onClick={() => onLaunchBank(item.id, 'study')}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 text-[13px] font-semibold active:scale-[0.97] transition"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    背题
                  </button>
                  <button
                    onClick={() => onLaunchBank(item.id, 'exam')}
                    className="flex items-center justify-center gap-1 py-2.5 rounded-2xl bg-slate-100 text-slate-800 dark:bg-white/10 dark:text-slate-100 text-[13px] font-semibold active:scale-[0.97] transition"
                  >
                    <ClipboardCheck className="w-3.5 h-3.5" />
                    考试
                  </button>
                </div>

                {/* Per-bank quick shortcuts (CheatSheet + Wrong + Bookmarks + Due) */}
                {(loadedBanks[item.id]?.cheatSheet || st.wrong > 0 || st.bookmarks > 0 || st.due > 0) && (
                  <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-100 dark:border-white/8">
                    {loadedBanks[item.id]?.cheatSheet && (
                      <button
                        onClick={() => onOpenCheatSheet(item.id)}
                        className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-xl bg-teal-50 text-teal-700 dark:bg-teal-500/15 dark:text-teal-300 active:scale-95 transition"
                      >
                        <BookMarked className="w-3.5 h-3.5" />
                        高频速查表
                      </button>
                    )}
                    {st.wrong > 0 && (
                      <button
                        onClick={() => onStartSpecial('wrong', item.id)}
                        className="text-xs font-medium px-2.5 py-1 rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300 active:scale-95 transition"
                      >
                        错题 {st.wrong}
                      </button>
                    )}
                    {st.bookmarks > 0 && (
                      <button
                        onClick={() => onStartSpecial('bookmark', item.id)}
                        className="text-xs font-medium px-2.5 py-1 rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300 active:scale-95 transition"
                      >
                        收藏 {st.bookmarks}
                      </button>
                    )}
                    {st.due > 0 && (
                      <button
                        onClick={() => onStartSpecial('review', item.id)}
                        className="text-xs font-medium px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300 active:scale-95 transition"
                      >
                        待复习 {st.due}
                      </button>
                    )}
                  </div>
                )}
              </article>
            );
          })}
          </div>
        </section>
      </main>
    </div>
  );
}
