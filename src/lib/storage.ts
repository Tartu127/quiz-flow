import type {
  ExamHistoryRecord,
  QuestionProgress,
  SpeedBankState,
  SrsRating,
  UserData,
  UserSettings,
} from '../types';
import { calculateNextSrs } from './srs';

const STORAGE_KEY = 'quizflow_user_data_v1';

export const DEFAULT_SETTINGS: UserSettings = {
  theme: 'system',
  fontSize: 'normal',
  autoRemoveWrongAfter: 2,
  autoNextOnCorrect: false,
  enableHaptics: true,
  enableSound: false,
  keepScreenAwake: true,
};

export const DEFAULT_SPEED_STATE: SpeedBankState = {
  groupSize: 15,
  shuffleOptions: true,
  masteryThreshold: 1,
  clearedGroups: [],
  clearedSubjectiveIds: [],
};

export function getSpeedBankState(data: UserData, bankId: string): SpeedBankState {
  return {
    ...DEFAULT_SPEED_STATE,
    ...(data.speedProgress?.[bankId] ?? {}),
  };
}

export function createEmptyUserData(): UserData {
  return {
    version: 1,
    progress: {},
    settings: { ...DEFAULT_SETTINGS },
    sequentialCursor: {},
    dailyActivity: {},
    speedProgress: {},
    examHistory: [],
  };
}

export function appendExamHistory(data: UserData, record: ExamHistoryRecord): UserData {
  return {
    ...data,
    examHistory: [record, ...(data.examHistory ?? [])].slice(0, 50),
  };
}

export function getTodayKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeProgressKey(bankId: string, questionId: string): string {
  return `${bankId}:${questionId}`;
}

export function getOrInitProgress(data: UserData, bankId: string, questionId: string): QuestionProgress {
  const key = makeProgressKey(bankId, questionId);
  return (
    data.progress[key] ?? {
      attempts: 0,
      correctCount: 0,
      wrongCount: 0,
      consecutiveCorrect: 0,
      inWrongBook: false,
      bookmarked: false,
      note: '',
    }
  );
}

export function loadUserData(): UserData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createEmptyUserData();
    const parsed = JSON.parse(raw) as Partial<UserData>;
    return {
      version: 1,
      progress: parsed.progress ?? {},
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      sequentialCursor: parsed.sequentialCursor ?? {},
      dailyActivity: parsed.dailyActivity ?? {},
      speedProgress: parsed.speedProgress ?? {},
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
    };
  } catch {
    return createEmptyUserData();
  }
}

export function saveUserData(data: UserData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota errors gracefully
  }
}

export function applyObjectiveAnswer(
  data: UserData,
  bankId: string,
  questionId: string,
  isCorrect: boolean
): UserData {
  const key = makeProgressKey(bankId, questionId);
  const prev = getOrInitProgress(data, bankId, questionId);
  const now = Date.now();
  const today = getTodayKey();

  const consecutiveCorrect = isCorrect ? prev.consecutiveCorrect + 1 : 0;
  let inWrongBook = prev.inWrongBook;
  if (!isCorrect) {
    inWrongBook = true;
  } else if (
    inWrongBook &&
    data.settings.autoRemoveWrongAfter > 0 &&
    consecutiveCorrect >= data.settings.autoRemoveWrongAfter
  ) {
    inWrongBook = false;
  }

  // Update SRS automatically: wrong => 'again'; right => 'good' if already in SRS or first time
  const nextSrs = !isCorrect
    ? calculateNextSrs(prev.srs, 'again', now)
    : calculateNextSrs(prev.srs, 'good', now);

  const updated: QuestionProgress = {
    ...prev,
    attempts: prev.attempts + 1,
    correctCount: prev.correctCount + (isCorrect ? 1 : 0),
    wrongCount: prev.wrongCount + (isCorrect ? 0 : 1),
    consecutiveCorrect,
    inWrongBook,
    lastAttemptAt: now,
    srs: nextSrs,
  };

  return {
    ...data,
    progress: { ...data.progress, [key]: updated },
    dailyActivity: {
      ...data.dailyActivity,
      [today]: (data.dailyActivity[today] ?? 0) + 1,
    },
  };
}

export function applySubjectiveCompleted(
  data: UserData,
  bankId: string,
  questionId: string
): UserData {
  const key = makeProgressKey(bankId, questionId);
  const prev = getOrInitProgress(data, bankId, questionId);
  const now = Date.now();
  const today = getTodayKey();

  const updated: QuestionProgress = {
    ...prev,
    attempts: prev.attempts + 1,
    lastAttemptAt: now,
    srs: prev.srs ?? calculateNextSrs(undefined, 'hard', now),
  };

  return {
    ...data,
    progress: { ...data.progress, [key]: updated },
    dailyActivity: {
      ...data.dailyActivity,
      [today]: (data.dailyActivity[today] ?? 0) + 1,
    },
  };
}

export function applySrsRating(
  data: UserData,
  bankId: string,
  questionId: string,
  rating: SrsRating
): UserData {
  const key = makeProgressKey(bankId, questionId);
  const prev = getOrInitProgress(data, bankId, questionId);
  const now = Date.now();
  const today = getTodayKey();

  const updated: QuestionProgress = {
    ...prev,
    attempts: Math.max(1, prev.attempts + 1),
    inWrongBook: rating === 'again' ? true : prev.inWrongBook,
    lastAttemptAt: now,
    srs: calculateNextSrs(prev.srs, rating, now),
  };

  return {
    ...data,
    progress: { ...data.progress, [key]: updated },
    dailyActivity: {
      ...data.dailyActivity,
      [today]: (data.dailyActivity[today] ?? 0) + 1,
    },
  };
}

export function validateImportedUserData(raw: string): UserData | null {
  try {
    const parsed = JSON.parse(raw) as Partial<UserData>;
    if (!parsed || typeof parsed !== 'object' || typeof parsed.progress !== 'object') {
      return null;
    }
    return {
      version: 1,
      progress: parsed.progress ?? {},
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      sequentialCursor: parsed.sequentialCursor ?? {},
      dailyActivity: parsed.dailyActivity ?? {},
      speedProgress: parsed.speedProgress ?? {},
      examHistory: Array.isArray(parsed.examHistory) ? parsed.examHistory : [],
    };
  } catch {
    return null;
  }
}
