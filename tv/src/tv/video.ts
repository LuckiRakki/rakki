// Playing music videos on the TV: the song pauses (it comes back after), the video screen opens
// with a fresh Up next (more by the same artist, then anything new).
import { router } from 'expo-router';

import type { BaseItem } from '@/api/jellyfin';
import { isOffline } from '@/lib/online';
import { holdForVideo } from '@/player/store';
import { showToast } from '@/ui/overlays';
import { useVideoSession } from '@/video/session';

export async function playVideo(video: BaseItem) {
  if (isOffline()) {
    showToast('Music videos need your server');
    return;
  }
  await holdForVideo();
  useVideoSession.getState().play(video);
  router.push('/video');
}
