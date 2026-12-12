// The lyrics' size and alignment on the TV (Settings → Look). They're the phone's lyrics style
// settings, so they stay picked; both looks (Spicy and Regular) get the same size and alignment,
// so switching between them keeps it. (They used to be buttons on the player; the player now
// shows only the song and the lyrics.)
import { useLyricsStyle } from '@/lyrics/style';
import { useSettings } from '@/settings/store';

export const LYRIC_SIZES = [
  { key: 'compact', label: 'Compact', scale: 0.8 },
  { key: 'default', label: 'Default', scale: 1 },
  { key: 'large', label: 'Large', scale: 1.25 },
  { key: 'huge', label: 'Huge', scale: 1.5 },
] as const;

/** The size picked now (the nearest of the four). */
export function useLyricSize() {
  const mode = useSettings((s) => s.lyricsMode);
  const size = useLyricsStyle((s) => (mode === 'spicy' ? s.spicySize : s.regularSize));
  return LYRIC_SIZES.reduce((best, x) => (Math.abs(x.scale - size) < Math.abs(best.scale - size) ? x : best));
}

export function useLyricAlign(): 'left' | 'center' {
  const mode = useSettings((s) => s.lyricsMode);
  return useLyricsStyle((s) => (mode === 'spicy' ? s.spicy.align : s.regularAlign));
}

export function setLyricSize(scale: number) {
  useLyricsStyle.getState().set('spicySize', scale);
  useLyricsStyle.getState().set('regularSize', scale);
}

export function setLyricAlign(to: 'left' | 'center') {
  useLyricsStyle.getState().setSpicy('align', to);
  useLyricsStyle.getState().set('regularAlign', to);
}
