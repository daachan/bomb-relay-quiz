// 問題セットとゲームで使う型

/** 問題の形式（.txt の「形式:」に書く値） */
export type QuizFormat = '画像穴埋め' | '読み' | '文字穴埋め' | '対応' | '言葉あつめ';

export const QUIZ_FORMATS: readonly QuizFormat[] = ['画像穴埋め', '読み', '文字穴埋め', '対応', '言葉あつめ'];

/** 問題選択画面のタブ（.txt の「タブ:」に書く値）。書いていないセットは最初のタブに入る */
export type QuizTab = '通常問題' | 'SPI';

export const QUIZ_TABS: readonly QuizTab[] = ['通常問題', 'SPI'];

/** 1 問ごとの制限時間（ミリ秒） */
export const MS_PER_QUESTION = 12000;

/** 残りがこの時間を切ったら「緊迫」の演出にする（ミリ秒） */
export const URGENT_MS = 10000;

/** 問題数として認める数 */
export const ALLOWED_COUNTS: readonly number[] = [5, 10];

/** プレイヤーの人数 */
export const PLAYER_COUNT = 5;

/** 穴埋めの一部分：見せる文字、または穴（size は x の数） */
export type BlankPart =
  | { kind: 'text'; text: string }
  /** 穴。size は x の数。small は小さい文字（っ・ゃ など）の穴（文字穴埋めだけ。小さい四角で描く） */
  | { kind: 'blank'; size: number; small?: boolean };

/** 形式 1・2 の 1 問 */
export interface FillQuestion {
  /** 1 から始まる番号（カードに出す） */
  no: number;
  /** 問題文（なければ空文字） */
  prompt: string;
  /** 形式 1：画像の URL */
  imageUrl?: string;
  /** 形式「読み」：読みを答える漢字（「文字穴埋め」は画像も漢字もなく、穴埋めの文字だけ） */
  kanji?: string;
  /** 形式「対応」：カードに大きく出す見出し（例：元素記号 Fe）。答えはその下の「？」の箱に入る */
  heading?: string;
  /** ヒント（カードに小さく出す。なければ空文字） */
  hint: string;
  /** 穴埋めの表示を、見せる文字と穴に分けたもの（画面では穴を「？」の四角で描く） */
  blankParts: BlankPart[];
  /** 穴埋めを文字だけで書いたもの（x のかたまりを ？ にしたもの。結果画面などで使う） */
  blankDisplay: string;
  /** 答え全体を「？」の箱 1 つで出すか（対応、または「穴埋め:」を書かない画像穴埋め） */
  wholeAnswer?: boolean;
  /** 答え（画面に出す正解） */
  answer: string;
  /** 正解にする表記すべて（答え ＋ 別解） */
  accepted: string[];
  /** ランダム出題のとき：元のセットの名前と番号（記録に書く） */
  source?: string;
}

/** 形式 3 の 1 つの言葉（別表記をまとめたもの） */
export interface WordEntry {
  /** 別表記をすべて（例：['みかん', '蜜柑']） */
  forms: string[];
}

/** 形式 3 のお題 */
export interface WordGame {
  prompt: string;
  /** 答える数（5 または 10） */
  count: number;
  words: WordEntry[];
}

/** 読み込みエラー */
export interface ParseError {
  /** 何行目か（ファイル全体のエラーは 0） */
  line: number;
  message: string;
}

/** 読み込んだ問題セット */
export interface QuizSet {
  /** フォルダ名 */
  id: string;
  title: string;
  /** 問題選択画面のどのタブに出すか */
  tab: QuizTab;
  /** 画面の下の帯に出す問題文（セットの情報の「問題:」。なければ空文字） */
  prompt: string;
  format: QuizFormat | null;
  questions: FillQuestion[];
  wordGame: WordGame | null;
  errors: ParseError[];
}

/** 問題セットの問題数（形式 3 は答える数） */
export function questionCount(set: QuizSet): number {
  return set.format === '言葉あつめ' ? (set.wordGame?.count ?? 0) : set.questions.length;
}
