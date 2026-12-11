// The navigation rail down the left of the browse screen. Closed it's icons; moving onto it
// opens it over the page with the names. Moving up and down switches the page under it (as
// across Google TV); the bottom shows what's playing, and Select there opens the player.
import { router } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { useShell, type Section } from '~/tv/shell';
import { TT, TV } from '~/tv/ui';

const INK = '#0B0B0D';

const ITEMS: { key: Section; icon: React.ComponentProps<typeof Ionicons>['name']; label: string }[] = [
  { key: 'search', icon: 'search', label: 'Search' },
  { key: 'home', icon: 'home', label: 'Home' },
  { key: 'library', icon: 'library', label: 'Your Library' },
  { key: 'radio', icon: 'radio', label: 'Radio' },
  { key: 'settings', icon: 'settings-outline', label: 'Settings' },
];

/** Moving through the rail switches the page after this pause (so passing by doesn't load each). */
const SWITCH_MS = 220;

export function Rail() {
  const t = useTheme();
  const section = useShell((s) => s.section);
  const [open, setOpen] = useState(false);
  const width = useSharedValue(TV.rail);
  const panel = useAnimatedStyle(() => ({ width: width.get() }));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    width.set(withTiming(open ? TV.railOpen : TV.rail, { duration: t.reduceMotion ? 0 : 200 }));
  }, [open, width, t.reduceMotion]);
  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  const go = (key: Section, now = false) => {
    clearTimeout(timer.current ?? undefined);
    if (now) useShell.getState().setSection(key);
    else timer.current = setTimeout(() => useShell.getState().setSection(key), SWITCH_MS);
  };

  return (
    <TVFocusGuideView autoFocus style={styles.guide} onFocusEnter={() => {
        useShell.setState({ railFocused: true });
        setOpen(true);
      }}
      onFocusLeave={() => {
        useShell.setState({ railFocused: false });
        setOpen(false);
      }}>
      <Animated.View style={[styles.panel, panel]}>
        {open ? (
          <LinearGradient
            colors={['rgba(8,8,10,0.94)', 'rgba(8,8,10,0.82)', 'rgba(8,8,10,0)']}
            locations={[0, 0.72, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[StyleSheet.absoluteFill, { right: -80 }]}
            pointerEvents="none"
          />
        ) : null}
        <View style={styles.items}>
          {ITEMS.map((it) => {
            const current = it.key === section;
            return (
              <Focus
                key={it.key}
                ring={false}
                grow={1}
                onFocus={() => go(it.key)}
                onPress={() => go(it.key, true)}
                accessibilityLabel={it.label}>
                {(focused) => (
                  <View style={[styles.item, focused && styles.itemFocused]}>
                    <Ionicons name={it.icon} size={22} color={focused ? INK : current ? t.colors.text : t.colors.textMuted} />
                    {open ? (
                      <TT variant="bodyStrong" numberOfLines={1} color={focused ? INK : current ? t.colors.text : t.colors.textSecondary}>
                        {it.label}
                      </TT>
                    ) : null}
                    {current && !focused && !open ? <View style={[styles.dot, { backgroundColor: t.colors.accentText }]} /> : null}
                  </View>
                )}
              </Focus>
            );
          })}
        </View>
        <NowPlayingItem open={open} />
      </Animated.View>
    </TVFocusGuideView>
  );
}

/** The song playing, at the bottom of the rail: Select opens the player. */
function NowPlayingItem({ open }: { open: boolean }) {
  const t = useTheme();
  const track = usePlayer((s) => s.queue[s.index]?.item);
  const playing = usePlayer((s) => s.playing);
  if (!track) return null;
  return (
    <View style={styles.bottom}>
      <Focus ring={false} grow={1} onPress={() => router.push('/player')} accessibilityLabel="Now Playing">
        {(focused) => (
          <View style={[styles.item, styles.playing, focused && styles.itemFocused]}>
            <View>
              <Artwork item={track} size={32} rounded={5} />
              {playing ? (
                <View style={[styles.live, { backgroundColor: t.colors.accent }]}>
                  <Ionicons name="volume-high" size={9} color={t.colors.onAccent} />
                </View>
              ) : null}
            </View>
            {open ? (
              <View style={{ flex: 1 }}>
                <TT variant="bodyStrong" numberOfLines={1} color={focused ? INK : t.colors.text}>
                  {track.Name}
                </TT>
                <TT variant="caption" numberOfLines={1} color={focused ? 'rgba(11,11,13,0.7)' : t.colors.textMuted}>
                  {track.Radio ? 'Radio' : (track.AlbumArtist ?? track.Artists?.[0] ?? '')}
                </TT>
              </View>
            ) : null}
          </View>
        )}
      </Focus>
    </View>
  );
}

const styles = StyleSheet.create({
  guide: { position: 'absolute', left: 0, top: 0, bottom: 0, zIndex: 10 },
  panel: { flex: 1, paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY },
  items: { gap: 6 },
  item: {
    height: 46,
    marginLeft: 22,
    marginRight: 14,
    paddingHorizontal: 13,
    borderRadius: 23,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  itemFocused: { backgroundColor: '#FFFFFF' },
  dot: { position: 'absolute', left: 3, width: 4, height: 4, borderRadius: 2 },
  bottom: { flex: 1, justifyContent: 'flex-end' },
  playing: { height: 52, paddingHorizontal: 7, borderRadius: 12 },
  live: { position: 'absolute', right: -4, bottom: -4, width: 15, height: 15, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
});
