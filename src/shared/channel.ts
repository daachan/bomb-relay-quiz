// 問題画面と爆弾画面の同期（BroadcastChannel）
// 状態は問題画面が持ち、爆弾画面は受け取って表示するだけ

export type Phase = 'title' | 'select' | 'countdown' | 'playing' | 'clear' | 'gameover';

/** 爆弾画面に送る状態 */
export interface Snapshot {
  phase: Phase;
  setTitle: string;
  /** 問題数 */
  total: number;
  /** 正解した数 */
  solved: number;
  /** 爆弾を持っているプレイヤー（0〜4） */
  holder: number;
  timeLimitMs: number;
  remainingMs: number;
  paused: boolean;
  /** カウントダウンの数字（3, 2, 1） */
  countdown: number;
  /** remainingMs を測った時刻（Date.now）。爆弾画面はここから残り時間をなめらかに計算する */
  sentAt: number;
}

export type Message =
  | { type: 'state'; state: Snapshot }
  /** 正解して爆弾が移った */
  | { type: 'pass'; from: number; to: number }
  /** 不正解 */
  | { type: 'wrong' }
  /** 爆弾画面が開いた（今の状態を送ってほしい） */
  | { type: 'hello' };

const CHANNEL_NAME = 'bomb-relay-quiz';

export function openChannel(onMessage: (msg: Message) => void): (msg: Message) => void {
  const channel = new BroadcastChannel(CHANNEL_NAME);
  channel.onmessage = (e: MessageEvent<Message>) => onMessage(e.data);
  return (msg) => channel.postMessage(msg);
}
