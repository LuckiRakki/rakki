// Everything you can move to with the remote's arrows is a <Focus>: it grows a little and gets a
// white ring when focused (or lets its children draw their own focused look), and Select presses
// it. A screen remembers what was focused on it, so coming Back to it lands where you were.
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useFocusEffect } from 'expo-router';

import { useTheme } from '@/ui/theme';
import { usePageShown, useShell } from '~/tv/shell';
import { TV } from '~/tv/ui';

type Focusable = View & { requestTVFocus?: () => void };

interface Scope {
  register(key: string, ref: RefObject<Focusable | null>): () => void;
  remember(key: string): void;
  focus(key: string): boolean;
}

const ScopeContext = createContext<Scope | null>(null);

/** What's focused now (any screen), so an overlay can give focus back when it closes. */
let focusedNow: RefObject<Focusable | null> | null = null;

/** What's focused now, to compare later (did a key press move focus anywhere?). */
export function focusedNowRef(): RefObject<Focusable | null> | null {
  return focusedNow;
}

/** Hand back: the thing focused now, to focus again later (after a menu closes). */
export function takeFocusedNow(): () => void {
  const ref = focusedNow;
  return () => ref?.current?.requestTVFocus?.();
}

/**
 * One per screen: remembers the last focused thing (by its `memo`) and focuses it again when the
 * screen comes back on top (Back from an album lands on the album you opened).
 */
export function FocusScope({ children }: { children: ReactNode }) {
  const refs = useRef(new Map<string, RefObject<Focusable | null>>());
  const last = useRef<string | null>(null);
  const scope = useMemo<Scope>(
    () => ({
      register(key, ref) {
        refs.current.set(key, ref);
        return () => {
          if (refs.current.get(key) === ref) refs.current.delete(key);
        };
      },
      remember(key) {
        last.current = key;
      },
      focus(key) {
        const ref = refs.current.get(key);
        if (!ref?.current?.requestTVFocus) return false;
        ref.current.requestTVFocus();
        return true;
      },
    }),
    [],
  );
  useFocusEffect(
    useCallback(() => {
      const key = last.current;
      if (!key) return;
      // After the screen on top has gone, so Android doesn't move focus again after us.
      const id = setTimeout(() => scope.focus(key), 60);
      return () => clearTimeout(id);
    }, [scope]),
  );
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}

/** Focus something on this screen by its `memo` (false if it isn't there). */
export function useFocusScope(): Scope | null {
  return useContext(ScopeContext);
}

export interface FocusProps {
  children: ReactNode | ((focused: boolean) => ReactNode);
  onPress?: () => void;
  onLongPress?: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
  /** The corners of what's inside, for the ring. */
  radius?: number;
  /** How much bigger it gets when focused (1 = not at all). */
  grow?: number;
  /** Draw the white ring (off when the children show focus themselves). */
  ring?: boolean;
  /** A name unique on this screen: what Back comes back to. */
  memo?: string;
  /** Focused when it appears (unless the rail has focus or its page is hidden). */
  preferred?: boolean;
  /** Take focus when it appears, whatever has it now (panels over the page). */
  claim?: boolean;
  disabled?: boolean;
  /** False: can't be focused right now (stays on screen). */
  focusable?: boolean;
  style?: StyleProp<ViewStyle>;
  /** In a list that lines the focused item up (snapToAlignment="item"): where it lines up. */
  snap?: 'start' | 'center' | 'end';
  accessibilityLabel?: string;
}

export const Focus = forwardRef<Focusable, FocusProps>(function Focus(
  { children, onPress, onLongPress, onFocus, onBlur, radius = 8, grow = TV.grow, ring = true, memo, preferred, claim, disabled, focusable, style, snap, accessibilityLabel },
  outer,
) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const ref = useRef<Focusable>(null);
  useImperativeHandle(outer, () => ref.current as Focusable);
  const scope = useContext(ScopeContext);
  const shown = usePageShown();
  useEffect(() => (memo && scope ? scope.register(memo, ref) : undefined), [memo, scope]);
  // hasTVPreferredFocus alone loses to whatever is focused under a panel that slides in, so ask
  // again once it has arrived.
  useEffect(() => {
    if (!claim) return;
    const ids = [60, 360].map((ms) => setTimeout(() => ref.current?.requestTVFocus?.(), ms));
    return () => ids.forEach(clearTimeout);
  }, [claim]);
  const scale = useSharedValue(1);
  const scaled = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const duration = t.reduceMotion ? 0 : 160;

  return (
    <Pressable
      ref={ref}
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      focusable={focusable}
      // A page switched in under the tabs doesn't pull focus off them.
      hasTVPreferredFocus={claim || (preferred && shown && !useShell.getState().navFocused)}
      accessibilityLabel={accessibilityLabel}
      scrollSnapAlign={snap}
      onFocus={() => {
        setFocused(true);
        focusedNow = ref;
        if (grow !== 1) scale.set(withTiming(grow, { duration }));
        if (memo) scope?.remember(memo);
        onFocus?.();
      }}
      onBlur={() => {
        setFocused(false);
        if (grow !== 1) scale.set(withTiming(1, { duration }));
        onBlur?.();
      }}
      style={style}>
      <Animated.View style={grow !== 1 ? scaled : undefined}>
        {typeof children === 'function' ? children(focused) : children}
        {ring && focused ? <Ring radius={radius} /> : null}
      </Animated.View>
    </Pressable>
  );
});

/**
 * The focus mark: a soft white edge hugging the item's own corners and a shadow under it, so the
 * focused item looks lifted toward you (it replaced a hard white square, Lucki 2026-12-13).
 */
export function Ring({ radius }: { radius: number }) {
  return <View pointerEvents="none" style={[styles.ring, { borderRadius: radius }]} />;
}

const styles = StyleSheet.create({
  ring: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    boxShadow: '0 10px 28px rgba(0, 0, 0, 0.55), 0 0 0 2px rgba(255, 255, 255, 0.7)',
  },
});
