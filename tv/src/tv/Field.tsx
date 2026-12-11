// A text box for the remote: a button until you pick it (so moving past doesn't pop the TV's
// keyboard up), then Select opens the keyboard. White when focused or typing.
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { TextInput, View, type TextInputProps } from 'react-native';

import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { Focus } from '~/tv/Focus';

const INK = '#0B0B0D';

export interface FieldProps extends Omit<TextInputProps, 'style'> {
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  memo?: string;
  preferred?: boolean;
  height?: number;
}

export const Field = forwardRef<TextInput, FieldProps>(function Field({ icon, memo, preferred, height = 56, onFocus, onBlur, ...input }, outer) {
  const t = useTheme();
  const ref = useRef<TextInput>(null);
  useImperativeHandle(outer, () => ref.current as TextInput);
  const [editing, setEditing] = useState(false);
  return (
    <Focus ring={false} grow={1} memo={memo} preferred={preferred} onPress={() => ref.current?.focus()} accessibilityLabel={input.placeholder}>
      {(focused) => {
        const lit = focused || editing;
        return (
          <View
            style={{
              height,
              borderRadius: height / 2,
              paddingHorizontal: 22,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 14,
              backgroundColor: lit ? '#FFFFFF' : 'rgba(255,255,255,0.10)',
            }}>
            {icon ? <Ionicons name={icon} size={22} color={lit ? INK : t.colors.textSecondary} /> : null}
            <TextInput
              ref={ref}
              {...input}
              onFocus={(e) => {
                setEditing(true);
                onFocus?.(e);
              }}
              onBlur={(e) => {
                setEditing(false);
                onBlur?.(e);
              }}
              placeholderTextColor={lit ? 'rgba(11,11,13,0.55)' : t.colors.textMuted}
              focusable={false}
              style={{ flex: 1, fontFamily: t.fonts.semibold, fontSize: 20, color: lit ? INK : t.colors.text, padding: 0 }}
            />
          </View>
        );
      }}
    </Focus>
  );
});
