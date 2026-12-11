// A music video on a shelf or in a grid: its 16:9 picture, the song and the artist. Select plays it.
import { Image } from 'expo-image';
import { View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { videoTitle } from '@/video/musicVideos';
import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus, Ring } from '~/tv/Focus';
import { playVideo } from '~/tv/video';
import { TT } from '~/tv/ui';

export const VIDEO_W = 236;

export function VideoCard({ video, width = VIDEO_W, memo }: { video: BaseItem; width?: number; memo?: string }) {
  const t = useTheme();
  const client = useAuth((s) => s.client);
  const height = Math.round((width * 9) / 16);
  const thumb = client?.videoThumbUrl(video, 480);
  const title = videoTitle(video.Name, video.Artists ?? []) || video.Name;
  return (
    <Focus ring={false} memo={memo} onPress={() => playVideo(video)} accessibilityLabel={title}>
      {(focused) => (
        <View style={{ width }}>
          <View style={{ width, height, borderRadius: t.radius.card, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center' }}>
            {thumb ? <Image source={thumb} style={{ position: 'absolute', width, height }} contentFit="cover" recyclingKey={video.Id} /> : <Ionicons name="film-outline" size={32} color={t.colors.textMuted} />}
          </View>
          {focused ? <Ring radius={t.radius.card} /> : null}
          <TT variant="bodyStrong" numberOfLines={1} color={focused ? t.colors.text : t.colors.textSecondary} style={{ marginTop: 10 }}>
            {title}
          </TT>
          <TT variant="caption" numberOfLines={1} color={t.colors.textMuted} style={{ marginTop: 2 }}>
            {video.Artists?.join(', ') ?? ''}
          </TT>
        </View>
      )}
    </Focus>
  );
}

