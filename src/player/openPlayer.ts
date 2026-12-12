// Opening the full player once its background is ready: the moving cover (Kawarp) is blurred
// first, so the player arrives with it instead of the colour showing and the cover flashing in.
// Usually it's already made (the app's own backdrop blurs the same cover), and then it opens at
// once; a cover not made yet holds the player back at most a moment (prepareKawarp).
import { router } from 'expo-router';

import { useAppearance } from '@/appearance/store';
import { useAuth } from '@/auth/store';
import { localArtUri } from '@/downloads/store';
import { usePlayer } from '@/player/store';
import { prepareKawarp } from '@/spicy/Kawarp';

/** The cover the player's moving background shows (as PlayerBackdrop picks it), if it moves. */
function movingCoverUri(): string | undefined {
  if (useAppearance.getState().playerBackground !== 'moving') return undefined;
  const track = usePlayer.getState().queue[usePlayer.getState().index]?.item;
  const client = useAuth.getState().client;
  if (!track) return undefined;
  return localArtUri(track.AlbumId ?? track.Id) ?? client?.imageUrl(track, 300);
}

let opening = false;

/** Open the player (or run `open`) once its background is ready. Taps while it waits count once. */
export function openPlayerWhenReady(open: () => void = () => router.push('/player')) {
  if (opening) return;
  opening = true;
  void prepareKawarp(movingCoverUri()).finally(() => {
    opening = false;
    open();
  });
}
