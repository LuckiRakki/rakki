// Rakki stands upright, except the screens that turn with the phone: the music video screen,
// and the player and lyrics screens when Look → Now Playing → Turn for Full Screen is on.
// app.json allows every orientation (so iOS can turn at all); this keeps the other screens portrait.
//
// Screens hold turning while they're on top (useTurning). Holds are counted and the lock is set
// once the screens have settled, so going from one turning screen to another (the player to the
// lyrics) can't land on "upright" just because the old screen let go after the new one took hold.
import { useFocusEffect } from 'expo-router';
import * as ScreenOrientation from 'expo-screen-orientation';
import { useCallback } from 'react';

let holds = 0;
let applied: 'portrait' | 'turn' | null = null;
let pending = false;

function apply() {
  pending = false;
  const want = holds > 0 ? 'turn' : 'portrait';
  if (want === applied) return;
  applied = want;
  ScreenOrientation.lockAsync(
    want === 'turn' ? ScreenOrientation.OrientationLock.DEFAULT : ScreenOrientation.OrientationLock.PORTRAIT_UP,
  ).catch(() => {});
}

function settle() {
  if (pending) return;
  pending = true;
  setTimeout(apply, 0);
}

/** At launch: every screen upright. */
export function lockPortrait() {
  holds = 0;
  applied = null;
  settle();
}

/** This screen turns with the phone while it's the one on top (and `on`): portrait or either
 *  landscape, as the phone is held (iPhone's default: never upside down). */
export function useTurning(on = true) {
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      holds++;
      settle();
      return () => {
        holds = Math.max(0, holds - 1);
        settle();
      };
    }, [on]),
  );
}
