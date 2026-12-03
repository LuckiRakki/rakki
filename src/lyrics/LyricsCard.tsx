import { Ionicons } from '@/ui/Icon';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { useAppActive } from '@/lib/appActive';
import { engine } from '@/player/engine';
import { blurhashAverage } from '@/lib/blurhash';
import { tileColor } from '@/lib/color';
import { creditLine, useLyrics } from '@/lyrics/fetch';
import { useLyricsOffset } from '@/lyrics/offset';
import { pickLyrics } from '@/lyrics/LyricsStage';
import { T } from '@/ui/T';
import { makeStyles, useTheme } from '@/ui/theme';

const CARD_HEIGHT = 340;

/**
 * Spotify's lyrics card under the full player: the album's colour, the lines around the one
 * being sung (sung lines white, upcoming lines dark), easing along as the song plays. Tap it
 * for the full lyrics screen. Renders nothing for songs without lyrics.
 */
export function LyricsCard({ track, on = true }: { track: BaseItem; on?: boolean }) {
  const timing = useLyricsOffset(track.Id);
  const t = useTheme();
  const styles = useStyles();
  const client = useAuth((s) => s.client);
  const { data } = useLyrics(track.Id);
  const lyrics = pickLyrics(data, 'regular');
  const lineY = useRef<number[]>([]);
  const offset = useSharedValue(0);

  const lines = useMemo(() => lyrics?.lines.filter((l) => l.text.trim()) ?? [], [lyrics]);
  const synced = !!lyrics?.isSynced;
  // The song's lyrics timing offset (Lyrics → timing), so the card matches the lyrics screen.
  const current = useCurrentLine(synced ? lines : null, timing, on);

  // Keep one sung line above the current one in view.
  useEffect(() => {
    const target = lineY.current[Math.max(0, current - 1)] ?? 0;
    offset.set(withTiming(-target, { duration: t.reduceMotion ? 0 : 380 }));
  }, [current, offset, t.reduceMotion]);

  const scroll = useAnimatedStyle(() => ({ transform: [{ translateY: offset.get() }] }));

  if (!lyrics || lines.length === 0) return null;

  const color = tileColor(blurhashAverage(client?.blurhash(track)), track.Id);
  const credit = creditLine(lyrics);

  return (
    <Pressable
      onPress={() => router.push('/lyrics')}
      accessibilityLabel="Open lyrics"
      style={({ pressed }) => [styles.card, { backgroundColor: color, opacity: pressed ? 0.9 : 1 }]}>
      <View style={styles.head}>
        <T style={styles.title}>Lyrics</T>
        <View style={styles.expand}>
          <Ionicons name="expand" size={16} color="#fff" />
        </View>
      </View>
      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Animated.View style={scroll}>
          {lines.map((line, i) => (
            <T
              key={i}
              onLayout={(e) => {
                lineY.current[i] = e.nativeEvent.layout.y;
              }}
              style={[styles.line, { color: !synced || i <= current ? '#fff' : 'rgba(0,0,0,0.7)' }]}>
              {line.text}
            </T>
          ))}
        </Animated.View>
      </View>
      {credit ? (
        <T numberOfLines={1} style={[styles.credit, { fontSize: t.size(11) }]}>
          {credit}
        </T>
      ) : null}
    </Pressable>
  );
}

/**
 * The line being sung (-1 before the first). It checks the position four times a second but
 * redraws the card only when the line changes (redrawing every line of the card at every check
 * kept native memory growing while the player was open; 2026-12 performance logs).
 */
function useCurrentLine(lines: { startMs: number }[] | null, offsetMs: number, on: boolean): number {
  const lineAt = (ms: number) => {
    let at = -1;
    if (lines) for (let i = 0; i < lines.length && lines[i].startMs <= ms; i++) at = i;
    return at;
  };
  const [current, setCurrent] = useState(() => lineAt(engine.getProgress().position * 1000 - offsetMs));
  const active = useAppActive();
  useEffect(() => {
    const check = () => setCurrent(lineAt(engine.getProgress().position * 1000 - offsetMs));
    check();
    if (!active || !on || !lines) return;
    const id = setInterval(check, 250);
    return () => clearInterval(id);
    // lineAt only reads `lines`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, offsetMs, active, on]);
  return current;
}

const useStyles = makeStyles((t) => ({
  card: {
    height: CARD_HEIGHT,
    borderRadius: t.radius.card,
    padding: t.space.lg,
    overflow: 'hidden',
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: t.space.md },
  title: { fontFamily: t.fonts.bold, fontSize: t.size(16), color: '#fff' },
  expand: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: {
    fontFamily: t.fonts.bold,
    fontSize: t.size(21),
    lineHeight: t.size(28),
    marginBottom: t.space.sm,
  },
  credit: { marginTop: t.space.sm, color: 'rgba(255,255,255,0.75)', fontFamily: t.fonts.medium },
}));
