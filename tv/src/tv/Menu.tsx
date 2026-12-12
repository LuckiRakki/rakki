// The long-press menu (hold Select on a song, album, playlist or artist): a panel on the right
// with what you can do to it. Back closes it, and focus goes back to what it was opened from.
// From the player's More button it also has the sleep timer and crossfade.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { addToQueue, isLiked, playNext, setLiked, startRadio, tracksOf } from '@/library/actions';
import { artistLine } from '@/lib/items';
import { displayName } from '@/lib/mixes';
import { Artwork } from '@/ui/Artwork';
import { sleepSheet, useSleepTimer } from '@/player/sleep';
import { Ionicons } from '@/ui/Icon';
import { useOverlays, type MenuContext } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { cachedMusicVideos, findVideoFor } from '@/video/musicVideos';
import { crossfadeLabel, crossfadeSheet, useCrossfade } from '~/tv/crossfade';
import { handFocusOver, PanelRow, SidePanel, useBackCloses, useGiveBack } from '~/tv/Panel';
import { playItem } from '~/tv/play';
import { playVideo } from '~/tv/video';
import { TT } from '~/tv/ui';

type Action = {
  key: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  label: string;
  detail?: string;
  /** Opens another panel in place of this one (focus moves there, not back). */
  opens?: boolean;
  run(): void | Promise<void>;
};

/** Actions that open a page take focus there; the rest give it back to what opened the menu. */
const OPENS_PAGE = new Set(['album', 'artist', 'play', 'shuffle', 'radio', 'video']);

/** An album's songs, into Add to Playlist. */
async function addAllTo(album: BaseItem) {
  const songs = await tracksOf(album).catch(() => []);
  if (songs.length) useOverlays.getState().menuToAddToPlaylist(songs, displayName(album));
}

function actionsFor(item: BaseItem, context: MenuContext | null): Action[] {
  const goAlbum = item.AlbumId ? { key: 'album', icon: 'disc-outline' as const, label: 'Go to Album', run: () => router.push(`/album/${item.AlbumId}`) } : null;
  const artistId = item.ArtistItems?.[0]?.Id ?? item.AlbumArtists?.[0]?.Id;
  const goArtist = artistId ? { key: 'artist', icon: 'person-outline' as const, label: 'Go to Artist', run: () => router.push(`/artist/${artistId}`) } : null;
  const next: Action = { key: 'next', icon: 'play-forward-outline', label: 'Play Next', run: () => playNext(item) };
  const queue: Action = { key: 'queue', icon: 'list-outline', label: 'Add to Queue', run: () => addToQueue(item) };
  const radio: Action = { key: 'radio', icon: 'radio-outline', label: 'Start Radio', run: () => startRadio(item) };
  const play: Action = { key: 'play', icon: 'play', label: 'Play', run: () => playItem(item) };
  const shuffle: Action = { key: 'shuffle', icon: 'shuffle', label: 'Shuffle', run: () => playItem(item, { shuffle: true }) };
  // The song's music video, when the library has one.
  const found = item.Type === 'Audio' ? findVideoFor(item, cachedMusicVideos()) : undefined;
  const video: Action | null = found ? { key: 'video', icon: 'film-outline', label: 'Watch Music Video', run: () => playVideo(found) } : null;
  const addTo: Action = {
    key: 'add-to',
    icon: 'add-circle-outline',
    label: 'Add to Playlist',
    opens: true,
    run: () => useOverlays.getState().menuToAddToPlaylist([item], displayName(item)),
  };
  const out: (Action | null)[] = [];
  switch (item.Type) {
    case 'Audio': {
      const liked = isLiked(item);
      const like: Action = {
        key: 'like',
        icon: liked ? 'heart' : 'heart-outline',
        label: liked ? 'Remove from Liked Songs' : 'Add to Liked Songs',
        run: () => setLiked(item, !liked),
      };
      if (context?.fromPlayer) {
        const sleep = useSleepTimer.getState();
        const on = !!(sleep.endsAt || sleep.endOfSong);
        const fade = useCrossfade.getState().seconds;
        out.push(
          addTo,
          {
            key: 'sleep',
            icon: 'moon-outline',
            label: 'Sleep Timer',
            detail: sleep.endOfSong ? 'End of this song' : sleep.endsAt ? `${Math.max(1, Math.ceil((sleep.endsAt - Date.now()) / 60_000))} min left` : 'Off',
            opens: true,
            run: () => useOverlays.getState().menuToOptions(sleepSheet(on)),
          },
          { key: 'crossfade', icon: 'swap-horizontal', label: 'Crossfade', detail: crossfadeLabel(fade), opens: true, run: () => useOverlays.getState().menuToOptions(crossfadeSheet()) },
          radio,
          video,
          goAlbum,
          goArtist,
        );
      } else {
        out.push(next, queue, addTo, like, radio, video, goAlbum, goArtist);
      }
      break;
    }
    case 'MusicAlbum':
      out.push(play, shuffle, next, queue, { ...addTo, label: 'Add Album to Playlist', run: () => void addAllTo(item) }, radio, goArtist);
      break;
    case 'Playlist':
      out.push(play, shuffle, next, queue);
      break;
    case 'MusicArtist':
      out.push(shuffle, radio);
      break;
    default:
      out.push(play);
  }
  return out.filter((a): a is Action => !!a);
}

export function MenuHost() {
  const item = useOverlays((s) => s.menu);
  const context = useOverlays((s) => s.menuContext);
  if (!item) return null;
  return <Menu item={item} context={context} />;
}

function Menu({ item, context }: { item: BaseItem; context: MenuContext | null }) {
  const t = useTheme();
  // What had focus when the menu opened gets it back when it closes.
  const giveBack = useGiveBack();
  const close = useMemo(
    () =>
      (back = true) => {
        useOverlays.getState().closeMenu();
        if (back) setTimeout(giveBack, 30);
      },
    [giveBack],
  );
  const closeBack = useMemo(() => () => close(), [close]);
  useBackCloses(closeBack);
  const actions = actionsFor(item, context);
  const round = item.Type === 'MusicArtist';
  const sub = item.Type === 'Audio' ? artistLine(item) : item.Type === 'MusicAlbum' ? (item.AlbumArtist ?? '') : item.Type === 'Playlist' ? 'Playlist' : 'Artist';

  return (
    <SidePanel
      head={
        <>
          <Artwork item={item} size={72} rounded={round ? 36 : t.radius.card} />
          <View style={{ flex: 1 }}>
            <TT variant="heading" numberOfLines={2}>
              {displayName(item)}
            </TT>
            <TT variant="caption" numberOfLines={1} style={{ marginTop: 4 }}>
              {sub}
            </TT>
          </View>
        </>
      }>
      {actions.map((a, i) => (
        <PanelRow
          key={a.key}
          icon={a.icon}
          label={a.label}
          detail={a.detail}
          preferred={i === 0}
          onPress={() => {
            // Another panel, or a page, takes focus itself; the rest give it back.
            if (a.opens) handFocusOver(giveBack);
            else close(!OPENS_PAGE.has(a.key));
            void a.run();
          }}
        />
      ))}
    </SidePanel>
  );
}
