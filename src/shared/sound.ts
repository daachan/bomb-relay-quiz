// 効果音（Web Audio で合成する。音源ファイルは使わない）
// ブラウザの決まりで、ページを 1 回クリックするまで音は鳴らない

import { gainOf, loadVolume, storeVolume, type Volume } from './volume';

let ctx: AudioContext | null = null;
/** すべての音が通る、全体の音量 */
let master: GainNode | null = null;
let current = loadVolume();

function audio(): AudioContext | null {
  if (!ctx) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = gainOf(current);
      master.connect(ctx.destination);
    } catch {
      return null;
    }
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** クリックなどの操作のときに呼んで、音を鳴らせる状態にする */
export function unlockAudio(): void {
  audio();
}

export function volume(): Volume {
  return { ...current };
}

/** 音量を変えて、このブラウザに覚えておく。鳴っている途中の音にも効く */
export function setVolume(v: Partial<Volume>): void {
  current = { ...current, ...v };
  storeVolume(current);
  if (ctx && master) master.gain.setTargetAtTime(gainOf(current), ctx.currentTime, 0.02);
}

interface ToneOptions {
  freq: number;
  /** 最後の周波数（なければ freq のまま） */
  toFreq?: number;
  duration: number;
  type?: OscillatorType;
  volume?: number;
  /** 鳴らし始めるまでの秒数 */
  delay?: number;
}

function tone({ freq, toFreq, duration, type = 'sine', volume = 0.2, delay = 0 }: ToneOptions): void {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (toFreq) osc.frequency.exponentialRampToValueAtTime(toFreq, t0 + duration);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  osc.connect(gain).connect(master!);
  osc.start(t0);
  osc.stop(t0 + duration + 0.05);
}

function noise(duration: number, volume: number, lowpassFrom: number, lowpassTo: number): void {
  const ac = audio();
  if (!ac) return;
  const t0 = ac.currentTime;
  const buffer = ac.createBuffer(1, Math.floor(ac.sampleRate * duration), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(lowpassFrom, t0);
  filter.frequency.exponentialRampToValueAtTime(lowpassTo, t0 + duration);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(volume, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(filter).connect(gain).connect(master!);
  src.start(t0);
}

export const sound = {
  /** 1 秒ごとの時計の音。urgent なら高く強く */
  tick(urgent: boolean) {
    tone({ freq: urgent ? 1400 : 900, duration: 0.05, type: 'square', volume: urgent ? 0.12 : 0.05 });
  },
  countdown(last: boolean) {
    tone({ freq: last ? 1320 : 660, duration: last ? 0.5 : 0.18, type: 'triangle', volume: 0.25 });
  },
  correct() {
    tone({ freq: 880, duration: 0.12, type: 'triangle', volume: 0.25 });
    tone({ freq: 1320, duration: 0.25, type: 'triangle', volume: 0.25, delay: 0.09 });
  },
  wrong() {
    tone({ freq: 180, duration: 0.35, type: 'sawtooth', volume: 0.18 });
    tone({ freq: 140, duration: 0.35, type: 'sawtooth', volume: 0.12, delay: 0.05 });
  },
  explode() {
    noise(2.2, 0.9, 3000, 60);
    tone({ freq: 120, toFreq: 30, duration: 1.2, type: 'sine', volume: 0.6 });
  },
  clear() {
    [523, 659, 784, 1047].forEach((f, i) =>
      tone({ freq: f, duration: 0.4, type: 'triangle', volume: 0.22, delay: i * 0.12 }),
    );
  },
  /** ステージが上へスライドするときの音 */
  swoosh() {
    noise(0.5, 0.35, 600, 4000);
    tone({ freq: 300, toFreq: 900, duration: 0.4, type: 'sine', volume: 0.12 });
  },
  click() {
    tone({ freq: 600, duration: 0.05, type: 'sine', volume: 0.1 });
  },
};
