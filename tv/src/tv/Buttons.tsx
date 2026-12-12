// Buttons for the remote: pills with an icon and a name (Play, Shuffle), and round icon buttons
// (the player's controls). Focused, they turn white with dark ink, as across Google TV.
import type { Ref } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';
import { TT } from '~/tv/ui';

const INK = '#0B0B0D';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

export function PillButton({
  icon,
  label,
  onPress,
  primary,
  preferred,
  memo,
  disabled,
}: {
  icon?: IconName;
  label: string;
  onPress: () => void;
  /** The page's main action: the accent colour while not focused. */
  primary?: boolean;
  preferred?: boolean;
  memo?: string;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <Focus onPress={onPress} preferred={preferred} memo={memo} ring={false} grow={1.05} disabled={disabled} accessibilityLabel={label}>
      {(focused) => {
        const ink = focused ? INK : primary ? t.colors.onAccent : t.colors.text;
        return (
          <View
            style={{
              height: 44,
              paddingHorizontal: 22,
              borderRadius: 22,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              opacity: disabled ? 0.4 : 1,
              backgroundColor: focused ? '#FFFFFF' : primary ? t.colors.accent : 'rgba(255,255,255,0.12)',
            }}>
            {icon ? <Ionicons name={icon} size={20} color={ink} /> : null}
            <TT variant="bodyStrong" color={ink}>
              {label}
            </TT>
          </View>
        );
      }}
    </Focus>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  size = 48,
  active,
  primary,
  preferred,
  memo,
  onFocus,
  busy,
  badge,
  ref,
}: {
  ref?: Ref<View>;
  icon: IconName;
  /** Said by TalkBack, and the button's name. */
  label: string;
  onPress: () => void;
  size?: number;
  /** On (shuffle, repeat, liked): the accent colour. */
  active?: boolean;
  /** The play/pause circle: the accent fill. */
  primary?: boolean;
  preferred?: boolean;
  memo?: string;
  onFocus?: () => void;
  /** Loading (the play button while a song buffers). */
  busy?: boolean;
  /** A little mark on it (repeat one: "1"). */
  badge?: string;
}) {
  const t = useTheme();
  return (
    <Focus ref={ref} onPress={onPress} preferred={preferred} memo={memo} ring={false} grow={1.08} accessibilityLabel={label} onFocus={onFocus}>
      {(focused) => (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: focused ? '#FFFFFF' : primary ? t.colors.accent : 'transparent',
          }}>
          {busy ? (
            <ActivityIndicator color={focused ? INK : primary ? t.colors.onAccent : t.colors.text} />
          ) : (
            <Ionicons
              name={icon}
              size={Math.round(size * 0.46)}
              color={focused ? INK : primary ? t.colors.onAccent : active ? t.colors.accentText : t.colors.text}
            />
          )}
          {badge ? (
            <TT style={{ position: 'absolute', top: Math.round(size * 0.12), right: Math.round(size * 0.14), fontFamily: t.fonts.black, fontSize: 10, color: focused ? INK : t.colors.accentText }}>
              {badge}
            </TT>
          ) : null}
          {active && !focused && !badge ? (
            <View style={{ position: 'absolute', bottom: Math.round(size * 0.1), width: 4, height: 4, borderRadius: 2, backgroundColor: t.colors.accentText }} />
          ) : null}
        </View>
      )}
    </Focus>
  );
}
