// Playing from the TV's pages: the songs an item stands for, then the player (on a TV you
// usually want to see what's playing, and the lyrics).
import { router } from 'expo-router';

import type { BaseItem } from '@/api/jellyfin';
import { tracksOf } from '@/library/actions';
import { usePlayer, type QueueSource } from '@/player/store';
import { showToast } from '@/ui/overlays';

export function sourceOf(item: BaseItem): QueueSource | undefined {
  switch (item.Type) {
    case 'MusicAlbum':
      return { type: 'album', id: item.Id, name: item.Name };
    case 'Playlist':
      return { type: 'playlist', id: item.Id, name: item.Name };
    case 'MusicArtist':
      return { type: 'artist', id: item.Id, name: item.Name };
    default:
      return undefined;
  }
}

/** Play a list of songs from `index` (a page's songs), and show the player. */
export function playSongs(songs: BaseItem[], index: number, source?: QueueSource, opts: { shuffle?: boolean; open?: boolean } = {}) {
  if (!songs.length) return;
  usePlayer.getState().playQueue(songs, { startIndex: opts.shuffle ? undefined : index, shuffle: opts.shuffle ?? false, source });
  if (opts.open !== false) router.push('/player');
}

/** Play (or shuffle) everything an album, playlist or artist stands for. */
export async function playItem(item: BaseItem, opts: { shuffle?: boolean; open?: boolean } = {}) {
  try {
    const songs = await tracksOf(item);
    if (!songs.length) {
      showToast('Nothing to play here yet');
      return;
    }
    playSongs(songs, 0, sourceOf(item), opts);
  } catch {
    showToast(`Couldn’t play “${item.Name}”`);
  }
}
