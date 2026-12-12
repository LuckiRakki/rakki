// An artist: their picture and Play / Shuffle / Radio on the left; popular songs, albums, what
// they appear on and similar artists on the right.
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { useAppearsOn, useArtistAlbums, useArtistPictures, useArtistPopular, useItem, useMusicVideos, useSimilar, useTopTracks } from '@/api/queries';
import { startRadio } from '@/library/actions';
import { artistMbidOf } from '@/lib/listenbrainz';
import { partOf, useReveal } from '@/lib/reveal';
import { usePlayer } from '@/player/store';
import { useSettings } from '@/settings/store';
import { Artwork } from '@/ui/Artwork';
import { openMenu } from '@/ui/overlays';
import { Reveal } from '@/ui/Reveal';
import { videosByArtist } from '@/video/musicVideos';
import { openPlayer } from '@/ui/nav';
import { IconButton, PillButton } from '~/tv/Buttons';
import { Card } from '~/tv/Card';
import { DetailPage, LEFT, listPadding } from '~/tv/DetailPage';
import { playItem, playSongs } from '~/tv/play';
import { Shelf } from '~/tv/Shelf';
import { TrackRow, TrackRowsPlaceholder } from '~/tv/TrackRow';
import { VIDEO_W, VideoCard } from '~/tv/VideoCard';
import { TT } from '~/tv/ui';
import { openItemPage } from '~/sections/Home';

export default function ArtistScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const artist = useItem(id);
  const a = artist.data;
  const other = useArtistPictures(a);
  const albums = useArtistAlbums(id);
  const appearsOn = useAppearsOn(id);
  const similar = useSimilar(id);
  const top = useTopTracks(id);
  const allVideos = useMusicVideos();
  const world = useArtistPopular(id, a?.Name, artistMbidOf(a));
  const popularSort = useSettings((s) => s.popularSort);
  const playing = usePlayer((s) => s.playing);
  const isThis = usePlayer((s) => s.source?.type === 'artist' && s.source.id === id);

  const worldList = world.data?.list.map((x) => x.track);
  const popular = (popularSort === 'lastfm' && worldList?.length ? worldList : top.data)?.slice(0, 5);
  const popularPart = popularSort === 'lastfm' && world.isLoading ? 'loading' : partOf(popular, { failed: top.isError });
  const videos = videosByArtist(a?.Name, allVideos.data);
  const [popularStep, albumsStep, videosStep, appearsStep, similarStep] = useReveal([
    popularPart,
    partOf(albums.data, { failed: albums.isError }),
    allVideos.data ? (videos.length ? 'ready' : 'empty') : allVideos.isError ? 'empty' : 'waiting',
    partOf(appearsOn.data, { failed: appearsOn.isError, reserve: false }),
    partOf(similar.data, { failed: similar.isError, reserve: false }),
  ]);
  const source = { type: 'artist' as const, id, name: a?.Name ?? 'Artist' };
  const pictureFrom = a?.ImageTags?.Primary ? a : (other ?? a ?? undefined);

  const card = (prefix: string) =>
    function ArtistShelfCard(item: BaseItem) {
      const round = item.Type === 'MusicArtist';
      return (
        <Card
          key={item.Id}
          item={item}
          round={round}
          memo={`${prefix}:${item.Id}`}
          title={item.Name}
          subtitle={round ? 'Artist' : String(item.ProductionYear ?? '')}
          onPress={() => openItemPage(item)}
          onLongPress={() => openMenu(item)}
        />
      );
    };

  return (
    <DetailPage
      art={<Artwork item={pictureFrom} size={LEFT - 60} rounded={(LEFT - 60) / 2} />}
      kicker="Artist"
      title={a?.Name ?? ''}
      lines={[a?.Genres?.slice(0, 3).join(', ')]}
      actions={
        <>
          <PillButton
            primary
            preferred
            memo="play"
            icon={isThis && playing ? 'pause' : 'shuffle'}
            label={isThis && playing ? 'Pause' : 'Shuffle'}
            disabled={!a}
            onPress={() => (isThis ? usePlayer.getState().toggle() : a && void playItem(a, { shuffle: true }))}
          />
          <IconButton
            icon="radio-outline"
            label="Artist Radio"
            memo="radio"
            onPress={() => {
              if (!a) return;
              void startRadio(a);
              openPlayer();
            }}
          />
          {a ? <IconButton icon="ellipsis-horizontal" label="More" memo="more" onPress={() => openMenu(a)} /> : null}
        </>
      }>
      <ScrollView
        contentContainerStyle={[listPadding, { paddingRight: 0, gap: 18 }]}
        showsVerticalScrollIndicator={false}
        snapToAlignment="item"
        snapToItemPadding={24}>
        <Reveal step={popularStep} placeholder={<TrackRowsPlaceholder count={5} />}>
          <View
            scrollSnapAlign="start"
            style={{ paddingRight: 48 }}>
            <TT variant="heading" style={{ marginLeft: 14, marginBottom: 8 }}>
              Popular
            </TT>
            {(popular ?? []).map((song, i) => (
              <TrackRow
                key={song.Id}
                item={song}
                art
                album
                memo={`popular:${song.Id}`}
                onPress={() => playSongs(popular ?? [], i, source)}
                onLongPress={() => openMenu(song)}
              />
            ))}
          </View>
        </Reveal>
        <Shelf title="Discography" step={albumsStep} data={albums.data} edge={0} keyOf={(x) => x.Id} render={card('album')} />
        <Shelf title="Music Videos" step={videosStep} data={videos} edge={0} size={VIDEO_W} keyOf={(x) => x.Id} render={(v) => <VideoCard key={v.Id} video={v} memo={`video:${v.Id}`} />} />
        <Shelf title="Appears On" step={appearsStep} data={appearsOn.data} edge={0} keyOf={(x) => x.Id} render={card('appears')} />
        <Shelf title="Fans Also Like" step={similarStep} data={similar.data} edge={0} round keyOf={(x) => x.Id} render={card('similar')} />
      </ScrollView>
    </DetailPage>
  );
}
