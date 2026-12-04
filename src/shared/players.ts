// 5 色のプレイヤー

export interface PlayerStyle {
  name: string;
  color: string;
  /** 文字を重ねるときの色 */
  ink: string;
}

export const PLAYERS: readonly PlayerStyle[] = [
  { name: 'レッド', color: '#ff5a5f', ink: '#ffffff' },
  { name: 'ブルー', color: '#3d8bff', ink: '#ffffff' },
  { name: 'イエロー', color: '#ffd23f', ink: '#2a2200' },
  { name: 'グリーン', color: '#2fd47e', ink: '#002a14' },
  { name: 'パープル', color: '#b072ff', ink: '#ffffff' },
];

/** HTML に埋め込む文字をエスケープする */
export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
