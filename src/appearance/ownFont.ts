// Your own font on the phone (Settings → Look → Font → Your Own Font): a .ttf or .otf from a link,
// kept in Rakki's hidden folder (Documents/.rakki/fonts) so it works offline and after updates.
// iOS can't open files from other apps without a native build, so it comes from a link. One file
// is one weight, so every weight uses it (a variable font file still has just its default weight).
import { Directory, File, Paths } from 'expo-file-system';
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';

/** The phone's file system isn't in the web preview. */
export const ownFontSupported = Platform.OS !== 'web';

const KEY = 'rakki.ownFont';
const MAX_BYTES = 15 * 1024 * 1024;

export interface OwnFont {
  /** What it's called in Settings (from the file's name). */
  name: string;
  /** The family it's loaded as: new for each file, so a replaced font never shows the old one. */
  family: string;
  /** The file's name in Documents/.rakki/fonts. */
  file: string;
}

function folder(): Directory {
  const dir = new Directory(Paths.document, '.rakki', 'fonts');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function saved(): OwnFont | null {
  try {
    const raw = readPref(KEY);
    const v = raw ? (JSON.parse(raw) as OwnFont) : null;
    return v?.name && v.family && v.file ? v : null;
  } catch {
    return null;
  }
}

export const useOwnFont = create<{ font: OwnFont | null }>(() => ({ font: ownFontSupported ? saved() : null }));

/** The saved font's file, for expo-font (null when there's none, or it's gone). */
export function ownFontSource(own = useOwnFont.getState().font): Record<string, { uri: string }> | null {
  if (!own || !ownFontSupported) return null;
  const file = new File(folder(), own.file);
  return file.exists ? { [own.family]: { uri: file.uri } } : null;
}

/** A readable name from a link's file name: ".../Satoshi-Bold.otf" → "Satoshi Bold". */
function nameFrom(url: string): string {
  const last = decodeURIComponent(url.split(/[?#]/)[0].split('/').pop() ?? '');
  const base = last.replace(/\.(ttf|otf)$/i, '').replace(/[-_]+/g, ' ').trim();
  return base.slice(0, 40) || 'Your Own Font';
}

export class OwnFontError extends Error {}

/** Downloads a font from a link, loads it, and keeps it (replacing the one before). */
export async function addOwnFont(link: string): Promise<OwnFont> {
  const url = link.trim();
  if (!/^https?:\/\//i.test(url)) throw new OwnFontError('Paste a link that starts with https://');
  const ext = /\.otf($|[?#])/i.test(url) ? 'otf' : 'ttf';
  const stamp = Date.now().toString(36);
  const target = new File(folder(), `own-${stamp}.${ext}`);
  let file: File;
  try {
    file = await File.downloadFileAsync(url, target, { idempotent: true });
  } catch {
    throw new OwnFontError("Couldn't download that link.");
  }
  if ((file.size ?? 0) > MAX_BYTES) {
    file.delete();
    throw new OwnFontError('That file is over 15 MB.');
  }
  const own: OwnFont = { name: nameFrom(url), family: `RakkiOwn-${stamp}`, file: file.name };
  try {
    await Font.loadAsync({ [own.family]: { uri: file.uri } });
  } catch {
    file.delete();
    throw new OwnFontError("That link isn't a .ttf or .otf font.");
  }
  const before = useOwnFont.getState().font;
  writePref(KEY, JSON.stringify(own));
  useOwnFont.setState({ font: own });
  if (before) {
    try {
      new File(folder(), before.file).delete();
    } catch {}
  }
  return own;
}

/** Forgets the font and deletes its file. */
export function removeOwnFont() {
  const own = useOwnFont.getState().font;
  writePref(KEY, '');
  useOwnFont.setState({ font: null });
  if (own) {
    try {
      new File(folder(), own.file).delete();
    } catch {}
  }
}
