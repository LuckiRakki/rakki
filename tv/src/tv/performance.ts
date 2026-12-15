// Settings → Performance: switches for what costs a TV's chip the most, for TVs that can't keep
// up. The background and animations are the app's own settings (Look → Moving Background and
// the app's motion); these are the TV's own (plus Look → Progress When Idle, kept here too).
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';

const KEY = 'rakki.tv.performance';

export interface Performance {
  /** Spicy lyrics without the words popping, lifting and glowing (the sweep stays). */
  lightLyrics: boolean;
  /** The lyrics fade out at the top and bottom edges (an extra full-screen layer every frame). */
  lyricsFade: boolean;
  /**
   * Look → Progress When Idle: a thin progress line stays on the player when the controls hide,
   * along the bottom of the screen or under the cover.
   */
  idleProgress: IdleProgress;
}

export type IdleProgress = 'off' | 'bottom' | 'cover';

const DEFAULTS: Performance = { lightLyrics: false, lyricsFade: true, idleProgress: 'off' };

function load(): Performance {
  try {
    const saved = JSON.parse(readPref(KEY) ?? '{}') as Partial<Omit<Performance, 'idleProgress'>> & { idleProgress?: IdleProgress | boolean };
    // 1.5.0 kept it as on/off (on was the bottom line).
    const idle = saved.idleProgress === true ? 'bottom' : saved.idleProgress === false || saved.idleProgress === undefined ? 'off' : saved.idleProgress;
    return { ...DEFAULTS, ...saved, idleProgress: idle };
  } catch {
    return DEFAULTS;
  }
}

export const usePerformance = create<Performance>(load);

export function setPerformance<K extends keyof Performance>(key: K, value: Performance[K]) {
  usePerformance.setState({ [key]: value } as Pick<Performance, K>);
  writePref(KEY, JSON.stringify(usePerformance.getState()));
}
