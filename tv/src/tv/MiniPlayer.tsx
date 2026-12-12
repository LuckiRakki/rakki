// The mini player down the left of the browse screen: the whole side is what's playing. Closed,
// it's the cover with a thin progress line under it; move Left onto it and it opens over the
// page into a little player (cover, song, play controls, the progress bar, Like and Open Player),
// landing on Play / Pause. Right (from its right-hand edge) or Up leaves it, and it closes again.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { setLiked } from '@/library/actions';
import { artistLine } from '@/lib/items';
import { usePlayer } from '@/player/store';
import { useProgressFill } from '@/player/useProgress';
import { Artwork } from '@/ui/Artwork';
import { openPlayer } from '@/ui/nav';
import { useTheme } from '@/ui/theme';
import { IconButton, PillButton } from '~/tv/Buttons';
import { Focus, Ring, focusedNowRef } from '~/tv/Focus';
import { Frost, usePrepareFrost } from '~/tv/Frost';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { SeekBar } from '~/tv/SeekBar';
import { MOTION, TT, TV } from '~/tv/ui';

const UP = 1;
const COVER_SMALL = 52;
const COVER_BIG = 168;
const INNER = TV.miniOpen - 48;

type Focusable = View & { requestTVFocus?: () => void };

export function MiniPlayer({ onLeaveRight }: { onLeaveRight: () => void }) {
  const track = usePlayer((s) => s.queue[s.index]?.item);
  if (!track) return null;
  return <Mini track={track} onLeaveRight={onLeaveRight} />;
}

function Mini({ track, onLeaveRight }: { track: BaseItem; onLeaveRight: () => void }) {
  const t = useTheme();
  const playing = usePlayer((s) => s.playing);
  const buffering = usePlayer((s) => s.buffering);
  const radio = !!track.Radio;
  const liked = track.UserData?.IsFavorite ?? false;
  const [open, setOpen] = useState(false);
  // Play / Pause has taken focus since opening: only then does the closed cover stop being
  // focusable (taking focus away from the view that has it would drop focus out of the panel).
  const [landed, setLanded] = useState(false);
  const inside = useRef(false);
  const play = useRef<Focusable>(null);
  const k = useSharedValue(0);
  const leaveMs = t.reduceMotion ? 0 : MOTION.leave + 40;
  useEffect(() => {
    k.set(withTiming(open ? 1 : 0, { duration: t.reduceMotion ? 0 : open ? MOTION.enter : leaveMs, easing: Easing.out(Easing.cubic) }));
  }, [open, k, t.reduceMotion, leaveMs]);
  // The glass is drawn only while the panel is open or closing (closed, it's just the cover).
  usePrepareFrost();
  const [glassOn, setGlassOn] = useState(false);
  useEffect(() => {
    if (open) return;
    const id = setTimeout(() => setGlassOn(false), leaveMs + 60);
    return () => clearTimeout(id);
  }, [open, leaveMs]);

  // Opened: Play / Pause takes focus (once it's there).
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => play.current?.requestTVFocus?.(), 30);
    return () => clearTimeout(id);
  }, [open]);

  // Right on its right-hand edge (where Android finds nothing further right) goes back to the page.
  useTVEventHandler((e: HWEvent) => {
    if (!inside.current || e.eventType !== 'right' || e.eventKeyAction !== UP) return;
    const before = focusedNowRef();
    setTimeout(() => {
      if (inside.current && focusedNowRef() === before) onLeaveRight();
    }, 120);
  });

  const panel = useAnimatedStyle(() => ({ width: interpolate(k.get(), [0, 1], [TV.pageLeft, TV.miniOpen]) }));
  const back = useAnimatedStyle(() => ({ opacity: k.get() }));
  const closed = useAnimatedStyle(() => ({ opacity: 1 - k.get() }));
  const body = useAnimatedStyle(() => ({ opacity: interpolate(k.get(), [0.4, 1], [0, 1], 'clamp'), transform: [{ translateX: (1 - k.get()) * -16 }] }));

  return (
    <TVFocusGuideView
      style={styles.guide}
      onFocusEnter={() => {
        inside.current = true;
        setOpen(true);
        setGlassOn(true);
      }}
      onFocusLeave={() => {
        inside.current = false;
        setOpen(false);
        setLanded(false);
      }}>
      <Animated.View style={[styles.panel, panel]}>
        {/* Open: glass over the page (the moving background, frosted; see tv/Frost.tsx). */}
        <Animated.View style={[StyleSheet.absoluteFill, styles.glass, { borderColor: t.glass.kind === 'clear' ? 'rgba(255,255,255,0.14)' : t.glass.line }, back]} pointerEvents="none">
          {glassOn ? <Frost top={TV.nav} /> : null}
        </Animated.View>
        {open ? (
          <Animated.View style={[styles.body, body]}>
            <TT variant="label">{radio ? 'On the Radio' : 'Now Playing'}</TT>
            <Focus ring={false} grow={1.03} memo="mini:cover" onPress={() => openPlayer()} accessibilityLabel="Open Player">
              {(focused) => (
                <View style={{ marginTop: 12, alignSelf: 'center' }}>
                  <Artwork item={track} size={COVER_BIG} rounded={12} />
                  {focused ? <Ring radius={12} /> : null}
                </View>
              )}
            </Focus>
            <TT variant="heading" numberOfLines={2} style={{ marginTop: 14 }}>
              {track.Name}
            </TT>
            <TT variant="caption" numberOfLines={1} style={{ marginTop: 2 }}>
              {radio ? 'Radio' : artistLine(track)}
            </TT>
            <View style={styles.controls}>
              {radio ? null : <IconButton icon="play-skip-back" label="Previous" size={44} memo="mini:prev" onPress={() => usePlayer.getState().previous()} />}
              <IconButton
                ref={play}
                icon={playing ? (radio ? 'stop' : 'pause') : 'play'}
                busy={buffering}
                label={playing ? (radio ? 'Stop' : 'Pause') : 'Play'}
                primary={t.appearance.pauseStyle === 'circle'}
                size={54}
                memo="mini:play"
                onFocus={() => setLanded(true)}
                onPress={() => usePlayer.getState().toggle()}
              />
              {radio ? null : <IconButton icon="play-skip-forward" label="Next" size={44} memo="mini:next" onPress={() => usePlayer.getState().next()} />}
            </View>
            {radio ? null : <SeekBar width={INNER} />}
            <View style={styles.actions}>
              {radio ? null : (
                <IconButton icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Liked' : 'Like'} active={liked} size={44} memo="mini:like" onPress={() => void setLiked(track, !liked)} />
              )}
              <PillButton icon="expand" label="Open Player" memo="mini:open" onPress={() => openPlayer()} />
            </View>
          </Animated.View>
        ) : null}
        {!open || !landed ? (
          <Focus ring={false} grow={1.06} memo="mini:closed" onPress={() => openPlayer()} accessibilityLabel={`Now Playing, ${track.Name}`} style={styles.closedSpot}>
            {() => (
              <Animated.View style={[styles.closed, closed]}>
                <Artwork item={track} size={COVER_SMALL} rounded={10} style={styles.shadow} />
                <ProgressLine width={COVER_SMALL} playing={playing} />
              </Animated.View>
            )}
          </Focus>
        ) : null}
      </Animated.View>
    </TVFocusGuideView>
  );
}

/** The thin line under the closed cover: how far into the song. */
function ProgressLine({ width, playing }: { width: number; playing: boolean }) {
  const t = useTheme();
  const fill = useProgressFill();
  const filled = useAnimatedStyle(() => ({ width: Math.max(0, Math.min(1, fill.get())) * width }));
  return (
    <View style={{ width, height: 3, borderRadius: 2, marginTop: 10, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
      <Animated.View style={[{ height: 3, borderRadius: 2, backgroundColor: playing ? t.colors.accentText : t.colors.textMuted }, filled]} />
    </View>
  );
}

const styles = StyleSheet.create({
  guide: { position: 'absolute', left: 0, top: TV.nav, bottom: 0, zIndex: 9 },
  panel: { flex: 1, overflow: 'hidden', borderTopRightRadius: 18, borderBottomRightRadius: 18 },
  glass: { overflow: 'hidden', borderTopRightRadius: 18, borderBottomRightRadius: 18, borderRightWidth: StyleSheet.hairlineWidth },
  body: { position: 'absolute', left: 24, top: 8, width: INNER },
  closedSpot: { position: 'absolute', left: (TV.pageLeft - COVER_SMALL) / 2, top: 12 },
  closed: { alignItems: 'center' },
  shadow: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14, marginTop: 10, marginBottom: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
});
