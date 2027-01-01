import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  BookOpen,
  Flame,
  PenLine,
  Search,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import type { Question, QuestionBank, UserData } from '../types';
import { formatAnswerLabel, isObjectiveType, TYPE_LABELS } from '../lib/quiz';
import { makeProgressKey } from '../lib/storage';
import { MarkdownView } from './MarkdownView';

interface CollectionViewProps {
  kind: 'wrong' | 'bookmark';
  initialBankId?: string;
  loadedBanks: Record<string, QuestionBank>;
  userData: UserData;
  onExit: () => void;
  onRemoveItem: (bankId: string, questionId: string) => void;
  onStartPractice: (questions: Question[], bankId: string, label: string, mode: 'practice' | 'study') => void;
  onStartSpeedDrill: (questions: Question[], bankId: string, label: string) => void;
}

interface Entry {
  bankId: string;
  bankTitle: string;
  question: Question;
  wrongCount: number;
  note: string;
}

export function CollectionView({
  kind,
  initialBankId,
  loadedBanks,
  userData,
  onExit,
  onRemoveItem,
  onStartPractice,
  onStartSpeedDrill,
}: CollectionViewProps) {
  const [selectedBankId, setSelectedBankId] = useState<string>(initialBankId ?? 'ALL');
  const [search, setSearch] = useState('');
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const allEntries: Entry[] = useMemo(() => {
    const list: Entry[] = [];
    for (const bank of Object.values(loadedBanks)) {
      for (const q of bank.questions) {
        const p = userData.progress[makeProgressKey(bank.id, q.id)];
        if (kind === 'wrong' && p?.inWrongBook) {
          list.push({
            bankId: bank.id,
            bankTitle: bank.title,
            question: q,
            wrongCount: Math.max(1, p.wrongCount),
            note: p.note || '',
          });
        } else if (kind === 'bookmark' && p?.bookmarked) {
          list.push({
            bankId: bank.id,
            bankTitle: bank.title,
            question: q,
            wrongCount: p.wrongCount,
            note: p.note || '',
          });
        }
      }
    }
    // Sort wrong book by wrongCount desc (stubborn questions on top)
    if (kind === 'wrong') {
      list.sort((a, b) => b.wrongCount - a.wrongCount || a.question.number - b.question.number);
    }
    return list;
  }, [loadedBanks, userData, kind]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allEntries.filter((e) => {
      if (selectedBankId !== 'ALL' && e.bankId !== selectedBankId) return false;
      if (!q) return true;
      return (
        e.question.question.toLowerCase().includes(q) ||
        e.question.explanation.toLowerCase().includes(q) ||
        (e.question.module ?? '').toLowerCase().includes(q) ||
        e.note.toLowerCase().includes(q)
      );
    });
  }, [allEntries, selectedBankId, search]);

  const objectiveFiltered = useMemo(
    () => filtered.filter((e) => isObjectiveType(e.question.type)),
    [filtered]
  );

  const stubbornTop20 = useMemo(() => {
    return [...filtered]
      .filter((e) => isObjectiveType(e.question.type))
      .sort((a, b) => b.wrongCount - a.wrongCount)
      .slice(0, 20);
  }, [filtered]);

  const bankList = useMemo(() => Object.values(loadedBanks), [loadedBanks]);
  const targetBankId = selectedBankId === 'ALL' ? 'mixed' : selectedBankId;
  const title = kind === 'wrong' ? '错题本管理' : '收藏夹管理';

  return (
    <div className="min-h-screen pb-28">
      <header className="sticky top-0 z-30 ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <button
            onClick={onExit}
            className="flex items-center gap-1 text-sm font-semibold text-slate-700 dark:text-slate-200"
          >
            <ArrowLeft className="w-4.5 h-4.5" />
            返回
          </button>
          <span className="text-sm font-bold">
            {title}（{filtered.length}）
          </span>
          <span className="w-10" />
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 space-y-3.5">
        {/* Search & Bank Filter */}
        <section className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-2xl bg-white dark:bg-[#181a20] border border-slate-200/70 dark:border-white/10 px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`搜索${kind === 'wrong' ? '错题' : '收藏'}内容、模块或笔记…`}
              className="w-full bg-transparent text-sm focus:outline-none"
            />
            {search && (
              <button onClick={() => setSearch('')} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button
              onClick={() => setSelectedBankId('ALL')}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                selectedBankId === 'ALL'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-white dark:bg-white/8 text-slate-600 dark:text-slate-300'
              }`}
            >
              全部题库 ({allEntries.length})
            </button>
            {bankList.map((b) => {
              const cnt = allEntries.filter((e) => e.bankId === b.id).length;
              if (cnt === 0) return null;
              return (
                <button
                  key={b.id}
                  onClick={() => setSelectedBankId(b.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                    selectedBankId === b.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-white dark:bg-white/8 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {b.title.slice(0, 8)}… ({cnt})
                </button>
              );
            })}
          </div>
        </section>

        {/* Stubborn Top 20 Quick Banner (Wrong Book only) */}
        {kind === 'wrong' && stubbornTop20.length > 0 && (
          <section className="rounded-3xl bg-gradient-to-r from-rose-500 to-orange-500 text-white p-4 flex items-center justify-between gap-3 shadow-md shadow-rose-500/20">
            <div>
              <div className="inline-flex items-center gap-1 text-xs font-bold">
                <Flame className="w-3.5 h-3.5 text-amber-200" />
                顽固错题专杀
              </div>
              <p className="text-xs text-white/90 mt-0.5">
                按错误次数排序，挑出最顽固的 {stubbornTop20.length} 道客观题进行消消乐轰炸
              </p>
            </div>
            <button
              onClick={() =>
                onStartSpeedDrill(
                  stubbornTop20.map((e) => e.question),
                  targetBankId,
                  `专杀顽固 Top ${stubbornTop20.length}`
                )
              }
              className="shrink-0 px-3.5 py-2 rounded-2xl bg-white text-rose-600 text-xs font-extrabold shadow-xs active:scale-95 transition"
            >
              立即专杀
            </button>
          </section>
        )}

        {/* Question List */}
        {filtered.length === 0 ? (
          <div className="ios-card rounded-3xl p-10 text-center text-sm text-slate-400">
            {kind === 'wrong' ? '错题本空空如也，继续保持！' : '还没有收藏任何题目'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {filtered.map((entry) => {
              const key = `${entry.bankId}:${entry.question.id}`;
              const expanded = expandedKey === key;

              return (
                <article key={key} className="ios-card rounded-2xl p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 shrink-0">
                        {TYPE_LABELS[entry.question.type]}
                      </span>
                      {kind === 'wrong' && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300 shrink-0">
                          错 {entry.wrongCount} 次
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400 truncate">
                        {entry.question.module || entry.bankTitle}
                      </span>
                    </div>
                    <button
                      onClick={() => onRemoveItem(entry.bankId, entry.question.id)}
                      className="p-1.5 rounded-xl text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 transition"
                      title={kind === 'wrong' ? '移出错题本' : '取消收藏'}
                    >
                      {kind === 'wrong' ? (
                        <Trash2 className="w-4 h-4" />
                      ) : (
                        <Bookmark className="w-4 h-4 fill-amber-400 text-amber-400" />
                      )}
                    </button>
                  </div>

                  <button
                    onClick={() => setExpandedKey(expanded ? null : key)}
                    className="w-full text-left"
                  >
                    <MarkdownView
                      content={entry.question.question}
                      className={`text-sm font-medium leading-relaxed ${expanded ? '' : 'line-clamp-3'}`}
                    />
                  </button>

                  {entry.note && (
                    <div className="text-xs text-amber-700 dark:text-amber-300 bg-amber-50/80 dark:bg-amber-500/10 rounded-xl px-2.5 py-1.5">
                      口诀/笔记：{entry.note}
                    </div>
                  )}

                  {expanded ? (
                    <div className="pt-2 border-t border-slate-100 dark:border-white/8 space-y-2">
                      {entry.question.options && (
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {entry.question.options.map((opt, idx) => (
                            <div key={idx}>
                              <MarkdownView content={opt} inline />
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-500/12 p-2.5 text-xs">
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          {isObjectiveType(entry.question.type)
                            ? `正确答案：${formatAnswerLabel(entry.question)}`
                            : '参考答案：'}
                        </strong>
                        {!isObjectiveType(entry.question.type) && (
                          <MarkdownView content={String(entry.question.answer)} className="mt-1" />
                        )}
                      </div>
                      {entry.question.explanation && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <strong>解析：</strong>
                          <MarkdownView content={entry.question.explanation} inline />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                        答案：{formatAnswerLabel(entry.question)}
                      </span>
                      <button
                        onClick={() => setExpandedKey(key)}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold"
                      >
                        展开详情
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Bottom Launch Bar */}
      {filtered.length > 0 && (
        <footer className="fixed bottom-0 inset-x-0 z-30 ios-glass border-t border-slate-200/70 dark:border-white/10 pb-safe">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-2.5 grid grid-cols-3 gap-2.5">
            <button
              onClick={() =>
                onStartPractice(
                  filtered.map((e) => e.question),
                  targetBankId,
                  kind === 'wrong' ? '错题本专练' : '收藏夹专练',
                  'practice'
                )
              }
              className="py-3 rounded-2xl bg-indigo-600 text-white text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition"
            >
              <PenLine className="w-3.5 h-3.5" />
              做题 ({filtered.length})
            </button>
            <button
              disabled={objectiveFiltered.length === 0}
              onClick={() =>
                onStartSpeedDrill(
                  objectiveFiltered.map((e) => e.question),
                  targetBankId,
                  kind === 'wrong' ? '极速清错' : '收藏极速测'
                )
              }
              className="py-3 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 disabled:opacity-40 text-white text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              极速清 ({objectiveFiltered.length})
            </button>
            <button
              onClick={() =>
                onStartPractice(
                  filtered.map((e) => e.question),
                  targetBankId,
                  kind === 'wrong' ? '错题背诵' : '收藏背诵',
                  'study'
                )
              }
              className="py-3 rounded-2xl bg-slate-100 dark:bg-white/10 text-slate-800 dark:text-slate-100 text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition"
            >
              <BookOpen className="w-3.5 h-3.5" />
              背题 ({filtered.length})
            </button>
          </div>
        </footer>
      )}
    </div>
  );
}
