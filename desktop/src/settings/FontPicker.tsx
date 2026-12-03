// Settings → Look → Font: the fonts both apps have (@/appearance/fontList), each tile drawn in its
// own font, then this computer's own font, or any font installed on it by name.
import { useEffect, useState } from 'react';

import { FONT_LIST } from '@/appearance/fontList';
import { useLook } from '~/settings/look';
import { Row } from '~/settings/rows';
import { cssName, fontStack } from '~/ui/applyLook';
import { addOwnFont, OwnFontError, removeOwnFont, useOwnFont } from '~/settings/ownFont';
import { Check, Trash2 } from '~/ui/icons';
import { toast } from '~/ui/overlays';

const TILES = [
  ...FONT_LIST.map((f) => ({ key: f.key as string, label: f.label, note: f.note })),
  { key: 'system', label: 'System', note: "This computer's own" },
];

/** Whether a font is installed: text set in it measures differently from the generic fonts. */
function installed(name: string): boolean {
  const c = document.createElement('canvas').getContext('2d');
  if (!c) return true;
  const sample = 'mmmmmmmmmmlli1WQ@#';
  return ['monospace', 'serif', 'sans-serif'].some((generic) => {
    c.font = `72px ${generic}`;
    const plain = c.measureText(sample).width;
    c.font = `72px ${cssName(name)}, ${generic}`;
    return c.measureText(sample).width !== plain;
  });
}

export function FontPicker() {
  const app = useLook((s) => s.app);
  const setApp = useLook((s) => s.setApp);
  const [name, setName] = useState(app.installedFont);
  const own = useOwnFont((s) => s.font);
  const chooseOwn = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.ttf,.otf,.woff,.woff2';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      addOwnFont(file).then(
        (f) => {
          setApp({ font: 'own' });
          toast(`Using ${f.name}`);
        },
        (e: unknown) => toast(e instanceof OwnFontError ? e.message : "Couldn't add that font."),
      );
    };
    input.click();
  };
  const forgetOwn = () => {
    if (useLook.getState().app.font === 'own') setApp({ font: 'figtree' });
    removeOwnFont();
  };
  // The tiles' fonts load the first time they're drawn; they show once they're in, so no tile
  // flashes the wrong font. They're part of the app, so this is quick.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void Promise.allSettled(FONT_LIST.map((f) => document.fonts.load(`700 16px '${f.css}'`, 'Aa'))).then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);

  const applyInstalled = () => {
    const want = name.trim();
    if (!want) return;
    if (!installed(want)) {
      toast(`Couldn't find “${want}” on this computer.`);
      return;
    }
    setApp({ font: 'installed', installedFont: want });
    toast(`Using ${want}`);
  };
  const inUse = app.font === 'installed' && app.installedFont === name.trim();

  return (
    <>
      <div className="setting column">
        <div className="setting-text">
          <div className="setting-label">Font</div>
          <div className="setting-detail">The same fonts as the phone, for every page and menu. Lyrics keep their own look.</div>
        </div>
        <div className={`font-grid${ready ? ' ready' : ''}`} role="radiogroup" aria-label="Font">
          {TILES.map((f) => {
            const on = app.font === f.key;
            return (
              <button
                key={f.key}
                type="button"
                role="radio"
                aria-checked={on}
                className="font-tile"
                style={{ fontFamily: fontStack(f.key) }}
                onClick={() => setApp({ font: f.key as typeof app.font })}>
                <span className="font-aa">Aa</span>
                <span className="font-name">{f.label}</span>
                <span className="font-note">{f.note}</span>
                {on ? (
                  <span className="font-check">
                    <Check size={14} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <Row
        label="Your Own Font"
        detail={
          own
            ? `${own.name}. Choosing another file replaces it.`
            : 'A .ttf, .otf, .woff or .woff2 file. Rakki keeps a copy, so it stays after updates.'
        }>
        <div className="font-own">
          {own ? (
            <>
              <button className="iconbtn" aria-label={`Remove ${own.name}`} title="Remove" onClick={forgetOwn}>
                <Trash2 size={17} />
              </button>
              <button type="button" className={`secondary small${app.font === 'own' ? ' on' : ''}`} disabled={app.font === 'own'} onClick={() => setApp({ font: 'own' })}>
                {app.font === 'own' ? (
                  <>
                    <Check size={15} /> In Use
                  </>
                ) : (
                  'Use'
                )}
              </button>
            </>
          ) : null}
          <button type="button" className="secondary small" onClick={chooseOwn}>
            {own ? 'Choose Another' : 'Choose a File'}
          </button>
        </div>
      </Row>
      <Row label="Installed Font" detail="Any font on this computer, by its name. Figtree fills in what it doesn't have.">
        <form
          className="font-own"
          onSubmit={(e) => {
            e.preventDefault();
            applyInstalled();
          }}>
          <input
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Like Segoe UI"
            aria-label="Installed Font Name"
            spellCheck={false}
            style={name.trim() ? { fontFamily: fontStack('installed', name) } : undefined}
          />
          <button type="submit" className={`secondary small${inUse ? ' on' : ''}`} disabled={!name.trim() || inUse}>
            {inUse ? (
              <>
                <Check size={15} /> In Use
              </>
            ) : (
              'Use'
            )}
          </button>
        </form>
      </Row>
    </>
  );
}
