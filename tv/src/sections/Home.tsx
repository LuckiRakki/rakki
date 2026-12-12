// Home: a greeting, the banner of picks (Hero.tsx), quick tiles like the desktop's, then shelves
// top to bottom (loading in order, lib/reveal.ts). Moving down lines each shelf up at the top.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';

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
import { Reveal } from '@/ui/Reveal';
import { partOf, useReveal } from '@/lib/reveal';
import { homeOrder, useStations } from '@/radio/stations';
import { newestVideos } from '@/video/musicVideos';
import { LikedArt } from '@/ui/LikedArt';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { Card } from '~/tv/Card';
import { Hero, HeroPlaceholder, type Slide } from '~/tv/Hero';
import { playItem } from '~/tv/play';
import { QuickTiles, QuickTilesPlaceholder, TILE_H, itemTile, type Tile } from '~/tv/QuickTiles';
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
export function LikedTile({ size = TV.card, square }: { size?: number; square?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: square ? 0 : t.radius.card, overflow: 'hidden' }}>
      <LikedArt size={size} />
    </View>
  );
}

const albumCard = (prefix: string) =>
  function AlbumCard(item: BaseItem) {
    return (
      <Card
        key={item.Id}
        item={item}
        memo={`${prefix}:${item.Id}`}
        title={displayName(item)}
        subtitle={item.Type === 'Playlist' ? 'Playlist' : (item.AlbumArtist ?? item.Artists?.[0] ?? '')}
        onPress={() => openItemPage(item)}
        onLongPress={() => openMenu(item)}
      />
    );
  };

/** How many of your last-played go in the quick tiles (Liked Songs makes eight). */
const QUICK = 7;

const by = (item: BaseItem) => item.AlbumArtist ?? item.Artists?.[0] ?? '';

/** The banner's picks, from what Home loads anyway. */
function picks(mixes?: BaseItem[], added?: BaseItem[], rediscover?: BaseItem[], artists?: BaseItem[], most?: BaseItem[]): Slide[] {
  const out: Slide[] = [];
  for (const m of (mixes ?? []).slice(0, 2)) {
    const who = mixArtists(m);
    out.push({
      key: `mix:${m.Id}`,
      eyebrow: 'Made for You',
      title: displayName(m),
      blurb: who === 'Daily Mix' ? 'Songs picked for you from what you play.' : `${who}.`,
      item: m,
      play: () => void playItem(m),
    });
  }
  const a = added?.[0];
  if (a) {
    const year = a.ProductionYear ? ` · ${a.ProductionYear}` : '';
    out.push({ key: `added:${a.Id}`, eyebrow: 'New in Your Library', title: displayName(a), blurb: `${by(a)}${year}. Just added.`, item: a, play: () => void playItem(a) });
  }
  const r = rediscover?.[0];
  if (r) out.push({ key: `re:${r.Id}`, eyebrow: 'Rediscover', title: displayName(r), blurb: `${by(r)}. You haven’t played it in a while.`, item: r, play: () => void playItem(r) });
  const artist = artists?.[0];
  if (artist) {
    out.push({
      key: `artist:${artist.Id}`,
      eyebrow: 'Your Top Artist',
      title: artist.Name,
      blurb: 'Who you’ve played most lately. Select to shuffle their songs.',
      item: artist,
      round: true,
      play: () => void playItem(artist, { shuffle: true }),
    });
  }
  const top = most?.find((x) => x.Id !== a?.Id && x.Id !== r?.Id);
  if (top) out.push({ key: `most:${top.Id}`, eyebrow: 'On Repeat', title: displayName(top), blurb: `${by(top)}. Your most played lately.`, item: top, play: () => void playItem(top) });
  return out;
}

export function Home() {
  const { width } = useWindowDimensions();
  const inner = width - TV.pageLeft - TV.content - TV.edgeX;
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
    partOf(recent.data?.slice(QUICK), { failed: recent.isError, reserve: false }),
    partOf(added.data, { failed: added.isError }),
    partOf(most.data, { failed: most.isError, reserve: false }),
    partOf(rediscover.data, { failed: rediscover.isError, reserve: false }),
    partOf(artists.data, { failed: artists.isError, reserve: false }),
    partOf(videos.data, { failed: videos.isError, reserve: false }),
  ]);

  const name = me.data?.Name;
  const ordered = homeOrder(stations);
  const lists: (BaseItem | 'liked')[] = ['liked', ...(playlists.data ?? [])];
  const slides = useMemo(
    () => picks(mixes.data, added.data, rediscover.data, artists.data, most.data),
    [mixes.data, added.data, rediscover.data, artists.data, most.data],
  );
  const tiles: Tile[] = [
    { key: 'liked', title: 'Liked Songs', art: <LikedTile size={TILE_H} square />, onPress: () => router.push('/playlist/liked') },
    ...(recent.data ?? []).slice(0, QUICK).map((item) => itemTile(item, () => openItemPage(item), () => openMenu(item))),
  ];

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: TV.pageTop, paddingBottom: TV.edgeY + 40, gap: 16 }}
      showsVerticalScrollIndicator={false}
      // TV: the focused shelf lines up at the top (each shelf says where: Shelf.tsx). The
      // greeting, banner and tiles are one stop, so the greeting never scrolls off above them.
      snapToAlignment="item"
      snapToItemPadding={TV.pageTop}>
      <View scrollSnapAlign="start" style={{ paddingLeft: EDGE, paddingRight: TV.edgeX, gap: 14, paddingBottom: 6 }}>
        <TT variant="title">{name ? `${greeting()}, ${name}` : greeting()}</TT>
        {slides.length ? <Hero slides={slides} width={inner} preferred /> : <HeroPlaceholder width={inner} />}
        <Reveal step={steps[0]} placeholder={<QuickTilesPlaceholder width={inner} />}>
          <QuickTiles tiles={tiles} width={inner} />
        </Reveal>
      </View>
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
        render={(x) =>
          x === 'liked' ? (
            <Card key="liked" memo="liked" title="Liked Songs" subtitle="Playlist" art={<LikedTile />} onPress={() => router.push('/playlist/liked')} />
          ) : (
            albumCard('list')(x)
          )
        }
      />
      <Shelf title="Jump Back In" step={steps[4]} data={recent.data?.slice(QUICK)} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('recent')} />
      <Shelf title="Recently Added" step={steps[5]} data={added.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('added')} />
      <Shelf title="Most Played" step={steps[6]} data={most.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('most')} />
      <Shelf title="Rediscover" step={steps[7]} data={rediscover.data} edge={EDGE} keyOf={(x) => x.Id} render={albumCard('rediscover')} />
      <Shelf
        title="Your Top Artists"
        step={steps[8]}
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
        step={steps[9]}
        data={newestVideos(videos.data)}
        edge={EDGE}
        size={VIDEO_W}
        keyOf={(x) => x.Id}
        render={(v) => <VideoCard key={v.Id} video={v} memo={`video:${v.Id}`} />}
      />
    </ScrollView>
  );
}
