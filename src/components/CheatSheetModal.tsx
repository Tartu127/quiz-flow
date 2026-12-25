import { BookMarked, X } from 'lucide-react';
import type { CheatSheet } from '../types';
import { MarkdownView } from './MarkdownView';

interface CheatSheetModalProps {
  cheatSheet: CheatSheet;
  onClose: () => void;
}

export function CheatSheetModal({ cheatSheet, onClose }: CheatSheetModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[#f2f2f7] dark:bg-[#12141a] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="ios-glass px-5 py-4 border-b border-slate-200/70 dark:border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
              <BookMarked className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-bold truncate">{cheatSheet.title}</h3>
              {cheatSheet.subtitle && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {cheatSheet.subtitle}
                </p>
              )}
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-200/80 dark:bg-white/10 flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        <main className="overflow-y-auto p-4 space-y-3.5 pb-safe">
          {cheatSheet.sections.map((sec, idx) => (
            <section key={idx} className="ios-card rounded-3xl p-4.5 space-y-2.5">
              <h4 className="text-sm font-extrabold text-indigo-600 dark:text-indigo-400">
                {sec.heading}
              </h4>
              <MarkdownView
                content={sec.content}
                className="text-[13.5px] leading-relaxed text-slate-700 dark:text-slate-200"
              />
            </section>
          ))}
        </main>
      </div>
    </div>
  );
}
