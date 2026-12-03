import { useEffect, useState } from 'react';
import { Easing, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { useAppActive } from '@/lib/appActive';
import { engine, type Progress } from '@/player/engine';

/**
 * Playback position for UI, polled from the engine (a cheap synchronous call). Not while the
 * app is in the background: nothing is on screen to update. `on` false stops it too (a screen
 * another one covers: the player kept redrawing itself four times a second under the queue).
 * Paused, nothing changes, so nothing redraws.
 */
export function useProgress(intervalMs = 500, on = true): Progress {
  const [progress, setProgress] = useState<Progress>(() => engine.getProgress());
  const active = useAppActive();
  useEffect(() => {
    if (!active || !on) return;
    const id = setInterval(() => {
      const next = engine.getProgress();
      setProgress((was) =>
        was.position === next.position && was.duration === next.duration && was.playing === next.playing ? was : next,
      );
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, active, on]);
  return progress;
}

/**
 * Whole seconds played and the song's length: what a time label shows. The screen redraws once
 * a second at most (each redraw of a big screen leaves native memory behind until the next
 * garbage collection: the 2026-12 performance logs had the player growing 25-40 MB a minute
 * while it redrew four times a second).
 */
export function useProgressSeconds(on = true): { position: number; duration: number } {
  const [shown, setShown] = useState(() => whole(engine.getProgress()));
  const active = useAppActive();
  useEffect(() => {
    if (!active || !on) return;
    const id = setInterval(() => {
      const next = whole(engine.getProgress());
      setShown((was) => (was.position === next.position && was.duration === next.duration ? was : next));
    }, 250);
    return () => clearInterval(id);
  }, [active, on]);
  return shown;
}

function whole(p: Progress) {
  return { position: Math.floor(p.position), duration: Math.round(p.duration) };
}

const FILL_TICK_MS = 250;

/**
 * How far through the song (0-1), for a progress bar drawn on the UI thread: it glides between
 * polls instead of the screen redrawing (see useProgressSeconds).
 */
export function useProgressFill(on = true): SharedValue<number> {
  const fill = useSharedValue(ratio(engine.getProgress()));
  const active = useAppActive();
  useEffect(() => {
    if (!active || !on) return;
    let last = -1;
    const step = () => {
      const p = engine.getProgress();
      const r = ratio(p);
      if (r === last) return;
      // Moving forward while playing: glide over the tick. A seek or a new song: jump.
      const glide = p.playing && r > last && r - last < 0.05;
      last = r;
      fill.set(glide ? withTiming(r, { duration: FILL_TICK_MS, easing: Easing.linear }) : r);
    };
    step();
    const id = setInterval(step, FILL_TICK_MS);
    return () => clearInterval(id);
  }, [active, on, fill]);
  return fill;
}

function ratio(p: Progress): number {
  return p.duration > 0 ? Math.min(1, Math.max(0, p.position / p.duration)) : 0;
}
