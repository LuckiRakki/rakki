// The Next Up card in the player, like the desktop's: once the lyrics are done (or in a song's
// last seconds) the song after this one shows with its cover. With Spicy lyrics on screen it
// sits right under them (after the credits) and scrolls with them; when they're gone, or it
// would be off screen, it's in the corner instead. Only a card to look at: Up Next in the
// controls opens the queue.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { artistLine } from '@/lib/items';
import type { Lyrics } from '@/lyrics/types';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { useTheme } from '@/ui/theme';
import { TT } from '~/tv/ui';

/** It shows for this long before the end even when the lyrics run to the end (or there are none). */
const LAST_SECONDS_MS = 15_000;
/** Under the lyrics: the gap above the card, and the card's height (for "does it fit"). */
const GAP = 28;
const CARD_H = 84;
const SWAP = { duration: 260 };

function lastLineEnd(lyrics: Lyrics | null): number {
  if (!lyrics?.isSynced) return 0;
  let last = 0;
  for (const l of lyrics.lines) last = Math.max(last, l.endMs || l.startMs);
  return last;
}

/** The song after this one, once the card is due (checked twice a second), else null. */
export function useNextUp(lyrics: Lyrics | null, nowMs: () => number, durationMs: () => number): { key: string; item: BaseItem } | null {
  const next = usePlayer((s) => (s.repeat === 'one' ? undefined : (s.queue[s.index + 1] ?? (s.repeat === 'all' ? s.queue[0] : undefined))));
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
  return due && next && !next.item.Radio ? { key: next.key, item: next.item } : null;
}

function Card({ item }: { item: BaseItem }) {
  return (
    <View style={styles.card}>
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
    </View>
  );
}

/** True (1) while the card fits under the lyrics on screen. */
function fits(endY: SharedValue<number>, height: number) {
  'worklet';
  const y = endY.get();
  return y > 0 && y + GAP + CARD_H <= height ? 1 : 0;
}

/**
 * Under the lyrics: placed where they end (`endY`, from the lyrics view) inside a stage `height`
 * tall. Shown only while it fits.
 */
export function NextUpUnderLyrics({ next, endY, height }: { next: { key: string; item: BaseItem }; endY: SharedValue<number>; height: number }) {
  const t = useTheme();
  const style = useAnimatedStyle(() => {
    const on = fits(endY, height);
    return {
      opacity: t.reduceMotion ? on : withTiming(on, SWAP),
      transform: [{ translateY: Math.max(0, endY.get()) + GAP }],
    };
  });
  return (
    <Animated.View key={next.key} entering={t.reduceMotion ? undefined : FadeIn.duration(420)} exiting={t.reduceMotion ? undefined : FadeOut.duration(300)} style={[styles.under, style]} pointerEvents="none">
      <Card item={next.item} />
    </Animated.View>
  );
}

/**
 * In the corner. With `endY` (lyrics on screen) it steps aside while the card under the lyrics
 * fits, and takes over when that one can't.
 */
export function NextUpCorner({ next, endY, height }: { next: { key: string; item: BaseItem }; endY?: SharedValue<number>; height: number }) {
  const t = useTheme();
  const style = useAnimatedStyle(() => {
    const on = endY ? 1 - fits(endY, height) : 1;
    return { opacity: t.reduceMotion ? on : withTiming(on, SWAP) };
  });
  return (
    <Animated.View key={next.key} entering={t.reduceMotion ? undefined : FadeIn.duration(420)} exiting={t.reduceMotion ? undefined : FadeOut.duration(300)} style={[styles.corner, style]} pointerEvents="none">
      <Card item={next.item} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    maxWidth: 420,
    height: CARD_H,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 10,
    paddingRight: 18,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.38)',
  },
  text: { flexShrink: 1, gap: 1 },
  under: { position: 'absolute', left: 0, top: 0 },
  corner: { position: 'absolute', right: 0, bottom: 0 },
});
