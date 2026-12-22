import type { QuestionProgress, SrsRating, SrsRecord } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;
const TEN_MIN_MS = 10 * 60 * 1000;

export function calculateNextSrs(current: SrsRecord | undefined, rating: SrsRating, now = Date.now()): SrsRecord {
  const prevEase = current?.ease ?? 2.5;
  const prevReps = current?.reps ?? 0;
  const prevInterval = current?.intervalDays ?? 0;

  if (rating === 'again') {
    return {
      intervalDays: 0,
      ease: Math.max(1.3, +(prevEase - 0.2).toFixed(2)),
      reps: 0,
      nextReviewAt: now + TEN_MIN_MS,
      lastReviewedAt: now,
    };
  }

  if (rating === 'hard') {
    const intervalDays = prevReps === 0 ? 1 : Math.max(1, Math.round(prevInterval * 1.2));
    return {
      intervalDays: Math.min(30, intervalDays),
      ease: Math.max(1.3, +(prevEase - 0.1).toFixed(2)),
      reps: Math.max(1, prevReps),
      nextReviewAt: now + intervalDays * DAY_MS,
      lastReviewedAt: now,
    };
  }

  // rating === 'good'
  let intervalDays: number;
  if (prevReps === 0) {
    intervalDays = 1;
  } else if (prevReps === 1) {
    intervalDays = 3;
  } else {
    intervalDays = Math.min(60, Math.max(4, Math.round(prevInterval * prevEase)));
  }

  return {
    intervalDays,
    ease: Math.min(2.8, +(prevEase + 0.05).toFixed(2)),
    reps: prevReps + 1,
    nextReviewAt: now + intervalDays * DAY_MS,
    lastReviewedAt: now,
  };
}

export function isDueForReview(progress: QuestionProgress | undefined, now = Date.now()): boolean {
  if (!progress?.srs) return false;
  return progress.srs.nextReviewAt <= now;
}

export function formatNextReviewLabel(srs: SrsRecord | undefined, now = Date.now()): string {
  if (!srs) return '未排期';
  const diff = srs.nextReviewAt - now;
  if (diff <= 0) return '现在待复习';
  const mins = Math.round(diff / 60000);
  if (mins < 60) return `${mins} 分钟后`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} 小时后`;
  const days = Math.round(diff / DAY_MS);
  return `${days} 天后`;
}
