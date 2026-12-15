// Next Up in the player: the song after this one.
//
// - With Spicy lyrics on screen it's part of them, as on the desktop: no box, just the cover,
//   "Next Up", the title and the artist, lined up with the last line, right under the credits,
//   scrolling with them. It floats up once the lyrics are done (or in the song's last seconds)
//   and stays until the lyrics go.
// - Without them (no lyrics, Regular lyrics, or once a long ending has faded them) it's a slim
//   heads-up in the top right corner for a few seconds near the end of the song, then it goes.
//
// Only something to look at: Up Next in the controls opens the queue.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInRight, FadeInUp, FadeOut, FadeOutRight, useAnimatedStyle, withTiming, type SharedValue } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { artistLine } from '@/lib/items';
import type { Lyrics } from '@/lyrics/types';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { useTheme } from '@/ui/theme';
import { TT } from '~/tv/ui';

export interface NextSong {
  key: string;
  item: BaseItem;
}

export type EndAlign = 'left' | 'right' | 'center';

/** It's due this long before the end even when the lyrics run to the end (or there are none). */
const LAST_SECONDS_MS = 15_000;
/** The heads-up (no lyrics) stays this long. */
const HEADS_UP_MS = 6_000;
/** Under the lyrics: the gap above it and its height (for "is it on screen"). */
const GAP = 30;
const IN_LYRICS_H = 64;
const SWAP = { duration: 260 };

function lastLineEnd(lyrics: Lyrics | null): number {
  if (!lyrics?.isSynced) return 0;
  let last = 0;
  for (const l of lyrics.lines) last = Math.max(last, l.endMs || l.startMs);
  return last;
}

/**
 * The song after this one (never a radio station), and where the song is: past its last lyric
 * line, and in its last seconds. Checked twice a second.
 */
export function useNextUp(
  lyrics: Lyrics | null,
  nowMs: () => number,
  durationMs: () => number,
): { next: NextSong | null; lyricsDone: boolean; endingSoon: boolean } {
  const next = usePlayer((s) => (s.repeat === 'one' ? undefined : (s.queue[s.index + 1] ?? (s.repeat === 'all' ? s.queue[0] : undefined))));
  const [lyricsDone, setLyricsDone] = useState(false);
  const [endingSoon, setEndingSoon] = useState(false);
  useEffect(() => {
    const end = lastLineEnd(lyrics);
    const check = () => {
      const now = nowMs();
      const dur = durationMs();
      setLyricsDone(end > 0 && now >= end);
      setEndingSoon(dur > 30_000 && dur - now <= LAST_SECONDS_MS);
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [lyrics, nowMs, durationMs]);
  return { next: next && !next.item.Radio ? { key: next.key, item: next.item } : null, lyricsDone, endingSoon };
}

/** 1 while the part under the lyrics is on screen. */
function onScreen(endY: SharedValue<number>, height: number) {
  'worklet';
  const y = endY.get();
  return y > 0 && y + GAP + IN_LYRICS_H <= height ? 1 : 0;
}

/**
 * Under the lyrics, as one more part of them: placed where they end (`endY`, from the lyrics
 * view) in a stage `width` × `height`, lined up like the last line (`align`, `pad`).
 */
export function NextUpInLyrics({
  next,
  endY,
  align,
  pad,
  width,
  height,
}: {
  next: NextSong;
  endY: SharedValue<number>;
  align: EndAlign;
  pad: number;
  width: number;
  height: number;
}) {
  const t = useTheme();
  const style = useAnimatedStyle(() => {
    const on = onScreen(endY, height);
    return {
      opacity: t.reduceMotion ? on : withTiming(on, SWAP),
      transform: [{ translateY: Math.max(0, endY.get()) + GAP }],
    };
  });
  const right = align === 'right';
  return (
    <Animated.View style={[styles.inLyrics, { width, paddingHorizontal: pad }, style]} pointerEvents="none">
      <Animated.View
        key={next.key}
        // Floats up into place, like the desktop's.
        entering={t.reduceMotion ? FadeIn.duration(300) : FadeInUp.duration(600)}
        exiting={FadeOut.duration(300)}
        style={[styles.inRow, right && styles.rowRight, align === 'center' && styles.rowCentre]}>
        <Artwork item={next.item} size={52} rounded={7} />
        <View style={[styles.inText, right && styles.textRight]}>
          <TT variant="label" color="rgba(255,255,255,0.75)">
            Next Up
          </TT>
          <TT numberOfLines={1} style={[styles.inTitle, { fontFamily: t.fonts.black }, right && styles.textRight]}>
            {next.item.Name}
          </TT>
          <TT variant="caption" numberOfLines={1} color="rgba(255,255,255,0.8)" style={right ? styles.textRight : undefined}>
            {artistLine(next.item)}
          </TT>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/**
 * The heads-up in the top right corner (place it there): in for a few seconds, then out. Mount
 * it when it's due; it goes by itself.
 */
export function NextUpHeadsUp({ next }: { next: NextSong }) {
  const t = useTheme();
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setGone(true), HEADS_UP_MS);
    return () => clearTimeout(id);
  }, []);
  if (gone) return null;
  return (
    <Animated.View
      entering={t.reduceMotion ? FadeIn.duration(300) : FadeInRight.duration(480)}
      exiting={t.reduceMotion ? FadeOut.duration(300) : FadeOutRight.duration(420)}
      style={styles.pill}
      pointerEvents="none">
      <Artwork item={next.item} size={40} rounded={6} />
      <View style={styles.pillText}>
        <TT variant="label" color="rgba(255,255,255,0.6)">
          Next Up
        </TT>
        <TT variant="caption" numberOfLines={1} color="#FFFFFF">
          <TT variant="caption" color="#FFFFFF" style={{ fontFamily: t.fonts.bold }}>
            {next.item.Name}
          </TT>
          {`  ·  ${artistLine(next.item)}`}
        </TT>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  inLyrics: { position: 'absolute', left: 0, top: 0 },
  inRow: { flexDirection: 'row', alignItems: 'center', gap: 14, maxWidth: '90%' },
  rowRight: { alignSelf: 'flex-end', flexDirection: 'row-reverse' },
  rowCentre: { alignSelf: 'center' },
  inText: { flexShrink: 1 },
  textRight: { textAlign: 'right', alignItems: 'flex-end' },
  inTitle: { fontSize: 22, lineHeight: 27, color: '#FFFFFF', letterSpacing: -0.3 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 340,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.34)',
  },
  pillText: { flexShrink: 1 },
});
