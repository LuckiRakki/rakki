// Home: a greeting, then shelves top to bottom (loading in order, lib/reveal.ts). Moving down
// lines each shelf up at the top of the screen.
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import {
  useDailyMixes,
  useMe,
  useMostPlayed,
  usePlaylists,
  useRecentlyAdded,
  useRecentlyPlayed,
  useMusicVideos,
  useRediscover,
  useTopArtists,
} from '@/api/queries';
import { greeting } from '@/lib/format';
import { displayName, mixArtists } from '@/lib/mixes';
import { partOf, useReveal } from '@/lib/reveal';
import { homeOrder, useStations } from '@/radio/stations';
import { newestVideos } from '@/video/musicVideos';
import { LikedArt } from '@/ui/LikedArt';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { Card } from '~/tv/Card';
import { Shelf } from '~/tv/Shelf';
import { StationCard } from '~/tv/StationCard';
import { VIDEO_W, VideoCard } from '~/tv/VideoCard';
import { TT, TV } from '~/tv/ui';

const EDGE = TV.content;

export function openItemPage(item: BaseItem) {
  switch (item.Type) {
    case 'MusicArtist':
      return router.push(`/artist/${item.Id}`);
    case 'Playlist':
      return router.push(`/playlist/${item.Id}`);
    case 'Audio':
      return item.AlbumId ? router.push(`/album/${item.AlbumId}`) : undefined;
    default:
      return router.push(`/album/${item.Id}`);
  }
}

/** Liked Songs, as a card (the phone's heart tile, with a card's corners). */
export function LikedTile({ size = TV.card }: { size?: number }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: t.radius.card, overflow: 'hidden' }}>
      <LikedArt size={size} />
    </View>
  );
}

const albumCard = (prefix: string) =>
  function AlbumCard(item: BaseItem, i: number) {
    return (
      <Card
        key={item.Id}
        item={item}
        memo={`${prefix}:${item.Id}`}
        preferred={prefix === 'recent' && i === 0}
        title={displayName(item)}
        subtitle={item.Type === 'Playlist' ? 'Playlist' : (item.AlbumArtist ?? item.Artists?.[0] ?? '')}
        onPress={() => openItemPage(item)}
        onLongPress={() => openMenu(item)}
      />
    );
  };

export function Home() {
  const me = useMe();
  const recent = useRecentlyPlayed();
  const mixes = useDailyMixes();
  const stations = useStations((s) => s.stations);
  const playlists = usePlaylists();
  const added = useRecentlyAdded();
  const most = useMostPlayed();
  const rediscover = useRediscover();
  const videos = useMusicVideos();
  const artists = useTopArtists();

  const steps = useReveal([
    partOf(recent.data, { failed: recent.isError }),
    partOf(mixes.data, { failed: mixes.isError, reserve: false }),
    stations.length ? 'ready' : 'empty',
    partOf(playlists.data, { failed: playlists.isError }),
    partOf(added.data, { failed: added.isError }),
    partOf(most.data, { failed: most.isError, reserve: false }),
    partOf(rediscover.data, { failed: rediscover.isError, reserve: false }),
    partOf(artists.data, { failed: artists.isError, reserve: false }),
    partOf(videos.data, { failed: videos.isError, reserve: false }),
  ]);

  const name = me.data?.Name;
  const ordered = homeOrder(stations);
  const lists: (BaseItem | 'liked')[] = ['liked', ...(playlists.data ?? [])];

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY + 40, gap: 18 }}
      showsVerticalScrollIndicator={false}
      // TV: the focused shelf lines up at the top (each shelf says where: Shelf.tsx).
      snapToAlignment="item"
      snapToItemPadding={TV.edgeY + 6}>
      <View style={{ paddingLeft: EDGE, paddingRight: TV.edgeX }}>
        <TT variant="display">{name ? `${greeting()}, ${name}` : greeting()}</TT>
      </View>
      <Shelf title="Jump Back In" step={steps[0]} data={recent.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('recent')} />
      <Shelf
        title="Daily Mixes"
        step={steps[1]}
        data={mixes.data}
        edge={EDGE}
        keyOf={(x) => x.Id}
        render={(item) => (
          <Card
            key={item.Id}
            item={item}
            memo={`mix:${item.Id}`}
            title={displayName(item)}
            subtitle={mixArtists(item)}
            onPress={() => openItemPage(item)}
            onLongPress={() => openMenu(item)}
          />
        )}
      />
      <Shelf title="Radio" step={steps[2]} data={ordered} edge={EDGE} keyOf={(s) => s.id} render={(s) => <StationCard key={s.id} station={s} memo={`station:${s.id}`} />} />
      <Shelf
        title="Your Playlists"
        step={steps[3]}
        data={lists}
        edge={EDGE}
        keyOf={(x) => (x === 'liked' ? 'liked' : x.Id)}
        render={(x, i) =>
          x === 'liked' ? (
            <Card key="liked" memo="liked" title="Liked Songs" subtitle="Playlist" art={<LikedTile />} onPress={() => router.push('/playlist/liked')} />
          ) : (
            albumCard('list')(x, i)
          )
        }
      />
      <Shelf title="Recently Added" step={steps[4]} data={added.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('added')} />
      <Shelf title="Most Played" step={steps[5]} data={most.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('most')} />
      <Shelf title="Rediscover" step={steps[6]} data={rediscover.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('rediscover')} />
      <Shelf
        title="Your Top Artists"
        step={steps[7]}
        data={artists.data}
        edge={EDGE}
        round
        keyOf={(x) => x.Id}
        render={(item) => (
          <Card
            key={item.Id}
            item={item}
            round
            memo={`artist:${item.Id}`}
            title={item.Name}
            subtitle="Artist"
            onPress={() => router.push(`/artist/${item.Id}`)}
            onLongPress={() => openMenu(item)}
          />
        )}
      />
      <Shelf
        title="Music Videos"
        step={steps[8]}
        data={newestVideos(videos.data)}
        edge={EDGE}
        size={VIDEO_W}
        keyOf={(x) => x.Id}
        render={(v) => <VideoCard key={v.Id} video={v} memo={`video:${v.Id}`} />}
      />
    </ScrollView>
  );
}
