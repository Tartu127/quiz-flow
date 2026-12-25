import { useRef, useState } from 'react';
import { Check, Copy, Download, RotateCcw, Upload, X } from 'lucide-react';
import type { UserData, UserSettings } from '../types';
import { validateImportedUserData } from '../lib/storage';

interface SettingsModalProps {
  userData: UserData;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onImportData: (next: UserData) => void;
  onResetData: () => void;
  onClose: () => void;
}

export function SettingsModal({
  userData,
  onUpdateSettings,
  onImportData,
  onResetData,
  onClose,
}: SettingsModalProps) {
  const [copied, setCopied] = useState(false);
  const [importMsg, setImportMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExportFile = () => {
    const blob = new Blob([JSON.stringify(userData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quizflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyBackup = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(userData));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setImportMsg('复制失败，请使用“导出备份文件”');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const parsed = validateImportedUserData(String(reader.result ?? ''));
      if (!parsed) {
        setImportMsg('备份文件格式不正确，导入失败。');
        return;
      }
      onImportData(parsed);
      setImportMsg('学习进度、错题本、收藏夹与笔记已成功恢复！');
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#181a20] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-white/10">
          <h3 className="text-base font-bold">设置与学习数据备份</h3>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/10 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 space-y-5 pb-safe">
          {/* Theme */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">外观主题</div>
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { v: 'system', l: '跟随系统' },
                  { v: 'light', l: '浅色' },
                  { v: 'paper', l: '护眼暖纸' },
                  { v: 'dark', l: '深色护眼' },
                ] as const
              ).map((t) => (
                <button
                  key={t.v}
                  onClick={() => onUpdateSettings({ theme: t.v })}
                  className={`py-2.5 rounded-2xl text-xs font-semibold transition ${
                    userData.settings.theme === t.v
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 dark:bg-white/8 dark:text-slate-300'
                  }`}
                >
                  {t.l}
                </button>
              ))}
            </div>
          </div>

          {/* Font Size */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">字体大小</div>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { v: 'normal', l: '标准字号' },
                  { v: 'large', l: '偏大（看公式更舒适）' },
                ] as const
              ).map((f) => (
                <button
                  key={f.v}
                  onClick={() => onUpdateSettings({ fontSize: f.v })}
                  className={`py-2.5 rounded-2xl text-xs font-semibold transition ${
                    userData.settings.fontSize === f.v
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 dark:bg-white/8 dark:text-slate-300'
                  }`}
                >
                  {f.l}
                </button>
              ))}
            </div>
          </div>

          {/* Wrong book auto-remove */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              错题本自动消错（连续做对几次后自动移出）
            </div>
            <div className="grid grid-cols-4 gap-2">
              {[1, 2, 3, 0].map((n) => (
                <button
                  key={n}
                  onClick={() => onUpdateSettings({ autoRemoveWrongAfter: n })}
                  className={`py-2 rounded-xl text-xs font-semibold transition ${
                    userData.settings.autoRemoveWrongAfter === n
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-700 dark:bg-white/8 dark:text-slate-300'
                  }`}
                >
                  {n === 0 ? '不自动移出' : `连对 ${n} 次`}
                </button>
              ))}
            </div>
          </div>

          {/* Auto next on correct */}
          <div className="space-y-2">
            {(
              [
                {
                  key: 'autoNextOnCorrect',
                  title: '做题答对自动跳下一题',
                  sub: '客观题选对后 0.5 秒自动切题（支持左右滑动切题）',
                },
                {
                  key: 'enableHaptics',
                  title: '答题轻震动反馈',
                  sub: '答对轻震一下、答错双震提示（部分手机浏览器支持）',
                },
                {
                  key: 'enableSound',
                  title: '答题柔和提示音',
                  sub: '选对/选错播放轻柔反馈音效，极速刷题更有节奏感',
                },
                {
                  key: 'keepScreenAwake',
                  title: '扫题 / 背题保持屏幕常亮',
                  sub: '极速扫题、大题速背与背题模式下防止手机自动息屏',
                },
              ] as const
            ).map((item) => {
              const on = userData.settings[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-2xl bg-slate-50 dark:bg-white/5 px-4 py-3"
                >
                  <div className="pr-3">
                    <div className="text-sm font-medium">{item.title}</div>
                    <div className="text-[11px] text-slate-400">{item.sub}</div>
                  </div>
                  <button
                    onClick={() => onUpdateSettings({ [item.key]: !on })}
                    className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
                      on ? 'bg-indigo-600' : 'bg-slate-300 dark:bg-white/20'
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow transition-transform ${
                        on ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Backup & Restore */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-white/10">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              本地进度备份（换手机 / 清理浏览器缓存前建议导出）
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={handleExportFile}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300 text-xs font-semibold active:scale-95 transition"
              >
                <Download className="w-4 h-4" />
                导出备份文件
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-200 text-xs font-semibold active:scale-95 transition"
              >
                <Upload className="w-4 h-4" />
                导入备份文件
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={handleFileChange}
              />
            </div>

            <button
              onClick={handleCopyBackup}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl bg-slate-50 dark:bg-white/5 text-slate-600 dark:text-slate-300 text-xs font-semibold active:scale-95 transition"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
              {copied ? '已复制 JSON 备份文本' : '复制备份数据到剪贴板'}
            </button>

            {importMsg && (
              <p className="text-xs text-center text-indigo-600 dark:text-indigo-400 font-medium">
                {importMsg}
              </p>
            )}
          </div>

          {/* Danger zone */}
          <div className="pt-2 border-t border-slate-100 dark:border-white/10">
            <button
              onClick={() => {
                if (window.confirm('确定清空所有本地刷题记录、错题本、收藏夹和笔记吗？此操作不可撤销。')) {
                  onResetData();
                  onClose();
                }
              }}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-2xl text-rose-600 dark:text-rose-400 bg-rose-50/70 dark:bg-rose-500/10 text-xs font-semibold active:scale-95 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              清空本地学习记录
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
