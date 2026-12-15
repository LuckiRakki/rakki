// The Next Up card in the player's lyrics, like the desktop's: once the lyrics are done (or in a
// song's last seconds) the song after this one shows in the corner, with its cover. Only a card
// to look at: Up Next in the controls opens the queue.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import type { Lyrics } from '@/lyrics/types';
import { artistLine } from '@/lib/items';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { useTheme } from '@/ui/theme';
import { TT } from '~/tv/ui';

/** It shows for this long before the end even when the lyrics run to the end (or there are none). */
const LAST_SECONDS_MS = 15_000;

function lastLineEnd(lyrics: Lyrics | null): number {
  if (!lyrics?.isSynced) return 0;
  let last = 0;
  for (const l of lyrics.lines) last = Math.max(last, l.endMs || l.startMs);
  return last;
}

/** True once the lyrics have ended or the song is in its last seconds (checked twice a second). */
function useNextUpDue(lyrics: Lyrics | null, nowMs: () => number, durationMs: () => number): boolean {
  const [due, setDue] = useState(false);
  useEffect(() => {
    const end = lastLineEnd(lyrics);
    const check = () => {
      const now = nowMs();
      const dur = durationMs();
      setDue((end > 0 && now >= end) || (dur > 30_000 && dur - now <= LAST_SECONDS_MS));
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [lyrics, nowMs, durationMs]);
  return due;
}

export function NextUpCard({ lyrics, nowMs, durationMs }: { lyrics: Lyrics | null; nowMs: () => number; durationMs: () => number }) {
  const t = useTheme();
  const next = usePlayer((s) => (s.repeat === 'one' ? undefined : (s.queue[s.index + 1] ?? (s.repeat === 'all' ? s.queue[0] : undefined))));
  const due = useNextUpDue(lyrics, nowMs, durationMs);
  const item = next?.item;
  if (!due || !item || item.Radio) return null;
  return (
    <Animated.View
      key={next.key}
      entering={t.reduceMotion ? undefined : FadeIn.duration(420)}
      exiting={t.reduceMotion ? undefined : FadeOut.duration(300)}
      style={styles.card}
      pointerEvents="none">
      <Artwork item={item} size={64} rounded={8} />
      <View style={styles.text}>
        <TT variant="label" color="rgba(255,255,255,0.65)">
          Next Up
        </TT>
        <TT variant="bodyStrong" numberOfLines={1} color="#FFFFFF">
          {item.Name}
        </TT>
        <TT variant="caption" numberOfLines={1} color="rgba(255,255,255,0.7)">
          {artistLine(item)}
        </TT>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    paddingRight: 18,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  text: { flexShrink: 1, gap: 1 },
});
