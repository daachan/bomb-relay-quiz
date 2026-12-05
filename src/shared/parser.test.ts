import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { Game } from './game';
import { matches } from './judge';
import { parseQuizSet, splitBlank } from './parser';
import { MS_PER_QUESTION } from './types';

const parse = (text: string, files: string[] = []) =>
  parseQuizSet({ id: 'test', text, files, imageUrl: (p) => `/questions/test/${p}` });

/** 読みの問題を n 問つくる */
function readingSet(n: number): string {
  const qs = Array.from({ length: n }, (_, i) => `問題: 読みは？\n漢字: 承る\n穴埋め: xxxxる\n答え: うけたまわ${i}`);
  return `形式: 読み\n\n---\n\n${qs.join('\n\n---\n\n')}\n`;
}

describe('parseQuizSet', () => {
  it('同梱のサンプルがエラーなしで読める', () => {
    for (const id of ['sample', 'sample-words', 'sample-10', 'sample-country', 'element-symbol', 'phenomenon', 'color-terms', 'historical-figures', 'historical-figures-2', 'showa-heisei-songs', 'original-characters', 'local-mascots', 'composers', 'instruments', 'instruments-2', 'kanji-kirakira', 'kanji-kirakira-2', 'kanji-animals', 'kanji-fish', 'kanji-countries', 'kanji-plants', 'kanji-foods', 'kanji-insects', 'kanji-tools', 'kanji-nature', 'catchphrase-companies', 'abbreviations', 'abbreviations-2', 'japanese-english', 'japanese-english-2', 'yojijukugo', 'proverbs', 'prefectural-capitals', 'world-capitals', 'riddles', 'world-dishes', ...[3, 4, 5, 6, 7, 8, 9, 10].map((n) => `historical-figures-${n}`)]) {
      const dir = path.resolve(import.meta.dirname, `../../questions/${id}`);
      const text = fs.readFileSync(`${dir}/questions.txt`, 'utf-8');
      // フォルダにあるファイル（画像の有無の確認に使う）
      const files = (fs.readdirSync(dir, { recursive: true }) as string[]).map((f) => f.split(path.sep).join('/'));
      const set = parseQuizSet({ id, text, files, imageUrl: (p) => p });
      expect(set.errors).toEqual([]);
    }
  });

  it('穴埋めの x を 〇 にする', () => {
    const set = parse(readingSet(5));
    expect(set.errors).toEqual([]);
    expect(set.questions[0].blankDisplay).toBe('？る');
    expect(set.questions[0].blankParts).toEqual([{ kind: 'blank', size: 4 }, { kind: 'text', text: 'る' }]);
    expect(set.questions[0].kanji).toBe('承る');
  });

  it('セットの「問題:」とヒントを読む', () => {
    const text = readingSet(5).replace('形式: 読み', '形式: 読み\n問題: 読みを答えよ').replace('答え: うけたまわ0', '答え: うけたまわ0\nヒント: 頭文字う');
    const set = parse(text);
    expect(set.errors).toEqual([]);
    expect(set.prompt).toBe('読みを答えよ');
    expect(set.questions[0].hint).toBe('頭文字う');
    expect(set.questions[1].hint).toBe('');
  });

  it('文字穴埋め：画像も漢字もいらない。「漢字:」を書くとエラー', () => {
    const body = Array.from({ length: 5 }, () => '穴埋め: ペxx\n答え: ルー').join('\n---\n');
    const set = parse(`形式: 文字穴埋め\n---\n${body}`);
    expect(set.errors).toEqual([]);
    expect(set.questions[0].kanji).toBeUndefined();
    expect(set.questions[0].imageUrl).toBeUndefined();
    expect(parse(`形式: 文字穴埋め\n---\n漢字: 字\n${body}`).errors.length).toBeGreaterThan(0);
  });

  it('文字穴埋め：穴は 1 文字ずつ。小さい文字の穴は small', () => {
    const body = Array.from({ length: 5 }, () => '穴埋め: xxxコ\n答え: モロッ').join('\n---\n');
    const set = parse(`形式: 文字穴埋め\n---\n${body}`);
    expect(set.errors).toEqual([]);
    expect(set.questions[0].blankParts).toEqual([
      { kind: 'blank', size: 1, small: false },
      { kind: 'blank', size: 1, small: false },
      { kind: 'blank', size: 1, small: true },
      { kind: 'text', text: 'コ' },
    ]);
  });

  it('文字穴埋め：x の数と文字数がちがう・小さい文字の位置がちがう別解はエラー', () => {
    const one = (q: string) => parse(`形式: 文字穴埋め\n---\n${Array.from({ length: 5 }, () => q).join('\n---\n')}`);
    expect(one('穴埋め: xxダ\n答え: オラン').errors.some((e) => e.message.includes('3 文字'))).toBe(true);
    expect(one('穴埋め: xxダ\n答え: カナ\n別解: オラン').errors.length).toBeGreaterThan(0);
    expect(one('穴埋め: xxxコ\n答え: モロッ\n別解: メキシ').errors.some((e) => e.message.includes('小さい文字'))).toBe(true);
    expect(one('穴埋め: xxxス\n答え: フラン\n別解: イギリ').errors).toEqual([]);
  });

  it('対応：見出しを読み、穴埋めは書かなくてよい。見出しがなければエラー', () => {
    const body = Array.from({ length: 5 }, () => '見出し: Fe\n答え: 鉄\n別解: てつ').join('\n---\n');
    const set = parse(`形式: 対応\n---\n${body}`);
    expect(set.errors).toEqual([]);
    expect(set.questions[0].heading).toBe('Fe');
    expect(set.questions[0].accepted).toEqual(['鉄', 'てつ']);
    const noHeading = Array.from({ length: 5 }, () => '答え: 鉄').join('\n---\n');
    expect(parse(`形式: 対応\n---\n${noHeading}`).errors.some((e) => e.message.includes('見出し'))).toBe(true);
  });

  it('画像穴埋め：穴埋めを書かなければ、答え全体を「？」の箱 1 つで出す', () => {
    const body = Array.from({ length: 5 }, () => '画像: images/a.png\n答え: ねこ').join('\n---\n');
    const set = parse(`形式: 画像穴埋め\n---\n${body}`, ['images/a.png']);
    expect(set.errors).toEqual([]);
    expect(set.questions[0].wholeAnswer).toBe(true);
    expect(set.questions[0].imageUrl).toBe('/questions/test/images/a.png');
    // 穴埋めを書いたときは、これまでどおり
    const withBlank = Array.from({ length: 5 }, () => '画像: images/a.png\n穴埋め: xxこ\n答え: ねっ').join('\n---\n');
    expect(parse(`形式: 画像穴埋め\n---\n${withBlank}`, ['images/a.png']).questions[0].wholeAnswer).toBeUndefined();
  });

  it('問題数が 5・10 以外ならエラー', () => {
    expect(parse(readingSet(10)).errors).toEqual([]);
    expect(parse(readingSet(4)).errors.length).toBeGreaterThan(0);
    expect(parse(readingSet(15)).errors.length).toBeGreaterThan(0);
  });

  it('形式がない・知らない形式ならエラー', () => {
    expect(parse('タイトル: a\n---\n問題: b').errors.length).toBeGreaterThan(0);
    expect(parse('形式: 四択\n---\n問題: b').errors.length).toBeGreaterThan(0);
  });

  it('画像が見つからなければエラー、見つかれば URL にする', () => {
    const body = Array.from({ length: 5 }, () => '画像: images/a.png\n穴埋め: xxx晶子\n答え: 与謝野').join('\n---\n');
    const text = `形式: 画像穴埋め\n---\n${body}`;
    expect(parse(text).errors.some((e) => e.message.includes('画像が見つかりません'))).toBe(true);
    const ok = parse(text, ['images/a.png']);
    expect(ok.errors).toEqual([]);
    expect(ok.questions[0].imageUrl).toBe('/questions/test/images/a.png');
    expect(ok.questions[0].blankDisplay).toBe('？晶子');
  });

  it('穴がない・必須項目がないとエラーに行番号がつく', () => {
    const set = parse('形式: 読み\n---\n漢字: 承る\n穴埋め: うけたまわる\n答え: うけたまわ');
    const blankErr = set.errors.find((e) => e.message.includes('穴'));
    expect(blankErr?.line).toBe(4);
  });

  it('言葉あつめ：別表記を / でまとめ、数が足りなければエラー', () => {
    const set = parse('形式: 言葉あつめ\n---\n問題: お題\n問題数: 5\n答え: みかん/蜜柑, a, b, c, d');
    expect(set.errors).toEqual([]);
    expect(set.wordGame?.words[0].forms).toEqual(['みかん', '蜜柑']);
    expect(parse('形式: 言葉あつめ\n---\n問題: お題\n問題数: 5\n答え: a, b').errors.length).toBeGreaterThan(0);
    expect(parse('形式: 言葉あつめ\n---\n問題: お題\n問題数: 7\n答え: a,b,c,d,e,f,g').errors.length).toBeGreaterThan(0);
  });
});

describe('splitBlank', () => {
  it('x のかたまりごとに 1 つの穴にする', () => {
    expect(splitBlank('クxxド')).toEqual([
      { kind: 'text', text: 'ク' },
      { kind: 'blank', size: 2 },
      { kind: 'text', text: 'ド' },
    ]);
    expect(splitBlank('xxxロード')[0]).toEqual({ kind: 'blank', size: 3 });
  });
});

describe('matches', () => {
  it('前後の空白と全角英数字だけそろえる', () => {
    expect(matches(' Ｈ２Ｏ ', ['H2O'])).toBe(true);
    expect(matches('うけたまわ', ['うけたまわ'])).toBe(true);
    expect(matches('ウケタマワ', ['うけたまわ'])).toBe(false);
    expect(matches('', [''])).toBe(false);
  });
});

describe('Game', () => {
  it('正解で爆弾が次の人へ。全問正解でクリア', () => {
    const game = new Game(parse(readingSet(5)));
    expect(game.timeLimitMs).toBe(5 * MS_PER_QUESTION);
    expect(game.answerFill(1, 'ちがう')).toBe('wrong');
    expect(game.holder).toBe(0);
    expect(game.answerFill(1, 'うけたまわ0')).toBe('correct');
    expect(game.holder).toBe(1);
    expect(game.answerFill(1, 'うけたまわ0')).toBe('ignored');
    for (let i = 2; i <= 5; i++) game.answerFill(i, `うけたまわ${i - 1}`);
    expect(game.status).toBe('clear');
    expect(game.holder).toBe(4);
  });

  it('10 問なら 1 問ぶんの時間 × 10 で、1→2→3→4→5→5→4→3→2→1 の順に回る', () => {
    const game = new Game(parse(readingSet(10)));
    expect(game.timeLimitMs).toBe(10 * MS_PER_QUESTION);
    const order = [game.holder];
    for (let i = 1; i <= 9; i++) {
      game.answerFill(i, `うけたまわ${i - 1}`);
      order.push(game.holder);
    }
    expect(order.map((p) => p + 1)).toEqual([1, 2, 3, 4, 5, 5, 4, 3, 2, 1]);
    game.answerFill(10, 'うけたまわ9');
    expect(game.status).toBe('clear');
    expect(game.holder).toBe(0);
    expect(game.solvedBy.get(6)).toBe(4);
    expect(game.solvedText.get(1)).toBe('うけたまわ0');
  });

  it('時間切れで GAME OVER。一時停止中は時間が減らない', () => {
    const game = new Game(parse(readingSet(5)));
    game.paused = true;
    game.tick(7 * MS_PER_QUESTION);
    expect(game.remainingMs).toBe(5 * MS_PER_QUESTION);
    game.paused = false;
    game.tick(7 * MS_PER_QUESTION);
    expect(game.status).toBe('gameover');
    expect(game.answerFill(1, 'うけたまわ0')).toBe('ignored');
  });

  it('言葉あつめ：別表記も 1 語、同じ言葉は不正解', () => {
    const game = new Game(parse('形式: 言葉あつめ\n---\n問題: お題\n問題数: 5\n答え: みかん/蜜柑, a, b, c, d, e'));
    expect(game.answerWord('蜜柑')).toBe('correct');
    expect(game.answerWord('みかん')).toBe('duplicate');
    expect(game.answerWord('りんご')).toBe('wrong');
    expect(game.holder).toBe(1);
  });

  it('管理者コマンド：正解扱い', () => {
    const game = new Game(parse(readingSet(5)));
    game.forceCorrect(3);
    game.forceCorrect();
    expect([...game.solved].sort()).toEqual([1, 3]);
  });
});
