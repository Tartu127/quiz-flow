import { useMemo, useState } from 'react';
import { Clock, RotateCcw, TrendingUp, X } from 'lucide-react';
import type { ExamHistoryRecord } from '../types';

interface ExamHistoryModalProps {
  history: ExamHistoryRecord[];
  onRetryWrong: (record: ExamHistoryRecord) => void;
  onClose: () => void;
}

function formatDate(ts: number): string {
  const d = new Date(ts);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}分${s}秒` : `${s}秒`;
}

export function ExamHistoryModal({ history, onRetryWrong, onClose }: ExamHistoryModalProps) {
  const [filterBankId, setFilterBankId] = useState<string>('ALL');

  const uniqueBanks = useMemo(() => {
    const map = new Map<string, string>();
    for (const h of history) map.set(h.bankId, h.bankTitle);
    return Array.from(map.entries());
  }, [history]);

  const filtered = useMemo(
    () => (filterBankId === 'ALL' ? history : history.filter((h) => h.bankId === filterBankId)),
    [history, filterBankId]
  );

  // Chronological last 10 records for SVG trend line
  const chartData = useMemo(() => [...filtered].slice(0, 10).reverse(), [filtered]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#f2f2f7] dark:bg-[#12141a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ios-glass px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4.5 h-4.5 text-indigo-600 dark:text-indigo-400" />
            <h3 className="text-base font-bold">模拟考试记录与成绩曲线</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <main className="overflow-y-auto p-4 space-y-3.5 pb-safe">
          {history.length === 0 ? (
            <div className="ios-card rounded-3xl p-10 text-center text-sm text-slate-400">
              还没有模拟考试记录，去首页考一场试试吧！
            </div>
          ) : (
            <>
              {uniqueBanks.length > 1 && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    onClick={() => setFilterBankId('ALL')}
                    className={`px-3 py-1 rounded-xl text-xs font-semibold ${
                      filterBankId === 'ALL'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-white dark:bg-white/8 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    全部 ({history.length})
                  </button>
                  {uniqueBanks.map(([id, title]) => (
                    <button
                      key={id}
                      onClick={() => setFilterBankId(id)}
                      className={`px-3 py-1 rounded-xl text-xs font-semibold ${
                        filterBankId === id
                          ? 'bg-indigo-600 text-white'
                          : 'bg-white dark:bg-white/8 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {title.slice(0, 8)}…
                    </button>
                  ))}
                </div>
              )}

              {/* SVG Accuracy Trend Chart */}
              {chartData.length >= 2 && (
                <section className="ios-card rounded-3xl p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-semibold">近期正确率走势（%）</span>
                    <span>最近 {chartData.length} 次</span>
                  </div>
                  <svg viewBox="0 0 320 110" className="w-full h-28 overflow-visible">
                    {[0, 50, 100].map((v) => {
                      const y = 92 - (v / 100) * 76;
                      return (
                        <g key={v}>
                          <line
                            x1="28"
                            y1={y}
                            x2="308"
                            y2={y}
                            stroke="currentColor"
                            className="text-slate-200 dark:text-white/10"
                            strokeDasharray="3 3"
                          />
                          <text
                            x="22"
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-400 text-[9px]"
                          >
                            {v}
                          </text>
                        </g>
                      );
                    })}
                    {(() => {
                      const pts = chartData.map((d, i) => {
                        const x =
                          chartData.length === 1
                            ? 168
                            : 36 + (i / (chartData.length - 1)) * 264;
                        const y = 92 - (d.accuracy / 100) * 76;
                        return { x, y, acc: d.accuracy };
                      });
                      const poly = pts.map((p) => `${p.x},${p.y}`).join(' ');
                      return (
                        <>
                          <polyline
                            fill="none"
                            stroke="#4f46e5"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            points={poly}
                          />
                          {pts.map((p, idx) => (
                            <g key={idx}>
                              <circle cx={p.x} cy={p.y} r="4" fill="#4f46e5" />
                              <text
                                x={p.x}
                                y={p.y - 8}
                                textAnchor="middle"
                                className="fill-indigo-600 dark:fill-indigo-300 text-[9px] font-bold"
                              >
                                {p.acc}%
                              </text>
                            </g>
                          ))}
                        </>
                      );
                    })()}
                  </svg>
                </section>
              )}

              {/* History List */}
              <div className="space-y-2.5">
                {filtered.map((rec) => (
                  <article key={rec.id} className="ios-card rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-bold truncate">{rec.bankTitle}</h4>
                        <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-0.5">
                          <span>{formatDate(rec.timestamp)}</span>
                          <span className="inline-flex items-center gap-0.5">
                            <Clock className="w-3 h-3" />
                            {formatDuration(rec.elapsedSec)}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-extrabold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {rec.earnedScore}
                          <span className="text-xs font-medium text-slate-400">/{rec.maxScore}</span>
                        </div>
                        <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                          正确率 {rec.accuracy}%
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/8 text-xs">
                      <div className="flex gap-3 text-slate-500 dark:text-slate-400">
                        <span>对 {rec.correct}</span>
                        <span className="text-rose-500">错 {rec.wrong}</span>
                        {rec.unanswered > 0 && <span>未答 {rec.unanswered}</span>}
                      </div>
                      {rec.wrongQuestionIds.length > 0 && (
                        <button
                          onClick={() => onRetryWrong(rec)}
                          className="inline-flex items-center gap-1 font-semibold text-indigo-600 dark:text-indigo-400 active:scale-95"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          重刷错题 ({rec.wrongQuestionIds.length})
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
