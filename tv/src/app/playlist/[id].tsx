// A playlist, a Daily Mix or Liked Songs ('liked'): the cover and Play / Shuffle on the left,
// the songs on the right.
import { useLocalSearchParams } from 'expo-router';
import { FlatList, View } from 'react-native';

import { useItem, useLikedSongs, usePlaylistItems } from '@/api/queries';
import { formatLength, songCount, ticksToSeconds } from '@/lib/format';
import { displayName, isMix, mixArtists } from '@/lib/mixes';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { IconButton, PillButton } from '~/tv/Buttons';
import { DetailPage, LEFT, listPadding } from '~/tv/DetailPage';
import { playSongs } from '~/tv/play';
import { TrackRow, TrackRowsPlaceholder } from '~/tv/TrackRow';
import { LikedTile } from '~/sections/Home';

export default function PlaylistScreen() {
  const t = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const liked = id === 'liked';
  const playlist = useItem(liked ? undefined : id);
  const items = usePlaylistItems(liked ? undefined : id);
  const likedSongs = useLikedSongs();
  const playing = usePlayer((s) => s.playing);
  const isThis = usePlayer((s) => s.source?.type === 'playlist' && s.source.id === id);
  const p = playlist.data;
  const data = liked ? likedSongs.data : items.data;
  const list = data ?? [];
  const seconds = list.reduce((sum, x) => sum + ticksToSeconds(x.RunTimeTicks), 0);
  const name = liked ? 'Liked Songs' : p ? displayName(p) : '';
  const source = { type: 'playlist' as const, id, name: name || 'Playlist' };
  const mix = !!p && isMix(p);

  return (
    <DetailPage
      art={liked ? <LikedTile size={LEFT - 60} /> : <Artwork item={p ?? undefined} size={LEFT - 60} rounded={t.radius.card} />}
      kicker={mix ? 'Daily Mix' : 'Playlist'}
      title={name}
      lines={[mix && p ? mixArtists(p) : null, [list.length ? songCount(list.length) : null, seconds ? formatLength(seconds) : null].filter(Boolean).join(' · ')]}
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
          {p ? <IconButton icon="ellipsis-horizontal" label="More" memo="more" onPress={() => openMenu(p)} /> : null}
        </>
      }>
      {data ? (
        <FlatList
          data={list}
          keyExtractor={(x, i) => `${x.Id}:${i}`}
          contentContainerStyle={listPadding}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          renderItem={({ item, index }) => (
            <TrackRow
              item={item}
              art
              album
              memo={`song:${index}`}
              onPress={() => playSongs(list, index, source)}
              onLongPress={() => openMenu(item)}
            />
          )}
        />
      ) : (
        <View style={listPadding}>
          <TrackRowsPlaceholder count={8} />
        </View>
      )}
    </DetailPage>
  );
}
