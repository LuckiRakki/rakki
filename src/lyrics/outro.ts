// A song's long ending after the lyrics: once the last line (and the credits after it) has had a
// few seconds on screen and there's still a good while of song left, the lyrics fade out and the
// visualizer fades in. Seeking back into the lyrics brings them back. Shared by phone, desktop
// and TV (each draws its own fade).
import { useEffect, useState } from 'react';

import type { Lyrics } from '@/lyrics/types';

/** How much song must be left after the last line for the visualizer to take over. */
export const OUTRO_MIN_LEFT_MS = 20_000;
/** How long after the last line it takes over (the credits get these seconds). */
export const OUTRO_AFTER_MS = 4_000;
/** How long the fade takes, both ways. */
export const OUTRO_FADE_MS = 900;

/** When the visualizer takes over in this song, or null if it doesn't. */
export function outroAtMs(lyrics: Lyrics | null | undefined, durationMs: number): number | null {
  if (!lyrics?.isSynced || !lyrics.lines.length || !(durationMs > 0)) return null;
  let last = 0;
  for (const l of lyrics.lines) last = Math.max(last, l.endMs || l.startMs);
  if (last <= 0 || durationMs - last < OUTRO_MIN_LEFT_MS) return null;
  return last + OUTRO_AFTER_MS;
}

/**
 * True while the visualizer should stand in for the lyrics. Checks twice a second (it only
 * changes state when the answer does), so it costs nothing while the lyrics draw.
 */
export function useLyricsOutro(
  lyrics: Lyrics | null | undefined,
  nowMs: () => number,
  durationMs: () => number,
  on = true,
): boolean {
  const [outro, setOutro] = useState(false);
  useEffect(() => {
    if (!on || !lyrics) return;
    const check = () => {
      const at = outroAtMs(lyrics, durationMs());
      setOutro(at !== null && nowMs() >= at);
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [lyrics, nowMs, durationMs, on]);
  return on && !!lyrics && outro;
}
