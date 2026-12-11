// The long-press menu (hold Select on a song, album, playlist or artist): a panel on the right
// with what you can do to it. Back closes it, and focus goes back to what it was opened from.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInRight, SlideOutRight } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { addToQueue, isLiked, playNext, setLiked, startRadio } from '@/library/actions';
import { artistLine } from '@/lib/items';
import { displayName } from '@/lib/mixes';
import { Artwork } from '@/ui/Artwork';
import { Ionicons } from '@/ui/Icon';
import { useOverlays } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { cachedMusicVideos, findVideoFor } from '@/video/musicVideos';
import { Focus, takeFocusedNow } from '~/tv/Focus';
import { playItem } from '~/tv/play';
import { playVideo } from '~/tv/video';
import { TVFocusGuideView } from '~/tv/platform';
import { TT, TV } from '~/tv/ui';

const INK = '#0B0B0D';

type Action = { key: string; icon: React.ComponentProps<typeof Ionicons>['name']; label: string; run(): void | Promise<void> };

function actionsFor(item: BaseItem): Action[] {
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
  const out: (Action | null)[] = [];
  switch (item.Type) {
    case 'Audio': {
      const liked = isLiked(item);
      out.push(next, queue, {
        key: 'like',
        icon: liked ? 'heart' : 'heart-outline',
        label: liked ? 'Remove from Liked Songs' : 'Add to Liked Songs',
        run: () => setLiked(item, !liked),
      }, radio, video, goAlbum, goArtist);
      break;
    }
    case 'MusicAlbum':
      out.push(play, shuffle, next, queue, radio, goArtist);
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

function closeMenu(restore: (() => void) | null) {
  useOverlays.getState().closeMenu();
  if (restore) setTimeout(restore, 30);
}

export function MenuHost() {
  const item = useOverlays((s) => s.menu);
  if (!item) return null;
  return <Menu item={item} />;
}

function Menu({ item }: { item: BaseItem }) {
  const t = useTheme();
  // What had focus when the menu opened gets it back when it closes.
  const [giveBack] = useState(takeFocusedNow);
  const close = (back = true) => closeMenu(back ? giveBack : null);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      closeMenu(giveBack);
      return true;
    });
    return () => sub.remove();
  }, [giveBack]);
  const actions = actionsFor(item);
  const round = item.Type === 'MusicArtist';
  const sub = item.Type === 'Audio' ? artistLine(item) : item.Type === 'MusicAlbum' ? (item.AlbumArtist ?? '') : item.Type === 'Playlist' ? 'Playlist' : 'Artist';

  return (
    <View style={StyleSheet.absoluteFill}>
      <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, styles.scrim]} />
      <Animated.View entering={SlideInRight.duration(220)} exiting={SlideOutRight.duration(180)} style={styles.panel}>
        <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={{ flex: 1 }}>
          <View style={styles.head}>
            <Artwork item={item} size={72} rounded={round ? 36 : t.radius.card} />
            <View style={{ flex: 1 }}>
              <TT variant="heading" numberOfLines={2}>
                {displayName(item)}
              </TT>
              <TT variant="caption" numberOfLines={1} style={{ marginTop: 4 }}>
                {sub}
              </TT>
            </View>
          </View>
          <View style={{ gap: 6 }}>
            {actions.map((a, i) => (
              <Focus
                key={a.key}
                ring={false}
                grow={1}
                preferred={i === 0}
                onPress={() => {
                  // Pages opened from here take focus themselves.
                  close(a.key !== 'album' && a.key !== 'artist' && a.key !== 'play' && a.key !== 'shuffle' && a.key !== 'radio');
                  void a.run();
                }}
                accessibilityLabel={a.label}>
                {(focused) => (
                  <View style={[styles.row, focused && { backgroundColor: '#FFFFFF' }]}>
                    <Ionicons name={a.icon} size={22} color={focused ? INK : t.colors.text} />
                    <TT variant="bodyStrong" color={focused ? INK : t.colors.text}>
                      {a.label}
                    </TT>
                  </View>
                )}
              </Focus>
            ))}
          </View>
        </TVFocusGuideView>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 380,
    backgroundColor: '#141417',
    paddingTop: TV.edgeY + 12,
    paddingHorizontal: 28,
    paddingRight: TV.edgeX,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 22 },
  row: { height: 50, borderRadius: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 16 },
});
