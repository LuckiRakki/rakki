// An album, playlist, artist or genre page: the picture, the name and the buttons on the left,
// the songs (and shelves) on the right. Left and right each remember where you were.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/ui/theme';
import { FocusScope } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { TT, TV } from '~/tv/ui';

export const LEFT = 300;

export function DetailPage({
  art,
  kicker,
  title,
  lines,
  actions,
  children,
}: {
  art: ReactNode;
  /** Above the name: Album, Playlist, Artist, Genre. */
  kicker: string;
  title: string;
  /** Under the name: the artist, the year and length… */
  lines?: (string | null | undefined | false)[];
  actions: ReactNode;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <FocusScope>
      <View style={styles.page}>
        <TVFocusGuideView autoFocus style={styles.left}>
          {art}
          <TT variant="label" style={{ marginTop: 22 }}>
            {kicker}
          </TT>
          <TT variant="title" numberOfLines={2} style={{ marginTop: 4 }}>
            {title}
          </TT>
          {lines
            ?.filter((l): l is string => !!l)
            .map((l, i) => (
              <TT key={i} variant={i === 0 ? 'bodyStrong' : 'caption'} numberOfLines={1} color={i === 0 ? t.colors.textSecondary : t.colors.textMuted} style={{ marginTop: i === 0 ? 6 : 2 }}>
                {l}
              </TT>
            ))}
          <View style={styles.actions}>{actions}</View>
        </TVFocusGuideView>
        <TVFocusGuideView autoFocus style={styles.right}>
          {children}
        </TVFocusGuideView>
      </View>
    </FocusScope>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, flexDirection: 'row', paddingLeft: TV.edgeX + 16 },
  left: { width: LEFT, paddingTop: TV.edgeY + 24, paddingBottom: TV.edgeY },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 22 },
  right: { flex: 1, marginLeft: 40 },
});

/** The list on the right: room at the top and bottom, and the right edge kept clear. */
export const listPadding = { paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY + 60, paddingRight: TV.edgeX };
