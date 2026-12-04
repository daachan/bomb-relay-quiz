// 正解の判定
// 仕様書「正解の判定」：そろえるのは前後の空白と、英数字・記号の全角／半角だけ

/** 判定用に文字列をそろえる */
export function normalize(text: string): string {
  // NFKC で全角英数字・記号を半角に、半角カタカナを全角にそろえる
  return text.normalize('NFKC').trim();
}

/** 入力が、正解の表記のどれかと一致するか */
export function matches(input: string, accepted: readonly string[]): boolean {
  const value = normalize(input);
  if (value === '') return false;
  return accepted.some((a) => normalize(a) === value);
}
