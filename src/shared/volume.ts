// 音量の設定。このブラウザに覚えておく

export interface Volume {
  /** 音量の目盛り（0〜1）。1 で元の大きさ */
  level: number;
  muted: boolean;
}

export const DEFAULT_VOLUME: Volume = { level: 1, muted: false };

const STORAGE_KEY = 'bomb-relay-quiz:sound';

/** 覚えておいた音量を読む。こわれていれば、はじめの値 */
export function parseVolume(text: string | null): Volume {
  let v: { level?: unknown; muted?: unknown } | null = null;
  try {
    v = JSON.parse(text ?? 'null');
  } catch {
    // はじめの値を使う
  }
  const level = v?.level;
  return {
    level: typeof level === 'number' && level >= 0 && level <= 1 ? level : DEFAULT_VOLUME.level,
    muted: v?.muted === true,
  };
}

/** 実際にかける倍率。目盛りを、耳で聞いた大きさに合わせる */
export function gainOf(v: Volume): number {
  return v.muted ? 0 : v.level ** 2;
}

export function loadVolume(): Volume {
  try {
    return parseVolume(localStorage.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_VOLUME };
  }
}

export function storeVolume(v: Volume): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(v));
  } catch {
    // 保存できなくても、開いているあいだは効く
  }
}
