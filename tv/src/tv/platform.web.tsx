// Web preview stand-ins for the TV pieces of React Native (react-native-web has none of them).
import { forwardRef, useEffect } from 'react';
import { View, type ViewProps } from 'react-native';

export type HWEvent = { eventType: string; eventKeyAction?: number; tag?: number };

type GuideProps = ViewProps & {
  autoFocus?: boolean;
  trapFocusUp?: boolean;
  trapFocusDown?: boolean;
  trapFocusLeft?: boolean;
  trapFocusRight?: boolean;
  destinations?: unknown[];
  enabled?: boolean;
  onFocusEnter?: () => void;
  onFocusLeave?: () => void;
};

export const TVFocusGuideView = forwardRef<View, GuideProps>(function TVFocusGuideView(
  {
    autoFocus: _a,
    trapFocusUp: _u,
    trapFocusDown: _d,
    trapFocusLeft: _l,
    trapFocusRight: _r,
    destinations: _dest,
    enabled: _e,
    onFocusEnter,
    onFocusLeave,
    ...rest
  },
  ref,
) {
  // Focus moving into and out of the area (keyboard Tab or a click), like the TV's guide.
  const focusProps = {
    onFocus: () => onFocusEnter?.(),
    onBlur: (e: { currentTarget: unknown; relatedTarget?: unknown }) => {
      const area = e.currentTarget as { contains?: (n: unknown) => boolean };
      if (!area.contains?.(e.relatedTarget ?? null)) onFocusLeave?.();
    },
  };
  return <View ref={ref} {...rest} {...(focusProps as object)} />;
});

const KEYS: Record<string, string> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Enter: 'select',
  ' ': 'playPause',
  n: 'next',
  p: 'previous',
};

/** The keyboard as a remote (arrows, Enter, Space = play/pause, N and P = next and previous). */
export function useTVEventHandler(handler: (e: HWEvent) => void) {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const type = KEYS[e.key];
      if (type) handler({ eventType: type, eventKeyAction: 0 });
    };
    const up = (e: KeyboardEvent) => {
      const type = KEYS[e.key];
      if (type) handler({ eventType: type, eventKeyAction: 1 });
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [handler]);
}

export const IS_TV = false;
