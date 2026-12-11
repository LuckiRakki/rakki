// Your Library: chips across the top (Playlists, Mixes, Albums, Artists, Songs, Genres), a sort
// pill, and a grid of covers (or a list of songs). Long lists load more as you move down.
import { router } from 'expo-router';
import { useEffect, useMemo, useRef } from 'react';
import { FlatList, useWindowDimensions, View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { useAlbumArtists, useAlbums, useDailyMixes, useGenreCounts, useMusicVideos, usePlaylists, useTracks } from '@/api/queries';
import { SORTS, sortFor, useLibraryView, type LibraryTab } from '@/library/view';
import { displayName, mixArtists } from '@/lib/mixes';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { newestVideos } from '@/video/musicVideos';
import { PillButton } from '~/tv/Buttons';
import { Card, CardPlaceholder } from '~/tv/Card';
import { Focus } from '~/tv/Focus';
import { GenreCard } from '~/tv/GenreCard';
import { playSongs } from '~/tv/play';
import { TVFocusGuideView } from '~/tv/platform';
import { TrackRow, TrackRowsPlaceholder } from '~/tv/TrackRow';
import { VideoCard } from '~/tv/VideoCard';
import { TT, TV } from '~/tv/ui';
import { LikedTile, openItemPage } from '~/sections/Home';

const CHIPS: { key: LibraryTab; label: string }[] = [
  { key: 'playlists', label: 'Playlists' },
  { key: 'mixes', label: 'Mixes' },
  { key: 'albums', label: 'Albums' },
  { key: 'artists', label: 'Artists' },
  { key: 'songs', label: 'Songs' },
  { key: 'genres', label: 'Genres' },
  { key: 'videos', label: 'Videos' },
];
const COLUMNS = 5;
const INK = '#0B0B0D';

const LIKED = { Id: 'liked', Name: 'Liked Songs', Type: 'Liked' } as BaseItem;

export function Library() {
  const view = useLibraryView();
  const tab: LibraryTab = CHIPS.some((c) => c.key === view.tab) ? view.tab : 'albums';
  const sort = sortFor(view, tab);
  const { width } = useWindowDimensions();
  const inner = width - TV.pageLeft - TV.content - TV.edgeX;
  const size = Math.floor((inner - (COLUMNS - 1) * TV.gap) / COLUMNS);

  const cycleSort = () => {
    const options = SORTS[tab];
    const i = options.findIndex((o) => o.key === sort.key);
    view.setSort(tab, options[(i + 1) % options.length].key);
  };

  return (
    <View style={{ flex: 1, paddingTop: TV.edgeY + 18 }}>
      <View style={{ paddingLeft: TV.content, paddingRight: TV.edgeX }}>
        <TT variant="display">Your Library</TT>
      </View>
      <TVFocusGuideView autoFocus style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: TV.content, paddingRight: TV.edgeX, paddingVertical: 14 }}>
        {CHIPS.map((c) => (
          <Chip key={c.key} label={c.label} on={c.key === tab} onPress={() => view.setTab(c.key)} />
        ))}
        <View style={{ flex: 1 }} />
        {SORTS[tab].length > 1 ? <PillButton icon="swap-vertical" label={sort.label.replace(/^\w/, (c) => c.toUpperCase())} onPress={cycleSort} /> : null}
      </TVFocusGuideView>
      <View style={{ flex: 1 }}>
        {tab === 'songs' ? (
          <Songs sortBy={sort.sortBy} sortOrder={sort.sortOrder} seed={view.shuffleSeed} />
        ) : tab === 'genres' ? (
          <Genres width={inner} />
        ) : tab === 'videos' ? (
          <Videos width={inner} />
        ) : (
          <Grid tab={tab} sortBy={sort.sortBy} sortOrder={sort.sortOrder} seed={view.shuffleSeed} size={size} />
        )}
      </View>
    </View>
  );
}

/** Moving along the chips switches the list once you stop on one (passing by loads nothing). */
const CHIP_REST_MS = 250;

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const t = useTheme();
  const rest = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => clearTimeout(rest.current ?? undefined), []);
  return (
    <Focus
      ring={false}
      grow={1.05}
      onPress={() => {
        clearTimeout(rest.current ?? undefined);
        onPress();
      }}
      onFocus={() => {
        clearTimeout(rest.current ?? undefined);
        rest.current = setTimeout(onPress, CHIP_REST_MS);
      }}
      onBlur={() => clearTimeout(rest.current ?? undefined)}
      accessibilityLabel={label}>
      {(focused) => (
        <View
          style={{
            height: 40,
            paddingHorizontal: 18,
            borderRadius: 20,
            justifyContent: 'center',
            backgroundColor: focused ? '#FFFFFF' : on ? t.colors.accent : 'rgba(255,255,255,0.10)',
          }}>
          <TT variant="bodyStrong" color={focused ? INK : on ? t.colors.onAccent : t.colors.text}>
            {label}
          </TT>
        </View>
      )}
    </Focus>
  );
}

function usePaged(tab: LibraryTab, sortBy: string, sortOrder: string, seed: number) {
  const albums = useAlbums(tab === 'albums' ? sortBy : 'SortName', sortOrder, seed);
  const artists = useAlbumArtists(tab === 'artists' ? sortBy : 'SortName', sortOrder, seed);
  return tab === 'artists' ? artists : albums;
}

function Grid({ tab, sortBy, sortOrder, seed, size }: { tab: LibraryTab; sortBy: string; sortOrder: string; seed: number; size: number }) {
  const paged = usePaged(tab, sortBy, sortOrder, seed);
  const playlists = usePlaylists();
  const mixes = useDailyMixes();
  const items: BaseItem[] | undefined = useMemo(() => {
    if (tab === 'playlists') {
      if (!playlists.data) return undefined;
      const list = [...playlists.data];
      if (sortBy === 'SortName') list.sort((a, b) => a.Name.localeCompare(b.Name));
      return [LIKED, ...list];
    }
    if (tab === 'mixes') return mixes.data;
    return paged.data?.pages.flatMap((p) => p.Items);
  }, [tab, playlists.data, mixes.data, paged.data, sortBy]);
  const round = tab === 'artists';
  const paging = tab === 'albums' || tab === 'artists';

  if (!items) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: TV.gap, paddingLeft: TV.content, paddingRight: TV.edgeX, paddingTop: 14 }}>
        {Array.from({ length: COLUMNS * 2 }, (_, i) => (
          <CardPlaceholder key={i} size={size} round={round} />
        ))}
      </View>
    );
  }
  if (!items.length) {
    return (
      <TT variant="body" color="rgba(255,255,255,0.7)" style={{ marginLeft: TV.content, marginTop: 20 }}>
        {tab === 'mixes' ? 'No Daily Mixes yet. The Rakki plugin on your server makes them every night.' : 'Nothing here yet.'}
      </TT>
    );
  }
  return (
    <FlatList
      key={`${tab}:${COLUMNS}`}
      data={items}
      numColumns={COLUMNS}
      keyExtractor={(x) => x.Id}
      columnWrapperStyle={{ gap: TV.gap }}
      contentContainerStyle={{ paddingLeft: TV.content, paddingRight: TV.edgeX, paddingTop: 14, paddingBottom: TV.edgeY + 40, gap: 22 }}
      showsVerticalScrollIndicator={false}
      onEndReachedThreshold={1.5}
      onEndReached={() => {
        if (paging && paged.hasNextPage && !paged.isFetchingNextPage) void paged.fetchNextPage();
      }}
      initialNumToRender={COLUMNS * 3}
      windowSize={7}
      removeClippedSubviews={false}
      renderItem={({ item }) =>
        item.Type === 'Liked' ? (
          <Card memo="lib:liked" size={size} title="Liked Songs" subtitle="Playlist" art={<LikedTile size={size} />} onPress={() => router.push('/playlist/liked')} />
        ) : (
          <Card
            item={item}
            size={size}
            round={round}
            memo={`lib:${item.Id}`}
            title={displayName(item)}
            subtitle={round ? 'Artist' : tab === 'mixes' ? mixArtists(item) : item.Type === 'Playlist' ? 'Playlist' : (item.AlbumArtist ?? '')}
            onPress={() => openItemPage(item)}
            onLongPress={() => openMenu(item)}
          />
        )
      }
    />
  );
}

function Songs({ sortBy, sortOrder, seed }: { sortBy: string; sortOrder: string; seed: number }) {
  const q = useTracks(sortBy, sortOrder, seed);
  const songs = useMemo(() => q.data?.pages.flatMap((p) => p.Items) ?? [], [q.data]);
  if (!q.data) {
    return (
      <View style={{ paddingLeft: TV.content - 14, paddingRight: TV.edgeX }}>
        <TrackRowsPlaceholder count={6} />
      </View>
    );
  }
  return (
    <FlatList
      data={songs}
      keyExtractor={(x) => x.Id}
      contentContainerStyle={{ paddingLeft: TV.content - 14, paddingRight: TV.edgeX, paddingBottom: TV.edgeY + 40, paddingTop: 4 }}
      showsVerticalScrollIndicator={false}
      onEndReachedThreshold={2}
      onEndReached={() => {
        if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
      }}
      initialNumToRender={10}
      windowSize={7}
      removeClippedSubviews={false}
      renderItem={({ item, index }) => (
        <TrackRow
          item={item}
          art
          album
          memo={`song:${item.Id}`}
          onPress={() => playSongs(songs, index, { type: 'tracks', name: 'Songs' })}
          onLongPress={() => openMenu(item)}
        />
      )}
    />
  );
}

function Videos({ width }: { width: number }) {
  const t = useTheme();
  const q = useMusicVideos();
  const columns = 4;
  const w = Math.floor((width - (columns - 1) * TV.gap) / columns);
  if (q.data && !q.data.length) {
    return (
      <TT variant="body" color={t.colors.textMuted} style={{ marginLeft: TV.content, marginTop: 20 }}>
        No music videos yet. Add a Music Videos library on your Jellyfin server and they show up here.
      </TT>
    );
  }
  return (
    <FlatList
      data={newestVideos(q.data, 1000)}
      key={`videos:${columns}`}
      numColumns={columns}
      keyExtractor={(v) => v.Id}
      columnWrapperStyle={{ gap: TV.gap }}
      contentContainerStyle={{ paddingLeft: TV.content, paddingRight: TV.edgeX, paddingTop: 14, paddingBottom: TV.edgeY + 40, gap: 24 }}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={false}
      renderItem={({ item }) => <VideoCard video={item} width={w} memo={`video:${item.Id}`} />}
    />
  );
}

function Genres({ width }: { width: number }) {
  const q = useGenreCounts();
  const columns = 4;
  const w = Math.floor((width - (columns - 1) * TV.gap) / columns);
  const h = Math.round(w * 0.56);
  const genres = q.data ?? [];
  return (
    <FlatList
      data={genres}
      key={`genres:${columns}`}
      numColumns={columns}
      keyExtractor={(g) => g.name}
      columnWrapperStyle={{ gap: TV.gap }}
      contentContainerStyle={{ paddingLeft: TV.content, paddingRight: TV.edgeX, paddingTop: 14, paddingBottom: TV.edgeY + 40, gap: TV.gap }}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={false}
      renderItem={({ item }) => <GenreCard genre={item} width={w} height={h} memo={`genre:${item.name}`} />}
    />
  );
}
