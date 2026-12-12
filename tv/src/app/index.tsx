// The browse screen: the tabs across the top, the page they're on (Search, Home, Your Library,
// Radio, Settings) under them, and the mini player down the left. Back goes to Home first, then
// leaves the app.
//
// Each page is its own focus area under the tabs, so Down from the tabs always lands in the page
// (on what you had focused there) and Up from a page's top row reaches the tabs. Pages stay
// mounted once shown (the rest are made in the background shortly after launch): switching is a
// short slide and fade between two pages that already exist, from the side the tab is on. A
// hidden page can't take focus.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/ui/theme';
import { FocusScope } from '~/tv/Focus';
import { MiniPlayer } from '~/tv/MiniPlayer';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { PageShown, SECTIONS, useShell, type Section } from '~/tv/shell';
import { TopBar } from '~/tv/TopBar';
import { MOTION, TV } from '~/tv/ui';
import { Home } from '~/sections/Home';
import { Library } from '~/sections/Library';
import { Radio } from '~/sections/Radio';
import { Search } from '~/sections/Search';
import { Settings } from '~/sections/Settings';

const PAGES: { key: Section; render: () => ReactNode }[] = [
  { key: 'home', render: () => <Home /> },
  { key: 'search', render: () => <Search /> },
  { key: 'library', render: () => <Library /> },
  { key: 'radio', render: () => <Radio /> },
  { key: 'settings', render: () => <Settings /> },
];

/** After launch, the other pages are made in the background so the first visit is quick too. */
const WARM_MS = 2500;
/** How far a page slides in from. */
const SLIDE = 28;
const UP = 1;

type Focusable = View & { requestTVFocus?: () => void };

export default function Browse() {
  const section = useShell((s) => s.section);
  const [made, setMade] = useState<Set<Section>>(() => new Set(['home', section]));
  const pages = useRef(new Map<Section, Focusable | null>());
  if (!made.has(section)) setMade(new Set([...made, section]));

  // Which way the new page comes from: the side its tab is on.
  const [move, setMove] = useState({ section, from: 0 });
  if (move.section !== section) setMove({ section, from: Math.sign(SECTIONS.indexOf(section) - SECTIONS.indexOf(move.section)) });

  useEffect(() => {
    const id = setTimeout(() => setMade(new Set(PAGES.map((p) => p.key))), WARM_MS);
    return () => clearTimeout(id);
  }, []);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (useShell.getState().section === 'home') return false;
        useShell.getState().setSection('home');
        return true;
      });
      return () => sub.remove();
    }, []),
  );

  // Belt and braces: Down on the tabs always gets you into the page, even if Android's own
  // focus search found nothing there.
  useTVEventHandler((e: HWEvent) => {
    if (e.eventType !== 'down' || e.eventKeyAction !== UP || !useShell.getState().navFocused) return;
    setTimeout(() => {
      const shell = useShell.getState();
      if (shell.navFocused) pages.current.get(shell.section)?.requestTVFocus?.();
    }, 120);
  });

  return (
    <FocusScope>
      <View style={{ flex: 1 }}>
        {PAGES.filter((p) => made.has(p.key)).map((p) => (
          <Page
            key={p.key}
            shown={p.key === section}
            from={move.from}
            guideRef={(v) => {
              pages.current.set(p.key, v);
            }}>
            {p.render()}
          </Page>
        ))}
        <MiniPlayer onLeaveRight={() => pages.current.get(useShell.getState().section)?.requestTVFocus?.()} />
        <TopBar />
      </View>
    </FocusScope>
  );
}

/**
 * One kept page. Shown, it slides and fades in; hidden, it fades out quickly and then stops
 * drawing (display: none on a plain View: TVFocusGuideView puts its own display after the style
 * it's given, so display: 'none' there never hid anything, 1.1.0's stacked pages).
 */
function Page({ shown, from, guideRef, children }: { shown: boolean; from: number; guideRef: (v: Focusable | null) => void; children: ReactNode }) {
  const t = useTheme();
  const [drawn, setDrawn] = useState(shown);
  if (shown && !drawn) setDrawn(true);
  const k = useSharedValue(shown ? 1 : 0);
  const shift = useSharedValue(0);
  useEffect(() => {
    if (shown) {
      shift.set(from * SLIDE);
      k.set(t.reduceMotion ? 1 : withTiming(1, { duration: MOTION.enter, easing: Easing.out(Easing.cubic) }));
      return;
    }
    k.set(t.reduceMotion ? 0 : withTiming(0, { duration: MOTION.leave, easing: Easing.in(Easing.quad) }));
    // Gone: it stops drawing once it has faded.
    const id = setTimeout(() => setDrawn(false), t.reduceMotion ? 0 : MOTION.leave + 20);
    return () => clearTimeout(id);
  }, [shown, from, k, shift, t.reduceMotion]);
  const style = useAnimatedStyle(() => ({
    opacity: k.get(),
    transform: [{ translateX: shown ? (1 - k.get()) * shift.get() : 0 }],
  }));

  return (
    <PageShown.Provider value={shown}>
      <Animated.View style={[styles.page, style, !drawn && styles.hidden]}>
        <TVFocusGuideView ref={guideRef} autoFocus focusable={shown} style={styles.fill}>
          {children}
        </TVFocusGuideView>
      </Animated.View>
    </PageShown.Provider>
  );
}

const styles = StyleSheet.create({
  page: { position: 'absolute', left: TV.pageLeft, top: TV.nav, right: 0, bottom: 0, overflow: 'hidden' },
  hidden: { display: 'none' },
  fill: { flex: 1 },
});
