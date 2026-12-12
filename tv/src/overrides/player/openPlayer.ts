// Opening the player once its background is ready, on the TV. The TV player's background is the
// lyrics' (Spicy: the cover through Kawarp at the lyrics style's Blur), not the phone's Moving
// cover, so this blurs that one first; the player then fades in with it already there instead of
// the dark showing and the cover flashing in. A cover blurred before (the mini player, the app's
// backdrop, the last song) opens at once; a new one holds the player back at most a moment.
import { Image } from 'expo-image';
import { router } from 'expo-router';

import { useAuth } from '@/auth/store';
import { useLyricsStyle } from '@/lyrics/style';
import { usePlayer } from '@/player/store';
import { useSettings } from '@/settings/store';
import { prepareKawarp } from '@/spicy/Kawarp';

/** The cover the TV player's background shows (as tv/src/app/player.tsx picks it), if any. */
export function playerBackdropUri(): string | undefined {
  if (useSettings.getState().lyricsMode !== 'spicy') return undefined;
  const p = usePlayer.getState();
  const track = p.queue[p.index]?.item;
  if (!track) return undefined;
  if (track.Radio) return track.Radio.coverUrl ?? track.Radio.imageUri;
  return useAuth.getState().client?.imageUrl(track, 300);
}

let opening = false;

/** Open the player (or run `open`) once its background is ready. Presses while it waits count once. */
export function openPlayerWhenReady(open: () => void = () => router.push('/player')) {
  if (opening) return;
  opening = true;
  // The TV has little memory to spare (1.75 GB, ~250 MB free on Lucki's): let go of the covers
  // the pages behind decoded; they come back from the disk cache when shown again.
  void Image.clearMemoryCache().catch(() => {});
  void prepareKawarp(playerBackdropUri(), useLyricsStyle.getState().backdropBlur).finally(() => {
    opening = false;
    open();
  });
}
