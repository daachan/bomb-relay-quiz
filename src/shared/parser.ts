// 問題ファイル（questions.txt）の読み込み
// 書式は document/仕様書.md の「問題ファイルの書式」を参照

import {
  ALLOWED_COUNTS,
  type BlankPart,
  QUIZ_FORMATS,
  QUIZ_TABS,
  type FillQuestion,
  type ParseError,
  type QuizFormat,
  type QuizSet,
  type QuizTab,
  type WordEntry,
  type WordGame,
} from './types';

/** 1 行の「項目名: 値」 */
interface Field {
  key: string;
  value: string;
  line: number;
}

/** `---` で区切られた 1 つのかたまり */
interface Block {
  fields: Field[];
  /** かたまりの最初の行（エラー表示用） */
  startLine: number;
}

export interface ParseOptions {
  /** フォルダ名 */
  id: string;
  /** questions.txt の中身 */
  text: string;
  /** 問題セットのフォルダにあるファイル（フォルダから見た相対パス、区切りは /） */
  files: readonly string[];
  /** 画像の URL を作る（相対パス → URL） */
  imageUrl: (relativePath: string) => string;
}

/** 穴の文字（半角小文字の x） */
const BLANK_MARK = 'x';

/** 小さく書く文字（っ・ゃ・ゅ・ょ・ぁ など） */
const SMALL_KANA = new Set([...'ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ']);

/** 小さく書く文字か */
export function isSmallKana(ch: string): boolean {
  return SMALL_KANA.has(ch.normalize('NFKC'));
}

/** 文字の配列にする（サロゲートペアも 1 文字として数える） */
function chars(text: string): string[] {
  return [...text.normalize('NFKC')];
}

/**
 * 文字穴埋め用：穴を 1 文字ずつの四角に分け、答えの文字が小さい文字（っ など）の穴は small にする
 * （x の数と答えの文字数が同じであることは、呼ぶ前に確かめておく）
 */
export function splitBlankPerChar(text: string, answer: string): BlankPart[] {
  const answerChars = chars(answer);
  let i = 0;
  const parts: BlankPart[] = [];
  for (const p of splitBlank(text)) {
    if (p.kind === 'text') {
      parts.push(p);
      continue;
    }
    for (let k = 0; k < p.size; k++) {
      parts.push({ kind: 'blank', size: 1, small: isSmallKana(answerChars[i] ?? '') });
      i++;
    }
  }
  return parts;
}

/** 小さい文字の位置の並び（例：フィンラ → '.s..'） */
function smallPattern(text: string): string {
  return chars(text)
    .map((c) => (isSmallKana(c) ? 's' : '.'))
    .join('');
}

/** 穴埋めの文字を、見せる文字と穴（x の続くかたまり）に分ける */
export function splitBlank(text: string): BlankPart[] {
  const parts: BlankPart[] = [];
  for (const m of text.matchAll(/x+|[^x]+/g)) {
    parts.push(m[0][0] === BLANK_MARK ? { kind: 'blank', size: m[0].length } : { kind: 'text', text: m[0] });
  }
  return parts;
}

/** 「,」「，」で区切った値を配列にする */
function splitList(value: string): string[] {
  return value
    .split(/[,，]/)
    .map((v) => v.trim())
    .filter((v) => v !== '');
}

/** テキストをかたまりに分ける */
function splitBlocks(text: string, errors: ParseError[]): Block[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const blocks: Block[] = [{ fields: [], startLine: 1 }];
  lines.forEach((raw, index) => {
    const lineNo = index + 1;
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) return;
    if (/^-{3,}$/.test(line)) {
      blocks.push({ fields: [], startLine: lineNo + 1 });
      return;
    }
    const m = line.match(/^([^:：]+)[:：](.*)$/);
    if (!m) {
      errors.push({ line: lineNo, message: `「項目名: 値」の形になっていません：${line}` });
      return;
    }
    blocks[blocks.length - 1].fields.push({ key: m[1].trim(), value: m[2].trim(), line: lineNo });
  });
  return blocks;
}

/** かたまりから項目を取り出すための道具 */
function reader(block: Block, allowed: readonly string[], errors: ParseError[]) {
  const map = new Map<string, Field>();
  for (const f of block.fields) {
    if (!allowed.includes(f.key)) {
      errors.push({ line: f.line, message: `知らない項目です：「${f.key}」` });
      continue;
    }
    if (map.has(f.key)) {
      errors.push({ line: f.line, message: `「${f.key}」が 2 回書かれています` });
      continue;
    }
    map.set(f.key, f);
  }
  return {
    get(key: string): Field | undefined {
      return map.get(key);
    },
    /** 必須の項目。なければエラーにして undefined を返す */
    require(key: string): Field | undefined {
      const f = map.get(key);
      if (!f || f.value === '') {
        errors.push({ line: f?.line ?? block.startLine, message: `「${key}:」がありません` });
        return undefined;
      }
      return f;
    },
  };
}

/** 形式 1・2 の 1 問を読む */
function parseFillQuestion(
  block: Block,
  no: number,
  format: QuizFormat,
  opts: ParseOptions,
  errors: ParseError[],
): FillQuestion | null {
  const before = errors.length;
  // 画像穴埋めは「画像:」、読みは「漢字:」、対応は「見出し:」が必要。文字穴埋めは穴埋めの文字だけ
  // 対応は穴埋めを使わない（答え全体を「？」の箱 1 つで出す）
  const isPair = format === '対応';
  const extraKey = format === '画像穴埋め' ? '画像' : format === '読み' ? '漢字' : isPair ? '見出し' : null;
  const keys = isPair ? ['問題', '答え', '別解', 'ヒント'] : ['問題', '穴埋め', '答え', '別解', 'ヒント'];
  const r = reader(block, extraKey ? [...keys, extraKey] : keys, errors);
  const extra = extraKey ? r.require(extraKey) : undefined;
  // 画像穴埋めは「穴埋め:」を省略できる（省略すると、答え全体を「？」の箱 1 つで出す。例：キャラクターの名前）
  const wholeAnswer = isPair || (format === '画像穴埋め' && !r.get('穴埋め'));
  const blank = wholeAnswer ? { key: '穴埋め', value: BLANK_MARK, line: block.startLine } : r.require('穴埋め');
  const answer = r.require('答え');
  const alt = r.get('別解');

  if (blank && !blank.value.includes(BLANK_MARK)) {
    errors.push({ line: blank.line, message: '「穴埋め:」に穴（半角小文字の x）がありません' });
  }

  let imageUrl: string | undefined;
  if (format === '画像穴埋め' && extra) {
    const path = extra.value.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!opts.files.includes(path)) {
      errors.push({ line: extra.line, message: `画像が見つかりません：${extra.value}` });
    } else {
      imageUrl = opts.imageUrl(path);
    }
  }

  // 文字穴埋めは、x の数＝答えの文字数。小さい文字（っ など）の位置も、答えと別解でそろっていること
  const alts = alt ? splitList(alt.value) : [];
  if (format === '文字穴埋め' && blank && answer) {
    const blanks = (blank.value.match(/x/g) ?? []).length;
    for (const [label, text, line] of [
      ['答え', answer.value, answer.line],
      ...alts.map((a) => ['別解', a, alt!.line] as const),
    ] as const) {
      const n = chars(text).length;
      if (n !== blanks) {
        errors.push({ line, message: `${label}「${text}」は ${n} 文字ですが、穴（x）は ${blanks} 個です。同じ数にしてください` });
      } else if (label === '別解' && smallPattern(text) !== smallPattern(answer.value)) {
        errors.push({
          line,
          message: `別解「${text}」は、小さい文字（っ・ゃ など）の位置が答え「${answer.value}」と違います（四角の大きさが合わないため）`,
        });
      }
    }
  }

  if (errors.length > before || !blank || !answer) return null;
  return {
    no,
    prompt: r.get('問題')?.value ?? '',
    imageUrl,
    hint: r.get('ヒント')?.value ?? '',
    kanji: format === '読み' ? extra?.value : undefined,
    heading: isPair ? extra?.value : undefined,
    blankParts: format === '文字穴埋め' ? splitBlankPerChar(blank.value, answer.value) : splitBlank(blank.value),
    blankDisplay: wholeAnswer ? '？' : blank.value.replace(/x+/g, '？'),
    wholeAnswer: wholeAnswer || undefined,
    answer: answer.value,
    accepted: [answer.value, ...alts],
  };
}

/** 形式 3 のお題を読む */
function parseWordGame(block: Block, errors: ParseError[]): WordGame | null {
  const before = errors.length;
  const r = reader(block, ['問題', '問題数', '答え'], errors);
  const prompt = r.require('問題');
  const countField = r.require('問題数');
  const answers = r.require('答え');

  let count = 0;
  if (countField) {
    count = Number(countField.value.normalize('NFKC'));
    if (!ALLOWED_COUNTS.includes(count)) {
      errors.push({
        line: countField.line,
        message: `「問題数:」は ${ALLOWED_COUNTS.join(' または ')} にしてください（今：${countField.value}）`,
      });
    }
  }

  const words: WordEntry[] = [];
  if (answers) {
    for (const item of splitList(answers.value)) {
      const forms = item
        .split(/[/／]/)
        .map((v) => v.trim())
        .filter((v) => v !== '');
      if (forms.length > 0) words.push({ forms });
    }
    if (count > 0 && words.length < count) {
      errors.push({
        line: answers.line,
        message: `「答え:」の言葉が ${words.length} 個しかありません（「問題数:」の ${count} 個以上必要）`,
      });
    }
  }

  if (errors.length > before || !prompt) return null;
  return { prompt: prompt.value, count, words };
}

/** questions.txt を読み込む */
export function parseQuizSet(opts: ParseOptions): QuizSet {
  const errors: ParseError[] = [];
  const blocks = splitBlocks(opts.text, errors);
  const [headerBlock, ...bodyBlocks] = blocks;
  const questionBlocks = bodyBlocks.filter((b) => b.fields.length > 0);

  // セットの情報
  const header = reader(headerBlock, ['タブ', '形式', 'タイトル', '問題'], errors);
  const formatField = header.require('形式');
  let format: QuizFormat | null = null;
  if (formatField) {
    if ((QUIZ_FORMATS as readonly string[]).includes(formatField.value)) {
      format = formatField.value as QuizFormat;
    } else {
      errors.push({
        line: formatField.line,
        message: `「形式:」は ${QUIZ_FORMATS.join('・')} のどれかにしてください（今：${formatField.value}）`,
      });
    }
  }
  const title = header.get('タイトル')?.value || opts.id;
  const tabField = header.get('タブ');
  let tab: QuizTab = QUIZ_TABS[0];
  if (tabField) {
    if ((QUIZ_TABS as readonly string[]).includes(tabField.value)) {
      tab = tabField.value as QuizTab;
    } else {
      errors.push({ line: tabField.line, message: `「タブ:」は ${QUIZ_TABS.join('・')} のどれかにしてください（今：${tabField.value}）` });
    }
  }

  const prompt = header.get('問題')?.value ?? '';

  const set: QuizSet = { id: opts.id, title, tab, prompt, format, questions: [], wordGame: null, errors };
  if (!format) return set;

  if (format === '言葉あつめ') {
    if (questionBlocks.length !== 1) {
      errors.push({
        line: 0,
        message: `言葉あつめは、お題を 1 つだけ書いてください（今：${questionBlocks.length} 個）`,
      });
    }
    if (questionBlocks[0]) set.wordGame = parseWordGame(questionBlocks[0], errors);
    return set;
  }

  if (!ALLOWED_COUNTS.includes(questionBlocks.length)) {
    errors.push({
      line: 0,
      message: `問題は ${ALLOWED_COUNTS.join(' 問 または ')} 問にしてください（今：${questionBlocks.length} 問）`,
    });
  }
  questionBlocks.forEach((block, i) => {
    const q = parseFillQuestion(block, i + 1, format, opts, errors);
    if (q) set.questions.push(q);
  });
  return set;
}
