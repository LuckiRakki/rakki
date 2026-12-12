// The browse screen: the rail on the left, and the page it's on (Home, Search, Your Library,
// Radio, Settings). Back goes to Home first, then leaves the app.
//
// Each page is its own focus area starting right of the closed rail, so Right from the rail
// always lands in the page (and on what you had focused there). Pages stay mounted once shown
// (the rest are mounted in the background shortly after launch), so switching pages is just
// showing one and hiding another; a hidden page can't take focus.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';

import { FocusScope } from '~/tv/Focus';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { Rail } from '~/tv/Rail';
import { PageShown, useShell, type Section } from '~/tv/shell';
import { TV } from '~/tv/ui';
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
const UP = 1;

type Focusable = View & { requestTVFocus?: () => void };

export default function Browse() {
  const section = useShell((s) => s.section);
  const [made, setMade] = useState<Set<Section>>(() => new Set(['home', section]));
  const pages = useRef(new Map<Section, Focusable | null>());
  if (!made.has(section)) setMade(new Set([...made, section]));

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

  // Belt and braces: Right on the rail always gets you into the page, even if Android's own
  // focus search found nothing there.
  useTVEventHandler((e: HWEvent) => {
    if (e.eventType !== 'right' || e.eventKeyAction !== UP || !useShell.getState().railFocused) return;
    setTimeout(() => {
      const shell = useShell.getState();
      if (shell.railFocused) pages.current.get(shell.section)?.requestTVFocus?.();
    }, 120);
  });

  return (
    <FocusScope>
      <View style={{ flex: 1 }}>
        {PAGES.filter((p) => made.has(p.key)).map((p) => {
          const shown = p.key === section;
          return (
            <PageShown.Provider key={p.key} value={shown}>
              {/* Hidden on a plain View: TVFocusGuideView puts its own display: 'flex' after
                  the style it's given, so display: 'none' there never hid anything (1.1.0). */}
              <View style={[styles.page, !shown && styles.hidden]}>
                <TVFocusGuideView
                  ref={(v: Focusable | null) => {
                    pages.current.set(p.key, v);
                  }}
                  autoFocus
                  focusable={shown}
                  style={styles.fill}>
                  {p.render()}
                </TVFocusGuideView>
              </View>
            </PageShown.Provider>
          );
        })}
        <Rail />
      </View>
    </FocusScope>
  );
}

const styles = StyleSheet.create({
  page: { position: 'absolute', left: TV.pageLeft, top: 0, right: 0, bottom: 0 },
  hidden: { display: 'none' },
  fill: { flex: 1 },
});
