// An album: the cover and Play / Shuffle on the left, its songs on the right.
import { router, useLocalSearchParams } from 'expo-router';
import { FlatList, View } from 'react-native';

import { useAlbumTracks, useItem } from '@/api/queries';
import { formatLength, songCount, ticksToSeconds } from '@/lib/format';
import { artistLine } from '@/lib/items';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { IconButton, PillButton } from '~/tv/Buttons';
import { DetailPage, LEFT, listPadding } from '~/tv/DetailPage';
import { playSongs } from '~/tv/play';
import { TrackRow, TrackRowsPlaceholder } from '~/tv/TrackRow';
import { TT } from '~/tv/ui';

export default function AlbumScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const album = useItem(id);
  const tracks = useAlbumTracks(id);
  const playing = usePlayer((s) => s.playing);
  const isThis = usePlayer((s) => s.source?.type === 'album' && s.source.id === id);
  const a = album.data;
  const list = tracks.data ?? [];
  const seconds = list.reduce((sum, x) => sum + ticksToSeconds(x.RunTimeTicks), 0);
  const source = { type: 'album' as const, id, name: a?.Name ?? 'Album' };
  const multiDisc = new Set(list.map((x) => x.ParentIndexNumber ?? 1)).size > 1;
  const artistId = a?.AlbumArtists?.find((x) => x.Id)?.Id;

  return (
    <DetailPage
      art={<Artwork item={a ?? undefined} size={LEFT - 60} rounded={t.radius.card} />}
      kicker="Album"
      title={a?.Name ?? ''}
      lines={[a ? artistLine(a) : '', [a?.ProductionYear, list.length ? songCount(list.length) : null, seconds ? formatLength(seconds) : null].filter(Boolean).join(' · ')]}
      actions={
        <>
          <PillButton
            primary
            preferred
            memo="play"
            icon={isThis && playing ? 'pause' : 'play'}
            label={isThis && playing ? 'Pause' : 'Play'}
            disabled={!list.length}
            onPress={() => (isThis ? usePlayer.getState().toggle() : playSongs(list, 0, source))}
          />
          <IconButton icon="shuffle" label="Shuffle" memo="shuffle" onPress={() => playSongs(list, 0, source, { shuffle: true })} />
          {artistId ? <IconButton icon="person-outline" label="Go to Artist" memo="artist" onPress={() => router.push(`/artist/${artistId}`)} /> : null}
          {a ? <IconButton icon="ellipsis-horizontal" label="More" memo="more" onPress={() => openMenu(a)} /> : null}
        </>
      }>
      {tracks.data ? (
        <FlatList
          data={list}
          keyExtractor={(x) => x.Id}
          contentContainerStyle={listPadding}
          showsVerticalScrollIndicator={false}
          renderItem={({ item, index }) => {
            const disc = item.ParentIndexNumber ?? 1;
            const newDisc = multiDisc && (index === 0 || (list[index - 1].ParentIndexNumber ?? 1) !== disc);
            return (
              <View>
                {newDisc ? (
                  <TT variant="label" style={{ marginLeft: 14, marginTop: index ? 18 : 0, marginBottom: 6 }}>
                    Disc {disc}
                  </TT>
                ) : null}
                <TrackRow
                  item={item}
                  number={item.IndexNumber ?? index + 1}
                  memo={`song:${item.Id}`}
                  onPress={() => playSongs(list, index, source)}
                  onLongPress={() => openMenu(item)}
                />
              </View>
            );
          }}
        />
      ) : (
        <View style={listPadding}>
          <TrackRowsPlaceholder count={8} />
        </View>
      )}
    </DetailPage>
  );
}
