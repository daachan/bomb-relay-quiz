import { describe, expect, it } from 'vitest';
import { DEFAULT_VOLUME, gainOf, parseVolume } from './volume';

describe('音量の設定', () => {
  it('覚えておいた値を読む', () => {
    expect(parseVolume('{"level":0.4,"muted":true}')).toEqual({ level: 0.4, muted: true });
    expect(parseVolume('{"level":0,"muted":false}')).toEqual({ level: 0, muted: false });
  });

  it('ない・こわれているときは、はじめの値', () => {
    for (const text of [null, '', '{', 'null', '3', '{"level":"1"}', '{"level":5}', '{"level":-1}']) {
      expect(parseVolume(text)).toEqual(DEFAULT_VOLUME);
    }
  });

  it('はじめの値は元の大きさ、消音なら 0', () => {
    expect(gainOf(DEFAULT_VOLUME)).toBe(1);
    expect(gainOf({ level: 0.5, muted: false })).toBe(0.25);
    expect(gainOf({ level: 1, muted: true })).toBe(0);
  });
});
