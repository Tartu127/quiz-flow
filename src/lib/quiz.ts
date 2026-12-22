import type { DrawStrategy, Question, QuestionType, UserData } from '../types';
import { makeProgressKey } from './storage';

export const TYPE_LABELS: Record<QuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  boolean: '判断题',
  short_answer: '简答题',
  coding: '编程题',
};

export const TYPE_ORDER: QuestionType[] = ['single', 'multiple', 'boolean', 'short_answer', 'coding'];

export function isObjectiveType(type: QuestionType): boolean {
  return type === 'single' || type === 'multiple' || type === 'boolean';
}

export function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function checkObjectiveAnswer(
  q: Question,
  userAnswer: string | string[] | boolean | undefined
): boolean {
  if (userAnswer === undefined) return false;
  if (q.type === 'single') {
    return userAnswer === q.answer;
  }
  if (q.type === 'boolean') {
    return userAnswer === q.answer;
  }
  if (q.type === 'multiple') {
    if (!Array.isArray(userAnswer) || !Array.isArray(q.answer)) return false;
    if (userAnswer.length !== q.answer.length) return false;
    const a = [...userAnswer].sort().join('');
    const b = [...q.answer].sort().join('');
    return a === b;
  }
  return false;
}

export function formatAnswerLabel(q: Question): string {
  if (q.type === 'single') return String(q.answer);
  if (q.type === 'multiple' && Array.isArray(q.answer)) return q.answer.join('、');
  if (q.type === 'boolean') return q.answer ? '正确（√）' : '错误（×）';
  return '见参考答案';
}

export function drawQuestions(
  questions: Question[],
  bankId: string,
  userData: UserData,
  strategy: DrawStrategy,
  limit: number
): Question[] {
  if (questions.length === 0) return [];
  const cap = limit <= 0 || limit >= questions.length ? questions.length : limit;

  if (strategy === 'sequential') {
    return questions.slice(0, cap);
  }

  if (strategy === 'random') {
    return shuffle(questions).slice(0, cap);
  }

  if (strategy === 'unseen_first') {
    const unseen: Question[] = [];
    const wrong: Question[] = [];
    const rest: Question[] = [];
    for (const q of questions) {
      const p = userData.progress[makeProgressKey(bankId, q.id)];
      if (!p || p.attempts === 0) unseen.push(q);
      else if (p.inWrongBook) wrong.push(q);
      else rest.push(q);
    }
    return [...shuffle(unseen), ...shuffle(wrong), ...shuffle(rest)].slice(0, cap);
  }

  // wrong_first
  const wrong: Question[] = [];
  const unseen: Question[] = [];
  const rest: Question[] = [];
  for (const q of questions) {
    const p = userData.progress[makeProgressKey(bankId, q.id)];
    if (p?.inWrongBook) wrong.push(q);
    else if (!p || p.attempts === 0) unseen.push(q);
    else rest.push(q);
  }
  wrong.sort((a, b) => {
    const pa = userData.progress[makeProgressKey(bankId, a.id)]?.wrongCount ?? 0;
    const pb = userData.progress[makeProgressKey(bankId, b.id)]?.wrongCount ?? 0;
    return pb - pa;
  });
  return [...wrong, ...shuffle(unseen), ...shuffle(rest)].slice(0, cap);
}

export function buildExamPaper(
  questions: Question[],
  counts: Partial<Record<QuestionType, number>>
): Question[] {
  const result: Question[] = [];
  for (const type of TYPE_ORDER) {
    const desired = counts[type] ?? 0;
    if (desired <= 0) continue;
    const pool = questions.filter((q) => q.type === type);
    result.push(...shuffle(pool).slice(0, desired));
  }
  return result;
}

export function parseOptionLetter(option: string, idx: number): { letter: string; body: string } {
  const match = option.match(/^([A-Z])[\.、\s]+([\s\S]*)$/);
  if (match) {
    return { letter: match[1], body: match[2] };
  }
  return { letter: String.fromCharCode(65 + idx), body: option };
}
