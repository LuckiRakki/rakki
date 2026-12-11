// A cover on a shelf or in a grid (album, playlist, mix, artist, station): the picture, its name
// and a line under it. Focused, it grows and the picture gets the white ring.
import { View } from 'react-native';

import type { BaseItem } from '@/api/jellyfin';
import { Artwork } from '@/ui/Artwork';
import { useTheme } from '@/ui/theme';
import { Focus, Ring } from '~/tv/Focus';
import { TT, TV } from '~/tv/ui';

export function Card({
  item,
  title,
  subtitle,
  size = TV.card,
  round,
  onPress,
  onLongPress,
  memo,
  preferred,
  snap,
  art,
}: {
  item?: BaseItem;
  title: string;
  subtitle?: string;
  size?: number;
  round?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  memo?: string;
  preferred?: boolean;
  snap?: 'start' | 'center' | 'end';
  /** Something else in the picture's place (Liked Songs' heart tile). */
  art?: React.ReactNode;
}) {
  const t = useTheme();
  const radius = round ? size / 2 : t.radius.card;
  return (
    <Focus onPress={onPress} onLongPress={onLongPress} memo={memo} preferred={preferred} ring={false} snap={snap} accessibilityLabel={title}>
      {(focused) => (
        <View style={{ width: size }}>
          <View>
            {art ?? <Artwork item={item} size={size} rounded={radius} />}
            {focused ? <Ring radius={radius} /> : null}
          </View>
          <TT
            variant="bodyStrong"
            numberOfLines={1}
            color={focused ? t.colors.text : t.colors.textSecondary}
            style={{ marginTop: 10, textAlign: round ? 'center' : 'left' }}>
            {title}
          </TT>
          {subtitle ? (
            <TT variant="caption" numberOfLines={1} color={t.colors.textMuted} style={{ marginTop: 2, textAlign: round ? 'center' : 'left' }}>
              {subtitle}
            </TT>
          ) : null}
        </View>
      )}
    </Focus>
  );
}

/** A card's place while its shelf loads. */
export function CardPlaceholder({ size = TV.card, round }: { size?: number; round?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ width: size }}>
      <View style={{ width: size, height: size, borderRadius: round ? size / 2 : t.radius.card, backgroundColor: 'rgba(255,255,255,0.08)' }} />
      <View style={{ width: size * 0.7, height: 12, borderRadius: 6, marginTop: 12, backgroundColor: 'rgba(255,255,255,0.08)' }} />
      <View style={{ width: size * 0.45, height: 10, borderRadius: 5, marginTop: 8, backgroundColor: 'rgba(255,255,255,0.06)' }} />
    </View>
  );
}
