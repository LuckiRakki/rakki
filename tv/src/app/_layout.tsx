import { QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { DarkTheme, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { LogBox, ScrollView, Text, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { queryClient } from '@/api/queries';
import { launchFonts } from '@/appearance/fonts';
import { useAppearance } from '@/appearance/store';
import { useAuth } from '@/auth/store';
import { startCompanionSync, syncLastfmKey } from '@/lib/companion';
import { watchServer } from '@/lib/online';
import { logErrorNow } from '@/perf/log';
import { startPlaylistCache } from '@/library/playlistCache';
import { sendKeptListens } from '@/player/offlineListens';
import { startRemoteCommands } from '@/player/remote';
import { restoreQueue } from '@/player/store';
import { watchRadio } from '@/radio/live';
import { startStationSync } from '@/radio/stationSync';
import { ensureSearchIndex } from '@/search/index';
import { loadRecentSearches } from '@/search/recent';
import { checkForUpdate } from '@/lib/updates';
import { useLyricsStyle } from '@/lyrics/style';
import { prefetchMusicVideos } from '@/video/musicVideos';
import { backdropScreenLayout, useBackdropClock } from '@/ui/AppBackdrop';
import { ICON_FONT } from '@/ui/Icon';
import { useModalTracker } from '@/ui/nav';
import { useTheme } from '@/ui/theme';
import { ThemeProvider as RakkiThemeProvider } from '@/ui/ThemeProvider';
import { PillButton } from '~/tv/Buttons';
import { useMediaKeys } from '~/tv/keys';
import { MenuHost } from '~/tv/Menu';
import { AddToPlaylistHost, OptionsHost } from '~/tv/Panel';
import { ToastHost } from '~/tv/Toast';
import { TV } from '~/tv/ui';
import { FrameMeter } from '~/tv/FrameMeter';
import { startCrashWatch } from '~/tv/crash';
import { startPageCache } from '~/tv/homeCache';
import { CrashReportHost } from '~/tv/CrashReport';

// Crash reports: a crash from here on is written down, and last run's is shown (tv/crash.ts).
startCrashWatch();
startPageCache();
// Rakki TV Dev: no warning banner over the TV (the warnings are in Metro's log on the PC).
if (__DEV__) LogBox.ignoreAllLogs();
SplashScreen.preventAutoHideAsync();

/**
 * Something threw while drawing: say so, with the error and a way to try again, instead of
 * closing the app; the error goes to the server's log too. Plain styles: the theme may be
 * what broke.
 */
function CrashScreen({ error, retry }: { error: Error; retry: () => void }) {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => {});
  }, []);
  return (
    <View style={{ flex: 1, backgroundColor: '#0B0B0D', paddingHorizontal: TV.edgeX + 40, paddingTop: TV.edgeY + 40 }}>
      <Text style={{ color: '#fff', fontSize: 30, fontWeight: '800' }}>Something went wrong</Text>
      <Text style={{ color: '#bbb', fontSize: 17, marginTop: 10 }}>Rakki hit an error drawing this screen. It has been sent to your server&apos;s log.</Text>
      <ScrollView style={{ marginTop: 20, maxHeight: 180, backgroundColor: '#18181b', borderRadius: 12, padding: 16 }}>
        <Text style={{ color: '#ddd', fontSize: 14, fontFamily: 'monospace' }}>{error.message}</Text>
      </ScrollView>
      <View style={{ marginTop: 24, flexDirection: 'row' }}>
        <PillButton label="Try Again" icon="refresh" onPress={retry} preferred />
      </View>
    </View>
  );
}

class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    void logErrorNow(error.message, error.stack);
  }

  render() {
    const { error } = this.state;
    if (error) return <CrashScreen error={error} retry={() => this.setState({ error: null })} />;
    return this.props.children;
  }
}

/** expo-router's own boundary for routes (errors inside a screen). */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void logErrorNow(error.message, error.stack);
  }, [error]);
  return <CrashScreen error={error} retry={() => void retry()} />;
}

export default function RootLayout() {
  const [fonts] = useState(() => ({ ...launchFonts(useAppearance.getState().font), ...ICON_FONT }));
  const [fontsLoaded] = useFonts(fonts);
  const status = useAuth((s) => s.status);
  const signedIn = useAuth((s) => s.session !== null);

  useEffect(() => {
    void useAuth.getState().load();
  }, []);

  const ready = fontsLoaded && status === 'ready';
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);

  if (!ready) return null;

  return (
    <AppErrorBoundary>
      <RakkiThemeProvider>
        <AppShell signedIn={signedIn} />
      </RakkiThemeProvider>
    </AppErrorBoundary>
  );
}

function AppShell({ signedIn }: { signedIn: boolean }) {
  const t = useTheme();
  useModalTracker();
  useBackdropClock();
  useMediaKeys();

  const serverUrl = useAuth((s) => s.session?.serverUrl ?? null);
  useEffect(() => {
    watchServer(serverUrl);
  }, [serverUrl]);

  const userId = useAuth((s) => s.session?.userId);
  useEffect(() => {
    if (!userId) return;
    loadRecentSearches(userId);
    restoreQueue(userId);
    void sendKeptListens();
    void syncLastfmKey();
    // Your phone and desktop can see and control the TV, like any Rakki (player/remote.ts).
    startRemoteCommands();
    // Radio stations you added on your other Rakki apps (radio/stationSync.ts).
    const client = useAuth.getState().client;
    if (client) void startStationSync(client);
    // Menus offer a song's music video from what's already loaded.
    prefetchMusicVideos();
    // Which songs each playlist has (Add to Playlist's ticks), kept in step.
    startPlaylistCache();
  }, [userId]);

  // Over-the-air updates (like the phone's): a new one downloads in the background and Rakki
  // offers to restart into it (lib/updates.ts; published by tv.yml on the "tv" channel).
  useEffect(() => {
    void checkForUpdate();
  }, []);

  // Settings → Performance → Background: Still Blur stops the player's background too (1.3.2 set
  // only the app's, so a TV already on Still gets the player's matched here).
  useEffect(() => {
    if (useAppearance.getState().playerMotion === 0) useLyricsStyle.getState().set('backdropMotion', 0);
  }, []);

  useEffect(() => {
    watchRadio();
    startCompanionSync();
  }, []);

  // The fuzzy-search index (typos), once the first pages have loaded.
  useEffect(() => {
    if (!signedIn) return;
    const id = setTimeout(() => void ensureSearchIndex(), 10000);
    return () => clearTimeout(id);
  }, [signedIn]);

  const navTheme = {
    ...DarkTheme,
    colors: { ...DarkTheme.colors, background: t.colors.bg, card: t.colors.bg, primary: t.colors.accent, text: t.colors.text, border: 'transparent' },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: t.colors.bg }}>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider value={navTheme}>
          <StatusBar hidden />
          <Stack
            screenLayout={backdropScreenLayout}
            screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: t.colors.page } }}>
            <Stack.Protected guard={signedIn}>
              <Stack.Screen name="index" />
              <Stack.Screen name="album/[id]" />
              <Stack.Screen name="artist/[id]" />
              <Stack.Screen name="playlist/[id]" />
              <Stack.Screen name="genre/[name]" />
              <Stack.Screen name="player" />
              <Stack.Screen name="queue" />
              <Stack.Screen name="video" />
              <Stack.Screen name="devices" />
              <Stack.Screen name="add-account" />
            </Stack.Protected>
            <Stack.Protected guard={!signedIn}>
              <Stack.Screen name="login" />
            </Stack.Protected>
          </Stack>
          <MenuHost />
          <OptionsHost />
          <AddToPlaylistHost />
          <CrashReportHost />
          <ToastHost />
          <FrameMeter />
        </ThemeProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}
