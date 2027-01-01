import { useMemo, useState } from 'react';
import { Bookmark, Search, X } from 'lucide-react';
import type { Question, QuestionBank, UserData } from '../types';
import { formatAnswerLabel, isObjectiveType, TYPE_LABELS } from '../lib/quiz';
import { getOrInitProgress } from '../lib/storage';
import { MarkdownView } from './MarkdownView';

interface SearchModalProps {
  loadedBanks: Record<string, QuestionBank>;
  userData: UserData;
  onClose: () => void;
  onToggleBookmark: (bankId: string, questionId: string) => void;
}

export function SearchModal({
  loadedBanks,
  userData,
  onClose,
  onToggleBookmark,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const matches: { bankId: string; bankTitle: string; question: Question }[] = [];

    for (const bank of Object.values(loadedBanks)) {
      for (const item of bank.questions) {
        const prog = getOrInitProgress(userData, bank.id, item.id);
        const haystack = [
          item.question,
          ...(item.options ?? []),
          typeof item.answer === 'string' ? item.answer : '',
          item.explanation,
          item.module ?? '',
          prog.note,
        ]
          .join('\n')
          .toLowerCase();

        if (haystack.includes(q)) {
          matches.push({ bankId: bank.id, bankTitle: bank.title, question: item });
          if (matches.length >= 60) return matches;
        }
      }
    }
    return matches;
  }, [query, loadedBanks, userData]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#f2f2f7] dark:bg-[#0b0c10]">
      <header className="ios-glass border-b border-slate-200/70 dark:border-white/10 pt-safe">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2.5">
          <div className="flex-1 flex items-center gap-2 rounded-2xl bg-slate-200/70 dark:bg-white/10 px-3.5 py-2.5">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              autoFocus
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索题干、命令、代码、解析或个人笔记…"
              className="w-full bg-transparent text-sm focus:outline-none text-slate-900 dark:text-white placeholder:text-slate-400"
            />
            {query && (
              <button onClick={() => setQuery('')} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            onClick={onClose}
            className="text-sm font-semibold text-indigo-600 dark:text-indigo-400 px-1"
          >
            取消
          </button>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto max-w-4xl w-full mx-auto px-4 sm:px-6 py-4 space-y-3 pb-safe">
        {!query.trim() ? (
          <div className="text-center py-16 text-sm text-slate-400">
            输入关键词，例如：<code className="px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-white/10">NameNode</code>、
            <code className="px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-white/10">XPath</code>、
            <code className="px-1.5 py-0.5 rounded bg-slate-200/60 dark:bg-white/10">safemode</code>
          </div>
        ) : results.length === 0 ? (
          <div className="text-center py-16 text-sm text-slate-400">没有找到包含 “{query}” 的题目</div>
        ) : (
          <>
            <div className="text-xs text-slate-400 px-1">
              找到 {results.length} 条结果{results.length === 60 ? '（仅显示前 60 条）' : ''}
            </div>
            {results.map(({ bankId, bankTitle, question }) => {
              const key = `${bankId}:${question.id}`;
              const expanded = expandedId === key;
              const prog = getOrInitProgress(userData, bankId, question.id);

              return (
                <article key={key} className="ios-card rounded-3xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300 shrink-0">
                        {TYPE_LABELS[question.type]}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate">{bankTitle}</span>
                    </div>
                    <button
                      onClick={() => onToggleBookmark(bankId, question.id)}
                      className={`p-1.5 rounded-xl ${
                        prog.bookmarked ? 'text-amber-500' : 'text-slate-400'
                      }`}
                    >
                      <Bookmark className={`w-4 h-4 ${prog.bookmarked ? 'fill-current' : ''}`} />
                    </button>
                  </div>

                  <button
                    onClick={() => setExpandedId(expanded ? null : key)}
                    className="w-full text-left"
                  >
                    <MarkdownView
                      content={question.question}
                      className={`text-sm font-medium leading-relaxed ${expanded ? '' : 'line-clamp-3'}`}
                    />
                  </button>

                  {expanded ? (
                    <div className="pt-2 border-t border-slate-100 dark:border-white/8 space-y-2.5">
                      {question.options && (
                        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
                          {question.options.map((opt, idx) => (
                            <div key={idx}>
                              <MarkdownView content={opt} inline />
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="rounded-2xl bg-emerald-50/70 dark:bg-emerald-500/10 p-3 text-xs space-y-1">
                        <div className="font-bold text-emerald-700 dark:text-emerald-300">
                          {isObjectiveType(question.type)
                            ? `正确答案：${formatAnswerLabel(question)}`
                            : '参考答案'}
                        </div>
                        {!isObjectiveType(question.type) && (
                          <MarkdownView content={String(question.answer)} className="text-xs" />
                        )}
                      </div>
                      {question.explanation && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          <strong>解析：</strong>
                          <MarkdownView content={question.explanation} inline />
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                        答案：{formatAnswerLabel(question)}
                      </span>
                      <button
                        onClick={() => setExpandedId(key)}
                        className="text-indigo-600 dark:text-indigo-400 font-semibold"
                      >
                        展开详情
                      </button>
                    </div>
                  )}
                </article>
              );
            })}
          </>
        )}
      </main>
    </div>
  );
}
