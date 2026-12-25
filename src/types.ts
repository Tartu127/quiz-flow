export type QuestionType = 'single' | 'multiple' | 'boolean' | 'short_answer' | 'coding';

export interface Question {
  id: string;
  number: number;
  type: QuestionType;
  module?: string;
  difficulty?: '易' | '中' | '难';
  question: string;
  options?: string[];
  answer: string | string[] | boolean;
  keyPoints?: string[];
  scoringNote?: string;
  explanation: string;
}

export interface ExamConfig {
  durationMinutes?: number;
  counts: Partial<Record<QuestionType, number>>;
  scores?: Partial<Record<'single' | 'multiple' | 'boolean', number>>;
}

export interface CheatSheetSection {
  heading: string;
  content: string; // Markdown + KaTeX supported
}

export interface CheatSheet {
  title: string;
  subtitle?: string;
  sections: CheatSheetSection[];
}

export interface QuestionBank {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  accentColor?: string;
  updatedAt: string;
  examConfig?: ExamConfig;
  cheatSheet?: CheatSheet;
  questions: Question[];
}

export interface BankIndexItem {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  accentColor?: string;
  file: string;
  updatedAt: string;
  total: number;
  typeCounts: Partial<Record<QuestionType, number>>;
  modules: string[];
}

export interface BankIndex {
  generatedAt: string;
  banks: BankIndexItem[];
}

export type SrsRating = 'again' | 'hard' | 'good';

export interface SrsRecord {
  intervalDays: number;
  ease: number;
  reps: number;
  nextReviewAt: number; // timestamp ms
  lastReviewedAt: number;
}

export interface QuestionProgress {
  attempts: number;
  correctCount: number;
  wrongCount: number;
  consecutiveCorrect: number;
  inWrongBook: boolean;
  bookmarked: boolean;
  note: string;
  lastAttemptAt?: number;
  srs?: SrsRecord;
}

export type ThemeMode = 'system' | 'light' | 'dark' | 'paper';
export type FontScale = 'normal' | 'large';

export interface UserSettings {
  theme: ThemeMode;
  fontSize: FontScale;
  autoRemoveWrongAfter: number; // consecutive correct count to auto-remove from wrong book (0 = disabled)
  autoNextOnCorrect: boolean;
  enableHaptics: boolean;
  enableSound: boolean;
  keepScreenAwake: boolean;
}

export interface ExamHistoryRecord {
  id: string;
  bankId: string;
  bankTitle: string;
  timestamp: number;
  earnedScore: number;
  maxScore: number;
  accuracy: number;
  elapsedSec: number;
  correct: number;
  wrong: number;
  unanswered: number;
  wrongQuestionIds: string[];
}

export interface SequentialCursor {
  [bankId: string]: number; // last visited index in sequential mode
}

export interface DailyActivity {
  [dateKey: string]: number; // YYYY-MM-DD -> count of questions practiced
}

export interface SpeedBankState {
  groupSize: number;
  shuffleOptions: boolean;
  masteryThreshold: 1 | 2;
  clearedGroups: number[];
  clearedSubjectiveIds?: string[];
}

export interface UserData {
  version: number;
  progress: Record<string, QuestionProgress>; // key: `${bankId}:${questionId}`
  settings: UserSettings;
  sequentialCursor: SequentialCursor;
  dailyActivity: DailyActivity;
  speedProgress: Record<string, SpeedBankState>;
  examHistory: ExamHistoryRecord[];
}

export type SessionMode = 'practice' | 'exam' | 'study' | 'review';
export type DrawStrategy = 'random' | 'unseen_first' | 'wrong_first' | 'sequential';

export interface SessionConfig {
  mode: SessionMode;
  bankId: string;
  bankTitle: string;
  questions: Question[];
  strategy?: DrawStrategy;
  examDurationMinutes?: number;
  examScores?: Partial<Record<'single' | 'multiple' | 'boolean', number>>;
  sourceLabel?: string; // e.g., "错题本" / "收藏夹" / "今日复习" / "全部模块"
  startIndex?: number;
}
