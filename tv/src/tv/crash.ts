// Crash reports on the TV: when Rakki closed by itself, the next open says what happened, with a
// crash code (the list is CRASH_CODES below, and tv/CHANGELOG.md 1.3.0):
//
// - J1: a JavaScript error closed it. Caught as it happens (the app is about to close), and
//   written down at once with the error, where it happened and what was playing.
// - N1: it stopped while on screen with no JavaScript error. Android, the player or the graphics
//   crashed, or the TV ran out of memory and ended it (or the TV lost power). Rakki notes every
//   few seconds where it is and whether it's on screen; leaving it (Home, another app, standby)
//   is noted too, so a run that ends while still on screen didn't end normally.
//
// Each report also goes to the Jellyfin server's log (like the phone's performance log), so it can
// be looked at later. An update that restarts Rakki (a new version) is never counted as a crash.
import { AppState } from 'react-native';
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';
import { appVersion, buildStamp } from '@/lib/updates';
import { logErrorNow } from '@/perf/log';
import { usePlayer } from '@/player/store';
import { currentPathname } from '@/ui/nav';
import { useShell } from '~/tv/shell';

const RUN_KEY = 'rakki.tv.run';
const CRASH_KEY = 'rakki.tv.crash';
/** How often an open, on-screen run notes where it is. */
const BEAT_MS = 5000;

export type CrashCode = 'J1' | 'N1';

export const CRASH_CODES: Record<CrashCode, string> = {
  J1: 'A JavaScript error closed Rakki.',
  N1: 'Rakki stopped while on screen, with no JavaScript error: Android, the player or the graphics crashed, or the TV ran out of memory (or lost power).',
};

export interface CrashReport {
  code: CrashCode;
  /** When it happened (N1: the last note before it stopped). */
  at: number;
  message?: string;
  stack?: string;
  screen: string;
  doing: string;
  version: string;
  update: number | null;
  /** How long Rakki had been open. */
  openMin: number;
}

interface Run {
  started: number;
  beat: number;
  onScreen: boolean;
  screen: string;
  doing: string;
  version: string;
  update: number | null;
}

export const useCrashReport = create<{ report: CrashReport | null }>(() => ({ report: null }));

export function dismissCrashReport() {
  useCrashReport.setState({ report: null });
}

function parse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** The screen, in words. */
function screenName(path: string): string {
  if (path === '/' || path === '') {
    const section = useShell.getState().section;
    return { search: 'Search', home: 'Home', library: 'Your Library', radio: 'Radio', settings: 'Settings' }[section] ?? 'Home';
  }
  if (path === '/player') return 'Player (lyrics)';
  if (path === '/video') return 'Music video';
  if (path === '/queue') return 'Up Next';
  if (path === '/devices') return 'Devices';
  if (path.startsWith('/album/')) return 'Album page';
  if (path.startsWith('/artist/')) return 'Artist page';
  if (path.startsWith('/playlist/')) return 'Playlist page';
  if (path.startsWith('/genre/')) return 'Genre page';
  if (path === '/login' || path === '/add-account') return 'Sign in';
  return path;
}

/** What was playing, in words. */
function doing(): string {
  const p = usePlayer.getState();
  const item = p.queue[p.index]?.item;
  if (!item) return 'Nothing playing';
  const what = item.Radio ? `radio, ${item.Name}` : `${item.Name}${item.AlbumArtist ? ` by ${item.AlbumArtist}` : ''}`;
  return `${p.playing ? 'Playing' : 'Paused'}: ${what}`;
}

function version() {
  return { version: appVersion(), update: buildStamp().update };
}

let run: Run | null = null;

function note() {
  if (!run) return;
  run.beat = Date.now();
  run.screen = screenName(currentPathname());
  run.doing = doing();
  writePref(RUN_KEY, JSON.stringify(run));
}

let started = false;

/** Once, as Rakki starts (the root layout's module), before anything else can go wrong. */
export function startCrashWatch() {
  if (started) return;
  started = true;
  const v = version();
  const prev = parse<Run>(readPref(RUN_KEY));
  let report = parse<CrashReport>(readPref(CRASH_KEY));
  writePref(CRASH_KEY, '');
  // Still on screen at its last note, and the same version (an update restarting it isn't a crash).
  if (!report && prev?.onScreen && prev.version === v.version && prev.update === v.update) {
    report = {
      code: 'N1',
      at: prev.beat,
      screen: prev.screen,
      doing: prev.doing,
      version: prev.version,
      update: prev.update,
      openMin: Math.max(0, Math.round((prev.beat - prev.started) / 60000)),
    };
  }

  run = { started: Date.now(), beat: Date.now(), onScreen: AppState.currentState !== 'background', screen: 'Starting', doing: 'Nothing playing', ...v };
  writePref(RUN_KEY, JSON.stringify(run));
  setInterval(() => {
    if (run?.onScreen) note();
  }, BEAT_MS);
  AppState.addEventListener('change', (state) => {
    if (!run) return;
    run.onScreen = state === 'active';
    note();
  });

  const utils = (globalThis as { ErrorUtils?: { getGlobalHandler(): (e: unknown, fatal?: boolean) => void; setGlobalHandler(h: (e: unknown, fatal?: boolean) => void): void } }).ErrorUtils;
  if (utils) {
    const previous = utils.getGlobalHandler();
    utils.setGlobalHandler((error, fatal) => {
      if (fatal) {
        try {
          const e = error instanceof Error ? error : new Error(String(error));
          const crash: CrashReport = {
            code: 'J1',
            at: Date.now(),
            message: `${e.name && e.name !== 'Error' ? `${e.name}: ` : ''}${e.message}`.slice(0, 400),
            stack: e.stack?.slice(0, 1500),
            screen: screenName(currentPathname()),
            doing: doing(),
            ...v,
            openMin: run ? Math.round((Date.now() - run.started) / 60000) : 0,
          };
          // Written now, synchronously: the app is about to close.
          writePref(CRASH_KEY, JSON.stringify(crash));
          if (run) {
            run.onScreen = false;
            writePref(RUN_KEY, JSON.stringify(run));
          }
        } catch {}
      }
      previous(error, fatal);
    });
  }

  if (report) {
    useCrashReport.setState({ report });
    const r = report;
    // To the server's log too (it waits there until Rakki is signed in and online).
    setTimeout(() => {
      void logErrorNow(`Rakki TV closed (crash code ${r.code})${r.message ? `: ${r.message}` : ''}`, [`${r.screen} · ${r.doing}`, `${r.version} (update ${r.update ?? 'built in'}), open ${r.openMin} min`, r.stack ?? ''].join('\n'));
    }, 8000);
  }
}
