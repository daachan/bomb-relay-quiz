// 間違えた問題の記録（画面とサーバーの両方で使う）
// 記録は、人がそのまま読めるテキスト（records/【セット名】.txt）で残す。書式は document/仕様書.md の「間違えた問題の記録」

import type { Game } from './game';
import type { FillQuestion } from './types';

/** 1 つのセットについて残す回数 */
export const KEEP_PLAYS = 5;

/** 問題 1 つの結果 */
export type Mark =
  /** 間違えずに正解した */
  | '○'
  /** 1 回以上間違えた（そのあと正解したときも含む） */
  | '×'
  /** 時間切れなどで、正解できなかった（間違えた入力はない） */
  | '－'
  /** 管理者コマンドで正解扱いにした */
  | '△';

const MARKS: readonly string[] = ['○', '×', '－', '△'];

export interface RecordItem {
  mark: Mark;
  no: number;
  /** 問題（例文など） */
  question: string;
  answer: string;
  /** 間違えた入力 */
  wrongInputs: string[];
  /** ランダム出題のとき：元のセットの名前と番号（例：頻出語句 13 の 4） */
  source: string;
}

/** 1 回ぶんの記録 */
export interface PlayRecord {
  /** 何回目か（そのセットを遊んだ通し番号） */
  round: number;
  /** 2026-12-29 14:30:05 の形 */
  date: string;
  clear: boolean;
  solved: number;
  total: number;
  items: RecordItem[];
}

/** 区切りの文字と改行を、記録の書式をこわさない文字に変える */
function cell(text: string): string {
  return text.replace(/\|/g, '｜').replace(/\s+/g, ' ').trim();
}

/** 間違えた入力は「、」で区切るので、入力の中の「、」は「，」に変える */
function inputCell(text: string): string {
  return [...cell(text).replace(/、/g, '，')].slice(0, 40).join('').trim();
}

export function formatDate(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** 記録に書く問題の文（画像だけの問題は「（画像）」） */
export function questionLabel(q: FillQuestion): string {
  if (q.heading !== undefined) return cell(q.heading);
  const blank = q.wholeAnswer ? '' : q.blankDisplay;
  return cell([q.kanji ?? (q.imageUrl ? '（画像）' : ''), blank].filter((t) => t !== '').join(' '));
}

/** 終わったゲームから 1 回ぶんの記録を作る（round は保存するときに決まる） */
export function recordOf(game: Game, date: Date): PlayRecord {
  let items: RecordItem[];
  if (game.set.wordGame) {
    // 言葉あつめは問題が 1 つだけなので、お題を 1 行にする
    const mark: Mark = game.wordMistakes.length > 0 ? '×' : game.status === 'clear' ? '○' : '－';
    items = [
      { mark, no: 1, question: cell(game.set.wordGame.prompt), answer: '（言葉あつめ）', wrongInputs: game.wordMistakes.map(inputCell), source: '' },
    ];
  } else {
    items = game.set.questions.map((q) => {
      const wrong = game.mistakes.get(q.no) ?? [];
      const mark: Mark = wrong.length > 0 ? '×' : game.skipped.has(q.no) ? '△' : game.solved.has(q.no) ? '○' : '－';
      return { mark, no: q.no, question: questionLabel(q), answer: cell(q.answer), wrongInputs: wrong.map(inputCell), source: cell(q.source ?? '') };
    });
  }
  return { round: 0, date: formatDate(date), clear: game.status === 'clear', solved: game.solvedCount, total: game.total, items };
}

/** 同じ回の記録か（回の番号は保存先ごとに決まるので、比べない） */
export function samePlay(a: PlayRecord, b: PlayRecord): boolean {
  return JSON.stringify({ ...a, round: 0 }) === JSON.stringify({ ...b, round: 0 });
}

/** 記録に 1 回ぶんを足す。新しい KEEP_PLAYS 回ぶんだけを残す。同じ記録は 2 回足さない */
export function addPlay(plays: readonly PlayRecord[], play: PlayRecord): PlayRecord[] {
  if (plays.some((p) => samePlay(p, play))) return [...plays];
  const round = plays.reduce((m, p) => Math.max(m, p.round), 0) + 1;
  return [...plays, { ...play, round }].slice(-KEEP_PLAYS);
}

/** 記録の表の 1 行（問題 1 つ） */
export interface RecordRow {
  question: string;
  answer: string;
  source: string;
  /** 回ごとの結果（その回に出ていなければ null） */
  cells: (RecordItem | null)[];
}

/** 問題ごとに、各回の結果をまとめる（最新の回に出た問題が先、番号順） */
export function recordRows(plays: readonly PlayRecord[]): RecordRow[] {
  const rows = new Map<string, RecordRow>();
  for (let i = plays.length - 1; i >= 0; i--) {
    for (const item of plays[i].items) {
      // 問題ファイルを直して番号が変わっても同じ問題だと分かるように、番号ではなく文と答えで見分ける
      const key = [item.question, item.answer, item.source].join('|');
      const row = rows.get(key) ?? { question: item.question, answer: item.answer, source: item.source, cells: plays.map(() => null) };
      row.cells[i] = item;
      rows.set(key, row);
    }
  }
  return [...rows.values()];
}

/** 記録をテキストにする */
export function formatRecords(title: string, plays: readonly PlayRecord[]): string {
  const lines = [
    `# 間違えた問題の記録（新しい ${KEEP_PLAYS} 回ぶん。ゲームが終わるたびに自動で書きかわる）`,
    '# ○ 正解  × 間違えた（あとで正解したときも含む）  － 答えられなかった  △ 管理者コマンドで正解扱い',
    `セット: ${cell(title)}`,
    '',
    '# 間違えた・答えられなかった問題のまとめ',
  ];
  const missed = recordRows(plays).filter((r) => r.cells.some((c) => c && (c.mark === '×' || c.mark === '－')));
  if (missed.length === 0) lines.push('#   なし');
  for (const r of missed) {
    const rounds = (mark: Mark, label: string) => {
      const list = r.cells.flatMap((c, i) => (c?.mark === mark ? [`${plays[i].round}回目`] : []));
      return list.length > 0 ? [`${label}：${list.join('・')}`] : [];
    };
    lines.push(`#   ${r.answer}（${r.question}） ${[...rounds('×', '間違えた'), ...rounds('－', '答えられなかった')].join(' ／ ')}`);
  }
  for (const p of plays) {
    lines.push('', '---', '', `${p.round}回目: ${p.date}`, `結果: ${p.clear ? 'クリア' : 'GAME OVER'} ${p.solved}/${p.total}`);
    for (const it of p.items) {
      const cols = [`${it.mark} ${it.no}`, it.question, it.answer, it.wrongInputs.join('、')];
      if (it.source) cols.push(it.source);
      lines.push(cols.join(' | ').trimEnd());
    }
  }
  return lines.join('\n') + '\n';
}

/** テキストから記録を読む（読めない行は飛ばす） */
export function parseRecords(text: string): PlayRecord[] {
  const plays: PlayRecord[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const head = line.match(/^(\d+)回目[:：]\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})$/);
    if (head) {
      plays.push({ round: Number(head[1]), date: head[2], clear: false, solved: 0, total: 0, items: [] });
      continue;
    }
    const play = plays[plays.length - 1];
    if (!play) continue;
    const result = line.match(/^結果[:：]\s*(クリア|GAME OVER) (\d+)\/(\d+)$/);
    if (result) {
      play.clear = result[1] === 'クリア';
      play.solved = Number(result[2]);
      play.total = Number(result[3]);
      continue;
    }
    const cols = line.split('|').map((c) => c.trim());
    const m = cols[0].match(/^(.) (\d+)$/);
    if (!m || !MARKS.includes(m[1]) || cols.length < 3) continue;
    play.items.push({
      mark: m[1] as Mark,
      no: Number(m[2]),
      question: cols[1],
      answer: cols[2],
      wrongInputs: (cols[3] ?? '').split('、').filter((t) => t !== ''),
      source: cols[4] ?? '',
    });
  }
  return plays;
}

/** 記録のファイル名に使える、セットの名前か（フォルダの外を指す名前を使わせない） */
export function isRecordId(id: unknown): id is string {
  return typeof id === 'string' && id.length <= 80 && /^[^./\\:*?"<>|\p{Cc}][^/\\:*?"<>|\p{Cc}]*$/u.test(id);
}

/** 画面から送られてきた記録が、正しい形か */
export function isPlayRecord(v: unknown): v is PlayRecord {
  const p = v as PlayRecord;
  const str = (x: unknown) => typeof x === 'string' && x.length <= 300 && !/[\r\n|]/.test(x);
  return (
    typeof p === 'object' && p !== null &&
    typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(p.date) &&
    typeof p.clear === 'boolean' && Number.isInteger(p.solved) && Number.isInteger(p.total) &&
    Array.isArray(p.items) && p.items.length <= 20 &&
    p.items.every(
      (it) =>
        typeof it === 'object' && it !== null && MARKS.includes(it.mark) && Number.isInteger(it.no) &&
        str(it.question) && str(it.answer) && str(it.source) && Array.isArray(it.wrongInputs) && it.wrongInputs.every(str),
    )
  );
}
