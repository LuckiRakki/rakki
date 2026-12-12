// Settings → Performance: switches for what costs a TV's chip the most, for TVs that can't keep
// up. The background and animations are the app's own settings (Look → Moving Background and
// the app's motion); these two are the TV's own.
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';

const KEY = 'rakki.tv.performance';

export interface Performance {
  /** Spicy lyrics without the words popping, lifting and glowing (the sweep stays). */
  lightLyrics: boolean;
  /** The lyrics fade out at the top and bottom edges (an extra full-screen layer every frame). */
  lyricsFade: boolean;
}

const DEFAULTS: Performance = { lightLyrics: false, lyricsFade: true };

function load(): Performance {
  try {
    return { ...DEFAULTS, ...(JSON.parse(readPref(KEY) ?? '{}') as Partial<Performance>) };
  } catch {
    return DEFAULTS;
  }
}

export const usePerformance = create<Performance>(load);

export function setPerformance<K extends keyof Performance>(key: K, value: Performance[K]) {
  usePerformance.setState({ [key]: value } as Pick<Performance, K>);
  writePref(KEY, JSON.stringify(usePerformance.getState()));
}
