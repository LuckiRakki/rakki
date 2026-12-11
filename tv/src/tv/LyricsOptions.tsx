// The lyrics' look, picked on the player (top right, away from play and pause): the size
// (Compact, Default, Large, Huge), left or centred lines, and Spicy or Regular. They're the same
// settings as the phone's lyrics style, so they stay picked.
import { View } from 'react-native';

import { useLyricsStyle } from '@/lyrics/style';
import { useSettings } from '@/settings/store';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { TT } from '~/tv/ui';

const INK = '#0B0B0D';

export const LYRIC_SIZES = [
  { key: 'compact', label: 'Compact', scale: 0.8 },
  { key: 'default', label: 'Default', scale: 1 },
  { key: 'large', label: 'Large', scale: 1.25 },
  { key: 'huge', label: 'Huge', scale: 1.5 },
] as const;

function Choice({ label, on, onPress, memo }: { label: string; on: boolean; onPress: () => void; memo: string }) {
  const t = useTheme();
  return (
    <Focus ring={false} grow={1.05} memo={memo} onPress={onPress} accessibilityLabel={label}>
      {(focused) => (
        <View
          style={{
            height: 34,
            paddingHorizontal: 14,
            borderRadius: 17,
            justifyContent: 'center',
            backgroundColor: focused ? '#FFFFFF' : on ? 'rgba(255,255,255,0.22)' : 'transparent',
          }}>
          <TT variant="caption" color={focused ? INK : on ? t.colors.text : t.colors.textSecondary} style={{ fontFamily: t.fonts.bold }}>
            {label}
          </TT>
        </View>
      )}
    </Focus>
  );
}

function Group({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', gap: 2, padding: 3, borderRadius: 20, backgroundColor: 'rgba(0,0,0,0.28)' }}>{children}</View>;
}

export function LyricsOptions() {
  const mode = useSettings((s) => s.lyricsMode);
  const size = useLyricsStyle((s) => (mode === 'spicy' ? s.spicySize : s.regularSize));
  const align = useLyricsStyle((s) => (mode === 'spicy' ? s.spicy.align : s.regularAlign));
  const current = LYRIC_SIZES.reduce((best, x) => (Math.abs(x.scale - size) < Math.abs(best.scale - size) ? x : best));

  const setSize = (scale: number) => {
    // Both looks get the size, so switching between them keeps it.
    useLyricsStyle.getState().set('spicySize', scale);
    useLyricsStyle.getState().set('regularSize', scale);
  };
  const setAlign = (to: 'left' | 'center') => {
    useLyricsStyle.getState().setSpicy('align', to);
    useLyricsStyle.getState().set('regularAlign', to);
  };

  return (
    <TVFocusGuideView autoFocus style={{ flexDirection: 'row', gap: 10 }}>
      <Group>
        {LYRIC_SIZES.map((s) => (
          <Choice key={s.key} label={s.label} on={s.key === current.key} memo={`size:${s.key}`} onPress={() => setSize(s.scale)} />
        ))}
      </Group>
      <Group>
        <Choice label="Left" on={align === 'left'} memo="align:left" onPress={() => setAlign('left')} />
        <Choice label="Centered" on={align === 'center'} memo="align:center" onPress={() => setAlign('center')} />
      </Group>
      <Group>
        <Choice label="Spicy" on={mode === 'spicy'} memo="mode:spicy" onPress={() => useSettings.getState().set('lyricsMode', 'spicy')} />
        <Choice label="Regular" on={mode === 'regular'} memo="mode:regular" onPress={() => useSettings.getState().set('lyricsMode', 'regular')} />
      </Group>
    </TVFocusGuideView>
  );
}
