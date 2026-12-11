// A song in a list (album, playlist, artist's popular songs, search, queue). Focused, the row
// turns white with dark ink; the song playing now is in the accent colour.
import { View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { formatDuration, ticksToSeconds } from '@/lib/format';
import { artistLine } from '@/lib/items';
import { usePlayer } from '@/player/store';
import { Artwork } from '@/ui/Artwork';
import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TT } from '~/tv/ui';

const INK = '#0B0B0D';

export const ROW_HEIGHT = 60;

export function TrackRow({
  item,
  number,
  art,
  album,
  onPress,
  onLongPress,
  memo,
  preferred,
  playingKey,
}: {
  item: BaseItem;
  /** The track number (albums) or position; left out when there's a cover instead. */
  number?: number;
  /** Show the song's cover (playlists, search, popular). */
  art?: boolean;
  /** Add the album name to the artist line. */
  album?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  memo?: string;
  preferred?: boolean;
  /** In the queue: this exact entry is the one playing (the same song can be queued twice). */
  playingKey?: boolean;
}) {
  const t = useTheme();
  const isCurrent = usePlayer((s) => s.queue[s.index]?.item.Id === item.Id);
  const current = playingKey ?? isCurrent;
  const seconds = ticksToSeconds(item.RunTimeTicks);
  const liked = item.UserData?.IsFavorite;
  return (
    <Focus onPress={onPress} onLongPress={onLongPress} memo={memo} preferred={preferred} ring={false} grow={1.01} accessibilityLabel={item.Name}>
      {(focused) => {
        const main = focused ? INK : current ? t.colors.accentText : t.colors.text;
        const sub = focused ? 'rgba(11,11,13,0.72)' : t.colors.textMuted;
        return (
          <View
            style={{
              height: ROW_HEIGHT,
              borderRadius: 10,
              paddingHorizontal: 14,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 16,
              backgroundColor: focused ? '#FFFFFF' : 'transparent',
            }}>
            {art ? (
              <Artwork item={item} size={42} rounded={6} />
            ) : (
              <View style={{ width: 30, alignItems: 'center' }}>
                {current ? (
                  <Ionicons name="volume-high" size={18} color={main} />
                ) : (
                  <TT variant="bodyStrong" color={sub}>
                    {number ?? ''}
                  </TT>
                )}
              </View>
            )}
            <View style={{ flex: 1 }}>
              <TT variant="bodyStrong" numberOfLines={1} color={main}>
                {item.Name}
              </TT>
              <TT variant="caption" numberOfLines={1} color={sub} style={{ marginTop: 1 }}>
                {album && item.Album ? `${artistLine(item)} · ${item.Album}` : artistLine(item)}
              </TT>
            </View>
            {liked ? <Ionicons name="heart" size={16} color={focused ? INK : t.colors.accentText} /> : null}
            <TT variant="caption" color={sub} style={{ minWidth: 44, textAlign: 'right', fontVariant: ['tabular-nums'] }}>
              {seconds ? formatDuration(seconds) : ''}
            </TT>
          </View>
        );
      }}
    </Focus>
  );
}

/** Rows' places while a list loads. */
export function TrackRowsPlaceholder({ count = 6 }: { count?: number }) {
  return (
    <View>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ height: ROW_HEIGHT, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 16 }}>
          <View style={{ width: 30, height: 12, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.06)' }} />
          <View style={{ flex: 1 }}>
            <View style={{ width: `${[52, 38, 61, 44, 57, 35][i % 6]}%`, height: 13, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.08)' }} />
            <View style={{ width: '24%', height: 10, borderRadius: 5, marginTop: 8, backgroundColor: 'rgba(255,255,255,0.06)' }} />
          </View>
        </View>
      ))}
    </View>
  );
}
