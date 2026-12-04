// Radio listening, counted (phone and desktop). Settings → Count Radio Plays turns it all off.
//
// - Songs on a SUB/WAVE station that are in your library (match.ts) count as plays: Rakki tells
//   Jellyfin it's playing the song, then when the next song comes on (or you stop the station)
//   reports how long you actually heard it. So History, Stats, Most played, Jellyfin's play
//   counts and your scrobbler see it like any other play. The play session starts with
//   "radio-", which the plugin (0.6.2) keeps as the play's radio mark.
// - Every minute heard on any station (in your library or not, SUB/WAVE or not) is sent to the
//   plugin for Stats' Radio Minutes, every few minutes and when the station stops.
//
// "Heard" means sound is coming out: the station is playing and not buffering (desktop: and
// not at volume 0). A song only counts as a play from 30 seconds heard (History's rule), and
// scrobblers want half the song or 4 minutes, so tuning in at the end of a song doesn't count.
//
// The stream runs behind the station (Icecast's burst on connect plus encoding, about 21 s), so
// a new song starts counting that long after the station says it started.
import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { findLibrarySong } from '@/radio/match';
import { useSettings } from '@/settings/store';

const TICK_MS = 1000;
/** Longest gap one tick may count (timers can stall in the background). */
const MAX_TICK_MS = 30_000;
const STREAM_LAG_MS = 21_000;
const MINUTES_EVERY_MS = 5 * 60_000;
const TICKS_PER_MS = 10_000;
/** Jellyfin ends a play it hasn't heard about for a few minutes, so check in now and then. */
const PROGRESS_EVERY_MS = 60_000;

/** What's playing right now, from each app's player. Null when no station is on. */
export interface RadioSample {
  stationId: string;
  /** The song on air (SUB/WAVE); missing for plain streams. */
  title?: string;
  artist?: string;
  /** When it started on the station (ms since 1970), from SUB/WAVE. */
  startedAtMs?: number;
  /** The station is on (not stopped). */
  on: boolean;
  /** Sound is coming out (on, not buffering; desktop: not at volume 0). */
  audible: boolean;
}

interface Listen {
  key: string;
  title: string;
  artist?: string;
  heardMs: number;
  song: BaseItem | null;
  /** Set once Jellyfin has been told it's playing. */
  playSessionId: string | null;
  lookup: Promise<void>;
  sinceProgress: number;
}

const found = new Map<string, Promise<BaseItem | null>>();
let sample: (() => RadioSample | null) | null = null;
let current: Listen | null = null;
let pending: { key: string; title: string; artist?: string; at: number } | null = null;
let lastTick = 0;
let wasAudible = false;
let radioMs = 0;
let radioSince = 0;
let timer: ReturnType<typeof setInterval> | null = null;

const keyOf = (title: string, artist?: string) => `${title}\u0000${artist ?? ''}`;

function playSession() {
  let s = 'radio-';
  for (let i = 0; i < 26; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

function librarySong(title: string, artist?: string): Promise<BaseItem | null> {
  const client = useAuth.getState().client;
  if (!client) return Promise.resolve(null);
  const key = keyOf(title, artist);
  let p = found.get(key);
  if (!p) {
    p = findLibrarySong(client, title, artist).catch(() => {
      found.delete(key);
      return null;
    });
    found.set(key, p);
    if (found.size > 200) found.delete(found.keys().next().value as string);
  }
  return p;
}

function begin(title: string, artist?: string) {
  const listen: Listen = { key: keyOf(title, artist), title, artist, heardMs: 0, song: null, playSessionId: null, lookup: Promise.resolve(), sinceProgress: 0 };
  listen.lookup = librarySong(title, artist).then((song) => {
    listen.song = song;
    const client = useAuth.getState().client;
    if (!song || !client || current !== listen) return;
    listen.playSessionId = playSession();
    client.reportPlaybackStart({ ItemId: song.Id, PlaySessionId: listen.playSessionId, PositionTicks: 0, PlayMethod: 'DirectStream', CanSeek: false }).catch(() => {});
  });
  current = listen;
}

function finish() {
  const listen = current;
  current = null;
  if (!listen) return;
  void listen.lookup.then(() => {
    const client = useAuth.getState().client;
    if (!client || !listen.song || !listen.playSessionId) return;
    const runMs = (listen.song.RunTimeTicks ?? 0) / TICKS_PER_MS;
    const heard = runMs > 0 ? Math.min(listen.heardMs, runMs) : listen.heardMs;
    client
      .reportPlaybackStopped({ ItemId: listen.song.Id, PlaySessionId: listen.playSessionId, PositionTicks: Math.round(heard * TICKS_PER_MS) })
      .catch(() => {});
  });
}

function sendMinutes(force: boolean) {
  const now = Date.now();
  if (!radioSince) radioSince = now;
  if (!force && now - radioSince < MINUTES_EVERY_MS) return;
  radioSince = now;
  const seconds = Math.round(radioMs / 1000);
  if (seconds < 1) return;
  radioMs = 0;
  useAuth.getState().client?.reportRadioListened(seconds).catch(() => {});
}

function tick() {
  const now = Date.now();
  const dt = lastTick ? Math.min(now - lastTick, MAX_TICK_MS) : 0;
  lastTick = now;
  const s = useSettings.getState().countRadio ? sample?.() : null;
  const audible = !!s?.on && s.audible;

  // The time since the last tick was heard if sound was coming out then and now.
  if (audible && wasAudible) {
    radioMs += dt;
    if (current) {
      current.heardMs += dt;
      current.sinceProgress += dt;
      if (current.sinceProgress >= PROGRESS_EVERY_MS && current.song && current.playSessionId) {
        current.sinceProgress = 0;
        useAuth
          .getState()
          .client?.reportPlaybackProgress({ ItemId: current.song.Id, PlaySessionId: current.playSessionId, PositionTicks: Math.round(current.heardMs * TICKS_PER_MS), EventName: 'TimeUpdate', CanSeek: false })
          .catch(() => {});
      }
    }
  }

  if (!s?.on) {
    // Stopped (or off): the song on now is done, and so is this stretch of radio time.
    if (current) finish();
    pending = null;
    sendMinutes(true);
    wasAudible = false;
    return;
  }
  // Buffering (or muted) only pauses the count: the song goes on.
  wasAudible = audible;

  if (s.title) {
    const key = keyOf(s.title, s.artist);
    if (!current) {
      // Tuned in (or started again) mid-song: it counts from now.
      begin(s.title, s.artist);
      pending = null;
    } else if (key !== current.key && pending?.key !== key) {
      // The station moved on; you hear it once the stream catches up.
      const at = (s.startedAtMs ?? now) + STREAM_LAG_MS;
      pending = { key, title: s.title, artist: s.artist, at: Math.max(at, now) };
    }
    if (pending && now >= pending.at) {
      finish();
      begin(pending.title, pending.artist);
      pending = null;
    }
  } else if (current) {
    finish();
  }
  sendMinutes(false);
}

/** Start counting (once, at launch), with how each app reads its player. */
export function watchRadioListens(read: () => RadioSample | null) {
  sample = read;
  if (timer) return;
  timer = setInterval(tick, TICK_MS);
}
