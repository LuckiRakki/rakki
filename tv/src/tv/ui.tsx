// Rakki TV's sizes and type, for a TV seen from the sofa. Android TV lays out a 1080p screen as
// 960 x 540 points; everything here is in those points. Colours, fonts and glass come from the
// shared theme (src/ui/theme.ts), so the TV follows the same Rakki 2.0 look as the phone.
import { Text, type TextProps } from 'react-native';

import { makeStyles } from '@/ui/theme';

export const TV = {
  /** TVs crop the picture's edges: nothing important closer to the edge than this. */
  edgeX: 48,
  edgeY: 27,
  /** The navigation rail, closed (icons) and open (names). */
  rail: 92,
  railOpen: 248,
  /** Pages start right of the closed rail (so moving right from the rail always finds them)… */
  pageLeft: 92,
  /** …and their content starts this far in from there (112 from the screen's edge). */
  content: 20,
  /** Focus: a white ring this far outside, and the focused card a little bigger. */
  ring: 3,
  ringGap: 3,
  grow: 1.07,
  /** Cards on the shelves. */
  card: 148,
  gap: 20,
};

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'caption' | 'label';

/** TV text: bigger than the phone's. `color` overrides the variant's colour. */
export function TT({ variant = 'body', color, style, ...rest }: TextProps & { variant?: Variant; color?: string }) {
  const styles = useText();
  return <Text {...rest} style={[styles[variant], color ? { color } : null, style]} />;
}

export const useText = makeStyles((t) => ({
  display: { fontFamily: t.fonts.display, fontSize: 38, color: t.colors.text, letterSpacing: -0.8 },
  title: { fontFamily: t.fonts.title, fontSize: 28, color: t.colors.text, letterSpacing: -0.5 },
  heading: { fontFamily: t.fonts.bold, fontSize: 20, color: t.colors.text, letterSpacing: -0.2 },
  body: { fontFamily: t.fonts.regular, fontSize: 16, color: t.colors.text },
  bodyStrong: { fontFamily: t.fonts.semibold, fontSize: 16, color: t.colors.text },
  caption: { fontFamily: t.fonts.medium, fontSize: 14, color: t.colors.textSecondary },
  label: { fontFamily: t.fonts.bold, fontSize: 12, color: t.colors.textMuted, letterSpacing: 1, textTransform: 'uppercase' },
}));
