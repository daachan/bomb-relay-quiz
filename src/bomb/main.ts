// 爆弾画面：問題画面から状態を受け取って表示するだけ

import { openChannel, type Message, type Snapshot } from '../shared/channel';
import { esc, PLAYERS } from '../shared/players';
import { URGENT_MS } from '../shared/types';

const app = document.getElementById('app')!;

let state: Snapshot | null = null;
/** 前回描いた画面の種類。変わったときだけ全体を描き直す */
let builtFor = '';

const send = openChannel(onMessage);
send({ type: 'hello' });

function onMessage(msg: Message): void {
  switch (msg.type) {
    case 'state': {
      const prev = state;
      state = msg.state;
      const key = `${state.phase}:${state.total}:${state.phase === 'countdown' ? state.countdown : ''}`;
      if (key !== builtFor) {
        build(prev);
        builtFor = key;
      }
      updatePaused();
      break;
    }
    case 'pass':
      // 5 → 5 のように同じ人が続けて持つときは、ステージを上へスライドさせて折り返しを見せる
      if (msg.from === msg.to) slideStage();
      else hopBomb();
      break;
    case 'wrong':
      showWrong();
      break;
  }
}

// ---------- 絵（オリジナルのキャラクター） ----------

/**
 * 爆弾のキャラクター
 * alarm（残り 10 秒から）：顔のかわりに残り秒数を大きく出し、体が赤く点滅する（点滅は CSS）
 */
function bombSvg(alarm: boolean): string {
  const face = alarm
    ? `<text class="bomb-count" id="bomb-count" x="110" y="168" text-anchor="middle" font-size="104" font-weight="900"
         font-family="'Hiragino Sans', sans-serif" fill="#fff" stroke="#3a0008" stroke-width="6" paint-order="stroke"></text>
       <path d="M176 84 Q184 100 176 108 Q168 100 176 84 Z" fill="#7fd4ff"/>`
    : `<path d="M30 140 Q110 168 190 140" stroke="#ff8a1f" stroke-width="12" fill="none"/>
       <circle cx="84" cy="118" r="10" fill="#fff"/>
       <circle cx="136" cy="118" r="10" fill="#fff"/>
       <circle cx="86" cy="120" r="5" fill="#11143a"/>
       <circle cx="134" cy="120" r="5" fill="#11143a"/>
       <path d="M94 148 Q110 162 126 148" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/>`;
  return `
  <svg viewBox="0 0 220 230" xmlns="http://www.w3.org/2000/svg">
    <path d="M118 40 C120 22 140 14 152 22 C162 28 160 40 170 40" stroke="#c8925a" stroke-width="7" fill="none" stroke-linecap="round"/>
    <rect x="92" y="34" width="36" height="24" rx="6" fill="#4a5180"/>
    <circle class="bomb-body" cx="110" cy="132" r="84" fill="#262c5c"/>
    <circle cx="110" cy="132" r="84" fill="none" stroke="#11143a" stroke-width="6"/>
    <ellipse cx="72" cy="88" rx="22" ry="12" fill="#ffffff" opacity="0.22" transform="rotate(-30 72 88)"/>
    ${face}
  </svg>`;
}

/** プレイヤーのキャラクター（色ちがい） */
function playerSvg(color: string, ink: string, no: number): string {
  return `
  <svg viewBox="0 0 160 200" xmlns="http://www.w3.org/2000/svg">
    <rect x="20" y="20" width="120" height="170" rx="60" fill="${color}"/>
    <rect x="20" y="20" width="120" height="170" rx="60" fill="none" stroke="rgba(0,0,0,0.25)" stroke-width="6"/>
    <circle cx="60" cy="82" r="9" fill="${ink}"/>
    <circle cx="100" cy="82" r="9" fill="${ink}"/>
    <path d="M58 110 Q80 128 102 110" stroke="${ink}" stroke-width="7" fill="none" stroke-linecap="round"/>
    <text x="80" y="168" text-anchor="middle" font-size="40" font-weight="900" fill="${ink}" font-family="sans-serif">${no}</text>
  </svg>`;
}

// ---------- 描画 ----------

function build(prev: Snapshot | null): void {
  if (!state) return;
  const s = state;
  // 描き直した爆弾は普通の顔から始まるので、点滅の記録も戻す
  wasAlarm = false;
  switch (s.phase) {
    case 'title':
    case 'select':
      app.innerHTML = `
        <div class="stage">
          <div class="standby">
            <div>
              <h1 class="logo">BOMB RELAY QUIZ</h1>
              <p>${s.phase === 'title' ? 'まもなくスタート' : '問題を選んでいます…'}</p>
            </div>
          </div>
        </div>
        <div class="audio-hint">F キー／ダブルクリックで全画面</div>`;
      return;
    case 'countdown':
      app.innerHTML = renderPlay(s) + `<div class="overlay"><div class="countdown-num">${s.countdown}</div></div>`;
      placeBomb();
      return;
    case 'playing':
      app.innerHTML = renderPlay(s);
      placeBomb();
      return;
    case 'clear':
    case 'gameover': {
      // 結果の前の画面（プレイヤーと爆弾）を残して、その上に演出を重ねる
      if (!prev || (prev.phase !== 'playing' && prev.phase !== 'clear' && prev.phase !== 'gameover')) {
        app.innerHTML = renderPlay(s);
        placeBomb();
      }
      if (s.phase === 'clear') celebrate();
      else explode();
      return;
    }
  }
}

function renderPlay(s: Snapshot): string {
  // 5 本の縦の光のレーン。プレイヤーはレーンの下に立ち、爆弾は持っている人のレーンに浮かぶ
  const lanes = PLAYERS.map(
    (p, i) => `
      <div class="lane" data-lane="${i}" style="--c:${p.color}">
        <div class="beam"><div class="beam-core"></div><div class="beam-flow"></div></div>
        <div class="player" data-player="${i}">
          ${playerSvg(p.color, p.ink, i + 1)}
          <div class="label" style="color:${p.color}">${p.name}</div>
        </div>
      </div>`,
  ).join('');
  return `
    <div class="stage" id="stage">
      <div class="fuse-wrap">
        <div class="fuse-head">
          <span class="fuse-label">${esc(s.setTitle)}</span>
          <span class="progress" id="progress"></span>
          <span class="fuse-time" id="fuse-time"></span>
        </div>
        <div class="fuse-track">
          <div class="fuse-rope" id="fuse-rope"></div>
          <div class="fuse-spark" id="fuse-spark"></div>
        </div>
      </div>
      <div class="field" id="field">
        <div class="field-inner" id="field-inner">
          <div class="lanes">${lanes}</div>
          <div class="bomb" id="bomb">${bombSvg(false)}</div>
        </div>
      </div>
    </div>`;
}

/**
 * 爆弾を、持っているプレイヤーのレーンの中に置く
 * 横：レーンの真ん中。縦：残り時間で決まる（満タンならレーンの上、0 秒でレーンの底＝プレイヤーの頭の上）
 * 位置は field-inner から見た座標で計算する（スライド中に field-inner が動いても、ずれないように）
 */
function placeBomb(): void {
  if (!state) return;
  const bomb = document.getElementById('bomb');
  const inner = document.getElementById('field-inner');
  const beam = document.querySelector<HTMLElement>(`[data-lane="${state.holder}"] .beam`);
  const player = document.querySelector<HTMLElement>(`[data-lane="${state.holder}"] .player svg`);
  if (!bomb || !inner || !beam || !player) return;
  const base = inner.getBoundingClientRect();
  const b = beam.getBoundingClientRect();
  const p = player.getBoundingClientRect();
  const ratio = state.timeLimitMs > 0 ? remainingNow() / state.timeLimitMs : 1;
  const top = b.top - base.top + b.height * 0.03;
  const bottom = Math.min(b.bottom, p.top) - base.top - bomb.offsetHeight;
  bomb.style.left = `${b.left + b.width / 2 - base.left}px`;
  bomb.style.top = `${top + (1 - ratio) * Math.max(0, bottom - top)}px`;
  document.querySelectorAll('.lane').forEach((el, i) => el.classList.toggle('active', i === state!.holder));
}

function hopBomb(): void {
  const bomb = document.getElementById('bomb');
  if (!bomb) return;
  bomb.classList.remove('hop');
  void bomb.offsetWidth;
  bomb.classList.add('hop');
}

/**
 * ステージ（レーン・プレイヤー・爆弾）を上へスライドして画面の外へ出し、
 * 下から同じ画面がスライドして戻ってくる。残り時間の表示は動かさない
 */
const SLIDE_MS = 420;
let sliding = false;

function slideStage(): void {
  const inner = document.getElementById('field-inner');
  if (!inner || sliding) return;
  sliding = true;
  const out = inner.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-105%)' }], {
    duration: SLIDE_MS,
    easing: 'cubic-bezier(0.55, 0, 0.8, 0.4)',
    fill: 'forwards',
  });
  out.onfinish = () => {
    const back = inner.animate([{ transform: 'translateY(105%)' }, { transform: 'translateY(0)' }], {
      duration: SLIDE_MS,
      easing: 'cubic-bezier(0.2, 0.7, 0.3, 1)',
      fill: 'forwards',
    });
    back.onfinish = () => {
      out.cancel();
      back.cancel();
      sliding = false;
    };
  };
}

function showWrong(): void {
  const field = document.getElementById('field');
  if (!field) return;
  const el = document.createElement('div');
  el.className = 'ng-mark';
  el.textContent = '×';
  field.appendChild(el);
  window.setTimeout(() => el.remove(), 700);
}

function updatePaused(): void {
  const exists = document.getElementById('paused');
  const paused = state?.paused && state.phase === 'playing';
  if (paused && !exists) {
    app.insertAdjacentHTML('beforeend', `<div class="overlay" id="paused"><div class="paused-label">一時停止中</div></div>`);
  } else if (!paused && exists) {
    exists.remove();
  }
}

/** 残り時間（受け取ってからの経過時間を引いて、なめらかにする） */
function remainingNow(): number {
  if (!state) return 0;
  if (state.phase !== 'playing' || state.paused) return state.remainingMs;
  return Math.max(0, state.remainingMs - (Date.now() - state.sentAt));
}

let wasAlarm = false;

function frame(): void {
  if (state && (state.phase === 'playing' || state.phase === 'countdown')) {
    const remaining = remainingNow();
    const ratio = state.timeLimitMs > 0 ? remaining / state.timeLimitMs : 0;
    const time = document.getElementById('fuse-time');
    const rope = document.getElementById('fuse-rope');
    const spark = document.getElementById('fuse-spark');
    const progress = document.getElementById('progress');
    if (time) {
      time.textContent = (Math.ceil(remaining / 100) / 10).toFixed(1);
      time.classList.toggle('urgent', remaining <= URGENT_MS);
    }
    if (rope) rope.style.width = `${ratio * 100}%`;
    if (spark) spark.style.left = `${ratio * 100}%`;
    if (progress) progress.textContent = `${state.solved} / ${state.total}`;

    // 残り 10 秒から：爆弾が赤く点滅して、残り秒数を出す。残り 5 秒からは点滅が速くなり、震える
    const alarm = remaining <= URGENT_MS && state.phase === 'playing';
    const bomb = document.getElementById('bomb');
    if (bomb && alarm !== wasAlarm) {
      bomb.innerHTML = bombSvg(alarm);
      bomb.classList.toggle('alarm', alarm);
      wasAlarm = alarm;
    }
    if (bomb && alarm) {
      bomb.classList.toggle('nervous', remaining <= 5000);
      const count = document.getElementById('bomb-count');
      const sec = String(Math.ceil(remaining / 1000));
      if (count && count.textContent !== sec) count.textContent = sec;
    }
    // 爆弾は残り時間にあわせて毎フレーム下がっていく（持ち主が変わったら横にも移る）
    placeBomb();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.addEventListener('resize', placeBomb);

// ---------- 演出 ----------

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  gravity: number;
  rot: number;
  square: boolean;
  /** 煙：ふんわりした丸で、だんだん大きくなる */
  smoke?: boolean;
  /** 最初の life（煙の濃さの計算に使う） */
  maxLife?: number;
}

function runParticles(particles: Particle[], duration: number): void {
  const canvas = document.createElement('canvas');
  canvas.className = 'fx';
  canvas.width = window.innerWidth * devicePixelRatio;
  canvas.height = window.innerHeight * devicePixelRatio;
  app.appendChild(canvas);
  const g = canvas.getContext('2d')!;
  g.scale(devicePixelRatio, devicePixelRatio);
  const start = performance.now();
  let last = start;
  const step = (now: number) => {
    const dt = Math.min(50, now - last) / 1000;
    last = now;
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (const p of particles) {
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.rot += dt * 6;
      if (p.life <= 0) continue;
      if (p.smoke) {
        // 煙は広がりながら薄くなる
        const t = 1 - p.life / (p.maxLife ?? p.life);
        const r = p.r * (1 + t * 2.5);
        const grad = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, p.color);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = Math.min(1, p.life / 1.5) * 0.55;
        g.fillStyle = grad;
        g.beginPath();
        g.arc(p.x, p.y, r, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.globalAlpha = Math.min(1, p.life);
      g.fillStyle = p.color;
      if (p.square) {
        g.save();
        g.translate(p.x, p.y);
        g.rotate(p.rot);
        g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
        g.restore();
      } else {
        g.beginPath();
        g.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (now - start < duration) requestAnimationFrame(step);
    else canvas.remove();
  };
  requestAnimationFrame(step);
}

/**
 * 時間切れ：爆発して、ステージ（導火線・レーン・プレイヤー）を吹き飛ばす
 * 最後は焦げあとと煙だけが残る（跡形もない状態）
 */
function explode(): void {
  const bombEl = document.getElementById('bomb');
  const rect = bombEl?.getBoundingClientRect();
  const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const cy = rect ? rect.top + rect.height / 2 : window.innerHeight / 2;
  bombEl?.remove();

  // 炎と破片
  const colors = ['#ffffff', '#ffe066', '#ff8a1f', '#ff4e1f', '#555a7a', '#2a2d45'];
  const particles: Particle[] = Array.from({ length: 320 }, () => {
    const a = Math.random() * Math.PI * 2;
    const v = 250 + Math.random() * 1400;
    return {
      x: cx,
      y: cy,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      r: 6 + Math.random() * 30,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 0.8 + Math.random() * 1.8,
      gravity: 300,
      rot: 0,
      square: Math.random() < 0.3,
    };
  });
  // 煙（ゆっくり上がりながら広がる）
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 40 + Math.random() * 260;
    const life = 3 + Math.random() * 3;
    particles.push({
      x: cx + (Math.random() - 0.5) * 120,
      y: cy + (Math.random() - 0.5) * 120,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 60,
      r: 50 + Math.random() * 90,
      color: Math.random() < 0.5 ? 'rgba(90,90,105,1)' : 'rgba(60,58,70,1)',
      life,
      maxLife: life,
      gravity: -30,
      rot: 0,
      square: false,
      smoke: true,
    });
  }

  // ステージの部品（文字・導火線・レーン・プレイヤー）を 1 つずつ、爆発の中心から外へ吹き飛ばす
  // 放物線を描いて回転しながら、画面の外まで飛んでいく
  const field = document.getElementById('field');
  if (field) field.style.overflow = 'visible';
  const pieces = document.querySelectorAll<HTMLElement>(
    '.fuse-label, .progress, .fuse-time, .fuse-track, .beam, .player',
  );
  pieces.forEach((el) => blowAway(el, cx, cy));

  // 焦げあと
  app.insertAdjacentHTML(
    'beforeend',
    `<div class="scorch" style="left:${cx}px;top:${cy}px"></div><div class="white-flash"></div>`,
  );
  document.getElementById('stage')?.classList.add('shake');
  runParticles(particles, 6500);

  // 吹き飛んだあとはステージを消して、何も残さない
  window.setTimeout(() => {
    const stage = document.getElementById('stage');
    if (stage) stage.style.visibility = 'hidden';
  }, 3000);
  window.setTimeout(() => {
    app.insertAdjacentHTML('beforeend', `<div class="result over">GAME OVER</div>`);
  }, 1800);
}

/** 1 つの部品を、爆発の中心 (cx, cy) から外へ放物線で吹き飛ばす */
function blowAway(el: HTMLElement, cx: number, cy: number): void {
  const r = el.getBoundingClientRect();
  const dx = r.left + r.width / 2 - cx;
  const dy = r.top + r.height / 2 - cy;
  const dist = Math.hypot(dx, dy) || 1;
  // 中心に近いものほど強く飛ぶ
  const power = 420 + 600 * Math.max(0, 1 - dist / 900) + Math.random() * 300;
  const vx = (dx / dist) * power + (Math.random() - 0.5) * 200;
  const vy = (dy / dist) * power * 0.5 - 650 - Math.random() * 350; // 上向きに打ち上げて、落ちていく
  const gravity = 1900;
  const duration = 2.2 + Math.random() * 0.6; // 秒
  const spin = (Math.random() < 0.5 ? -1 : 1) * (200 + Math.random() * 400);
  const frames: Keyframe[] = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = (i / steps) * duration;
    const x = vx * t;
    const y = vy * t + 0.5 * gravity * t * t;
    frames.push({
      transform: `translate(${x}px, ${y}px) rotate(${(spin * t) / duration}deg)`,
      filter: `brightness(${Math.max(0.35, 1 - (i / steps) * 0.8)})`,
      opacity: i === steps ? 0 : 1,
    });
  }
  el.style.transformOrigin = 'center';
  el.animate(frames, { duration: duration * 1000, easing: 'linear', fill: 'forwards' });
}

function celebrate(): void {
  const colors = PLAYERS.map((p) => p.color).concat(['#ffffff', '#ffcf3f']);
  const particles: Particle[] = Array.from({ length: 300 }, () => ({
    x: Math.random() * window.innerWidth,
    y: -20 - Math.random() * window.innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 160,
    vy: 150 + Math.random() * 250,
    r: 6 + Math.random() * 8,
    color: colors[Math.floor(Math.random() * colors.length)],
    life: 4 + Math.random() * 2,
    gravity: 60,
    rot: Math.random() * 6,
    square: true,
  }));
  runParticles(particles, 6000);
  app.insertAdjacentHTML('beforeend', `<div class="result clear">CLEAR!</div>`);
}

// ---------- 全画面 ----------

function toggleFullscreen(): void {
  if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen();
}
window.addEventListener('keydown', (e) => {
  if (e.key === 'f' || e.key === 'F') toggleFullscreen();
});
window.addEventListener('dblclick', toggleFullscreen);
