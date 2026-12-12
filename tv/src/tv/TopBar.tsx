// The tabs across the top of the browse screen: Search, Home, Your Library and Radio on the left,
// Settings on the right (what's playing is the mini player down the left, MiniPlayer.tsx). Moving along them switches the page under them (as
// across Google TV); Down goes into the page. The page you're on keeps a little accent bar under
// its name, and a focused tab turns white, so you always see both where you are and where you'd go.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { useShell, type Section } from '~/tv/shell';
import { MOTION, TT, TV } from '~/tv/ui';

const INK = '#0B0B0D';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

const LEFT: { key: Section; icon: IconName; label?: string; name: string }[] = [
  { key: 'search', icon: 'search', name: 'Search' },
  { key: 'home', icon: 'home', label: 'Home', name: 'Home' },
  { key: 'library', icon: 'library', label: 'Your Library', name: 'Your Library' },
  { key: 'radio', icon: 'radio', label: 'Radio', name: 'Radio' },
];

/** Moving along the tabs switches the page after this pause (so passing by doesn't switch each). */
const SWITCH_MS = 160;

export function TopBar() {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(timer.current ?? undefined), []);

  const go = (key: Section, now = false) => {
    clearTimeout(timer.current ?? undefined);
    if (now) useShell.getState().setSection(key);
    else timer.current = setTimeout(() => useShell.getState().setSection(key), SWITCH_MS);
  };

  return (
    <TVFocusGuideView
      autoFocus
      style={styles.guide}
      onFocusEnter={() => useShell.setState({ navFocused: true })}
      onFocusLeave={() => useShell.setState({ navFocused: false })}>
      {/* A soft shade so the tabs read over any cover, fading into the page. */}
      <LinearGradient colors={['rgba(6,6,8,0.6)', 'rgba(6,6,8,0)']} style={styles.shade} pointerEvents="none" />
      <View style={styles.row}>
        <View style={styles.group}>
          {LEFT.map((it) => (
            <Tab key={it.key} section={it.key} icon={it.icon} label={it.label} name={it.name} onFocus={() => go(it.key)} onPress={() => go(it.key, true)} />
          ))}
        </View>
        <View style={styles.group}>
          <Tab section="settings" icon="settings-outline" name="Settings" onFocus={() => go('settings')} onPress={() => go('settings', true)} />
        </View>
      </View>
    </TVFocusGuideView>
  );
}

function Tab({ section, icon, label, name, onFocus, onPress }: { section: Section; icon: IconName; label?: string; name: string; onFocus: () => void; onPress: () => void }) {
  const t = useTheme();
  const current = useShell((s) => s.section === section);
  const mark = useSharedValue(current ? 1 : 0);
  useEffect(() => {
    mark.set(withTiming(current ? 1 : 0, { duration: t.reduceMotion ? 0 : MOTION.enter, easing: Easing.out(Easing.cubic) }));
  }, [current, mark, t.reduceMotion]);
  const markStyle = useAnimatedStyle(() => ({ opacity: mark.get(), transform: [{ scaleX: 0.3 + 0.7 * mark.get() }] }));
  return (
    <Focus ring={false} grow={1.06} memo={`tab:${section}`} onFocus={onFocus} onPress={onPress} accessibilityLabel={name}>
      {(focused) => {
        const ink = focused ? INK : current ? t.colors.text : t.colors.textSecondary;
        return (
          <View style={[styles.tab, !label && styles.iconTab, focused && styles.tabFocused]}>
            <Ionicons name={icon} size={18} color={ink} />
            {label ? (
              <TT variant="bodyStrong" color={ink}>
                {label}
              </TT>
            ) : null}
            <Animated.View style={[styles.mark, { backgroundColor: focused ? 'transparent' : t.colors.accentText }, markStyle]} />
          </View>
        );
      }}
    </Focus>
  );
}

const styles = StyleSheet.create({
  guide: { position: 'absolute', left: 0, right: 0, top: 0, height: TV.nav, zIndex: 10 },
  shade: { position: 'absolute', left: 0, right: 0, top: 0, height: TV.nav + 10 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: TV.pageLeft + TV.content, paddingRight: TV.edgeX, paddingTop: 10 },
  group: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tab: { height: 38, paddingHorizontal: 16, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconTab: { width: 38, paddingHorizontal: 0, justifyContent: 'center' },
  tabFocused: { backgroundColor: '#FFFFFF' },
  mark: { position: 'absolute', bottom: -5, alignSelf: 'center', left: '30%', right: '30%', height: 3, borderRadius: 2 },
});
