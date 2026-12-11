// A radio station on a shelf or in the Radio grid: what's on air (SUB/WAVE stations), else the
// radio picture. Select tunes in.
import type { BaseItem } from '@/api/jellyfin';
import { usePlayer } from '@/player/store';
import { useStationOnAir } from '@/radio/live';
import type { Station } from '@/radio/stations';
import { Card } from '~/tv/Card';
import { TV } from '~/tv/ui';
import { router } from 'expo-router';

export function StationCard({ station, size = TV.card, memo, preferred }: { station: Station; size?: number; memo?: string; preferred?: boolean }) {
  const onAir = useStationOnAir(station);
  const item: BaseItem = {
    Id: station.id,
    Name: station.name,
    Type: 'Station',
    Radio: { stationId: station.id, streamUrl: station.streamUrl, coverUrl: onAir?.coverUrl },
  };
  return (
    <Card
      item={item}
      size={size}
      memo={memo}
      preferred={preferred}
      title={station.name}
      subtitle={onAir ? `${onAir.title} · ${onAir.artist}` : 'Radio'}
      onPress={() => {
        usePlayer.getState().playStation(station);
        router.push('/player');
      }}
    />
  );
}
