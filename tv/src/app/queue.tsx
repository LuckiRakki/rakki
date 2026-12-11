// Up Next: the song playing, then what comes after it. Select plays from there.
import { router } from 'expo-router';
import { FlatList, View } from 'react-native';

import { usePlayer } from '@/player/store';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { PillButton } from '~/tv/Buttons';
import { FocusScope } from '~/tv/Focus';
import { TrackRow } from '~/tv/TrackRow';
import { TT, TV } from '~/tv/ui';

export default function QueueScreen() {
  const t = useTheme();
  const queue = usePlayer((s) => s.queue);
  const index = usePlayer((s) => s.index);
  const source = usePlayer((s) => s.source);
  const upcoming = queue.slice(index);

  return (
    <FocusScope>
      <View style={{ flex: 1, paddingLeft: TV.edgeX + 16, paddingRight: TV.edgeX, backgroundColor: 'rgba(8,8,10,0.55)' }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingTop: TV.edgeY + 18, marginBottom: 12 }}>
          <View>
            <TT variant="display">Up Next</TT>
            {source ? (
              <TT variant="bodyStrong" color={t.colors.textSecondary} style={{ marginTop: 4 }}>
                Playing from {source.name}
              </TT>
            ) : null}
          </View>
          <PillButton icon="chevron-back" label="Back to Player" memo="back" onPress={() => router.back()} />
        </View>
        <FlatList
          data={upcoming}
          keyExtractor={(e) => e.key}
          contentContainerStyle={{ paddingBottom: TV.edgeY + 60, maxWidth: 760 }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          renderItem={({ item: entry, index: i }) => (
            <View>
              {i === 1 ? (
                <TT variant="label" style={{ marginLeft: 14, marginTop: 16, marginBottom: 6 }}>
                  Next
                </TT>
              ) : null}
              <TrackRow
                item={entry.item}
                art
                album
                playingKey={i === 0}
                preferred={i === (upcoming.length > 1 ? 1 : 0)}
                memo={`entry:${entry.key}`}
                onPress={() => {
                  if (i > 0) usePlayer.getState().skipTo(index + i);
                  router.back();
                }}
                onLongPress={() => openMenu(entry.item)}
              />
            </View>
          )}
        />
      </View>
    </FocusScope>
  );
}
