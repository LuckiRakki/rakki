// Settings → Look applied to the whole app: its size (the webview's own zoom, so everything
// scales together, as with Ctrl and + in a browser), typeface, corners, spacing and motion (as
// attributes on <html> the styles follow), and the lyrics' size.
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { useEffect } from 'react';

import { fontInfo, isFontKey } from '@/appearance/fontList';
import { inTauri } from '~/lib/tauri';
import { useLook } from '~/settings/look';

export function useApplyLook() {
  const app = useLook((s) => s.app);
  const lyricsSize = useLook((s) => s.lyricsSize);

  useEffect(() => {
    if (inTauri) void getCurrentWebview().setZoom(app.size).catch(() => {});
    // A plain browser tab (development): CSS zoom does the same.
    else document.documentElement.style.setProperty('zoom', String(app.size));
  }, [app.size]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.font = app.font;
    root.style.setProperty('--app-font', fontStack(app.font, app.installedFont));
    root.dataset.corners = app.corners;
    root.dataset.density = app.density;
    root.toggleAttribute('data-reduce-motion', app.reduceMotion);
    root.dataset.glass = app.glass;
    root.dataset.pause = app.pause;
  }, [app.font, app.installedFont, app.corners, app.density, app.reduceMotion, app.glass, app.pause]);

  useEffect(() => document.documentElement.style.setProperty('--lyrics-size', String(lyricsSize)), [lyricsSize]);
}

const FALLBACK = "'Segoe UI', system-ui, sans-serif";

/** The CSS font-family for a Look font: Figtree stands in for anything an installed font lacks. */
export function fontStack(font: string, installed = ''): string {
  if (isFontKey(font)) return `'${fontInfo(font).css}', ${FALLBACK}`;
  if (font === 'installed' && installed.trim()) return `${cssName(installed)}, 'Figtree Variable', ${FALLBACK}`;
  if (font === 'system') return `'Segoe UI Variable Text', ${FALLBACK}`;
  return `'Figtree Variable', ${FALLBACK}`;
}

/** A font's name as a CSS string (quotes and backslashes escaped). */
export function cssName(name: string): string {
  return `"${name.trim().replace(/["\\]/g, (c) => `\\${c}`)}"`;
}
