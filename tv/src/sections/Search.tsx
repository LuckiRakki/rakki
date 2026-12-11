// Search: a box at the top (Select opens the TV's keyboard), then songs, artists, albums and
// playlists as you type (the phone's search: the server's plus typo-tolerant matching). With
// nothing typed, what you opened from searches before.
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { useMusicVideos } from '@/api/queries';
import { displayName } from '@/lib/mixes';
import { useRecentSearches } from '@/search/recent';
import { useSearchResults } from '@/search/useSearch';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { searchVideos } from '@/video/musicVideos';
import { Card } from '~/tv/Card';
import { Field } from '~/tv/Field';
import { Focus } from '~/tv/Focus';
import { playSongs } from '~/tv/play';
import { Shelf } from '~/tv/Shelf';
import { TrackRow } from '~/tv/TrackRow';
import { VIDEO_W, VideoCard } from '~/tv/VideoCard';
import { TT, TV } from '~/tv/ui';
import { openItemPage } from '~/sections/Home';

const EDGE = TV.content;

export function Search() {
  const t = useTheme();
  const [term, setTerm] = useState('');
  const results = useSearchResults(term, 'all', { settleMs: 300 });
  const recents = useRecentSearches((s) => s.items);
  const r = results.data;
  const allVideos = useMusicVideos().data;
  const videos = searchVideos(term, allVideos);
  const typed = term.trim().length > 0;

  const open = (item: BaseItem) => {
    useRecentSearches.getState().add(item);
    openItemPage(item);
  };

  const card = (prefix: string, round = false) =>
    function ResultCard(item: BaseItem) {
      return (
        <Card
          key={item.Id}
          item={item}
          round={round}
          memo={`${prefix}:${item.Id}`}
          title={displayName(item)}
          subtitle={round ? 'Artist' : item.Type === 'Playlist' ? 'Playlist' : (item.AlbumArtist ?? '')}
          onPress={() => open(item)}
          onLongPress={() => openMenu(item)}
        />
      );
    };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY + 40, gap: 18 }}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      snapToAlignment="item"
      snapToItemPadding={TV.edgeY + 6}>
      <View style={{ paddingLeft: EDGE, paddingRight: TV.edgeX }}>
        <Field
          icon="search"
          memo="search-box"
          value={term}
          onChangeText={setTerm}
          placeholder="Songs, artists, albums or playlists"
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
        />
      </View>

      {!typed ? (
        recents.length ? (
          <Shelf title="Recent Searches" data={recents} edge={EDGE} keyOf={(x) => x.Id} render={(x) => card('recent', x.Type === 'MusicArtist')(x)} />
        ) : (
          <TT variant="body" color={t.colors.textMuted} style={{ marginLeft: EDGE }}>
            Pick the box and type with your remote, or hold the microphone button to say it.
          </TT>
        )
      ) : r ? (
        <>
          {r.songs.length ? (
            <View
              scrollSnapAlign="start"
              style={{ paddingLeft: EDGE - 14, paddingRight: TV.edgeX }}>
              <TT variant="heading" style={{ marginLeft: 14, marginBottom: 8 }}>
                Songs
              </TT>
              {r.songs.slice(0, 5).map((song, i) => (
                <TrackRow
                  key={song.Id}
                  item={song}
                  art
                  album
                  memo={`song:${song.Id}`}
                  onPress={() => {
                    useRecentSearches.getState().add(song);
                    playSongs(r.songs.slice(0, 5), i, { type: 'search', name: term.trim() });
                  }}
                  onLongPress={() => openMenu(song)}
                />
              ))}
            </View>
          ) : null}
          {r.artists.length ? <Shelf title="Artists" data={r.artists} edge={EDGE} round keyOf={(x) => x.Id} render={card('artist', true)} /> : null}
          {r.albums.length ? <Shelf title="Albums" data={r.albums} edge={EDGE} keyOf={(x) => x.Id} render={card('album')} /> : null}
          {videos.length ? <Shelf title="Music Videos" data={videos} edge={EDGE} size={VIDEO_W} keyOf={(x) => x.Id} render={(v) => <VideoCard key={v.Id} video={v} memo={`video:${v.Id}`} />} /> : null}
          {r.playlists.length ? <Shelf title="Playlists" data={r.playlists} edge={EDGE} keyOf={(x) => x.Id} render={card('playlist')} /> : null}
          {!r.songs.length && !r.artists.length && !r.albums.length && !r.playlists.length && !videos.length && !results.waiting ? (
            <TT variant="body" color={t.colors.textMuted} style={{ marginLeft: EDGE }}>
              Nothing found for “{term.trim()}”.
            </TT>
          ) : null}
          {r.genres.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingLeft: EDGE, paddingRight: TV.edgeX }}>
              {r.genres.slice(0, 6).map((g) => (
                <Focus key={g.name} ring={false} grow={1.05} onPress={() => router.push(`/genre/${encodeURIComponent(g.name)}`)} accessibilityLabel={g.name}>
                  {(focused) => (
                    <View style={{ height: 40, paddingHorizontal: 18, borderRadius: 20, justifyContent: 'center', backgroundColor: focused ? '#FFFFFF' : 'rgba(255,255,255,0.10)' }}>
                      <TT variant="bodyStrong" color={focused ? '#0B0B0D' : t.colors.text}>
                        {g.name}
                      </TT>
                    </View>
                  )}
                </Focus>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </ScrollView>
  );
}
