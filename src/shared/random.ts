// ランダム出題：同じタブの問題セットをまとめて、その中から 10 問を選ぶ

import type { FillQuestion, QuizSet, QuizTab } from './types';

/** ランダム出題で出す問題数 */
export const RANDOM_COUNT = 10;

/** ランダム出題の記録に使う、セットの名前 */
export const RANDOM_ID = 'spi-random';

/** ランダム出題で選ばれる問題すべて（エラーのあるセットは除く。1 回の中で形式を混ぜないよう「対応」だけ） */
export function randomPool(sets: readonly QuizSet[], tab: QuizTab): FillQuestion[] {
  return sets
    .filter((s) => s.tab === tab && s.format === '対応' && s.errors.length === 0)
    .flatMap((s) => s.questions.map((q) => ({ ...q, source: `${s.title} の ${q.no}` })));
}

/** 重なりなく 10 問を選んで、1 つのセットにする（足りなければ null） */
export function makeRandomSet(pool: readonly FillQuestion[], random: () => number = Math.random): QuizSet | null {
  if (pool.length < RANDOM_COUNT) return null;
  const rest = [...pool];
  const questions = Array.from({ length: RANDOM_COUNT }, (_, i) => {
    const [q] = rest.splice(Math.floor(random() * rest.length), 1);
    return { ...q, no: i + 1 };
  });
  return {
    id: RANDOM_ID,
    title: '頻出語句 ランダム',
    tab: 'SPI',
    prompt: '〇〇 に入る語句を答えよ',
    format: '対応',
    questions,
    wordGame: null,
    errors: [],
  };
}
