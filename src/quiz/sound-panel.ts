// スピーカーのボタンと、音量を変える小さな窓（paching-us の sound-panel.ts をもとにした）
// 画面を描き直しても消えないように、#app の外に置く

import { setVolume, sound, volume } from '../shared/sound';

const SPEAKER = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9v6h4l6 5V4L7 9z" fill="currentColor"/><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path class="on" d="M16.5 8.5q3 3.5 0 7M19 6q5 6 0 12"/><path class="off" d="M16.5 9.5l5 5M21.5 9.5l-5 5"/></g></svg>`;

/** backToInput：マウスでさわったあと、答えの入力欄に戻す */
export function createSoundPanel(backToInput: () => void): void {
  const root = document.createElement('section');
  root.id = 'sound';
  root.innerHTML = `
    <button type="button" aria-label="音量" title="音量" aria-expanded="false">${SPEAKER}</button>
    <div class="box" hidden>
      <label><span>音量</span><input type="range" min="0" max="100" step="5"><output></output></label>
      <label><input type="checkbox">音を消す</label>
    </div>`;
  const button = root.querySelector('button')!;
  const box = root.querySelector<HTMLElement>('.box')!;
  const range = root.querySelector<HTMLInputElement>('[type=range]')!;
  const mute = root.querySelector<HTMLInputElement>('[type=checkbox]')!;
  const output = root.querySelector('output')!;

  const draw = (): void => {
    const v = volume();
    const percent = Math.round(v.level * 100);
    range.value = String(percent);
    output.textContent = `${percent}%`;
    mute.checked = v.muted;
    root.classList.toggle('silent', v.muted || percent === 0);
  };
  const show = (open: boolean): void => {
    box.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
  };
  // キーボードで動かしているあいだは、つまみから離さない
  const release = (): void => {
    if (!root.querySelector(':focus-visible')) backToInput();
  };

  // 答えの入力中に押しても、入力欄から離れないようにする
  button.addEventListener('pointerdown', (e) => e.preventDefault());
  button.addEventListener('mousedown', (e) => e.preventDefault());
  button.addEventListener('click', () => show(!!box.hidden));
  range.addEventListener('input', () => {
    setVolume({ level: Number(range.value) / 100, muted: false });
    draw();
  });
  range.addEventListener('change', () => {
    // 大きさを、鳴らして確かめる
    sound.correct();
    release();
  });
  mute.addEventListener('change', () => {
    setVolume({ muted: mute.checked });
    draw();
  });
  box.addEventListener('click', release);
  document.addEventListener('pointerdown', (e) => {
    if (!box.hidden && !root.contains(e.target as Node)) show(false);
  });

  draw();
  document.body.appendChild(root);
}
