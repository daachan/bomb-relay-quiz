// 間違えた問題の記録の読み書き（画面側）
// - 開発サーバーがあるとき：サーバーに送り、records/【セット名】.txt に書いてもらう
// - サーバーがないとき（GitHub Pages、途中でサーバーを止めたとき）：ブラウザの中（localStorage）に残す
//   同じ URL でサーバーにつながったら .txt に移す（ブラウザの中の記録は URL ごとに別なので、公開ページの記録は移らない）

import { addPlay, formatRecords, parseRecords, samePlay, type PlayRecord } from '../shared/record';

const API = `${import.meta.env.BASE_URL}api/records`;
const STORE_KEY = 'bomb-relay-quiz:records';

/** セットの名前 → 記録のテキスト */
type Store = Record<string, string>;

let plays = new Map<string, PlayRecord[]>();

export type SavedTo = 'file' | 'browser' | 'none';

function readStore(): Store {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Store;
  } catch {
    return {};
  }
}

function writeStore(store: Store): boolean {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(store));
    return true;
  } catch {
    return false;
  }
}

/** サーバーに 1 回ぶんを送る。書けたら、そのセットの記録（新しい 5 回ぶん）を返す */
async function post(id: string, title: string, play: PlayRecord): Promise<PlayRecord[] | null> {
  try {
    const res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, title, play }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return parseRecords(((await res.json()) as { text: string }).text);
  } catch {
    return null;
  }
}

/** ブラウザの中の記録に 1 回ぶんを足す */
function addToStore(id: string, title: string, play: PlayRecord): boolean {
  const store = readStore();
  store[id] = formatRecords(title, addPlay(parseRecords(store[id] ?? ''), play));
  return writeStore(store);
}

/** ブラウザの中の記録から、.txt に書けた 1 回ぶんだけを消す（そのあいだに足された別の回は残す） */
function removeFromStore(id: string, title: string, play: PlayRecord): void {
  const store = readStore();
  if (store[id] === undefined) return;
  const rest = parseRecords(store[id]).filter((p) => !samePlay(p, play));
  if (rest.length === 0) delete store[id];
  else store[id] = formatRecords(title, rest);
  writeStore(store);
}

/** ブラウザの中の記録を、サーバーの .txt に移す */
async function moveStoreToServer(): Promise<boolean> {
  let moved = false;
  for (const [id, text] of Object.entries(readStore())) {
    const title = text.match(/^セット: (.*)$/m)?.[1] ?? id;
    for (const p of parseRecords(text)) {
      if ((await post(id, title, p)) === null) break; // 回の順番が入れかわらないように、続きは次のときに送る
      removeFromStore(id, title, p);
      moved = true;
    }
  }
  return moved;
}

async function fetchServer(): Promise<Store | null> {
  try {
    const res = await fetch(API, { cache: 'no-store', signal: AbortSignal.timeout(5000) });
    if (!res.ok || !res.headers.get('Content-Type')?.includes('application/json')) return null;
    return (await res.json()) as Store;
  } catch {
    return null;
  }
}

/** 記録をすべて読む */
export async function loadRecords(): Promise<void> {
  let server = await fetchServer();
  if (server && (await moveStoreToServer())) server = (await fetchServer()) ?? server;
  const next = new Map<string, PlayRecord[]>();
  for (const [id, text] of Object.entries(server ?? {})) next.set(id, parseRecords(text));
  // まだ移せていない記録も見えるようにする
  for (const [id, text] of Object.entries(readStore())) {
    next.set(id, parseRecords(text).reduce(addPlay, next.get(id) ?? []));
  }
  plays = next;
}

export function recordsOf(id: string): PlayRecord[] {
  return plays.get(id) ?? [];
}

/** 1 回ぶんを保存する。返事を待つあいだにページを閉じても消えないように、先にブラウザの中に書く */
export async function savePlay(id: string, title: string, play: PlayRecord): Promise<SavedTo> {
  const stored = addToStore(id, title, play);
  const saved = await post(id, title, play);
  if (saved) {
    removeFromStore(id, title, play);
    plays.set(id, saved);
    return 'file';
  }
  plays.set(id, addPlay(recordsOf(id), play));
  return stored ? 'browser' : 'none';
}

/** 記録を .txt として手元に保存する */
export function downloadRecords(id: string, title: string): void {
  const url = URL.createObjectURL(new Blob([formatRecords(title, recordsOf(id))], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${id}.txt`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
