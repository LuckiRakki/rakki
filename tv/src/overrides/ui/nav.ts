// Opening items on the TV (same names as the phone's src/ui/nav.ts, so shared code that opens
// pages lands on the TV's routes). Pages push over the browse screen; Back returns to it.
import { router, usePathname } from 'expo-router';
import { useEffect } from 'react';

import type { BaseItem } from '@/api/jellyfin';
import { useLibraryView, type LibraryTab } from '@/library/view';
import { openPlayerWhenReady } from '@/player/openPlayer';
import { useShell } from '~/tv/shell';

let currentPath = '/';

/** The screen showing now (the performance log notes it). */
export function currentPathname(): string {
  return currentPath;
}

/** Mounted once in the root layout. */
export function useModalTracker() {
  const pathname = usePathname();
  useEffect(() => {
    currentPath = pathname;
  }, [pathname]);
}

export function goTo(path: string) {
  router.push(path as never);
}

/** The player, once its background is ready (so it doesn't flash in). */
export function openPlayer() {
  if (currentPath === '/player') return;
  openPlayerWhenReady(() => {
    if (currentPath !== '/player') router.push('/player');
  });
}

let pendingLink: string | null = null;
export function setPendingLink(path: string) {
  pendingLink = path;
}
export function takePendingLink(): string | null {
  const link = pendingLink;
  pendingLink = null;
  return link;
}

export const openAlbum = (id: string) => goTo(`/album/${id}`);
export const openArtist = (id: string) => goTo(`/artist/${id}`);
export const openPlaylist = (id: string) => goTo(`/playlist/${id}`);
export const openGenre = (name: string) => goTo(`/genre/${encodeURIComponent(name)}`);
/** The TV shows every release on the artist's page. */
export const openReleases = (artistId: string, _kind: 'albums' | 'singles') => goTo(`/artist/${artistId}`);

/** Back to the browse screen's Library, showing the given chip. */
export function openLibrary(tab: LibraryTab) {
  useLibraryView.getState().setTab(tab);
  useShell.getState().setSection('library');
  if (router.canDismiss()) router.dismissAll();
}

/** Open whatever this item is on its own page (songs open their album). */
export function openItem(item: BaseItem) {
  switch (item.Type) {
    case 'MusicArtist':
      return openArtist(item.Id);
    case 'Playlist':
      return openPlaylist(item.Id);
    case 'Audio':
      return item.AlbumId ? openAlbum(item.AlbumId) : undefined;
    default:
      return openAlbum(item.Id);
  }
}
