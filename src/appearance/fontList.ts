// The fonts you can pick in Settings → Look, the same list on the phone and the desktop (desktop
// imports this file). Nothing here loads a font: the phone's files are in appearance/fonts.ts, the
// desktop's come from @fontsource-variable (main.tsx). Every font has the five weights Rakki uses
// (400 to 800), except Space Grotesk, which stops at 700.

export type FontKey =
  | 'figtree'
  | 'inter'
  | 'geist'
  | 'manrope'
  | 'jakarta'
  | 'dmsans'
  | 'outfit'
  | 'sora'
  | 'nunito'
  | 'spacegrotesk'
  | 'bricolage'
  | 'atkinson';

export interface FontInfo {
  key: FontKey;
  label: string;
  note: string;
  /** The desktop's CSS family (@fontsource-variable). */
  css: string;
}

/** The phone's font setting: one of the list, or your own font file ('own', appearance/ownFont.ts). */
export type AppFont = FontKey | 'own';

export const DEFAULT_FONT: FontKey = 'figtree';

export const FONT_LIST: readonly FontInfo[] = [
  { key: 'figtree', label: 'Figtree', note: 'Round and friendly (default)', css: 'Figtree Variable' },
  { key: 'inter', label: 'Inter', note: 'Clean and neutral', css: 'Inter Variable' },
  { key: 'geist', label: 'Geist', note: 'Crisp and modern', css: 'Geist Variable' },
  { key: 'manrope', label: 'Manrope', note: 'Tidy, a little technical', css: 'Manrope Variable' },
  { key: 'jakarta', label: 'Plus Jakarta Sans', note: 'Modern and a little wider', css: 'Plus Jakarta Sans Variable' },
  { key: 'dmsans', label: 'DM Sans', note: 'Compact and geometric', css: 'DM Sans Variable' },
  { key: 'outfit', label: 'Outfit', note: 'Geometric and airy', css: 'Outfit Variable' },
  { key: 'sora', label: 'Sora', note: 'Wide and confident', css: 'Sora Variable' },
  { key: 'nunito', label: 'Nunito', note: 'Soft, rounded ends', css: 'Nunito Variable' },
  { key: 'spacegrotesk', label: 'Space Grotesk', note: 'Quirky, with character', css: 'Space Grotesk Variable' },
  { key: 'bricolage', label: 'Bricolage Grotesque', note: 'Bold and expressive', css: 'Bricolage Grotesque Variable' },
  { key: 'atkinson', label: 'Atkinson Hyperlegible', note: 'Made to be easy to read', css: 'Atkinson Hyperlegible Next Variable' },
];

const BY_KEY = new Map(FONT_LIST.map((f) => [f.key, f]));

export function isFontKey(v: unknown): v is FontKey {
  return typeof v === 'string' && BY_KEY.has(v as FontKey);
}

export function fontInfo(key: FontKey): FontInfo {
  return BY_KEY.get(key) ?? (BY_KEY.get(DEFAULT_FONT) as FontInfo);
}
