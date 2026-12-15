// The mini player down the left of the browse screen: the whole side is what's playing. Closed,
// it's the cover with a thin progress line under it; move Left onto it and a floating card slides
// in over the page (the album's colour washing down a dark card: cover, song, the progress bar,
// then Like, Previous, Play / Pause, Next and Open Player in one row), landing on Play / Pause.
// Inside, the arrows move freely; it closes only on Back, Up out of it, or Right from its
// right-hand edge (Open Player or the cover).
import { useEffect, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { setLiked } from '@/library/actions';
import { artistLine } from '@/lib/items';
import { usePlayer } from '@/player/store';
import { useProgressFill } from '@/player/useProgress';
import { Artwork } from '@/ui/Artwork';
import { useAuth } from '@/auth/store';
import { artColor } from '@/lib/blurhash';
import { LinearGradient } from 'expo-linear-gradient';
import { openPlayer } from '@/ui/nav';
import { useTheme } from '@/ui/theme';
import { IconButton } from '~/tv/Buttons';
import { Focus, Ring } from '~/tv/Focus';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { SeekBar } from '~/tv/SeekBar';
import { MOTION, TT, TV } from '~/tv/ui';

const DOWN = 0;
/** The controls Right leaves the card from (nothing of the card is right of them). */
const RIGHT_EDGE = new Set(['mini:open', 'mini:cover']);
/** Focus that arrived this recently came with the press itself (it moved there, it wasn't there). */
const ARRIVED_MS = 180;
const COVER_SMALL = 52;
/** Open: a floating card over the page. */
const CARD_W = 340;
const CARD_MARGIN = 14;
const PAD = 26;
const INNER = CARD_W - PAD * 2;
const COVER_BIG = 196;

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
  const client = useAuth((st) => st.client);
  const [open, setOpen] = useState(false);
  // Play / Pause has taken focus since opening: only then does the closed cover stop being
  // focusable (taking focus away from the view that has it would drop focus out of the panel).
  const [landed, setLanded] = useState(false);
  const inside = useRef(false);
  const play = useRef<Focusable>(null);
  const k = useSharedValue(0);
  useEffect(() => {
    k.set(withTiming(open ? 1 : 0, { duration: t.reduceMotion ? 0 : open ? MOTION.enter : MOTION.leave + 40, easing: Easing.out(Easing.cubic) }));
  }, [open, k, t.reduceMotion]);

  // Opened: Play / Pause takes focus (once it's there).
  useEffect(() => {
    if (!open) return;
    const id = setTimeout(() => play.current?.requestTVFocus?.(), 30);
    return () => clearTimeout(id);
  }, [open]);

  // Which control has focus, and since when. 1.5.0 compared focus before and after the key's
  // release, but focus had already moved on the press, so any Right (Play to Next) "found
  // nothing" and closed the card.
  const at = useRef({ memo: '', since: 0 });
  const [focused] = useState(() => (memo: string) => () => {
    at.current = { memo, since: Date.now() };
  });
  // Right from the right-hand edge goes back to the page (the card keeps Right inside itself).
  useTVEventHandler((e: HWEvent) => {
    if (!inside.current || e.eventType !== 'right' || e.eventKeyAction !== DOWN) return;
    const { memo, since } = at.current;
    if (RIGHT_EDGE.has(memo) && Date.now() - since > ARRIVED_MS) onLeaveRight();
  });
  // Back closes it (focus goes back to the page).
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!inside.current) return false;
      onLeaveRight();
      return true;
    });
    return () => sub.remove();
  }, [open, onLeaveRight]);

  // Slides and fades (transforms only): the old panel grew in width, which laid out the whole
  // screen again on every frame of the opening.
  const card = useAnimatedStyle(() => ({
    opacity: interpolate(k.get(), [0, 0.5], [0, 1], 'clamp'),
    transform: [{ translateX: (1 - k.get()) * -(CARD_W * 0.35) }, { scale: 0.96 + k.get() * 0.04 }],
  }));
  const closed = useAnimatedStyle(() => ({ opacity: 1 - k.get() }));
  const tint = artColor(client?.blurhash(track), '#2a2a30');

  return (
    <TVFocusGuideView
      style={[styles.guide, { width: open ? CARD_W + CARD_MARGIN * 2 : TV.pageLeft }]}
      // Open, Left, Right and Down stay inside (Right leaves from the edge, above); Up leaves.
      trapFocusLeft={open}
      trapFocusRight={open}
      trapFocusDown={open}
      onFocusEnter={() => {
        inside.current = true;
        setOpen(true);
      }}
      onFocusLeave={() => {
        inside.current = false;
        setOpen(false);
        setLanded(false);
      }}>
      {open ? (
        <Animated.View style={[styles.card, card]}>
          {/* The album's colour washing down from the top of a dark card. */}
          <LinearGradient colors={[tint, '#101014']} locations={[0, 0.62]} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={styles.body}>
            <View style={styles.head}>
              <View style={[styles.dot, { backgroundColor: playing ? t.colors.accent : t.colors.textMuted }]} />
              <TT variant="label" color="rgba(255,255,255,0.75)">
                {radio ? 'On the Radio' : playing ? 'Now Playing' : 'Paused'}
              </TT>
            </View>
            <Focus ring={false} grow={1.03} memo="mini:cover" onFocus={focused('mini:cover')} onPress={() => openPlayer()} accessibilityLabel="Open Player">
              {(focused) => (
                <View style={styles.coverWrap}>
                  <Artwork item={track} size={COVER_BIG} rounded={16} style={styles.shadow} />
                  {focused ? <Ring radius={16} /> : null}
                </View>
              )}
            </Focus>
            <TT variant="heading" numberOfLines={1} style={styles.center}>
              {track.Name}
            </TT>
            <TT variant="caption" numberOfLines={1} color="rgba(255,255,255,0.7)" style={[styles.center, { marginTop: 2 }]}>
              {radio ? 'Radio' : artistLine(track)}
            </TT>
            {radio ? null : (
              <View style={{ marginTop: 14 }}>
                <SeekBar width={INNER} onFocus={focused('mini:seek')} />
              </View>
            )}
            <View style={styles.controls}>
              {radio ? null : (
                <IconButton icon={liked ? 'heart' : 'heart-outline'} label={liked ? 'Liked' : 'Like'} active={liked} size={42} memo="mini:like" onFocus={focused('mini:like')} onPress={() => void setLiked(track, !liked)} />
              )}
              {radio ? null : <IconButton icon="play-skip-back" label="Previous" size={46} memo="mini:prev" onFocus={focused('mini:prev')} onPress={() => usePlayer.getState().previous()} />}
              <IconButton
                ref={play}
                icon={playing ? (radio ? 'stop' : 'pause') : 'play'}
                busy={buffering}
                label={playing ? (radio ? 'Stop' : 'Pause') : 'Play'}
                primary
                size={62}
                memo="mini:play"
                onFocus={() => {
                  focused('mini:play')();
                  setLanded(true);
                }}
                onPress={() => usePlayer.getState().toggle()}
              />
              {radio ? null : <IconButton icon="play-skip-forward" label="Next" size={46} memo="mini:next" onFocus={focused('mini:next')} onPress={() => usePlayer.getState().next()} />}
              <IconButton icon="expand" label="Open Player" size={42} memo="mini:open" onFocus={focused('mini:open')} onPress={() => openPlayer()} />
            </View>
          </View>
        </Animated.View>
      ) : null}
      {!open || !landed ? (
        <Focus ring={false} grow={1.06} memo="mini:closed" onPress={() => openPlayer()} accessibilityLabel={`Now Playing, ${track.Name}`} style={styles.closedSpot}>
          {(focused) => (
            <Animated.View style={[styles.closed, closed]}>
              <View>
                <Artwork item={track} size={COVER_SMALL} rounded={12} style={styles.shadow} />
                {focused ? <Ring radius={12} /> : null}
              </View>
              <ProgressLine width={COVER_SMALL - 8} playing={playing} />
            </Animated.View>
          )}
        </Focus>
      ) : null}
    </TVFocusGuideView>
  );
}

/** The thin line under the closed cover: how far into the song. */
function ProgressLine({ width, playing }: { width: number; playing: boolean }) {
  const t = useTheme();
  const fill = useProgressFill();
  // Slid, not resized: an animated width lays out the whole screen again on every frame (on
  // Lucki's TV that alone kept the UI thread at ~45 ms a frame while a song played).
  const filled = useAnimatedStyle(() => ({ transform: [{ translateX: (Math.max(0, Math.min(1, fill.get())) - 1) * width }] }));
  return (
    <View style={{ width, height: 3, borderRadius: 2, marginTop: 10, backgroundColor: 'rgba(255,255,255,0.2)', overflow: 'hidden' }}>
      <Animated.View style={[{ width, height: 3, borderRadius: 2, backgroundColor: playing ? t.colors.accentText : t.colors.textMuted }, filled]} />
    </View>
  );
}

const styles = StyleSheet.create({
  guide: { position: 'absolute', left: 0, top: TV.nav, bottom: 0, zIndex: 9 },
  card: {
    position: 'absolute',
    left: CARD_MARGIN,
    top: 4,
    bottom: CARD_MARGIN,
    width: CARD_W,
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#101014',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  body: { flex: 1, paddingHorizontal: PAD, paddingTop: 18 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  coverWrap: { marginTop: 18, marginBottom: 16, alignSelf: 'center' },
  center: { textAlign: 'center', flexShrink: 0 },
  closedSpot: { position: 'absolute', left: (TV.pageLeft - COVER_SMALL) / 2, top: 12 },
  closed: { alignItems: 'center', padding: 0 },
  shadow: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10 },
});
