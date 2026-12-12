// Quick picks, as on the desktop's Home: Liked Songs and what you played last, as wide tiles in two
// rows (the cover on the left, the name beside it). Select opens it; hold Select for its menu.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { displayName } from '@/lib/mixes';
import { Artwork } from '@/ui/Artwork';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { MOTION, TT } from '~/tv/ui';

const INK = '#0B0B0D';
export const TILE_H = 54;
const COLUMNS = 4;
const GAP = 12;

export interface Tile {
  key: string;
  title: string;
  item?: BaseItem;
  art?: ReactNode;
  onPress(): void;
  onLongPress?(): void;
}

export function QuickTiles({ tiles, width }: { tiles: Tile[]; width: number }) {
  const w = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, width }}>
      {tiles.map((tile, i) => (
        // One after another, quickly, as they arrive.
        <Animated.View key={tile.key} entering={FadeIn.duration(MOTION.enter).delay(i * 35)}>
          <QuickTile tile={tile} width={w} />
        </Animated.View>
      ))}
    </View>
  );
}

function QuickTile({ tile, width }: { tile: Tile; width: number }) {
  const t = useTheme();
  return (
    <Focus ring={false} grow={1.04} memo={`tile:${tile.key}`} onPress={tile.onPress} onLongPress={tile.onLongPress} accessibilityLabel={tile.title}>
      {(focused) => (
        <View
          style={{
            width,
            height: TILE_H,
            borderRadius: 8,
            overflow: 'hidden',
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: focused ? '#FFFFFF' : 'rgba(255,255,255,0.09)',
          }}>
          {tile.art ?? <Artwork item={tile.item} size={TILE_H} rounded={0} />}
          <TT variant="bodyStrong" numberOfLines={2} color={focused ? INK : t.colors.text} style={{ flex: 1, marginHorizontal: 12, fontSize: 14, lineHeight: 18 }}>
            {tile.title}
          </TT>
        </View>
      )}
    </Focus>
  );
}

/** A tile for an album or playlist. */
export function itemTile(item: BaseItem, onPress: () => void, onLongPress?: () => void): Tile {
  return { key: item.Id, title: displayName(item), item, onPress, onLongPress };
}

export function QuickTilesPlaceholder({ width }: { width: number }) {
  const w = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, width }}>
      {Array.from({ length: COLUMNS * 2 }, (_, i) => (
        <View key={i} style={{ width: w, height: TILE_H, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.06)' }} />
      ))}
    </View>
  );
}
