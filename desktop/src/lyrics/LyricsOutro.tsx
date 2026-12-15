// A song's long ending after the lyrics (src/lyrics/outro.ts): 4 s after the last line, with 20 s
// or more of song left, the lyrics fade out and the visualizer fades in. Seeking back brings the
// lyrics back. Wraps the lyrics in the main area and in the full player.
import { useCallback, type ReactNode } from 'react';

import type { Lyrics } from '@/lyrics/types';
import { useLyricsOffset } from '@/lyrics/offset';
import { useLyricsOutro } from '@/lyrics/outro';
import { Visualizer } from '~/audio/Visualizer';
import { currentPosition, usePlayer } from '~/player/store';

export function LyricsOutro({ lyrics, itemId, children }: { lyrics: Lyrics | null; itemId?: string; children: ReactNode }) {
  const offset = useLyricsOffset(itemId);
  const nowMs = useCallback(() => currentPosition(usePlayer.getState()) * 1000 - offset, [offset]);
  const durationMs = useCallback(() => usePlayer.getState().duration * 1000, []);
  const outro = useLyricsOutro(lyrics, nowMs, durationMs);
  return (
    <div className={`lyrics-outro${outro ? ' on' : ''}`}>
      <div className="lo-lyrics">{children}</div>
      {outro ? <Visualizer className="lo-viz" /> : null}
    </div>
  );
}
