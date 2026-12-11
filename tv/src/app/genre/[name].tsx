// A genre: its colour tile and Shuffle on the left; the most played songs, its artists and its
// albums on the right.
import { useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { useGenreAlbums, useGenreArtists, useGenreTopTracks } from '@/api/queries';
import { partOf, useReveal } from '@/lib/reveal';
import { tracksOf } from '@/library/actions';
import { openMenu, showToast } from '@/ui/overlays';
import { Reveal } from '@/ui/Reveal';
import { PillButton } from '~/tv/Buttons';
import { Card } from '~/tv/Card';
import { DetailPage, LEFT, listPadding } from '~/tv/DetailPage';
import { GenreTile } from '~/tv/GenreCard';
import { playSongs } from '~/tv/play';
import { Shelf } from '~/tv/Shelf';
import { TrackRow, TrackRowsPlaceholder } from '~/tv/TrackRow';
import { TT } from '~/tv/ui';
import { openItemPage } from '~/sections/Home';

export default function GenreScreen() {
  const { name: raw } = useLocalSearchParams<{ name: string }>();
  const name = decodeURIComponent(raw ?? '');
  const albums = useGenreAlbums(name);
  const artists = useGenreArtists(name);
  const top = useGenreTopTracks(name);
  const [topStep, artistsStep, albumsStep] = useReveal([
    partOf(top.data, { failed: top.isError, reserve: false }),
    partOf(artists.data, { failed: artists.isError }),
    partOf(albums.data, { failed: albums.isError }),
  ]);
  const source = { type: 'genre' as const, id: name, name };

  async function shuffle() {
    const all = albums.data ?? [];
    if (!all.length) return;
    try {
      // A handful of albums is plenty to start; the queue keeps going from there.
      const picked = [...all].sort(() => Math.random() - 0.5).slice(0, 8);
      const songs = (await Promise.all(picked.map((x) => tracksOf(x)))).flat();
      playSongs(songs, 0, source, { shuffle: true });
    } catch {
      showToast(`Couldn’t play ${name}`);
    }
  }

  const card = (prefix: string, round = false) =>
    function GenreShelfCard(item: BaseItem) {
      return (
        <Card
          key={item.Id}
          item={item}
          round={round}
          memo={`${prefix}:${item.Id}`}
          title={item.Name}
          subtitle={round ? 'Artist' : (item.AlbumArtist ?? '')}
          onPress={() => openItemPage(item)}
          onLongPress={() => openMenu(item)}
        />
      );
    };

  return (
    <DetailPage
      art={<GenreTile name={name} size={LEFT - 60} />}
      kicker="Genre"
      title={name}
      lines={[albums.data ? `${albums.data.length} albums` : null]}
      actions={<PillButton primary preferred memo="shuffle" icon="shuffle" label="Shuffle" disabled={!albums.data?.length} onPress={() => void shuffle()} />}>
      <ScrollView
        contentContainerStyle={[listPadding, { paddingRight: 0, gap: 18 }]}
        showsVerticalScrollIndicator={false}
        snapToAlignment="item"
        snapToItemPadding={24}>
        <Reveal step={topStep} placeholder={<TrackRowsPlaceholder count={5} />}>
          <View
            scrollSnapAlign="start"
            style={{ paddingRight: 48 }}>
            <TT variant="heading" style={{ marginLeft: 14, marginBottom: 8 }}>
              Most Played
            </TT>
            {(top.data ?? []).map((song, i) => (
              <TrackRow key={song.Id} item={song} art album memo={`top:${song.Id}`} onPress={() => playSongs(top.data ?? [], i, source)} onLongPress={() => openMenu(song)} />
            ))}
          </View>
        </Reveal>
        <Shelf title="Artists" step={artistsStep} data={artists.data} edge={0} round keyOf={(x) => x.Id} render={card('artist', true)} />
        <Shelf title="Albums" step={albumsStep} data={albums.data} edge={0} keyOf={(x) => x.Id} render={card('album')} />
      </ScrollView>
    </DetailPage>
  );
}
