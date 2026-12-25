import { useEffect, useRef } from 'react';

interface SwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  enabled?: boolean;
}

/**
 * Horizontal swipe gesture hook that ignores touches starting inside scrollable
 * code blocks, KaTeX blocks, or textareas so users can scroll math/code freely.
 */
export function useSwipeNavigation({ onSwipeLeft, onSwipeRight, enabled = true }: SwipeOptions) {
  const startRef = useRef<{ x: number; y: number; ignored: boolean } | null>(null);

  const onTouchStart = (e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1) return;
    const target = e.target as HTMLElement | null;
    const ignored = !!target?.closest('pre, .katex-block-wrap, textarea, input, select');
    const t = e.touches[0];
    startRef.current = { x: t.clientX, y: t.clientY, ignored };
  };

  const onTouchEnd = (e: React.TouchEvent) => {
    if (!enabled || !startRef.current || startRef.current.ignored || e.changedTouches.length !== 1) {
      startRef.current = null;
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - startRef.current.x;
    const dy = t.clientY - startRef.current.y;
    startRef.current = null;

    // Require clear horizontal swipe (> 64px) and mostly horizontal angle
    if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.6) {
      if (dx < 0) onSwipeLeft?.();
      else onSwipeRight?.();
    }
  };

  return { onTouchStart, onTouchEnd };
}

/**
 * Screen Wake Lock hook to prevent phone from sleeping during rapid scan/study.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined') return;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (!nav.wakeLock) return;

    let sentinel: { release: () => Promise<void> } | null = null;
    let disposed = false;

    const acquire = async () => {
      try {
        const s = await nav.wakeLock!.request('screen');
        if (disposed) {
          await s.release();
        } else {
          sentinel = s;
        }
      } catch {
        // Ignore if battery saver / permission blocks wake lock
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible' && !disposed) {
        acquire();
      }
    };

    acquire();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', onVisibility);
      sentinel?.release().catch(() => {});
    };
  }, [active]);
}
