// Crossfade: the next song fades in while this one fades out, over a few seconds. Off by
// default. Kept on the TV only (the phone's Swift engine plays gapless instead).
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';

const KEY = 'rakki.tv.crossfade';

export const CROSSFADE_OPTIONS = [0, 3, 5, 8, 12] as const;

function read(): number {
  const n = Number(readPref(KEY) ?? 0);
  return Number.isFinite(n) && n >= 0 && n <= 12 ? n : 0;
}

export const useCrossfade = create<{ seconds: number }>(() => ({ seconds: read() }));

export function setCrossfade(seconds: number) {
  writePref(KEY, String(seconds));
  useCrossfade.setState({ seconds });
}

export function crossfadeLabel(seconds: number): string {
  return seconds ? `${seconds} s` : 'Off';
}

/** The pick-one panel (the player's More menu, Settings). */
export function crossfadeSheet() {
  return {
    title: 'Crossfade',
    options: CROSSFADE_OPTIONS.map((s) => ({ key: String(s), label: s ? `${s} seconds` : 'Off' })),
    selected: String(useCrossfade.getState().seconds),
    onSelect: (key: string) => setCrossfade(Number(key)),
  };
}
