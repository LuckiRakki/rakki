// The remote's media buttons. Next and previous are Rakki's; play/pause, fast-forward and rewind
// go to Android's media session once something has played (it answers them itself, and the
// player follows: see the engine), so they're only handled here before that.
import { useCallback } from 'react';

import { engine, systemHandlesMediaKeys } from '@/player/engine';
import { usePlayer } from '@/player/store';
import { useVideoSession } from '@/video/session';
import { useTVEventHandler, type HWEvent } from '~/tv/platform';

const UP = 1;
export const SEEK_SECONDS = 10;

/** Move through the song (the player's bar, fast-forward and rewind). */
export function seekBy(seconds: number) {
  const p = usePlayer.getState();
  if (!p.queue.length || p.queue[p.index]?.item.Radio) return;
  const { position, duration } = engine.getProgress();
  const to = position + seconds;
  p.seek(Math.max(0, duration > 0 ? Math.min(to, duration - 1) : to));
}

export function useMediaKeys() {
  const handle = useCallback((e: HWEvent) => {
    // A music video playing answers them itself (app/video.tsx).
    if (e.eventKeyAction !== UP || useVideoSession.getState().video) return;
    const p = usePlayer.getState();
    if (!p.queue.length) return;
    switch (e.eventType) {
      case 'next':
        p.next();
        return;
      case 'previous':
        p.previous();
        return;
    }
    if (systemHandlesMediaKeys()) return;
    switch (e.eventType) {
      case 'playPause':
        p.toggle();
        return;
      case 'play':
        if (!p.playing) p.toggle();
        return;
      case 'pause':
      case 'stop':
        if (p.playing) p.toggle();
        return;
      case 'fastForward':
        seekBy(SEEK_SECONDS);
        return;
      case 'rewind':
        seekBy(-SEEK_SECONDS);
        return;
    }
  }, []);
  useTVEventHandler(handle);
}
