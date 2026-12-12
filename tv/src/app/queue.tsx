// Up Next: the song playing, then what comes after it. Select plays from there; to the right of
// each song coming up are Move Up, Move Down and Remove. Clear takes out everything after this song.
import { router } from 'expo-router';
import { FlatList, View } from 'react-native';

import { usePlayer } from '@/player/store';
import { openMenu, showToast } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { IconButton, PillButton } from '~/tv/Buttons';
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
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {upcoming.length > 1 ? (
              <PillButton
                icon="trash-outline"
                label="Clear"
                memo="clear"
                onPress={() => {
                  usePlayer.getState().setUpcoming([]);
                  showToast('Up Next cleared');
                }}
              />
            ) : null}
            <PillButton icon="chevron-back" label="Back to Player" memo="back" onPress={() => router.back()} />
          </View>
        </View>
        <FlatList
          data={upcoming}
          keyExtractor={(e) => e.key}
          contentContainerStyle={{ paddingBottom: TV.edgeY + 60, maxWidth: 760 + EDIT_W }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={12}
          renderItem={({ item: entry, index: i }) => (
            <View>
              {i === 1 ? (
                <TT variant="label" style={{ marginLeft: 14, marginTop: 16, marginBottom: 6 }}>
                  Next
                </TT>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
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
                {i === 0 ? <View style={{ width: EDIT_W - 12 }} /> : <EditButtons at={index + i} first={i === 1} last={i === upcoming.length - 1} entryKey={entry.key} />}
              </View>
            </View>
          )}
        />
      </View>
    </FocusScope>
  );
}

const EDIT_SIZE = 44;
const EDIT_W = EDIT_SIZE * 3 + 8 * 2 + 12;

/** Move Up, Move Down, Remove: a blank keeps the columns lined up where one can't go. */
function EditButtons({ at, first, last, entryKey }: { at: number; first: boolean; last: boolean; entryKey: string }) {
  const p = usePlayer.getState;
  const blank = <View style={{ width: EDIT_SIZE, height: EDIT_SIZE }} />;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {first ? blank : <IconButton icon="arrow-up" label="Move Up" size={EDIT_SIZE} memo={`up:${entryKey}`} onPress={() => p().move(at, at - 1)} />}
      {last ? blank : <IconButton icon="arrow-down" label="Move Down" size={EDIT_SIZE} memo={`down:${entryKey}`} onPress={() => p().move(at, at + 1)} />}
      <IconButton icon="close" label="Remove" size={EDIT_SIZE} memo={`remove:${entryKey}`} onPress={() => p().removeAt(at)} />
    </View>
  );
}
