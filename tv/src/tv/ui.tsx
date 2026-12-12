// Rakki TV's sizes, motion and type, for a TV seen from the sofa. Android TV lays out a 1080p screen as
// 960 x 540 points; everything here is in those points. Colours, fonts and glass come from the
// shared theme (src/ui/theme.ts), so the TV follows the same Rakki 2.0 look as the phone.
import { Text, type TextProps } from 'react-native';

import { makeStyles } from '@/ui/theme';

export const TV = {
  /** TVs crop the picture's edges: nothing important closer to the edge than this. */
  edgeX: 48,
  edgeY: 27,
  /** The tabs across the top of the browse screen; pages start under them. */
  nav: 66,
  /** The mini player down the left (closed: the cover); pages start right of it… */
  pageLeft: 80,
  /** …the mini player open… */
  miniOpen: 300,
  /** …and the pages' content starts this far in (92 from the screen's edge, where the tabs start). */
  content: 12,
  /** …and this far down from the tabs. */
  pageTop: 6,
  /** Focus: a white ring this far outside, and the focused card a little bigger. */
  ring: 3,
  ringGap: 3,
  grow: 1.07,
  /** Cards on the shelves. */
  card: 124,
  gap: 18,
};

/** The motion everything shares: quick out, gentle settle (a TV's remote wants snappy, not floaty). */
export const MOTION = {
  /** Focus growing, tabs, small things. */
  quick: 170,
  /** Pages and panels coming in. */
  enter: 260,
  /** Things leaving. */
  leave: 160,
};

type Variant = 'display' | 'title' | 'heading' | 'body' | 'bodyStrong' | 'caption' | 'label';

/** TV text: bigger than the phone's. `color` overrides the variant's colour. */
export function TT({ variant = 'body', color, style, ...rest }: TextProps & { variant?: Variant; color?: string }) {
  const styles = useText();
  return <Text {...rest} style={[styles[variant], color ? { color } : null, style]} />;
}

export const useText = makeStyles((t) => ({
  display: { fontFamily: t.fonts.display, fontSize: 32, color: t.colors.text, letterSpacing: -0.7 },
  title: { fontFamily: t.fonts.title, fontSize: 24, color: t.colors.text, letterSpacing: -0.4 },
  heading: { fontFamily: t.fonts.bold, fontSize: 18, color: t.colors.text, letterSpacing: -0.2 },
  body: { fontFamily: t.fonts.regular, fontSize: 15, color: t.colors.text },
  bodyStrong: { fontFamily: t.fonts.semibold, fontSize: 15, color: t.colors.text },
  caption: { fontFamily: t.fonts.medium, fontSize: 13, color: t.colors.textSecondary },
  label: { fontFamily: t.fonts.bold, fontSize: 11, color: t.colors.textMuted, letterSpacing: 1, textTransform: 'uppercase' },
}));
