// Rakki TV's audio engine: the phone's interface (src/player/engine.ts) over expo-audio, which
// plays through Android's ExoPlayer. The player store talks only to this.
//
// What's different from the phone's expo-audio fallback:
// - Android's system media controls: the TV knows what's playing (Google TV's dashboard and
//   ambient mode show the song), and a foreground service keeps it playing in the background.
// - The next song is loaded ahead, so songs follow each other with almost no gap.
// - Jellyfin's converted streams come as one plain file instead of HLS: ExoPlayer picks HLS by
//   the address (.m3u8), and the /universal address doesn't say.
// - Play and pause from outside the app (the media session, Assistant, HDMI-CEC) are followed.
// - Crossfade (Settings, or the player's More menu): a second player starts the next song
//   quietly and the two swap volumes over a few seconds. The media session moves with it.
import {
  createAudioPlayer,
  clearAllPreloadedSources,
  preload,
  setAudioModeAsync,
  type AudioMetadata,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';

import type {
  ErrorEvent,
  Progress,
  RakkiTrack,
  RepeatMode,
  StateEvent,
  TrackChangeEvent,
} from '../../../../modules/rakki-audio';
import { useCrossfade } from '~/tv/crossfade';

export type { Progress, RakkiTrack, RepeatMode, StateEvent, TrackChangeEvent, ErrorEvent };

export interface EngineHandlers {
  onState(e: StateEvent): void;
  onTrackChange(e: TrackChangeEvent): void;
  onError(e: ErrorEvent): void;
}

export interface PlayerEngine {
  readonly native: boolean;
  setQueue(tracks: RakkiTrack[], startIndex: number, startPosition: number, autoplay: boolean): Promise<void>;
  updateQueue(tracks: RakkiTrack[]): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  togglePlayPause(): Promise<void>;
  skipToNext(): Promise<void>;
  skipToPrevious(): Promise<void>;
  skipTo(index: number): Promise<void>;
  seekTo(seconds: number): Promise<void>;
  setRepeatMode(mode: RepeatMode): Promise<void>;
  setVolume(volume: number): Promise<void>;
  stop(): Promise<void>;
  getProgress(): Progress;
  getLevels(count: number): number[] | null;
  stepAside(aside: boolean): Promise<void>;
  subscribe(handlers: EngineHandlers): () => void;
}

/**
 * Jellyfin's /universal stream, converted (when the file can't play as it is, or is over the
 * quality cap) as a plain AAC file rather than HLS segments, which ExoPlayer can't tell from
 * the address. Files that play as they are still stream untouched.
 */
export function androidStreamUrl(url: string): string {
  if (!url.includes('/universal?')) return url;
  return url.replace('TranscodingProtocol=hls', 'TranscodingProtocol=http').replace('TranscodingContainer=ts', 'TranscodingContainer=aac');
}

/**
 * The same song converted from `seconds` in (Jellyfin's StartTimeTicks). A song the server
 * converts arrives as one growing AAC stream with no length, which ExoPlayer can't seek in, so
 * a seek there asks the server for the song from that point instead.
 */
function streamFrom(url: string, seconds: number): string {
  if (!url.includes('/universal?') || seconds <= 0) return url;
  return `${url}&StartTimeTicks=${Math.round(seconds * 10_000_000)}`;
}

/** How long a seek may take to land before the song is asked for from that point instead. */
const SEEK_CHECK_MS = 1500;

/** How long after our own play or pause a different state is still ours settling in. */
const SETTLE_MS = 1500;

/** The player, once one exists. Each player has an Android media session. */
let systemPlayer: AudioPlayer | null = null;

/**
 * True once Android's media session answers the remote's play/pause, fast-forward and rewind
 * buttons itself (Rakki follows what it does). Before that, the app handles them.
 */
export function systemHandlesMediaKeys(): boolean {
  return systemPlayer !== null;
}

function tvEngine(): PlayerEngine {
  /** The player playing the current song. */
  let player: AudioPlayer | null = null;
  /** The other player, for crossfades (made on the first one). */
  let spare: AudioPlayer | null = null;
  /** A crossfade under way: the player fading out, and since when. */
  let fading: { from: AudioPlayer; gain: number; start: number; ms: number } | null = null;
  let fadeTimer: ReturnType<typeof setInterval> | null = null;
  /** The player Android's media controls are showing (they move with a crossfade). */
  let lockOwner: AudioPlayer | null = null;
  let tracks: RakkiTrack[] = [];
  let index = 0;
  let repeat: RepeatMode = 'off';
  let intendsToPlay = false;
  let volume = 1;
  let commandAt = 0;
  let preloaded: string | null = null;
  /** Where the current player's stream starts in the song (after a seek the server did). */
  let base = 0;
  let seekCheck: ReturnType<typeof setTimeout> | null = null;
  let last: Progress = { position: 0, duration: 0, buffered: 0, playing: false };
  const listeners = new Set<EngineHandlers>();

  const emit = {
    state(ended = false) {
      const e: StateEvent = {
        playing: intendsToPlay,
        buffering: intendsToPlay && !last.playing,
        index: tracks.length ? index : null,
        key: tracks[index]?.key ?? null,
        repeatMode: repeat,
        ended,
      };
      listeners.forEach((l) => l.onState(e));
    },
    track(previousKey: string | null, previousPosition: number | null, reason: TrackChangeEvent['reason']) {
      const t = tracks[index];
      if (!t) return;
      const e: TrackChangeEvent = { index, key: t.key, id: t.id, previousKey, previousPosition, reason };
      listeners.forEach((l) => l.onTrackChange(e));
    },
  };

  const metadata = (t: RakkiTrack): AudioMetadata => ({
    title: t.title,
    artist: t.artist,
    albumTitle: t.album,
    artworkUrl: t.artworkUrl ?? undefined,
  });

  /** Android's media controls show this song (from the first play on). */
  function showOnSystem() {
    const t = tracks[index];
    if (!player || !t) return;
    try {
      if (lockOwner !== player) {
        player.setActiveForLockScreen(true, metadata(t), { showSeekForward: false, showSeekBackward: false, isLiveStream: !!t.live });
        lockOwner = player;
      } else {
        player.updateLockScreenMetadata(metadata(t));
      }
    } catch {}
  }

  /** Equal power: the two songs together sound as loud as one. */
  function stepFade() {
    if (!fading || !player) return endFade();
    const k = Math.min(1, (Date.now() - fading.start) / fading.ms);
    try {
      fading.from.volume = volume * fading.gain * Math.cos((k * Math.PI) / 2);
      player.volume = volume * (tracks[index]?.gain ?? 1) * Math.sin((k * Math.PI) / 2);
    } catch {}
    if (k >= 1) endFade();
  }

  /** Finish a crossfade now (it ran its time, or you skipped, paused or seeked). */
  function endFade() {
    if (fadeTimer) clearInterval(fadeTimer);
    fadeTimer = null;
    if (!fading) return;
    try {
      fading.from.pause();
    } catch {}
    fading = null;
    if (player) player.volume = volume * (tracks[index]?.gain ?? 1);
  }

  /** The last seconds of this song: start the next one on the other player and fade across. */
  function startFade(next: number, seconds: number) {
    const from = player!;
    const ended = tracks[index];
    if (!spare) spare = makePlayer();
    const to = spare;
    spare = from;
    player = to;
    systemPlayer = to;
    index = next;
    const t = tracks[next]!;
    commandAt = Date.now();
    to.replace({ uri: androidStreamUrl(t.url) });
    to.volume = 0;
    to.play();
    base = 0;
    last = { position: 0, duration: t.duration, buffered: 0, playing: false };
    fading = { from, gain: ended?.gain ?? 1, start: Date.now(), ms: seconds * 1000 };
    fadeTimer = setInterval(stepFade, 100);
    showOnSystem();
    preloadNext();
    emit.track(ended?.key ?? null, ended?.duration ?? null, 'ended');
    emit.state();
  }

  /** Time to start a crossfade? Not for radio, repeat one, or songs too short to overlap. */
  function fadeDue(s: AudioStatus, duration: number): number | null {
    const seconds = useCrossfade.getState().seconds;
    if (!seconds || fading || !intendsToPlay || !s.playing || repeat === 'one') return null;
    const n = nextIndex();
    const cur = tracks[index];
    const nt = n === null || n === index ? undefined : tracks[n];
    if (!cur || !nt || cur.live || nt.live || duration < seconds * 3) return null;
    return duration - (s.currentTime + base) <= seconds ? n : null;
  }

  function nextIndex(): number | null {
    if (repeat === 'one') return index;
    if (index + 1 < tracks.length) return index + 1;
    return repeat === 'all' && tracks.length ? 0 : null;
  }

  /** Start loading the song after this one, so it starts at once. */
  function preloadNext() {
    const n = nextIndex();
    const t = n === null || n === index ? undefined : tracks[n];
    if (!t || t.live) return;
    const url = androidStreamUrl(t.url);
    if (url === preloaded) return;
    preloaded = url;
    // expo-audio keeps every preloaded song whole in memory until it's cleared (Java heap, 5 to
    // 10 MB a song: 1.3.x grew that much at each song change). Only the next one is kept; the
    // song playing now has its own copy in its player. (The web preview's calls return nothing,
    // so they're wrapped.)
    void Promise.resolve()
      .then(() => clearAllPreloadedSources())
      .then(() => preload({ uri: url }))
      .catch(() => {});
  }

  function onStatus(s: AudioStatus) {
    // The fade also steps here: Android stops JS timers while Rakki isn't in front (screensaver,
    // another app), and the fade's interval then never ran, so the next song played through at
    // volume 0, a whole silent song. Status updates keep coming from the player (4 a second).
    if (fading) stepFade();
    // Streamed from part way in, the player's own length is what's left: the song's is used.
    const own = s.duration > 0 && Number.isFinite(s.duration) ? s.duration : 0;
    const duration = base > 0 ? (tracks[index]?.duration || own + base) : own || (tracks[index]?.duration ?? 0);
    last = { position: s.currentTime + base, duration, buffered: 0, playing: s.playing };
    if (s.error) {
      listeners.forEach((l) => l.onError({ key: tracks[index]?.key ?? null, index, message: s.error! }));
    }
    const fadeTo = fadeDue(s, duration);
    if (fadeTo !== null) return startFade(fadeTo, useCrossfade.getState().seconds);
    if (s.didJustFinish) {
      const endedKey = tracks[index]?.key ?? null;
      const endedDuration = tracks[index]?.duration ?? null;
      const next = nextIndex();
      if (next === null) {
        intendsToPlay = false;
        void player?.seekTo(0);
        player?.pause();
        emit.state(true);
      } else {
        load(next, 0);
        emit.track(endedKey, endedDuration, 'ended');
        emit.state();
      }
      return;
    }
    // Played or paused from outside Rakki (the system's media controls, Assistant, the TV's
    // own remote over HDMI-CEC): follow it, once our own command has had time to land.
    if (s.isLoaded && !s.isBuffering && Date.now() - commandAt > SETTLE_MS) {
      if (s.playing && !intendsToPlay) intendsToPlay = true;
      else if (!s.playing && intendsToPlay && s.playbackState !== 'buffering' && s.playbackState !== 'loading') intendsToPlay = false;
    }
    if (!intendsToPlay && fading) endFade();
    emit.state();
  }

  /** A player whose updates count only while it plays the current song. */
  function makePlayer(): AudioPlayer {
    const p = createAudioPlayer(null, { updateInterval: 250 });
    p.addListener('playbackStatusUpdate', (s) => {
      if (p === player) onStatus(s);
    });
    return p;
  }

  function ensure(): AudioPlayer {
    if (player) return player;
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    player = makePlayer();
    systemPlayer = player;
    return player;
  }

  function load(i: number, position: number) {
    endFade();
    const p = ensure();
    index = i;
    const t = tracks[i];
    if (!t) return;
    commandAt = Date.now();
    if (seekCheck) clearTimeout(seekCheck);
    base = 0;
    p.replace({ uri: androidStreamUrl(t.url) });
    p.volume = volume * t.gain;
    if (position > 0) void p.seekTo(position);
    last = { position, duration: t.duration, buffered: 0, playing: false };
    if (intendsToPlay) {
      p.play();
      showOnSystem();
    } else if (lockOwner) {
      showOnSystem();
    }
    preloadNext();
  }

  function jump(i: number) {
    const previousKey = tracks[index]?.key ?? null;
    const previousPosition = last.position;
    load(i, 0);
    emit.track(previousKey, previousPosition, 'skip');
    emit.state();
  }

  const engineApi: PlayerEngine = {
    native: false,
    async setQueue(t, i, position, autoplay) {
      const previousKey = tracks[index]?.key ?? null;
      const previousPosition = player ? last.position : null;
      tracks = t;
      intendsToPlay = autoplay;
      if (!t.length) return this.stop();
      load(Math.min(Math.max(i, 0), t.length - 1), position);
      emit.track(previousKey, previousPosition, 'skip');
      emit.state();
    },
    async updateQueue(t) {
      const key = tracks[index]?.key;
      tracks = t;
      const i = t.findIndex((x) => x.key === key);
      if (i >= 0) {
        index = i;
        preloadNext();
        emit.state();
      } else if (t.length) {
        jump(Math.min(index, t.length - 1));
      } else {
        await this.stop();
      }
    },
    async play() {
      if (!tracks.length) return;
      intendsToPlay = true;
      commandAt = Date.now();
      ensure().play();
      showOnSystem();
      emit.state();
    },
    async pause() {
      endFade();
      intendsToPlay = false;
      commandAt = Date.now();
      player?.pause();
      emit.state();
    },
    async togglePlayPause() {
      return intendsToPlay ? this.pause() : this.play();
    },
    async skipToNext() {
      if (index + 1 < tracks.length) jump(index + 1);
      else if (repeat !== 'off' && tracks.length) jump(0);
    },
    async skipToPrevious() {
      if (last.position > 3 || (index === 0 && repeat === 'off')) {
        await engineApi.seekTo(0);
      } else {
        jump(index > 0 ? index - 1 : tracks.length - 1);
      }
    },
    async skipTo(i) {
      if (i >= 0 && i < tracks.length) jump(i);
    },
    async seekTo(s) {
      endFade();
      commandAt = Date.now();
      const p = player;
      const t = tracks[index];
      if (!p || !t) return;
      if (seekCheck) clearTimeout(seekCheck);
      last = { ...last, position: s };
      // Back inside what this stream covers: an ordinary seek. Before its start (a stream from
      // part way in): ask for the song from there.
      if (s >= base) await p.seekTo(s - base).catch(() => {});
      // Didn't land (a converted song can't seek): the song from that point instead.
      const landed = () => s >= base && Math.abs(p.currentTime + base - s) < 3;
      const reload = () => {
        if (p !== player || tracks[index] !== t || landed()) return;
        base = s;
        commandAt = Date.now();
        p.replace({ uri: streamFrom(androidStreamUrl(t.url), s) });
        p.volume = volume * t.gain;
        if (intendsToPlay) p.play();
      };
      if (s < base) reload();
      else seekCheck = setTimeout(reload, SEEK_CHECK_MS);
    },
    async setRepeatMode(m) {
      repeat = m;
      preloadNext();
      emit.state();
    },
    async setVolume(v) {
      volume = v;
      if (player && !fading) player.volume = v * (tracks[index]?.gain ?? 1);
    },
    async stop() {
      endFade();
      intendsToPlay = false;
      commandAt = Date.now();
      player?.pause();
      if (lockOwner) {
        try {
          lockOwner.clearLockScreenControls();
        } catch {}
        lockOwner = null;
      }
      tracks = [];
      index = 0;
      preloaded = null;
      last = { position: 0, duration: 0, buffered: 0, playing: false };
      emit.state();
    },
    getProgress: () => last,
    getLevels: () => null,
    stepAside: async () => {},
    subscribe(h) {
      listeners.add(h);
      return () => listeners.delete(h);
    },
  };
  return engineApi;
}

export const engine: PlayerEngine = tvEngine();

/** Android's media controls belong to Rakki once it has played (nothing to take back here). */
export function reclaimAudioSession() {}

/** No equalizer on the TV (the phone's is in its own Swift engine). */
export const hasEqualizer = false;
