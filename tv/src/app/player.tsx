// Now Playing, across the whole TV, laid out like the desktop's full-screen lyrics: Kawarp's
// flowing cover behind, the cover and the song centred in a column on the left with the
// controls under them, and the lyrics (Spicy or Regular) on the right. A song without lyrics
// moves the column to the middle, as the desktop's does. After a few seconds without a button
// the controls fade and drop away and the cover grows into their space, so only the cover, the
// song and the lyrics stay (like the phone's sideways player); any button brings them back, and
// the press that wakes them only wakes them. Back closes it.
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, interpolate, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { setLiked } from '@/library/actions';
import { artColor } from '@/lib/blurhash';
import { artistLine } from '@/lib/items';
import { useScreenAwake } from '@/lib/keepAwake';
import { createPlaybackClock } from '@/lyrics/clock';
import { useLyrics } from '@/lyrics/fetch';
import { pickLyrics } from '@/lyrics/LyricsStage';
import { useLyricsOffset } from '@/lyrics/offset';
import { useLyricsOutro } from '@/lyrics/outro';
import { RegularLyricsView } from '@/lyrics/RegularLyricsView';
import { sleepSheet, useSleepLabel, useSleepTimer } from '@/player/sleep';
import { usePlayer } from '@/player/store';
import { useSettings } from '@/settings/store';
import { SpicyBackdrop } from '@/spicy/Backdrop';
import { SpicyLyrics } from '@/spicy/SpicyLyrics';
import { Artwork } from '@/ui/Artwork';
import { FadeColor } from '@/ui/FadeColor';
import { openMenu, useOverlays } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { IconButton } from '~/tv/Buttons';
import { FocusScope } from '~/tv/Focus';
import { NextUpHeadsUp, NextUpInLyrics, useNextUp, type EndAlign } from '~/tv/NextUp';
import { usePerformance } from '~/tv/performance';
import { useProgressFill } from '@/player/useProgress';
import { TVFocusGuideView, useTVEventHandler } from '~/tv/platform';
import { SeekBar } from '~/tv/SeekBar';
import { useShell } from '~/tv/shell';
import { TT, TV } from '~/tv/ui';

/** How long the controls stay after the last button. */
const IDLE_MS = 5000;
/** Going idle is slow and soft; coming back is quick (the remote wants an answer). */
const HIDE = { duration: 800, easing: Easing.inOut(Easing.cubic) };
const SHOW = { duration: 420, easing: Easing.out(Easing.cubic) };
/** The column moving to the middle (no lyrics) or back. */
const MOVE = { duration: 700, easing: Easing.inOut(Easing.cubic) };
/** The song's lines settling when a new song's title takes another line. */
const SETTLE = { duration: 300, easing: Easing.out(Easing.cubic) };
/** Between the column and the lyrics; cover to song; song to controls. */
const GUTTER = 36;
const ART_GAP = 18;
const CTRL_GAP = 20;
/** Progress When Idle → Under Cover: the extra room under the cover for the line. */
const BAR_ROOM = 14;
/** The smallest the cover gets to make room for the controls. */
const ART_MIN = 120;
/** Where the sung line sits, down the lyrics. */
const ANCHOR = 0.42;
/** The lyrics' stage ends this far above the bottom edge. */
const STAGE_BOTTOM = 12;
/** A press this soon after waking the controls only woke them. */
const WAKE_SWALLOW_MS = 450;

/** How long after the player opens the browse screen behind it is unloaded (its fade is done). */
const UNLOAD_AFTER_MS = 600;

export default function PlayerScreen() {
  // Once the player is fully in, the browse screen behind lets go of everything (Lucki's TV has
  // little memory to spare); leaving starts bringing it back before the player fades out.
  useFocusEffect(
    useCallback(() => {
      const id = setTimeout(() => {
        useShell.setState({ playerOpen: true });
        setTimeout(() => void Image.clearMemoryCache().catch(() => {}), 400);
      }, UNLOAD_AFTER_MS);
      return () => {
        clearTimeout(id);
        useShell.setState({ playerOpen: false });
      };
    }, []),
  );
  const track = usePlayer((s) => s.queue[s.index]?.item);
  // The queue ran out or was cleared: nothing to show.
  useEffect(() => {
    if (!track && router.canGoBack()) router.back();
  }, [track]);
  if (!track) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  return <NowPlaying track={track} />;
}

/** A measured height: set at once the first time, then eased (a new title taking another line). */
function measure(sv: SharedValue<number>, seen: SharedValue<boolean>) {
  return (e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    if (!seen.get()) {
      seen.set(true);
      sv.set(h);
    } else if (Math.abs(sv.get() - h) > 0.5) sv.set(withTiming(h, SETTLE));
  };
}

function NowPlaying({ track }: { track: BaseItem }) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  useScreenAwake('lyrics');
  const client = useAuth((s) => s.client);
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const shuffle = usePlayer((s) => s.shuffle);
  const repeat = usePlayer((s) => s.repeat);
  const mode = useSettings((s) => s.lyricsMode);
  const radio = !!track.Radio;
  const query = useLyrics(radio ? undefined : track.Id);
  const lyrics = radio ? null : pickLyrics(query.data, mode);
  const hasWords = !!lyrics?.lines.some((l) => l.text.trim());
  const offset = useLyricsOffset(radio ? undefined : track.Id);
  const clock = useMemo(() => createPlaybackClock(), []);
  const timed = useMemo(() => (offset ? { nowMs: () => clock.nowMs() - offset, durationMs: clock.durationMs } : clock), [clock, offset]);
  const p = usePlayer.getState;
  const liked = track.UserData?.IsFavorite ?? false;
  const sleepLabel = useSleepLabel();
  const sleepOn = useSleepTimer((s) => !!(s.endsAt || s.endOfSong));
  const sleepMinutes = sleepLabel?.endsWith(' min') ? sleepLabel.slice(0, -4) : undefined;

  // Idle: no button for a while. Any button wakes it; the press that wakes it does nothing else
  // (OK on a hidden Pause shouldn't pause the song).
  const [pressedAt, setPressedAt] = useState(0);
  const [idle, setIdle] = useState(false);
  const idleNow = useRef(false);
  const swallowUntil = useRef(0);
  useEffect(() => {
    const id = setTimeout(() => {
      idleNow.current = true;
      setIdle(true);
    }, IDLE_MS);
    return () => clearTimeout(id);
  }, [pressedAt]);
  useTVEventHandler(() => {
    if (idleNow.current) swallowUntil.current = Date.now() + WAKE_SWALLOW_MS;
    idleNow.current = false;
    setIdle(false);
    setPressedAt(Date.now());
  });
  const press = (fn: () => void) => () => {
    if (Date.now() < swallowUntil.current) return;
    fn();
  };
  const shown = useSharedValue(1);
  useEffect(() => {
    // The cover moving is the player's own motion: it glides even with fewer animations (it's
    // only a transform, nothing to lay out).
    shown.set(withTiming(idle ? 0 : 1, idle ? HIDE : SHOW));
  }, [idle, shown]);

  // No lyrics (once that's known; while they load the column stays where it was): the column
  // moves to the middle and the lyrics' side empties.
  const known = radio || query.isFetched || query.isError;
  // A long ending after the lyrics (20 s+ left, 4 s after the last line): the lyrics fade and the
  // column moves to the middle, the same look as a song without lyrics. Seeking back undoes it.
  const outro = useLyricsOutro(hasWords ? lyrics : null, timed.nowMs, timed.durationMs);
  const soloNow = radio || (known && !hasWords) || outro;
  // Once faded, the lyrics stop drawing altogether.
  const [faded, setFaded] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setFaded(outro), outro ? MOVE.duration + 100 : 0);
    return () => clearTimeout(id);
  }, [outro]);
  const lyricsGone = outro && faded;
  // Next Up: part of the Spicy lyrics once they're done, until they go; else a short heads-up
  // in the top right near the end.
  const { next, lyricsDone, endingSoon } = useNextUp(hasWords ? lyrics : null, timed.nowMs, timed.durationMs);
  const lyricsEnd = useSharedValue(-1);
  const [endAt, setEndAt] = useState<{ align: EndAlign; pad: number }>({ align: 'left', pad: 24 });
  const withLyrics = hasWords && mode === 'spicy' && !lyricsGone;
  const inLyrics = withLyrics && (lyricsDone || endingSoon);
  const headsUp = !withLyrics && endingSoon;
  const solo = useSharedValue(soloNow ? 1 : 0);
  useEffect(() => {
    if (!known) return;
    const to = soloNow ? 1 : 0;
    solo.set(withTiming(to, MOVE));
  }, [known, soloNow, solo]);

  // The column: the cover is drawn big and scaled down while the controls show; the song and the
  // controls follow it. Heights of the song's lines and of the controls are measured, so a
  // one-line title leaves the cover more room.
  const colW = Math.round(Math.min(380, (width - TV.edgeX * 2 - GUTTER) * 0.4));
  const left = TV.edgeX;
  const toMiddle = (width - colW) / 2 - left;
  const areaTop = TV.edgeY;
  const areaH = height - TV.edgeY * 2;
  const artBig = Math.round(Math.min(colW, height * 0.52));
  const metaH = useSharedValue(radio ? 50 : 100);
  const ctrlH = useSharedValue(radio ? 60 : 160);
  const metaSeen = useSharedValue(false);
  const ctrlSeen = useSharedValue(false);

  const idleProgress = usePerformance((s) => (radio ? 'off' : s.idleProgress));
  const coverBar = idleProgress === 'cover';
  // Progress Under Cover: while idle, room for the line between the cover and the song.
  const room = coverBar ? BAR_ROOM : 0;
  const columnStyle = useAnimatedStyle(() => ({ transform: [{ translateX: solo.get() * toMiddle }] }));
  const artStyle = useAnimatedStyle(() => {
    const s = shown.get();
    const m = metaH.get();
    const artS = Math.max(ART_MIN, Math.min(artBig, areaH - ART_GAP - m - CTRL_GAP - ctrlH.get()));
    const topS = areaTop + (areaH - (artS + ART_GAP + m + CTRL_GAP + ctrlH.get())) / 2;
    const topH = areaTop + (areaH - (artBig + ART_GAP + room + m)) / 2;
    const centre = topH + artBig / 2 + s * (topS + artS / 2 - (topH + artBig / 2));
    return { transform: [{ translateY: centre - artBig / 2 }, { scale: 1 + s * (artS / artBig - 1) }] };
  });
  const metaStyle = useAnimatedStyle(() => {
    const s = shown.get();
    const m = metaH.get();
    const artS = Math.max(ART_MIN, Math.min(artBig, areaH - ART_GAP - m - CTRL_GAP - ctrlH.get()));
    const topS = areaTop + (areaH - (artS + ART_GAP + m + CTRL_GAP + ctrlH.get())) / 2;
    const topH = areaTop + (areaH - (artBig + ART_GAP + room + m)) / 2;
    const atS = topS + artS + ART_GAP;
    const atH = topH + artBig + ART_GAP + room;
    return { transform: [{ translateY: atH + s * (atS - atH) }] };
  });
  const controlsStyle = useAnimatedStyle(() => {
    const s = shown.get();
    const m = metaH.get();
    const artS = Math.max(ART_MIN, Math.min(artBig, areaH - ART_GAP - m - CTRL_GAP - ctrlH.get()));
    const topS = areaTop + (areaH - (artS + ART_GAP + m + CTRL_GAP + ctrlH.get())) / 2;
    return {
      opacity: interpolate(s, [0.4, 1], [0, 1], 'clamp'),
      transform: [{ translateY: topS + artS + ART_GAP + m + CTRL_GAP + (1 - s) * 22 }],
    };
  });

  const stageLeft = left + colW + GUTTER;
  const stageW = width - stageLeft - TV.edgeX;
  const stageH = height - TV.edgeY - STAGE_BOTTOM;
  const stageStyle = useAnimatedStyle(() => ({ opacity: 1 - solo.get() }));
  const backdrop = radio ? (track.Radio?.coverUrl ?? track.Radio?.imageUri) : client?.imageUrl(track, 300);
  const tint = artColor(client?.blurhash(track));
  const circle = t.appearance.pauseStyle === 'circle';

  return (
    <FocusScope>
      <View style={styles.root}>
        {mode === 'spicy' ? <SpicyBackdrop uri={backdrop} /> : <FadeColor color={t.tint(tint)} />}

        <Animated.View style={[styles.stage, { left: stageLeft, width: stageW }, stageStyle]} pointerEvents="none">
          {hasWords && lyrics && !lyricsGone ? (
            // A new song's lyrics fade in (the old ones go at once, so two never draw together).
            <Animated.View key={`${track.Id}:${lyrics.kind}:${mode}`} entering={t.reduceMotion ? undefined : FadeIn.duration(420)} style={styles.fill}>
              {mode === 'spicy' ? (
                <SpicyLyrics
                  lyrics={lyrics}
                  nowMs={timed.nowMs}
                  durationMs={timed.durationMs}
                  onSeek={(ms) => p().seek(ms / 1000)}
                  layout={{ anchor: ANCHOR, fadeTop: 40, fadeBottom: 60 }}
                  onContentEnd={(y, align, pad) => {
                    lyricsEnd.set(y);
                    setEndAt((e) => (e.align === align && e.pad === pad ? e : { align, pad }));
                  }}
                />
              ) : (
                <RegularLyricsView
                  lyrics={lyrics}
                  nowMs={timed.nowMs}
                  onSeek={(ms) => p().seek(ms / 1000)}
                  anchor={ANCHOR}
                  fadeColor={t.tint(tint)}
                  fadeTop={40}
                  fadeBottom={60}
                />
              )}
            </Animated.View>
          ) : null}
          {next && inLyrics ? <NextUpInLyrics next={next} endY={lyricsEnd} align={endAt.align} pad={endAt.pad} width={stageW} height={stageH} /> : null}
        </Animated.View>

        <View style={styles.headsUp} pointerEvents="none">
          {next && headsUp ? <NextUpHeadsUp key={`${track.Id}:${next.key}`} next={next} /> : null}
        </View>

        {idleProgress === 'bottom' ? <IdleProgress shown={shown} width={width - TV.edgeX * 2} style={styles.idleBar} /> : null}

        <Animated.View style={[styles.column, { left, width: colW }, columnStyle]}>
          <TVFocusGuideView autoFocus style={styles.fill}>
            <Animated.View style={[styles.abs, { top: 0, left: (colW - artBig) / 2 }, artStyle]}>
              <Artwork item={track} size={artBig} style={styles.art} />
              {coverBar ? <IdleProgress shown={shown} width={artBig} style={[styles.coverBar, { top: artBig + Math.round((ART_GAP + BAR_ROOM) / 2) - 2 }]} /> : null}
            </Animated.View>

            <Animated.View style={[styles.abs, styles.meta, { top: 0, width: colW }, metaStyle]} onLayout={measure(metaH, metaSeen)}>
              <TT numberOfLines={2} style={[styles.title, { fontFamily: t.fonts.black }]}>
                {track.Name}
              </TT>
              <TT variant="bodyStrong" numberOfLines={1} color="rgba(255,255,255,0.85)" style={styles.line}>
                {radio ? 'Radio' : artistLine(track)}
              </TT>
              {!radio && track.Album ? (
                <TT variant="caption" numberOfLines={1} color="rgba(255,255,255,0.6)" style={styles.line}>
                  {track.Album}
                </TT>
              ) : null}
            </Animated.View>

            <Animated.View style={[styles.abs, styles.controls, { top: 0, width: colW }, controlsStyle]} onLayout={measure(ctrlH, ctrlSeen)}>
              {radio ? null : <SeekBar width={colW} />}
              <View style={styles.transport}>
                {radio ? null : (
                  <IconButton icon="shuffle" label={shuffle ? 'Shuffle, On' : 'Shuffle'} active={shuffle} size={44} memo="shuffle" onPress={press(() => p().toggleShuffle())} />
                )}
                {radio ? null : <IconButton icon="play-skip-back" label="Previous" size={48} memo="previous" onPress={press(() => p().previous())} />}
                <IconButton
                  icon={playing ? (radio ? 'stop' : 'pause') : 'play'}
                  busy={buffering}
                  label={playing ? (radio ? 'Stop' : 'Pause') : 'Play'}
                  primary={circle}
                  size={60}
                  preferred
                  memo="play"
                  onPress={press(() => p().toggle())}
                />
                {radio ? null : <IconButton icon="play-skip-forward" label="Next" size={48} memo="next" onPress={press(() => p().next())} />}
                {radio ? null : (
                  <IconButton
                    icon="repeat"
                    label={`Repeat, ${repeat === 'off' ? 'Off' : repeat === 'one' ? 'One' : 'On'}`}
                    active={repeat !== 'off'}
                    badge={repeat === 'one' ? '1' : undefined}
                    size={44}
                    memo="repeat"
                    onPress={press(() => p().cycleRepeat())}
                  />
                )}
              </View>
              {radio ? null : (
                <View style={styles.extras}>
                  <IconButton
                    icon={liked ? 'heart' : 'heart-outline'}
                    label={liked ? 'Liked' : 'Like'}
                    active={liked}
                    size={44}
                    memo="like"
                    onPress={press(() => void setLiked(track, !liked))}
                  />
                  <IconButton
                    icon="add-circle-outline"
                    label="Add to Playlist"
                    size={44}
                    memo="add-to"
                    onPress={press(() => useOverlays.getState().openAddToPlaylist([track], track.Name))}
                  />
                  <IconButton
                    icon={sleepOn ? 'moon' : 'moon-outline'}
                    label={sleepLabel ? `Sleep Timer, ${sleepLabel}` : 'Sleep Timer'}
                    active={sleepOn}
                    badge={sleepMinutes}
                    size={44}
                    memo="sleep"
                    onPress={press(() => useOverlays.getState().openOptions(sleepSheet(sleepOn)))}
                  />
                  <IconButton icon="list" label="Up Next" size={44} memo="queue" onPress={press(() => router.push('/queue'))} />
                  <IconButton icon="ellipsis-horizontal" label="More" size={44} memo="more" onPress={press(() => openMenu(track, { fromPlayer: true }))} />
                </View>
              )}
            </Animated.View>
          </TVFocusGuideView>
        </Animated.View>
      </View>
    </FocusScope>
  );
}

/**
 * Look → Progress When Idle: a thin line, along the bottom or under the cover, while the
 * controls are hidden (it fades in as they go). Slid, not resized (an animated width lays out
 * the whole screen every frame).
 */
function IdleProgress({ shown, width, style }: { shown: SharedValue<number>; width: number; style: StyleProp<ViewStyle> }) {
  const fill = useProgressFill();
  const bar = useAnimatedStyle(() => ({ opacity: 1 - shown.get() }));
  const filled = useAnimatedStyle(() => ({ transform: [{ translateX: (Math.max(0, Math.min(1, fill.get())) - 1) * width }] }));
  return (
    <Animated.View style={[styles.bar, style, { width }, bar]} pointerEvents="none">
      <Animated.View style={[{ width, height: '100%', backgroundColor: 'rgba(255,255,255,0.85)' }, filled]} />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  fill: { flex: 1 },
  column: { position: 'absolute', top: 0, bottom: 0 },
  abs: { position: 'absolute' },
  art: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 12 } },
  meta: { alignItems: 'center', gap: 4 },
  title: { fontSize: 26, lineHeight: 31, letterSpacing: -0.5, color: '#FFFFFF', textAlign: 'center' },
  line: { textAlign: 'center', maxWidth: '100%' },
  controls: { gap: 10 },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  extras: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 2 },
  // The lyrics stay inside the TV's safe area at the top (their first line rests there) and fade
  // out toward the bottom edge.
  stage: { position: 'absolute', top: TV.edgeY, bottom: STAGE_BOTTOM },
  bar: { position: 'absolute', height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.18)' },
  idleBar: { left: TV.edgeX, bottom: Math.round(TV.edgeY / 2) },
  coverBar: { left: 0 },
  headsUp: { position: 'absolute', top: TV.edgeY, right: TV.edgeX },
});
