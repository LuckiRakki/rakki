// Screen sleep on the TV: the player keeps the screen on, so Google TV's screensaver (Backdrop)
// doesn't come up over it 10 minutes after the last button press. Same API as the phone's
// (src/lib/keepAwake.ts), but the hold is put on again whenever Rakki comes back to the front and
// once a minute while held: the keep-screen-on flag lives on Android's window, and a window made
// again (Rakki back from another app or input) starts without it, while expo-keep-awake still
// thinks it's on and never sets it again.
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useEffect } from 'react';
import { AppState } from 'react-native';

export type AwakeScreen = 'lyrics' | 'video' | 'videoPlaying';

const held: Record<AwakeScreen, number> = { lyrics: 0, video: 0, videoPlaying: 0 };
const tag = (screen: AwakeScreen) => `rakki.awake.${screen}`;
const REAPPLY_MS = 60_000;

/** Drop and take the hold again, so expo-keep-awake sets the flag on the window it has now. */
async function reapply(screen: AwakeScreen) {
  try {
    await deactivateKeepAwake(tag(screen));
    if (held[screen] > 0) await activateKeepAwakeAsync(tag(screen));
  } catch {}
}

/** Keep the screen on while this screen is showing (and `on`). */
export function useScreenAwake(screen: AwakeScreen, on = true) {
  useEffect(() => {
    if (!on) return;
    if (held[screen]++ === 0) void activateKeepAwakeAsync(tag(screen)).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void reapply(screen);
    });
    const id = setInterval(() => void reapply(screen), REAPPLY_MS);
    return () => {
      sub.remove();
      clearInterval(id);
      if (--held[screen] === 0) void deactivateKeepAwake(tag(screen)).catch(() => {});
    };
  }, [screen, on]);
}

/** At launch: let the screen sleep. */
export function resetScreenAwake() {
  void deactivateKeepAwake('rakki.awake.reset').catch(() => {});
}
