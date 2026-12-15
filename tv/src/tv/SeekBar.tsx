// The player's progress bar, for the remote: move onto it and Left / Right go back and forward
// 10 seconds (hold to keep going). The times show on both sides.
import { useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';

import { formatDuration } from '@/lib/format';
import { useProgressFill, useProgressSeconds } from '@/player/useProgress';
import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { SEEK_SECONDS, seekBy } from '~/tv/keys';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { TT } from '~/tv/ui';

const DOWN = 0;

export function SeekBar({ width, onFocus }: { width: number; onFocus?: () => void }) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const on = useRef(false);
  const { position, duration } = useProgressSeconds();
  const fill = useProgressFill();
  // Slid, not resized: an animated width lays out the whole screen again on every frame.
  const filled = useAnimatedStyle(() => ({ transform: [{ translateX: (Math.max(0, Math.min(1, fill.get())) - 1) * width }] }));

  useTVEventHandler((e: HWEvent) => {
    if (!on.current || e.eventKeyAction !== DOWN) return;
    if (e.eventType === 'right') seekBy(SEEK_SECONDS);
    else if (e.eventType === 'left') seekBy(-SEEK_SECONDS);
  });

  return (
    // Left and Right stay on the bar (they move through the song instead).
    <TVFocusGuideView trapFocusLeft trapFocusRight>
      <Focus
        ring={false}
        grow={1}
        memo="seek"
        accessibilityLabel="Song Position"
        onFocus={() => {
          onFocus?.();
          on.current = true;
          setFocused(true);
        }}
        onBlur={() => {
          on.current = false;
          setFocused(false);
        }}>
        <View style={{ width, paddingVertical: 8 }}>
          <View style={{ height: focused ? 8 : 4, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.22)', overflow: 'hidden', justifyContent: 'center' }}>
            <Animated.View style={[{ width, height: '100%', borderRadius: 4, backgroundColor: focused ? '#FFFFFF' : t.colors.text }, filled]} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
            <TT variant="caption" color={focused ? t.colors.text : t.colors.textMuted} style={{ fontVariant: ['tabular-nums'] }}>
              {formatDuration(position)}
            </TT>
            {focused ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Ionicons name="play-back" size={12} color={t.colors.textSecondary} />
                <TT variant="caption" color={t.colors.textSecondary}>
                  {SEEK_SECONDS} sec
                </TT>
                <Ionicons name="play-forward" size={12} color={t.colors.textSecondary} />
              </View>
            ) : null}
            <TT variant="caption" color={focused ? t.colors.text : t.colors.textMuted} style={{ fontVariant: ['tabular-nums'] }}>
              {duration ? formatDuration(duration) : '–:––'}
            </TT>
          </View>
        </View>
      </Focus>
    </TVFocusGuideView>
  );
}
