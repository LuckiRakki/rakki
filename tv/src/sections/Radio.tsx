// Radio: your stations in a grid (the same list as on the phone and desktop: it's saved on your
// server). SUB/WAVE stations show what's on air. Stations are added on the phone or desktop.
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { homeOrder, useStations } from '@/radio/stations';
import { useTheme } from '@/ui/theme';
import { StationCard } from '~/tv/StationCard';
import { TT, TV } from '~/tv/ui';

const COLUMNS = 5;

export function Radio() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const stations = homeOrder(useStations((s) => s.stations));
  const size = Math.floor((width - TV.pageLeft - TV.content - TV.edgeX - TV.gap * (COLUMNS - 1)) / COLUMNS);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY + 40, paddingLeft: TV.content, paddingRight: TV.edgeX }}
      showsVerticalScrollIndicator={false}>
      <TT variant="display">Radio</TT>
      {stations.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: TV.gap, rowGap: 28, marginTop: 24 }}>
          {stations.map((s, i) => (
            <View key={s.id} style={{ width: size }}>
              <StationCard station={s} size={size} memo={`station:${s.id}`} preferred={i === 0} />
            </View>
          ))}
        </View>
      ) : (
        <View style={{ marginTop: 24, maxWidth: 560 }}>
          <TT variant="heading">No stations yet</TT>
          <TT variant="body" color={t.colors.textSecondary} style={{ marginTop: 8 }}>
            Add radio stations in Rakki on your phone or computer. They’re saved on your server, so they show up here too.
          </TT>
        </View>
      )}
    </ScrollView>
  );
}
