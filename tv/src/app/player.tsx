// Now Playing, across the whole TV: Kawarp's flowing cover behind, the cover, the song and the
// controls on the left, the lyrics (Spicy or Regular) on the right with their look picked top
// right, or the visualizer for a song without them. After a few seconds without a button
// everything but the lyrics fades and they move to the middle (no lyrics: the cover grows);
// any button brings it all back. Back closes it.
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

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
import { RegularLyricsView } from '@/lyrics/RegularLyricsView';
import { sleepSheet, useSleepLabel, useSleepTimer } from '@/player/sleep';
import { usePlayer } from '@/player/store';
import { useSettings } from '@/settings/store';
import { SpicyBackdrop } from '@/spicy/Backdrop';
import { SpicyLyrics } from '@/spicy/SpicyLyrics';
import { Artwork } from '@/ui/Artwork';
import { FadeColor } from '@/ui/FadeColor';
import { Marquee } from '@/ui/Marquee';
import { SoundGraph } from '@/ui/SoundGraph';
import { openMenu, useOverlays } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { IconButton } from '~/tv/Buttons';
import { LyricsOptions } from '~/tv/LyricsOptions';
import { FocusScope } from '~/tv/Focus';
import { TVFocusGuideView, useTVEventHandler } from '~/tv/platform';
import { SeekBar } from '~/tv/SeekBar';
import { TT, TV } from '~/tv/ui';

/** How long the controls stay after the last button. */
const IDLE_MS = 6000;
const HIDE = { duration: 700, easing: Easing.inOut(Easing.cubic) };
const SHOW = { duration: 300, easing: Easing.out(Easing.cubic) };
/** The left column, and the cover in it with and without the controls. */
const COLUMN = 300;
const ART_SMALL = 196;
const ART_BIG = 300;
const ANCHOR = 0.4;

export default function PlayerScreen() {
  const track = usePlayer((s) => s.queue[s.index]?.item);
  // The queue ran out or was cleared: nothing to show.
  useEffect(() => {
    if (!track && router.canGoBack()) router.back();
  }, [track]);
  if (!track) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  return <NowPlaying track={track} />;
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
  const { data } = useLyrics(radio ? undefined : track.Id);
  const lyrics = radio ? null : pickLyrics(data, mode);
  const hasWords = !!lyrics?.lines.some((l) => l.text.trim());
  const offset = useLyricsOffset(radio ? undefined : track.Id);
  const clock = useMemo(() => createPlaybackClock(), []);
  const timed = useMemo(() => (offset ? { nowMs: () => clock.nowMs() - offset, durationMs: clock.durationMs } : clock), [clock, offset]);
  const p = usePlayer.getState;
  const liked = track.UserData?.IsFavorite ?? false;
  const sleepLabel = useSleepLabel();
  const sleepOn = useSleepTimer((s) => !!(s.endsAt || s.endOfSong));
  const sleepMinutes = sleepLabel?.endsWith(' min') ? sleepLabel.slice(0, -4) : undefined;

  // Idle: no button for a while. Any button wakes it.
  const [pressedAt, setPressedAt] = useState(0);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setIdle(true), IDLE_MS);
    return () => clearTimeout(id);
  }, [pressedAt]);
  useTVEventHandler(() => {
    setIdle(false);
    setPressedAt(Date.now());
  });
  const shown = useSharedValue(1);
  useEffect(() => {
    shown.set(t.reduceMotion ? (idle ? 0 : 1) : withTiming(idle ? 0 : 1, idle ? HIDE : SHOW));
  }, [idle, shown, t.reduceMotion]);

  // With lyrics: idle, everything but the lyrics fades and they move to the middle. Without:
  // the cover is drawn big and scaled down while the controls show; the song moves with it.
  const lyricsOn = hasWords && !!lyrics;
  const grows = !lyricsOn;
  const areaTop = TV.edgeY;
  const areaH = height - TV.edgeY * 2;
  const textH = 58;
  const controlsH = radio ? 72 : 168;
  const shownH = ART_SMALL + 18 + textH + controlsH;
  const hiddenH = ART_BIG + 22 + textH;
  const topShown = areaTop + (areaH - shownH) / 2;
  const topHidden = grows ? areaTop + (areaH - hiddenH) / 2 : topShown + (ART_SMALL - ART_BIG) / 2;
  const artMove = topShown + ART_SMALL / 2 - (topHidden + ART_BIG / 2);
  const textMove = topShown + ART_SMALL + 18 - (topHidden + ART_BIG + 22);
  const artStyle = useAnimatedStyle(() => ({
    opacity: grows ? 1 : shown.get(),
    transform: [{ translateY: (grows ? shown.get() : 1) * artMove }, { scale: 1 + (grows ? shown.get() : 1) * (ART_SMALL / ART_BIG - 1) }],
  }));
  const textStyle = useAnimatedStyle(() => ({
    opacity: grows ? 1 : shown.get(),
    transform: [{ translateY: (grows ? shown.get() : 1) * textMove }],
  }));
  const controlsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shown.get(), [0.5, 1], [0, 1], 'clamp'),
    transform: [{ translateY: (1 - shown.get()) * 16 }],
  }));
  const optionsStyle = useAnimatedStyle(() => ({ opacity: interpolate(shown.get(), [0.5, 1], [0, 1], 'clamp') }));

  const left = TV.edgeX + 16;
  const stageLeft = left + COLUMN + 56;
  const stageW = width - stageLeft - TV.edgeX;
  // Idle, the lyrics slide to the middle of the screen (a move, so they aren't laid out again).
  const toMiddle = (width - stageW) / 2 - stageLeft;
  const stageStyle = useAnimatedStyle(() => ({ transform: [{ translateX: lyricsOn ? (1 - shown.get()) * toMiddle : 0 }] }));
  const backdrop = radio ? (track.Radio?.coverUrl ?? track.Radio?.imageUri) : client?.imageUrl(track, 300);
  const tint = artColor(client?.blurhash(track));
  const circle = t.appearance.pauseStyle === 'circle';

  return (
    <FocusScope>
      <View style={styles.root}>
        {mode === 'spicy' ? <SpicyBackdrop uri={backdrop} /> : <FadeColor color={t.tint(tint)} />}

        <Animated.View style={[styles.stage, { left: stageLeft, width: stageW }, stageStyle]} pointerEvents="none">
          {lyricsOn && lyrics ? (
            mode === 'spicy' ? (
              <SpicyLyrics
                key={`${track.Id}:${lyrics.kind}`}
                lyrics={lyrics}
                nowMs={timed.nowMs}
                durationMs={timed.durationMs}
                onSeek={(ms) => p().seek(ms / 1000)}
                layout={{ anchor: ANCHOR, fadeTop: 40, fadeBottom: 60 }}
              />
            ) : (
              <RegularLyricsView
                key={`${track.Id}:${lyrics.kind}`}
                lyrics={lyrics}
                nowMs={timed.nowMs}
                onSeek={(ms) => p().seek(ms / 1000)}
                anchor={ANCHOR}
                fadeColor={t.tint(tint)}
                fadeTop={40}
                fadeBottom={60}
              />
            )
          ) : (
            <View style={styles.center}>
              <SoundGraph width={Math.max(1, stageW)} height={Math.round(Math.min(height * 0.5, 260))} />
            </View>
          )}
        </Animated.View>

        <TVFocusGuideView autoFocus style={[styles.column, { left, width: COLUMN }]}>
          <Animated.View style={[styles.abs, { top: topHidden, left: (COLUMN - ART_BIG) / 2 }, artStyle]}>
            <Artwork item={track} size={ART_BIG} style={styles.art} />
          </Animated.View>
          <Animated.View style={[styles.abs, { top: topHidden + ART_BIG + 22, width: COLUMN }, textStyle]}>
            <Marquee text={track.Name} style={{ fontFamily: t.fonts.black, fontSize: 24, color: t.colors.text }} center />
            <TT variant="bodyStrong" numberOfLines={1} color={t.colors.textSecondary} style={{ textAlign: 'center', marginTop: 4 }}>
              {radio ? 'Radio' : artistLine(track)}
            </TT>
          </Animated.View>
          <Animated.View style={[styles.abs, { top: topShown + ART_SMALL + 18 + textH, width: COLUMN, gap: 10 }, controlsStyle]}>
            {radio ? null : <SeekBar width={COLUMN} />}
            <View style={styles.transport}>
              {radio ? null : <IconButton icon="shuffle" label={shuffle ? 'Shuffle, On' : 'Shuffle'} active={shuffle} size={44} memo="shuffle" onPress={() => p().toggleShuffle()} />}
              {radio ? null : <IconButton icon="play-skip-back" label="Previous" size={48} memo="previous" onPress={() => p().previous()} />}
              <IconButton
                icon={playing ? (radio ? 'stop' : 'pause') : 'play'}
                busy={buffering}
                label={playing ? (radio ? 'Stop' : 'Pause') : 'Play'}
                primary={circle}
                size={60}
                preferred
                memo="play"
                onPress={() => p().toggle()}
              />
              {radio ? null : <IconButton icon="play-skip-forward" label="Next" size={48} memo="next" onPress={() => p().next()} />}
              {radio ? null : (
                <IconButton
                  icon="repeat"
                  label={`Repeat, ${repeat === 'off' ? 'Off' : repeat === 'one' ? 'One' : 'On'}`}
                  active={repeat !== 'off'}
                  badge={repeat === 'one' ? '1' : undefined}
                  size={44}
                  memo="repeat"
                  onPress={() => p().cycleRepeat()}
                />
              )}
            </View>
            {radio ? null : (
              <View style={styles.extras}>
                <IconButton icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Liked' : 'Like'} active={liked} size={44} memo="like" onPress={() => void setLiked(track, !liked)} />
                <IconButton
                  icon="add-circle-outline"
                  label="Add to Playlist"
                  size={44}
                  memo="add-to"
                  onPress={() => useOverlays.getState().openAddToPlaylist([track], track.Name)}
                />
                <IconButton
                  icon={sleepOn ? 'moon' : 'moon-outline'}
                  label={sleepLabel ? `Sleep Timer, ${sleepLabel}` : 'Sleep Timer'}
                  active={sleepOn}
                  badge={sleepMinutes}
                  size={44}
                  memo="sleep"
                  onPress={() => useOverlays.getState().openOptions(sleepSheet(sleepOn))}
                />
                <IconButton icon="list" label="Up Next" size={44} memo="queue" onPress={() => router.push('/queue')} />
                <IconButton icon="ellipsis-horizontal" label="More" size={44} memo="more" onPress={() => openMenu(track, { fromPlayer: true })} />
              </View>
            )}
          </Animated.View>
        </TVFocusGuideView>

        {/* The lyrics' look, top right, away from the player's buttons; it fades with them. */}
        {lyricsOn ? (
          <Animated.View style={[styles.options, optionsStyle]}>
            <LyricsOptions />
          </Animated.View>
        ) : null}
      </View>
    </FocusScope>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  column: { position: 'absolute', top: 0, bottom: 0 },
  abs: { position: 'absolute' },
  art: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  extras: { flexDirection: 'row', justifyContent: 'center', gap: 8, marginTop: 2 },
  stage: { position: 'absolute', top: 0, bottom: 0 },
  options: { position: 'absolute', top: TV.edgeY, right: TV.edgeX },
  center: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' },
});
