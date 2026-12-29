import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { parseQuizSet } from './parser';
import { makeRandomSet, randomPool } from './random';
import { addPlay, formatRecords, isPlayRecord, isRecordId, KEEP_PLAYS, parseRecords, recordOf, recordRows, type PlayRecord } from './record';
import type { QuizSet } from './types';

const root = path.resolve(import.meta.dirname, '../../questions');
const load = (id: string): QuizSet =>
  parseQuizSet({ id, text: fs.readFileSync(`${root}/${id}/questions.txt`, 'utf-8'), files: [], imageUrl: (p) => p });
const spi = Array.from({ length: 21 }, (_, i) => load(`spi-words-${String(i + 1).padStart(2, '0')}`));

const at = (sec: number) => new Date(2026, 11, 29, 14, 0, sec);

/** 指定した番号を間違えて、そのまま時間切れにした 1 回ぶん */
function play(set: QuizSet, wrong: number[], sec: number): PlayRecord {
  const g = new Game(set);
  for (const no of wrong) g.answerFill(no, 'ちがう|答え、です');
  g.tick(g.timeLimitMs);
  return recordOf(g, at(sec));
}

describe('SPI の問題', () => {
  it('21 セット・210 項目が、SPI タブに重なりなく入っている', () => {
    for (const [i, s] of spi.entries()) {
      expect(s.errors).toEqual([]);
      expect(s.tab).toBe('SPI');
      expect(s.title).toBe(`頻出語句 ${i + 1}`);
      expect(s.questions).toHaveLength(10);
    }
    expect(new Set(spi.flatMap((s) => s.questions.map((q) => q.answer))).size).toBe(210);
  });

  it('タブを書かないセットは通常問題。知らないタブはエラー', () => {
    const text = fs.readFileSync(`${root}/riddles/questions.txt`, 'utf-8');
    const parse = (t: string) => parseQuizSet({ id: 'x', text: t, files: [], imageUrl: (p) => p });
    expect(parse(text).tab).toBe('通常問題');
    expect(parse(text.replace('形式:', 'タブ: ほか\n形式:')).errors).toHaveLength(1);
  });

  it('ランダム出題は、210 項目から重なりなく 10 問を選ぶ', () => {
    const pool = randomPool([...spi, load('riddles')], 'SPI');
    expect(pool).toHaveLength(210);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const set = makeRandomSet(pool)!;
      expect(set.questions.map((q) => q.no)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(set.questions.map((q) => q.source)).size).toBe(10);
      set.questions.forEach((q) => seen.add(q.answer));
    }
    expect(seen.size).toBe(210);
    expect(makeRandomSet(pool, () => 0.999999)!.questions).toHaveLength(10);
    expect(makeRandomSet(pool.slice(0, 9))).toBeNull();
  });
});

describe('間違えた問題の記録', () => {
  it('間違えた・正解・正解扱い・答えられなかった を分けて残す。空の入力は残さない', () => {
    const set = spi[0];
    const g = new Game(set);
    g.answerFill(1, 'あ');
    g.answerFill(1, 'い');
    g.answerFill(1, set.questions[0].answer);
    g.answerFill(2, set.questions[1].answer);
    g.answerFill(3, '　');
    g.forceCorrect(4);
    g.tick(g.timeLimitMs);
    const r = recordOf(g, at(0));
    expect(r.items.slice(0, 5).map((i) => i.mark)).toEqual(['×', '○', '－', '△', '－']);
    expect(r.items[0].wrongInputs).toEqual(['あ', 'い']);
    expect(r).toMatchObject({ clear: false, solved: 3, total: 10, date: '2026-12-29 14:00:00' });
  });

  it('テキストにして読み直しても同じ。1 回目と 3 回目に間違えたことが分かる', () => {
    let plays: PlayRecord[] = [];
    plays = addPlay(plays, play(spi[12], [2], 1));
    plays = addPlay(plays, play(spi[12], [], 2));
    plays = addPlay(plays, play(spi[12], [2, 5], 3));
    const text = formatRecords(spi[12].title, plays);
    expect(parseRecords(text)).toEqual(plays);
    expect(text).toContain('セット: 頻出語句 13');
    expect(text).toMatch(/傾注（創作に〇〇する＝没頭） 間違えた：1回目・3回目 ／ 答えられなかった：2回目/);
    expect(recordRows(plays).find((r) => r.answer === '傾注')!.cells.map((c) => c?.mark)).toEqual(['×', '－', '×']);
  });

  it('新しい 5 回ぶんだけを残し、回の番号は通しで数える。同じ記録は 2 回足さない', () => {
    let plays: PlayRecord[] = [];
    for (let i = 1; i <= 7; i++) plays = addPlay(plays, play(spi[0], [1], i));
    expect(plays).toHaveLength(KEEP_PLAYS);
    expect(plays.map((p) => p.round)).toEqual([3, 4, 5, 6, 7]);
    expect(addPlay(plays, play(spi[0], [1], 7))).toEqual(plays);
  });

  it('ランダム出題は、元のセットと番号も残す', () => {
    const plays = addPlay([], play(makeRandomSet(randomPool(spi, 'SPI'))!, [1], 1));
    expect(plays[0].items.every((i) => /^頻出語句 \d+ の \d+$/.test(i.source))).toBe(true);
    expect(parseRecords(formatRecords('頻出語句 ランダム', plays))).toEqual(plays);
  });

  it('すべての問題セットの記録が、読み直しても同じで、サーバーの確認も通る', () => {
    for (const d of fs.readdirSync(root)) {
      if (!fs.existsSync(`${root}/${d}/questions.txt`)) continue;
      const files = (fs.readdirSync(`${root}/${d}`, { recursive: true }) as string[]).map((f) => f.split(path.sep).join('/'));
      const set = parseQuizSet({ id: d, text: fs.readFileSync(`${root}/${d}/questions.txt`, 'utf-8'), files, imageUrl: (p) => p });
      const plays = addPlay([], play(set, [1, 3], 1));
      expect(isRecordId(d)).toBe(true);
      expect(isPlayRecord(plays[0])).toBe(true);
      expect(parseRecords(formatRecords(set.title, plays))).toEqual(plays);
    }
  });

  it('長い入力や絵文字を途中で切っても、読み直すと同じになる', () => {
    for (const input of ['あ'.repeat(39) + ' いう', 'あ'.repeat(39) + '😀😀']) {
      const g = new Game(spi[0]);
      g.answerFill(1, input);
      const plays = addPlay([], recordOf(g, at(1)));
      expect(parseRecords(formatRecords('x', plays))).toEqual(plays);
    }
  });

  it('フォルダの外を指す名前や、こわれた記録は受けつけない', () => {
    for (const id of ['../x', 'a/b', 'a\\b', 'a\nb', '', '.env', '..', 1]) expect(isRecordId(id)).toBe(false);
    for (const id of ['riddles', '世界の 料理', '_memo']) expect(isRecordId(id)).toBe(true);
    const ok = play(spi[0], [1], 1);
    expect(isPlayRecord(null)).toBe(false);
    expect(isPlayRecord({ ...ok, date: 'x' })).toBe(false);
    expect(isPlayRecord({ ...ok, items: [{ ...ok.items[0], question: 'a\nb' }] })).toBe(false);
  });
});
