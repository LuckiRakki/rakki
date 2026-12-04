// Your own font on the desktop (Settings → Look → Font → Your Own Font): a .ttf, .otf, .woff or
// .woff2 file you choose, kept in the data folder (own-font.json, ~/lib/kv.ts) so it's there
// offline and after updates, and loaded into the page as the family 'Rakki Own Font'.
import { create } from 'zustand';

import { kv } from '~/lib/kv';

export const OWN_FAMILY = 'Rakki Own Font';
const KEY = 'rakki.ownFont';
const MAX_BYTES = 15 * 1024 * 1024;

export interface OwnFont {
  name: string;
  /** The file as a data: URL. */
  data: string;
}

function saved(): OwnFont | null {
  try {
    const v = JSON.parse(kv.getItem(KEY) ?? 'null') as OwnFont | null;
    return v?.name && v.data?.startsWith('data:') ? v : null;
  } catch {
    return null;
  }
}

export const useOwnFont = create<{ font: OwnFont | null; loaded: boolean }>(() => ({ font: saved(), loaded: false }));

let face: FontFace | null = null;

/** Puts the saved font into the page (again after it changes). */
async function install(own: OwnFont | null) {
  if (face) document.fonts.delete(face);
  face = null;
  useOwnFont.setState({ loaded: false });
  if (!own) return;
  const next = new FontFace(OWN_FAMILY, `url(${own.data})`);
  await next.load();
  document.fonts.add(next);
  face = next;
  useOwnFont.setState({ loaded: true });
}

/** At start (ui/applyLook.ts): the saved font, if there is one. */
export function installOwnFont() {
  void install(useOwnFont.getState().font).catch(() => {});
}

export class OwnFontError extends Error {}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read'));
    reader.readAsDataURL(file);
  });
}

/** Loads a font file you chose and keeps it (replacing the one before). */
export async function addOwnFont(file: File): Promise<OwnFont> {
  if (!/\.(ttf|otf|woff2?)$/i.test(file.name)) throw new OwnFontError('Choose a .ttf, .otf, .woff or .woff2 file.');
  if (file.size > MAX_BYTES) throw new OwnFontError('That file is over 15 MB.');
  const name = file.name.replace(/\.(ttf|otf|woff2?)$/i, '').replace(/[-_]+/g, ' ').trim().slice(0, 40) || 'Your Own Font';
  const own: OwnFont = { name, data: await readAsDataUrl(file) };
  try {
    await new FontFace(OWN_FAMILY, `url(${own.data})`).load();
  } catch {
    throw new OwnFontError("That file isn't a font Rakki can read.");
  }
  kv.setItem(KEY, JSON.stringify(own));
  useOwnFont.setState({ font: own });
  await install(own);
  return own;
}

/** Forgets the font. */
export function removeOwnFont() {
  kv.removeItem(KEY);
  useOwnFont.setState({ font: null });
  void install(null);
}
