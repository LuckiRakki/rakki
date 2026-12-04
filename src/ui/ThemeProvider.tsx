import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { DEFAULT_FONT, isFontReady, loadFont, useLoadedFonts } from '@/appearance/fonts';
import { useLucidAccent } from '@/appearance/lucid';
import { useOwnFont } from '@/appearance/ownFont';
import { APPEARANCE_DEFAULTS, useAppearance, type Appearance } from '@/appearance/store';
import { useThemeColors } from '@/appearance/themes';
import { buildTheme, ThemeContext } from '@/ui/theme';

const KEYS = Object.keys(APPEARANCE_DEFAULTS) as (keyof Appearance)[];

/**
 * Rebuilds the theme whenever an appearance setting or the theme file changes, when iOS Reduce Motion changes,
 * and (in Lucid mode) whenever the playing album changes; the whole app follows.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const appearance = useAppearance(
    useShallow((s) => {
      const out = {} as Record<string, unknown>;
      for (const k of KEYS) out[k] = s[k];
      return out as unknown as Appearance;
    }),
  );
  const lucid = useLucidAccent(appearance.accentMode === 'lucid');
  const accent = lucid ?? appearance.accent;
  const themeColors = useThemeColors();
  const [systemReduceMotion, setSystemReduceMotion] = useState(false);
  // The font you picked once its files are in (a preset or an import can pick one that isn't yet);
  // Figtree, always loaded, until then, so no text ever draws in a font that isn't there.
  // (Asked through the store, so it's asked again whenever a font finishes loading.)
  const ownFamily = useOwnFont((s) => s.font?.family);
  const fontReady = useLoadedFonts(() => isFontReady(appearance.font));
  const shown = fontReady ? appearance.font : DEFAULT_FONT;
  useEffect(() => {
    if (!fontReady) loadFont(appearance.font).catch(() => {});
  }, [appearance.font, fontReady]);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setSystemReduceMotion);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduceMotion);
    return () => sub.remove();
  }, []);

  const theme = useMemo(
    () => buildTheme({ ...appearance, accent, font: shown }, { systemReduceMotion, theme: themeColors }),
    // ownFamily: your own font replaced by another keeps the setting 'own' but draws with the new file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [appearance, accent, shown, ownFamily, systemReduceMotion, themeColors],
  );
  return <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>;
}
