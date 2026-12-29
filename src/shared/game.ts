// ゲームの進行（画面に依存しない部分）

import { matches, normalize } from './judge';
import { MS_PER_QUESTION, PLAYER_COUNT, questionCount, type QuizSet } from './types';

/**
 * 爆弾を回す順番：1 → 2 → 3 → 4 → 5 → 5 → 4 → 3 → 2 → 1（プレイヤー番号 0〜4 で持つ）
 * 5 の人は 2 回続けて答える。10 問のときはこの 1 周でちょうど終わる
 */
export const PASS_ORDER: readonly number[] = [
  ...Array.from({ length: PLAYER_COUNT }, (_, i) => i),
  ...Array.from({ length: PLAYER_COUNT }, (_, i) => PLAYER_COUNT - 1 - i),
];

/** k 問正解したあとに爆弾を持っている人（k = 0 なら最初の人） */
export function holderAt(k: number): number {
  return PASS_ORDER[((k % PASS_ORDER.length) + PASS_ORDER.length) % PASS_ORDER.length];
}

export type AnswerResult = 'correct' | 'wrong' | 'duplicate' | 'ignored';

/** 言葉あつめで答えた言葉 */
export interface WordAnswer {
  /** words の何番目か */
  wordIndex: number;
  /** 入力した表記（枠にはこのまま出す） */
  text: string;
}

export type GameStatus = 'playing' | 'clear' | 'gameover';

export class Game {
  readonly set: QuizSet;
  readonly total: number;
  readonly timeLimitMs: number;
  remainingMs: number;
  paused = false;
  status: GameStatus = 'playing';
  /** 正解済みの問題番号（形式 1・2） */
  readonly solved = new Set<number>();
  /** 問題番号 → 正解したプレイヤー（0〜4）（形式 1・2） */
  readonly solvedBy = new Map<number, number>();
  /** 問題番号 → 正解になった入力（別解で答えたときはその表記。カードにはこれを出す） */
  readonly solvedText = new Map<number, string>();
  /** 答えた言葉（形式 3） */
  readonly wordAnswers: WordAnswer[] = [];
  /** 問題番号 → 間違えた入力（形式 1・2） */
  readonly mistakes = new Map<number, string[]>();
  /** 管理者コマンドで正解扱いにした問題番号（形式 1・2） */
  readonly skipped = new Set<number>();
  /** 間違えた入力（形式 3） */
  readonly wordMistakes: string[] = [];

  constructor(set: QuizSet) {
    this.set = set;
    this.total = questionCount(set);
    this.timeLimitMs = this.total * MS_PER_QUESTION;
    this.remainingMs = this.timeLimitMs;
  }

  /** 正解した数 */
  get solvedCount(): number {
    return this.set.format === '言葉あつめ' ? this.wordAnswers.length : this.solved.size;
  }

  /** 爆弾を持っているプレイヤー（0〜4） */
  get holder(): number {
    // クリアしたら、最後に正解した人のところで止める（次の人へは移さない）
    if (this.status === 'clear') return holderAt(this.solvedCount - 1);
    return holderAt(this.solvedCount);
  }

  get active(): boolean {
    return this.status === 'playing' && !this.paused;
  }

  /** 時間を進める。時間切れになったら GAME OVER にする */
  tick(dtMs: number): void {
    if (!this.active) return;
    this.remainingMs = Math.max(0, this.remainingMs - dtMs);
    if (this.remainingMs === 0) this.status = 'gameover';
  }

  /** 形式 1・2：問題番号 no に答える */
  answerFill(no: number, input: string): AnswerResult {
    if (!this.active || this.solved.has(no)) return 'ignored';
    const q = this.set.questions.find((x) => x.no === no);
    if (!q) return 'ignored';
    if (!matches(input, q.accepted)) {
      // 空のまま Enter を押しただけのものは、間違いとして残さない
      if (normalize(input) !== '') this.mistakes.set(no, [...(this.mistakes.get(no) ?? []), normalize(input)]);
      return 'wrong';
    }
    this.solvedText.set(no, normalize(input));
    this.markSolved(no);
    return 'correct';
  }

  /** 形式 3：言葉を答える */
  answerWord(input: string): AnswerResult {
    if (!this.active || !this.set.wordGame) return 'ignored';
    const value = normalize(input);
    if (value === '') return 'ignored';
    const index = this.set.wordGame.words.findIndex((w) => matches(value, w.forms));
    if (index < 0) {
      this.wordMistakes.push(value);
      return 'wrong';
    }
    if (this.wordAnswers.some((a) => a.wordIndex === index)) return 'duplicate';
    this.wordAnswers.push({ wordIndex: index, text: value });
    this.checkClear();
    return 'correct';
  }

  /**
   * 管理者コマンド：今の人を正解扱いにする
   * 形式 1・2 は no の問題（なければ番号がいちばん小さい未正解の問題）を正解済みにする
   * 形式 3 はまだ答えていない言葉を 1 つ埋める
   */
  forceCorrect(no?: number): void {
    if (!this.active) return;
    if (this.set.format === '言葉あつめ') {
      const words = this.set.wordGame?.words ?? [];
      const index = words.findIndex((_, i) => !this.wordAnswers.some((a) => a.wordIndex === i));
      if (index >= 0) {
        this.wordAnswers.push({ wordIndex: index, text: words[index].forms[0] });
        this.checkClear();
      }
      return;
    }
    const target =
      no !== undefined && !this.solved.has(no)
        ? no
        : this.set.questions.find((q) => !this.solved.has(q.no))?.no;
    if (target !== undefined) {
      this.skipped.add(target);
      this.markSolved(target);
    }
  }

  private markSolved(no: number): void {
    this.solvedBy.set(no, this.holder);
    this.solved.add(no);
    this.checkClear();
  }

  private checkClear(): void {
    if (this.solvedCount >= this.total) this.status = 'clear';
  }
}
