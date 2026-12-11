// The browse screen: the rail on the left, and the page it's on (Home, Search, Your Library,
// Radio, Settings). Back goes to Home first, then leaves the app.
import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { BackHandler, View } from 'react-native';

import { FocusScope } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { Rail } from '~/tv/Rail';
import { useShell } from '~/tv/shell';
import { Home } from '~/sections/Home';
import { Library } from '~/sections/Library';
import { Radio } from '~/sections/Radio';
import { Search } from '~/sections/Search';
import { Settings } from '~/sections/Settings';

export default function Browse() {
  const section = useShell((s) => s.section);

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

  return (
    <FocusScope>
      <View style={{ flex: 1 }}>
        <TVFocusGuideView autoFocus style={{ flex: 1 }}>
          {section === 'home' ? (
            <Home />
          ) : section === 'search' ? (
            <Search />
          ) : section === 'library' ? (
            <Library />
          ) : section === 'radio' ? (
            <Radio />
          ) : (
            <Settings />
          )}
        </TVFocusGuideView>
        <Rail />
      </View>
    </FocusScope>
  );
}
