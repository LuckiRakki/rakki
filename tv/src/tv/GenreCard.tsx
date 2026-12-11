// A genre tile (Spotify's "Browse all", as on the phone): its colour, its name and a cover tilted
// in the corner. Focused, the white ring.
import { router } from 'expo-router';
import { View } from 'react-native';

import type { GenreCount } from '@/api/jellyfin';
import { useGenreCounts } from '@/api/queries';
import { Artwork } from '@/ui/Artwork';
import { useGenreColor } from '@/ui/GenreTile';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TT } from '~/tv/ui';

export function GenreCard({ genre, width, height, memo }: { genre: GenreCount; width: number; height: number; memo?: string }) {
  const t = useTheme();
  const color = useGenreColor(genre, genre.name);
  const art = Math.round(height * 0.62);
  return (
    <Focus radius={t.radius.card} memo={memo} onPress={() => router.push(`/genre/${encodeURIComponent(genre.name)}`)} accessibilityLabel={genre.name}>
      <View style={{ width, height, borderRadius: t.radius.card, backgroundColor: color, overflow: 'hidden' }}>
        <TT variant="heading" numberOfLines={2} color="#FFFFFF" style={{ margin: 14, marginRight: art * 0.55 }}>
          {genre.name}
        </TT>
        {genre.album ? (
          <View style={{ position: 'absolute', right: -art * 0.18, bottom: -art * 0.08, transform: [{ rotate: '25deg' }] }}>
            <Artwork item={genre.album} size={art} rounded={4} />
          </View>
        ) : null}
      </View>
    </Focus>
  );
}

/** The genre page's big tile: the genre's colour with its cover tilted in the corner. */
export function GenreTile({ name, size }: { name: string; size: number }) {
  const t = useTheme();
  const genre = useGenreCounts().data?.find((g) => g.name === name);
  const color = useGenreColor(genre, name);
  const art = Math.round(size * 0.62);
  return (
    <View style={{ width: size, height: size, borderRadius: t.radius.card, backgroundColor: color, overflow: 'hidden' }}>
      {genre?.album ? (
        <View style={{ position: 'absolute', right: -art * 0.12, bottom: -art * 0.06, transform: [{ rotate: '25deg' }] }}>
          <Artwork item={genre.album} size={art} rounded={6} />
        </View>
      ) : null}
    </View>
  );
}
