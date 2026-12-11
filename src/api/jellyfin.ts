// Thin Jellyfin REST client. Jellyfin 10.11 only accepts the `Authorization: MediaBrowser …`
// header and the `ApiKey` query parameter by default (X-Emby-Token / api_key are "legacy"
// and off unless the server enables them), so we use only those two.
import * as Device from 'expo-device';

import { isOffline, reportConnectionFailure, reportConnectionSuccess } from '@/lib/online';
import { appVersion } from '@/lib/updates';
import { emitPlaylistsChanged } from '@/lib/events';
import { countApiBytes } from '@/perf/events';
import type { JellyfinLyricsDto, TtmlDto } from '@/lyrics/types';

export const CLIENT_NAME = 'Rakki';
export const CLIENT_VERSION = appVersion();

export interface Session {
  serverUrl: string;
  serverName: string;
  userId: string;
  userName: string;
  token: string;
  deviceId: string;
}

export interface PublicSystemInfo {
  ServerName: string;
  Version: string;
  Id: string;
}

export interface NameIdPair {
  Name: string;
  Id: string;
}

export interface BaseItem {
  Id: string;
  Name: string;
  Type: string;
  AlbumArtist?: string;
  AlbumArtists?: NameIdPair[];
  Artists?: string[];
  ArtistItems?: NameIdPair[];
  Album?: string;
  AlbumId?: string;
  AlbumPrimaryImageTag?: string;
  ProductionYear?: number;
  RunTimeTicks?: number;
  IndexNumber?: number;
  ParentIndexNumber?: number;
  ChildCount?: number;
  ImageTags?: Record<string, string>;
  ImageBlurHashes?: Record<string, Record<string, string>>;
  BackdropImageTags?: string[];
  /** A song's position in a playlist (needed to remove/move it). */
  PlaylistItemId?: string;
  Genres?: string[];
  GenreItems?: NameIdPair[];
  Overview?: string;
  MediaType?: string;
  AlbumCount?: number;
  SongCount?: number;
  UserData?: { IsFavorite?: boolean; PlayCount?: number; LastPlayedDate?: string };
  DateCreated?: string;
  /** Audio file container, e.g. "mp3", "flac", "mov,mp4,m4a,3gp,3g2,mj2". */
  Container?: string;
  /** dB to reach Jellyfin's loudness reference (-18 LUFS); negative = the song is louder. */
  NormalizationGain?: number;
  /** Changes whenever the item is saved (asked for with Fields=Etag; the playlist cache). */
  Etag?: string;
  /** The file on the server (Fields=Path; administrators only). Desktop's Edit Metadata. */
  Path?: string;
  /** Ids from other databases (MusicBrainzArtist, MusicBrainzTrack...), on full items (/Items/{id}). */
  ProviderIds?: Record<string, string | undefined>;
  /** Credits (composers etc.), when the file has them and the request asked for People. */
  People?: { Name: string; Id: string; Type?: string; Role?: string }[];
  /** A radio station playing in the queue (not a Jellyfin item; see src/radio). */
  Radio?: { stationId: string; streamUrl: string; coverUrl?: string; imageUri?: string };
  /** Music videos (Fields=MediaSources): the file's container and streams. */
  MediaSources?: {
    Id: string;
    Container?: string;
    Bitrate?: number;
    MediaStreams?: { Type: 'Video' | 'Audio' | 'Subtitle' | string; Codec?: string; Width?: number; Height?: number }[];
  }[];
}

/** One play, from the Rakki plugin's History (0.5). */
export interface RakkiHistoryEntry {
  Id: string;
  Name: string;
  Artist: string;
  Album: string;
  AlbumId?: string | null;
  /** When it stopped, ISO UTC. */
  At: string;
  Seconds: number;
  Device: string;
  App: string;
  /** Heard on a radio station (plugin 0.6.2). */
  Radio?: boolean;
}

export interface RakkiTop {
  Id?: string | null;
  Name: string;
  Artist: string;
  Plays: number;
  Minutes: number;
}

/** The Rakki plugin's Stats (0.5) for a range of days. */
export interface RakkiStats {
  Days: number;
  Plays: number;
  Minutes: number;
  Songs: number;
  Artists: number;
  Since?: string | null;
  /** Minutes in the same number of days just before (0 for all time). */
  PreviousMinutes: number;
  /** Days in a row with a play, up to today. */
  Streak: number;
  BestStreak: number;
  /** Minutes heard on any radio station in the range (plugin 0.6.2; missing before). */
  RadioMinutes?: number;
  PerDay: { Date: string; Minutes: number }[];
  TopArtists: RakkiTop[];
  TopAlbums: RakkiTop[];
  TopSongs: RakkiTop[];
}

export type SearchKind = 'songs' | 'albums' | 'artists' | 'playlists';

/** A song in a playlist: its id, and the entry (the same song can be in a playlist twice). */
export interface PlaylistEntry {
  Id: string;
  PlaylistItemId?: string;
}

export interface GenreCount {
  name: string;
  count: number;
  /** An album from the genre, for its tile. */
  album?: BaseItem;
}

export interface ItemsResult {
  Items: BaseItem[];
  TotalRecordCount: number;
  StartIndex: number;
}

/** Body for /Sessions/Playing, /Progress and /Stopped. */
export interface PlaybackInfo {
  ItemId: string;
  PlaySessionId: string;
  PositionTicks: number;
  IsPaused?: boolean;
  CanSeek?: boolean;
  PlayMethod?: 'DirectPlay' | 'DirectStream' | 'Transcode';
  EventName?: 'TimeUpdate' | 'Pause' | 'Unpause';
  RepeatMode?: 'RepeatNone' | 'RepeatAll' | 'RepeatOne';
  PlaybackOrder?: 'Default' | 'Shuffle';
  PlaybackStartTimeTicks?: number;
  /** The queue around the song (remote/devices.ts), so other Rakki apps can see it. */
  NowPlayingQueue?: QueueItem[];
  /** The playing song's entry in NowPlayingQueue. */
  PlaylistItemId?: string;
  /** The player's volume (0-100), so a remote's volume slider starts in the right place. */
  VolumeLevel?: number;
  IsMuted?: boolean;
}

/** One place in a reported queue. */
export interface QueueItem {
  Id: string;
  PlaylistItemId: string;
}

/** An app signed in to the server (GET /Sessions): what it plays, and where. */
export interface SessionInfo {
  Id: string;
  Client?: string;
  DeviceName?: string;
  DeviceId?: string;
  ApplicationVersion?: string;
  UserId?: string;
  LastActivityDate?: string;
  LastPlaybackCheckIn?: string;
  NowPlayingItem?: BaseItem;
  PlayState?: { PositionTicks?: number; IsPaused?: boolean; RepeatMode?: string; PlaybackOrder?: string; VolumeLevel?: number; IsMuted?: boolean };
  NowPlayingQueue?: QueueItem[];
  /** The playing song's entry in NowPlayingQueue. */
  PlaylistItemId?: string;
  SupportsRemoteControl?: boolean;
  /** What it said it can do (POST /Sessions/Capabilities/Full). */
  Capabilities?: { SupportedCommands?: string[]; SupportsMediaControl?: boolean };
}

/** Playback commands another app can be sent (POST /Sessions/{id}/Playing/{command}). */
export type PlaystateCommand = 'Stop' | 'Pause' | 'Unpause' | 'PlayPause' | 'NextTrack' | 'PreviousTrack' | 'Seek';

/** What this app can do when another app controls it (POST /Sessions/Capabilities/Full). */
export interface ClientCapabilities {
  PlayableMediaTypes: string[];
  SupportedCommands: string[];
  SupportsMediaControl: boolean;
}

interface AuthResult {
  AccessToken: string;
  User: { Id: string; Name: string };
}

export class JellyfinError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Accepts "192.168.1.5:8096", "http://host:8096/", "https://jf.example.com/jellyfin". */
export function normalizeServerUrl(input: string): string {
  let url = input.trim();
  if (!/^https?:\/\//i.test(url)) url = `http://${url}`;
  return url.replace(/\/+$/, '');
}

function deviceName(): string {
  const name = Device.deviceName ?? Device.modelName ?? 'Rakki';
  // Rakki for Google TV says it's a TV, so your other Rakki apps show it as one (ui/DeviceSheet.tsx).
  return Device.deviceType === Device.DeviceType.TV && !/\btv\b/i.test(name) ? `${name} (TV)` : name;
}

function authHeader(deviceId: string, token?: string): string {
  const esc = (v: string) => v.replace(/"/g, '');
  const parts = [
    `Client="${CLIENT_NAME}"`,
    `Device="${esc(deviceName())}"`,
    `DeviceId="${deviceId}"`,
    `Version="${CLIENT_VERSION}"`,
  ];
  if (token) parts.push(`Token="${token}"`);
  return `MediaBrowser ${parts.join(', ')}`;
}

async function request<T>(
  url: string,
  init: RequestInit & { deviceId: string; token?: string; timeoutMs?: number },
): Promise<T> {
  const { deviceId, token, timeoutMs = 15000, headers, signal, ...rest } = init;
  // Offline: fail at once rather than wait out a timeout (signed-in requests only, so signing
  // in is never blocked).
  if (token && isOffline()) throw new JellyfinError("You're offline.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  // The caller gave up (a search that was typed over): drop the request so it stops holding
  // one of the few connections to the server.
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel);
  if (signal?.aborted) controller.abort();
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader(deviceId, token),
        ...headers,
      },
    });
  } catch (e) {
    if (signal?.aborted) throw new JellyfinError('Cancelled.');
    const aborted = e instanceof Error && e.name === 'AbortError';
    if (token) reportConnectionFailure();
    throw new JellyfinError(
      aborted
        ? "The server didn't answer in time. Is Tailscale on and the address right?"
        : "Couldn't reach the server. Check the address and that Tailscale is on.",
    );
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  if (token) reportConnectionSuccess();
  if (!res.ok) {
    if (res.status === 401) {
      throw new JellyfinError(
        token ? 'Your session has expired. Sign in again.' : 'Wrong username or password.',
        401,
      );
    }
    throw new JellyfinError(`Server error ${res.status}`, res.status);
  }
  const text = await res.text();
  countApiBytes(text.length, url);
  return (text ? JSON.parse(text) : undefined) as T;
}

type MediaSource = NonNullable<BaseItem['MediaSources']>[number];
type MediaStream = NonNullable<MediaSource['MediaStreams']>[number] & { SampleRate?: number; BitDepth?: number; BitRate?: number };

/** A music video's file: its container and its picture and sound streams, nothing else. */
function slimSource({ Id, Container, Bitrate, MediaStreams }: MediaSource): MediaSource {
  const streams = (MediaStreams ?? []) as MediaStream[];
  return {
    Id,
    Container,
    Bitrate,
    MediaStreams: streams
      .filter((m) => m.Type === 'Video' || m.Type === 'Audio')
      .map(({ Type, Codec, Width, Height, SampleRate, BitDepth, BitRate }) => ({ Type, Codec, Width, Height, SampleRate, BitDepth, BitRate })),
  };
}

/**
 * A new value in every stream link, so each one is a different address: iOS can't reuse an old
 * answer for it (a redirect to an HLS conversion the server has since deleted).
 */
function playSessionId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

function query(params: Record<string, string | number | boolean | undefined>): string {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return q ? `?${q}` : '';
}

// ---- Unauthenticated (login flow) ----------------------------------------------------

export function getPublicInfo(serverUrl: string, deviceId: string) {
  return request<PublicSystemInfo>(`${serverUrl}/System/Info/Public`, {
    deviceId,
    timeoutMs: 8000,
  });
}

export async function authenticateByName(
  serverUrl: string,
  deviceId: string,
  username: string,
  password: string,
): Promise<Pick<Session, 'userId' | 'userName' | 'token'>> {
  const r = await request<AuthResult>(`${serverUrl}/Users/AuthenticateByName`, {
    method: 'POST',
    deviceId,
    body: JSON.stringify({ Username: username, Pw: password }),
  });
  return { userId: r.User.Id, userName: r.User.Name, token: r.AccessToken };
}

export async function quickConnectEnabled(serverUrl: string, deviceId: string): Promise<boolean> {
  try {
    return (await request<boolean>(`${serverUrl}/QuickConnect/Enabled`, { deviceId })) === true;
  } catch {
    return false;
  }
}

export function quickConnectInitiate(serverUrl: string, deviceId: string) {
  return request<{ Secret: string; Code: string }>(`${serverUrl}/QuickConnect/Initiate`, {
    method: 'POST',
    deviceId,
  });
}

export function quickConnectState(serverUrl: string, deviceId: string, secret: string) {
  return request<{ Authenticated: boolean }>(
    `${serverUrl}/QuickConnect/Connect${query({ secret })}`,
    { deviceId },
  );
}

export async function authenticateWithQuickConnect(
  serverUrl: string,
  deviceId: string,
  secret: string,
): Promise<Pick<Session, 'userId' | 'userName' | 'token'>> {
  const r = await request<AuthResult>(`${serverUrl}/Users/AuthenticateWithQuickConnect`, {
    method: 'POST',
    deviceId,
    body: JSON.stringify({ Secret: secret }),
  });
  return { userId: r.User.Id, userName: r.User.Name, token: r.AccessToken };
}

// ---- Authenticated client -------------------------------------------------------------

/** The distinct albums of a list of songs, in order, as album items. */
function albumsOf(tracks: BaseItem[], limit: number): BaseItem[] {
  const seen = new Set<string>();
  const albums: BaseItem[] = [];
  for (const t of tracks) {
    if (!t.AlbumId || seen.has(t.AlbumId)) continue;
    seen.add(t.AlbumId);
    albums.push({
      Id: t.AlbumId,
      Name: t.Album ?? t.Name,
      Type: 'MusicAlbum',
      AlbumArtist: t.AlbumArtist,
      ImageTags: t.AlbumPrimaryImageTag ? { Primary: t.AlbumPrimaryImageTag } : undefined,
      ImageBlurHashes: t.ImageBlurHashes,
    });
    if (albums.length >= limit) break;
  }
  return albums;
}

const ALBUM_FIELDS = 'DateCreated,ChildCount';

export class JellyfinClient {
  constructor(readonly session: Session) {}

  private get<T>(path: string, params: Record<string, string | number | boolean | undefined> = {}, signal?: AbortSignal) {
    const { serverUrl, deviceId, token } = this.session;
    return request<T>(`${serverUrl}${path}${query(params)}`, { deviceId, token, signal });
  }

  private send<T = void>(
    method: 'POST' | 'DELETE' | 'PUT',
    path: string,
    body?: unknown,
    params: Record<string, string | number | boolean | undefined> = {},
  ) {
    const { serverUrl, deviceId, token } = this.session;
    return request<T>(`${serverUrl}${path}${query(params)}`, {
      method,
      deviceId,
      token,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  // Playback reporting (drives play counts, "Recently played", Last.fm via the server).
  reportPlaybackStart(info: PlaybackInfo) {
    return this.send('POST', '/Sessions/Playing', info);
  }

  reportPlaybackProgress(info: PlaybackInfo) {
    return this.send('POST', '/Sessions/Playing/Progress', info);
  }

  reportPlaybackStopped(info: PlaybackInfo) {
    return this.send('POST', '/Sessions/Playing/Stopped', info);
  }

  /**
   * Apps signed in to the server and active in the last `withinSeconds` (yours, or everyone's
   * for an administrator). Not ControllableByUserId: Jellyfin then leaves out every app that
   * doesn't accept remote control.
   */
  getSessions(withinSeconds = 960, deviceId?: string) {
    return this.get<SessionInfo[]>('/Sessions', { ActiveWithinSeconds: withinSeconds, DeviceId: deviceId });
  }

  /** Pause, resume, skip, seek or stop another app (remote/devices.ts). */
  sessionPlaystate(sessionId: string, command: PlaystateCommand, seekPositionTicks?: number) {
    return this.send('POST', `/Sessions/${sessionId}/Playing/${command}`, undefined, { seekPositionTicks });
  }

  /** Have another app play these songs, from this one, at this position (or queue them). */
  sessionPlay(sessionId: string, itemIds: string[], startIndex: number, startPositionTicks: number, playCommand: 'PlayNow' | 'PlayNext' | 'PlayLast' = 'PlayNow') {
    return this.send('POST', `/Sessions/${sessionId}/Playing`, undefined, {
      playCommand,
      itemIds: itemIds.join(','),
      startIndex,
      startPositionTicks: Math.max(0, Math.round(startPositionTicks)),
    });
  }

  /** A general command for another app (SetVolume and the like). */
  sessionCommand(sessionId: string, name: string, args: Record<string, string> = {}) {
    return this.send('POST', `/Sessions/${sessionId}/Command`, { Name: name, Arguments: args });
  }

  /** The server's live connection, which delivers other apps' commands to this one. */
  socketUrl(): string {
    const { serverUrl, deviceId, token } = this.session;
    return `${serverUrl.replace(/^http/i, 'ws')}/socket${query({ api_key: token, deviceId })}`;
  }

  /** Tell the server what this app can do (it shows other apps and the dashboard). */
  postCapabilities(capabilities: ClientCapabilities) {
    return this.send('POST', '/Sessions/Capabilities/Full', capabilities);
  }

  /**
   * Count a listen that happened at `when` but couldn't be reported then (offline): Jellyfin
   * adds one to the play count and sets "last played" to that date.
   */
  markPlayed(itemId: string, when: Date) {
    return this.send('POST', `/UserPlayedItems/${itemId}`, undefined, {
      userId: this.session.userId,
      datePlayed: when.toISOString(),
    });
  }

  /** Spicy Lyrics plugin: word-timed TTML as JSON (404 when the song has none). */
  getSpicyLyrics(itemId: string) {
    return this.get<TtmlDto>(`/SpicyLyrics/${itemId}/ttml`);
  }

  /**
   * Rakki plugin 0.4: the song's picked lyrics source and the kinds of lyrics the plugin has for
   * it (made in Rakki, Spicy Lyrics API, .ttml file). 404 without the plugin (or an older one).
   */
  getLyricsSources(itemId: string) {
    return this.get<{ Choice: string; Options: { Source: string; Kind: string; Lines: number }[] }>(`/Rakki/Lyrics/${itemId}/Sources`);
  }

  /** Rakki plugin 0.4: pick the song's lyrics source for everyone ('auto' goes back to automatic). */
  setLyricsSource(itemId: string, source: string) {
    return this.send('PUT', `/Rakki/Lyrics/${itemId}/Source`, { Source: source });
  }

  /** Jellyfin's own lyrics (LRC or plain; 404 when none). */
  getLyrics(itemId: string) {
    return this.get<JellyfinLyricsDto>(`/Audio/${itemId}/Lyrics`);
  }

  /** Spicy Lyrics plugin: songs whose lyrics contain the words (Ready=false while it indexes). */
  searchLyrics(text: string, limit = 20, signal?: AbortSignal) {
    return this.get<{ Ready: boolean; Items: { ItemId: string; Line: string }[] }>(
      `/SpicyLyrics/Search`,
      { query: text, limit },
      signal,
    );
  }

  /** Spicy Lyrics plugin: move a song's .ttml sidecar by `offsetMs` (positive = later). */
  offsetSidecar(itemId: string, offsetMs: number) {
    return this.send('POST', `/SpicyLyrics/${itemId}/offset`, undefined, { offsetMs: Math.round(offsetMs) });
  }

  /** Replace a song's lyrics file on the server (Jellyfin's own lyrics, e.g. an .lrc). */
  uploadLyrics(itemId: string, fileName: string, text: string) {
    const { serverUrl, deviceId, token } = this.session;
    return request<void>(`${serverUrl}/Audio/${itemId}/Lyrics${query({ fileName })}`, {
      method: 'POST',
      deviceId,
      token,
      timeoutMs: 30_000,
      headers: { 'Content-Type': 'text/plain' },
      body: text,
    });
  }

  /**
   * Hand the performance log (src/perf) to the server: Jellyfin keeps it in its log folder as
   * upload_Rakki_<version>_<time>.log (Dashboard → Logs). Up to 1 MB per upload.
   */
  uploadClientLog(text: string) {
    const { serverUrl, deviceId, token } = this.session;
    return request<{ FileName?: string }>(`${serverUrl}/ClientLog/Document`, {
      method: 'POST',
      deviceId,
      token,
      timeoutMs: 60_000,
      headers: { 'Content-Type': 'text/plain' },
      body: text,
    });
  }

  /**
   * History and Stats (plugin 0.5): your plays from every app, newest first. Null when the server's
   * plugin is older (404), so the screens can say what's needed.
   */
  async getRakkiHistory(limit = 50, before?: string): Promise<RakkiHistoryEntry[] | null> {
    try {
      return await this.get<RakkiHistoryEntry[]>('/Rakki/History', { limit, before });
    } catch (e) {
      if (e instanceof JellyfinError && e.status === 404) return null;
      throw e;
    }
  }

  /** Stats for the last `days` days (0 = all time), days counted in this device's time zone. Null without plugin 0.5. */
  async getRakkiStats(days: number): Promise<RakkiStats | null> {
    try {
      return await this.get<RakkiStats>('/Rakki/Stats', { days, tz: -new Date().getTimezoneOffset() });
    } catch (e) {
      if (e instanceof JellyfinError && e.status === 404) return null;
      throw e;
    }
  }

  /** Time heard on the radio, for Stats' Radio Minutes (plugin 0.6.2; older plugins answer 404, ignored). */
  reportRadioListened(seconds: number) {
    return this.send('POST', '/Rakki/Radio/Listened', undefined, { seconds: Math.round(seconds) });
  }

  /** An item's primary image by id (History and Stats rows, which only know the id). */
  primaryImageUrl(id: string, size = 120): string {
    return `${this.session.serverUrl}/Items/${id}/Images/Primary${query({ fillWidth: size, fillHeight: size, quality: 90 })}`;
  }

  /** The Rakki companion plugin, when the server has it (404 when it doesn't). */
  getRakkiInfo() {
    return this.get<{ Version: string; LastFmKeySet: boolean }>('/Rakki/Info');
  }

  /**
   * A document the Rakki plugin keeps for this user, shared by every Rakki (phone, desktop):
   * radio stations, preferences. Null when there's none yet (or the plugin is older).
   */
  async getRakkiData<T>(name: string): Promise<T | null> {
    try {
      return await this.get<T>(`/Rakki/User/Data/${name}`);
    } catch (e) {
      if (e instanceof JellyfinError && e.status === 404) return null;
      throw e;
    }
  }

  putRakkiData(name: string, value: unknown) {
    return this.send('PUT', `/Rakki/User/Data/${name}`, value);
  }

  /** The Last.fm key kept in the Rakki plugin (administrators only). */
  getRakkiLastfmKey() {
    return this.get<{ Key: string }>('/Rakki/LastFm/Key');
  }

  /** Give the Rakki plugin a Last.fm key (administrators only; the server checks it first). */
  setRakkiLastfmKey(key: string) {
    return this.send('POST', '/Rakki/LastFm/Key', { Key: key });
  }

  /**
   * The Rakki plugin's one-request playlist check: every playlist with its stamp, and the songs
   * ([song id, entry id]) of each whose stamp differs from `known` (404 without the plugin).
   */
  rakkiPlaylistSync(known: Record<string, string>) {
    return this.send<{ Playlists: { Id: string; Stamp: string }[]; Changed: { Id: string; Stamp: string; Pairs: [string, string][] }[] }>(
      'POST',
      '/Rakki/Playlists/Sync',
      { Known: known },
    );
  }

  /** Set an item's picture (a playlist cover; an artist's photo, backdrop, logo...): base64 image data. */
  uploadItemImage(itemId: string, base64: string, mimeType: string, type = 'Primary') {
    const { serverUrl, deviceId, token } = this.session;
    return request<void>(`${serverUrl}/Items/${itemId}/Images/${type}`, {
      method: 'POST',
      deviceId,
      token,
      timeoutMs: 60_000,
      headers: { 'Content-Type': mimeType },
      body: base64,
    });
  }

  /** Remove one of an item's pictures (backdrops are numbered from 0). Administrators only. */
  deleteItemImage(itemId: string, type: string, index = 0) {
    return this.send('DELETE', `/Items/${itemId}/Images/${type}/${index}`);
  }

  /** Move one of an item's numbered pictures (backdrops) to another place. Administrators only. */
  moveItemImage(itemId: string, type: string, index: number, newIndex: number) {
    return this.send('POST', `/Items/${itemId}/Images/${type}/${index}/Index`, undefined, { newIndex });
  }

  /** Pictures for an item that Jellyfin's image providers (TheAudioDB, Fanart...) have online. */
  getRemoteImages(itemId: string, type: string) {
    return this.get<{ Images: { Url: string; ProviderName?: string; Width?: number; Height?: number; ThumbnailUrl?: string }[] }>(
      `/Items/${itemId}/RemoteImages`,
      { type, includeAllLanguages: true, limit: 60 },
    );
  }

  /** Have the server download one of those online pictures for the item. Administrators only. */
  downloadRemoteImage(itemId: string, type: string, imageUrl: string) {
    return this.send('POST', `/Items/${itemId}/RemoteImages/Download`, undefined, { type, imageUrl });
  }

  /** One of an item's pictures by kind and number (artists: Primary, Backdrop 0..n, Logo, Banner). */
  itemImageUrl(itemId: string, type: string, index: number, tag: string, maxWidth = 1200): string {
    const at = type === 'Backdrop' ? `/${index}` : '';
    return `${this.session.serverUrl}/Items/${itemId}/Images/${type}${at}${query({ maxWidth, quality: 90, tag })}`;
  }

  /**
   * Save an item's details (overview, genres, sort name, locked fields...): the whole item as
   * Jellyfin gave it, with the changes. Administrators only.
   */
  updateItem(item: { Id: string } & Record<string, unknown>) {
    return this.send('POST', `/Items/${item.Id}`, item);
  }

  /**
   * Have the server read an item's file again (its tags and embedded cover changed: desktop's
   * Edit Metadata). Queued on the server; administrators only.
   */
  refreshItem(itemId: string) {
    return this.send('POST', `/Items/${itemId}/Refresh`, undefined, {
      metadataRefreshMode: 'FullRefresh',
      imageRefreshMode: 'FullRefresh',
      replaceAllMetadata: true,
      replaceAllImages: true,
    });
  }

  setFavorite(itemId: string, favorite: boolean) {
    return this.send(favorite ? 'POST' : 'DELETE', `/UserFavoriteItems/${itemId}`, undefined, {
      userId: this.session.userId,
    });
  }

  /** Songs in the library (Library → Songs), paged. */
  getTracks(opts: { startIndex?: number; limit?: number; sortBy?: string; sortOrder?: string; searchTerm?: string }) {
    return this.items({
      IncludeItemTypes: 'Audio',
      SortBy: opts.sortBy ?? 'SortName',
      SortOrder: opts.sortOrder ?? 'Ascending',
      searchTerm: opts.searchTerm,
      StartIndex: opts.startIndex ?? 0,
      Limit: opts.limit ?? 100,
    });
  }

  /** Random songs from the whole library (Home → Shuffle, Library → Songs → Shuffle). */
  async getRandomTracks(limit = 200): Promise<BaseItem[]> {
    return (await this.items({ IncludeItemTypes: 'Audio', SortBy: 'Random', Limit: limit })).Items;
  }

  getAlbums(opts: { startIndex?: number; limit?: number; sortBy?: string; sortOrder?: string; searchTerm?: string }) {
    return this.get<ItemsResult>('/Items', {
      userId: this.session.userId,
      IncludeItemTypes: 'MusicAlbum',
      Recursive: true,
      SortBy: opts.sortBy ?? 'SortName',
      SortOrder: opts.sortOrder ?? 'Ascending',
      searchTerm: opts.searchTerm,
      StartIndex: opts.startIndex ?? 0,
      Limit: opts.limit ?? 60,
      Fields: ALBUM_FIELDS,
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
  }

  /** Albums of the most recently played tracks, de-duplicated, newest first. */
  async getRecentlyPlayedAlbums(limit = 12): Promise<BaseItem[]> {
    const r = await this.items({
      IncludeItemTypes: 'Audio',
      Filters: 'IsPlayed',
      SortBy: 'DatePlayed',
      SortOrder: 'Descending',
      Limit: limit * 6,
    });
    return albumsOf(r.Items, limit);
  }

  getItem(id: string) {
    return this.get<BaseItem>(`/Items/${id}`, { userId: this.session.userId });
  }

  /**
   * An artist by name, the way Jellyfin picks it for album artists: when the library has the
   * same artist twice (their music folder, and an entry Jellyfin made from the songs' tags),
   * the folder one, which is where pictures put in that folder end up.
   */
  getArtistByName(name: string) {
    return this.get<BaseItem>(`/Artists/${encodeURIComponent(name)}`, { userId: this.session.userId });
  }

  /** /Items with the defaults every list needs (this user, recursive, one primary image). */
  items(params: Record<string, string | number | boolean | undefined>) {
    return this.get<ItemsResult>('/Items', {
      userId: this.session.userId,
      Recursive: true,
      EnableImageTypes: 'Primary,Backdrop',
      ImageTypeLimit: 1,
      ...params,
    });
  }

  // ---- Artists ----

  /** Album artists (the Library's Artists tab), sorted by name. */
  getAlbumArtists(opts: { startIndex?: number; limit?: number; sortBy?: string; sortOrder?: string; searchTerm?: string } = {}) {
    return this.get<ItemsResult>('/Artists/AlbumArtists', {
      userId: this.session.userId,
      SortBy: opts.sortBy ?? 'SortName',
      SortOrder: opts.sortOrder ?? 'Ascending',
      searchTerm: opts.searchTerm,
      StartIndex: opts.startIndex ?? 0,
      Limit: opts.limit ?? 100,
      Fields: 'ChildCount',
      EnableImageTypes: 'Primary,Backdrop',
      ImageTypeLimit: 1,
    });
  }

  /** The artist's own albums, newest first. */
  getArtistAlbums(artistId: string) {
    return this.items({
      IncludeItemTypes: 'MusicAlbum',
      AlbumArtistIds: artistId,
      SortBy: 'ProductionYear,PremiereDate,SortName',
      SortOrder: 'Descending',
      Fields: 'ChildCount,Genres',
    });
  }

  /** Albums by others that the artist features on. */
  async getAppearsOn(artistId: string): Promise<BaseItem[]> {
    const r = await this.items({
      IncludeItemTypes: 'MusicAlbum',
      ContributingArtistIds: artistId,
      SortBy: 'ProductionYear,SortName',
      SortOrder: 'Descending',
      Limit: 40,
    });
    return r.Items.filter((a) => !a.AlbumArtists?.some((x) => x.Id === artistId));
  }

  /** Every music video (the Music Videos library), with what's needed to play them. */
  async getMusicVideos(): Promise<BaseItem[]> {
    const r = await this.items({ IncludeItemTypes: 'MusicVideo', Fields: 'MediaSources,DateCreated', SortBy: 'SortName', Limit: 2000 });
    // The list stays loaded for as long as Rakki runs: of each file's details only what playing
    // and the badges use is kept (the server sends every stream with every detail).
    return r.Items.map((v) => ({ ...v, MediaSources: v.MediaSources?.slice(0, 1).map(slimSource) }));
  }

  /**
   * Where to stream a music video from. MP4/MOV with H.264/HEVC and AAC/MP3/ALAC plays as it is;
   * anything else (WebM, AV1, Opus, MKV…) is converted by the server to H.264/AAC over HLS, at
   * most 720p so the server keeps up (4K AV1 is heavy to decode).
   */
  videoStreamUrl(video: BaseItem, playSessionId: string): string {
    const { serverUrl, deviceId, token } = this.session;
    const source = video.MediaSources?.[0];
    const streams = source?.MediaStreams ?? [];
    const v = streams.find((s) => s.Type === 'Video')?.Codec?.toLowerCase();
    const a = streams.find((s) => s.Type === 'Audio')?.Codec?.toLowerCase();
    const container = source?.Container?.toLowerCase() ?? '';
    const playsAsIs =
      ['mp4', 'm4v', 'mov'].some((c) => container.split(',').includes(c)) &&
      (v === 'h264' || v === 'hevc') &&
      (!a || a === 'aac' || a === 'mp3' || a === 'alac');
    if (playsAsIs) {
      return `${serverUrl}/Videos/${video.Id}/stream${query({ static: true, MediaSourceId: source?.Id ?? video.Id, ApiKey: token })}`;
    }
    return `${serverUrl}/Videos/${video.Id}/master.m3u8${query({
      MediaSourceId: source?.Id ?? video.Id,
      DeviceId: deviceId,
      PlaySessionId: playSessionId,
      VideoCodec: 'h264',
      AudioCodec: 'aac',
      TranscodingMaxAudioChannels: 2,
      SegmentContainer: 'ts',
      MaxStreamingBitrate: 8_000_000,
      VideoBitrate: 6_000_000,
      AudioBitrate: 192_000,
      MaxWidth: 1280,
      MaxHeight: 720,
      ApiKey: token,
    })}`;
  }

  /** Stop the server's conversion once a video is closed. */
  stopVideoEncoding(playSessionId: string) {
    return this.send('DELETE', '/Videos/ActiveEncodings', undefined, {
      DeviceId: this.session.deviceId,
      PlaySessionId: playSessionId,
    });
  }

  /** A music video's 16:9 thumbnail. */
  videoThumbUrl(video: BaseItem, width = 640): string | undefined {
    const tag = video.ImageTags?.Primary;
    if (!tag) return undefined;
    return `${this.session.serverUrl}/Items/${video.Id}/Images/Primary${query({ maxWidth: width, quality: 85, tag })}`;
  }

  /** Every song the artist is on (for matching Last.fm's top tracks). */
  async getArtistTracks(artistId: string): Promise<BaseItem[]> {
    const r = await this.items({ IncludeItemTypes: 'Audio', ArtistIds: artistId, Limit: 2000 });
    return r.Items;
  }

  /** The artist's most played songs (by this user), then alphabetical. */
  async getTopTracks(artistId: string, limit = 10): Promise<BaseItem[]> {
    const r = await this.items({
      IncludeItemTypes: 'Audio',
      ArtistIds: artistId,
      SortBy: 'PlayCount,SortName',
      SortOrder: 'Descending,Ascending',
      Limit: limit,
    });
    return r.Items;
  }

  async getSimilar(itemId: string, limit = 12): Promise<BaseItem[]> {
    const r = await this.get<ItemsResult>(`/Items/${itemId}/Similar`, {
      userId: this.session.userId,
      Limit: limit,
    });
    return r.Items;
  }

  /** Jellyfin's radio: songs like a song, album, artist, playlist or genre. */
  async getInstantMix(itemId: string, limit = 100): Promise<BaseItem[]> {
    const r = await this.get<ItemsResult>(`/Items/${itemId}/InstantMix`, {
      userId: this.session.userId,
      Limit: limit,
    });
    return r.Items;
  }

  // ---- Home shelves ----

  /**
   * Most played albums, by what you've played lately: the Rakki plugin's (0.5) top albums of the
   * last 30 days first, then all-time play counts to fill the shelf. All-time counts alone barely
   * move, so the shelf used to look the same for months.
   */
  async getMostPlayedAlbums(limit = 16): Promise<BaseItem[]> {
    const [recent, allTime] = await Promise.all([
      this.getRakkiStats(30).catch(() => null),
      this.getMostPlayedAlbumsAllTime(limit),
    ]);
    const ids = (recent?.TopAlbums ?? []).map((a) => a.Id).filter((id): id is string => !!id);
    if (ids.length === 0) return allTime;
    const byId = new Map((await this.getItemsByIds(ids)).map((a) => [a.Id, a]));
    const out = ids.map((id) => byId.get(id)).filter((a): a is BaseItem => !!a);
    const seen = new Set(out.map((a) => a.Id));
    for (const a of allTime) {
      if (out.length >= limit) break;
      if (!seen.has(a.Id)) out.push(a);
    }
    return out.slice(0, limit);
  }

  /** Albums of the most played songs, all time (Jellyfin's play counts). */
  private async getMostPlayedAlbumsAllTime(limit: number): Promise<BaseItem[]> {
    const r = await this.items({
      IncludeItemTypes: 'Audio',
      Filters: 'IsPlayed',
      SortBy: 'PlayCount',
      SortOrder: 'Descending',
      Limit: limit * 6,
    });
    return albumsOf(r.Items, limit);
  }

  /** Albums you played, but longest ago. */
  async getRediscoverAlbums(limit = 16): Promise<BaseItem[]> {
    const r = await this.items({
      IncludeItemTypes: 'Audio',
      Filters: 'IsPlayed',
      SortBy: 'DatePlayed',
      SortOrder: 'Ascending',
      Limit: limit * 8,
    });
    return albumsOf(r.Items, limit);
  }

  /** The album artists you play most, counted over your most played songs. */
  async getTopArtists(limit = 12): Promise<BaseItem[]> {
    const songs = await this.items({
      IncludeItemTypes: 'Audio',
      SortBy: 'PlayCount',
      SortOrder: 'Descending',
      Filters: 'IsPlayed',
      EnableImages: false,
      Limit: 400,
    });
    const plays = new Map<string, number>();
    for (const s of songs.Items) {
      for (const a of s.AlbumArtists?.length ? s.AlbumArtists : (s.ArtistItems ?? [])) {
        plays.set(a.Id, (plays.get(a.Id) ?? 0) + (s.UserData?.PlayCount ?? 1));
      }
    }
    const ids = [...plays].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([id]) => id);
    const byId = new Map((await this.getItemsByIds(ids)).map((a) => [a.Id, a]));
    return ids.map((id) => byId.get(id)).filter((a): a is BaseItem => !!a);
  }

  async getRandomAlbums(limit = 16): Promise<BaseItem[]> {
    return (await this.items({ IncludeItemTypes: 'MusicAlbum', SortBy: 'Random', Limit: limit })).Items;
  }

  /** All Liked Songs (newest to the library first; Jellyfin doesn't record when you liked them). */
  getFavoriteTracks(opts: { startIndex?: number; limit?: number } = {}) {
    return this.items({
      IncludeItemTypes: 'Audio',
      Filters: 'IsFavorite',
      SortBy: 'DateCreated,SortName',
      SortOrder: 'Descending',
      StartIndex: opts.startIndex ?? 0,
      Limit: opts.limit ?? 5000,
    });
  }

  // ---- Genres ----
  // Jellyfin's genre list only works scoped to a library, and this library has hundreds of
  // fine-grained genres, so Rakki ranks them by how many albums use them instead.

  /**
   * Genres by number of albums, most used first, each with a cover album for its tile.
   * Covers are spread out so neighbouring tiles don't all show the same album.
   */
  async getGenreCounts(): Promise<GenreCount[]> {
    const r = await this.get<ItemsResult>('/Items', {
      userId: this.session.userId,
      Recursive: true,
      IncludeItemTypes: 'MusicAlbum',
      Fields: 'Genres',
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
      EnableUserData: false,
      SortBy: 'SortName',
      Limit: 5000,
    });
    const byGenre = new Map<string, BaseItem[]>();
    for (const album of r.Items) {
      for (const g of album.Genres ?? []) {
        const list = byGenre.get(g);
        if (list) list.push(album);
        else byGenre.set(g, [album]);
      }
    }
    const used = new Set<string>();
    return [...byGenre]
      .sort((a, b) => b[1].length - a[1].length)
      .map(([name, albums]) => {
        const withArt = albums.filter((x) => x.ImageTags?.Primary);
        let hash = 0;
        for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
        const start = withArt.length ? Math.abs(hash) % withArt.length : 0;
        let cover: BaseItem | undefined;
        for (let i = 0; i < withArt.length && !cover; i++) {
          const x = withArt[(start + i) % withArt.length];
          if (!used.has(x.Id)) cover = x;
        }
        cover ??= withArt[start];
        if (cover) used.add(cover.Id);
        const album = cover && {
          Id: cover.Id,
          Name: cover.Name,
          Type: cover.Type,
          ImageTags: cover.ImageTags,
          ImageBlurHashes: cover.ImageBlurHashes,
        };
        return { name, count: albums.length, album };
      });
  }

  /** Albums tagged with a genre (matched by name). */
  getGenreAlbums(genre: string, opts: { startIndex?: number; limit?: number } = {}) {
    return this.items({
      IncludeItemTypes: 'MusicAlbum',
      Genres: genre,
      SortBy: 'SortName',
      StartIndex: opts.startIndex ?? 0,
      Limit: opts.limit ?? 500,
    });
  }

  /** Album artists with albums in a genre. */
  getGenreArtists(genre: string) {
    return this.get<ItemsResult>('/Artists/AlbumArtists', {
      userId: this.session.userId,
      Genres: genre,
      Limit: 200,
      Fields: 'ChildCount',
    });
  }

  /** Songs in a genre: shuffled for Play, or your most played. */
  getGenreTracks(genre: string, opts: { mostPlayed?: boolean; limit?: number } = {}) {
    return this.items({
      IncludeItemTypes: 'Audio',
      Genres: genre,
      ...(opts.mostPlayed
        ? { SortBy: 'PlayCount,SortName', SortOrder: 'Descending', Filters: 'IsPlayed' }
        : { SortBy: 'Random' }),
      Limit: opts.limit ?? 200,
    });
  }

  // ---- Search (Jellyfin matches substrings of names; typos are handled on the device) ----
  // Asked the way Jellyfin's own apps ask: songs, albums and playlists in one request (one
  // round trip, one of the few connections to the server), without a total count (Jellyfin
  // otherwise counts every match in a second query) and with one picture per item.

  async search(term: string, limit = 20, kinds: SearchKind[] = ['songs', 'albums', 'artists', 'playlists'], signal?: AbortSignal) {
    const want = (k: SearchKind) => kinds.includes(k);
    const none = Promise.resolve({ Items: [] as BaseItem[] });
    const types = [want('songs') && 'Audio', want('albums') && 'MusicAlbum', want('playlists') && 'Playlist'].filter(Boolean);
    const lean = { EnableTotalRecordCount: false, EnableImageTypes: 'Primary', ImageTypeLimit: 1 };
    const [items, artists] = await Promise.all([
      types.length
        ? this.get<ItemsResult>(
            '/Items',
            {
              userId: this.session.userId,
              Recursive: true,
              searchTerm: term,
              IncludeItemTypes: types.join(','),
              // Best matches first (exact, then starts with, then contains), so each kind's
              // best few fit even when one kind has far more matches.
              Limit: limit * types.length,
              Fields: 'ChildCount',
              ...lean,
            },
            signal,
          )
        : none,
      want('artists')
        ? this.get<ItemsResult>('/Artists', { userId: this.session.userId, searchTerm: term, Limit: limit, ...lean }, signal)
        : none,
    ]);
    const of = (type: string) => items.Items.filter((i) => i.Type === type);
    return { songs: of('Audio'), albums: of('MusicAlbum'), playlists: of('Playlist'), artists: artists.Items };
  }

  /** Full items for a list of ids (any type), in no particular order. Missing ids are skipped. */
  async getItemsByIds(ids: string[], signal?: AbortSignal): Promise<BaseItem[]> {
    if (ids.length === 0) return [];
    return (
      await this.get<ItemsResult>(
        '/Items',
        {
          userId: this.session.userId,
          Recursive: true,
          Ids: ids.join(','),
          Fields: 'ChildCount',
          EnableImageTypes: 'Primary,Backdrop',
          ImageTypeLimit: 1,
          EnableTotalRecordCount: false,
        },
        signal,
      )
    ).Items;
  }

  /**
   * One page of the search index: every song, album or playlist, name and artist only. The
   * server sends whole items, so this is the slow part of building the index (~1 MB/1000 songs).
   */
  getIndexPage(kind: 'Audio' | 'MusicAlbum' | 'Playlist', startIndex: number, limit: number, since?: string) {
    return this.get<ItemsResult>('/Items', {
      userId: this.session.userId,
      Recursive: true,
      IncludeItemTypes: kind,
      EnableImages: false,
      EnableUserData: false,
      EnableTotalRecordCount: true,
      SortBy: 'SortName',
      StartIndex: startIndex,
      Limit: limit,
      MinDateLastSaved: since,
    });
  }

  // ---- Playlists ----

  getPlaylists() {
    return this.items({
      IncludeItemTypes: 'Playlist',
      SortBy: 'SortName',
      Fields: 'ChildCount,DateCreated,Etag,Overview',
    });
  }

  getPlaylistItems(playlistId: string) {
    return this.get<ItemsResult>(`/Playlists/${playlistId}/Items`, {
      userId: this.session.userId,
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
  }

  /**
   * Which songs a playlist has, and their entries (to remove them): ids only, no pictures or
   * details, so even a 600-song playlist is a small, quick answer (Add to playlist asks every
   * playlist at once).
   */
  async getPlaylistMembership(playlistId: string): Promise<PlaylistEntry[]> {
    const { serverUrl, deviceId, token } = this.session;
    const r = await request<ItemsResult>(
      `${serverUrl}/Playlists/${playlistId}/Items${query({
        userId: this.session.userId,
        EnableImages: false,
        EnableUserData: false,
        EnableTotalRecordCount: false,
        Fields: '',
      })}`,
      { deviceId, token, timeoutMs: 30_000 },
    );
    return r.Items.map((i) => ({ Id: i.Id, PlaylistItemId: i.PlaylistItemId }));
  }

  async createPlaylist(name: string, itemIds: string[] = []): Promise<string> {
    const r = await this.send<{ Id: string }>('POST', '/Playlists', {
      Name: name,
      Ids: itemIds,
      UserId: this.session.userId,
      MediaType: 'Audio',
    });
    emitPlaylistsChanged([r.Id]);
    return r.Id;
  }

  // Every change to a playlist's songs is announced, so the playlist cache can't miss one.

  async addToPlaylist(playlistId: string, itemIds: string[]) {
    await this.send('POST', `/Playlists/${playlistId}/Items`, undefined, {
      ids: itemIds.join(','),
      userId: this.session.userId,
    });
    emitPlaylistsChanged([playlistId]);
  }

  /** @param entryIds the songs' PlaylistItemId values, not their item ids */
  async removeFromPlaylist(playlistId: string, entryIds: string[]) {
    await this.send('DELETE', `/Playlists/${playlistId}/Items`, undefined, { entryIds: entryIds.join(',') });
    emitPlaylistsChanged([playlistId]);
  }

  async movePlaylistItem(playlistId: string, entryId: string, newIndex: number) {
    await this.send('POST', `/Playlists/${playlistId}/Items/${entryId}/Move/${newIndex}`);
    emitPlaylistsChanged([playlistId]);
  }

  renamePlaylist(playlistId: string, name: string) {
    return this.send('POST', `/Playlists/${playlistId}`, { Name: name });
  }

  async deletePlaylist(playlistId: string) {
    await this.send('DELETE', `/Items/${playlistId}`);
    emitPlaylistsChanged([playlistId]);
  }

  getAlbumTracks(albumId: string) {
    return this.get<ItemsResult>('/Items', {
      userId: this.session.userId,
      ParentId: albumId,
      IncludeItemTypes: 'Audio',
      Recursive: true,
      SortBy: 'ParentIndexNumber,IndexNumber,SortName',
      SortOrder: 'Ascending',
      EnableImageTypes: 'Primary',
      ImageTypeLimit: 1,
    });
  }

  /** Album art for an album, or a track's album. */
  imageUrl(item: BaseItem, size = 300): string | undefined {
    const own = item.ImageTags?.Primary;
    const id = own ? item.Id : item.AlbumId;
    const tag = own ?? item.AlbumPrimaryImageTag;
    if (!id || !tag) return undefined;
    return `${this.session.serverUrl}/Items/${id}/Images/Primary${query({
      fillWidth: size,
      fillHeight: size,
      quality: 90,
      tag,
    })}`;
  }

  /** The signed-in user (name and profile picture tag). */
  getMe() {
    return this.get<{ Id: string; Name: string; PrimaryImageTag?: string }>('/Users/Me');
  }

  /** The user's Jellyfin profile picture, if they've set one. */
  userImageUrl(user: { Id: string; PrimaryImageTag?: string }, size = 120): string | undefined {
    if (!user.PrimaryImageTag) return undefined;
    return `${this.session.serverUrl}/UserImage${query({
      userId: user.Id,
      tag: user.PrimaryImageTag,
      fillWidth: size,
      fillHeight: size,
      quality: 90,
    })}`;
  }

  /** Set your profile picture. Jellyfin takes the image as base64 text in the body. */
  uploadUserImage(base64: string, mimeType: string) {
    const { serverUrl, deviceId, token, userId } = this.session;
    return request<void>(`${serverUrl}/UserImage${query({ userId })}`, {
      method: 'POST',
      deviceId,
      token,
      timeoutMs: 60_000,
      headers: { 'Content-Type': mimeType },
      body: base64,
    });
  }

  /** An artist's (or album's) wide backdrop image, if it has one. */
  backdropUrl(item: BaseItem, width = 1200): string | undefined {
    const tag = item.BackdropImageTags?.[0];
    if (!tag) return undefined;
    return `${this.session.serverUrl}/Items/${item.Id}/Images/Backdrop/0${query({ maxWidth: width, quality: 85, tag })}`;
  }

  blurhash(item: BaseItem): string | undefined {
    const tag = item.ImageTags?.Primary ?? item.AlbumPrimaryImageTag;
    return tag ? item.ImageBlurHashes?.Primary?.[tag] : undefined;
  }

  /**
   * Direct-play what iOS can decode natively; everything else (or anything above the bitrate
   * cap) is transcoded to AAC over HLS, the same approach as Finamp.
   * @param maxKbps 0 = no cap (original file whenever possible).
   */
  /**
   * Where to download a song from, and the file extension to save it with. Original quality
   * is the untouched file. High/Normal convert lossless files to AAC in an .m4a (iOS's own
   * format: exact seeking and duration); compressed files are always kept as they are.
   */
  downloadSource(item: BaseItem, quality: 'original' | 'high' | 'normal'): { url: string; ext: string; kbps: number | null } {
    const { serverUrl, token } = this.session;
    const container = (item.Container ?? '').toLowerCase();
    const ext = container.includes('m4a') || container.includes('mp4') ? 'm4a' : container.split(',')[0];
    // The saved file's extension is how iOS knows its format, so anything iOS can't play as-is
    // (or of unknown format) is converted.
    const iosPlayable = ['mp3', 'm4a', 'aac', 'flac', 'alac', 'wav', 'aiff', 'aif', 'caf'].includes(ext);
    const lossless = ['flac', 'alac', 'wav', 'aiff', 'aif'].includes(ext);
    if (iosPlayable && (quality === 'original' || !lossless)) {
      return { url: `${serverUrl}/Audio/${item.Id}/stream${query({ static: true, ApiKey: token })}`, ext, kbps: null };
    }
    const kbps = quality === 'normal' ? 128 : quality === 'high' ? 256 : 320;
    return {
      url: `${serverUrl}/Audio/${item.Id}/stream.m4a${query({ AudioCodec: 'aac', AudioBitRate: kbps * 1000, AudioChannels: 2, ApiKey: token })}`,
      ext: 'm4a',
      kbps,
    };
  }

  streamUrl(trackId: string, maxKbps = 0): string {
    const { serverUrl, userId, deviceId, token } = this.session;
    return `${serverUrl}/Audio/${trackId}/universal${query({
      UserId: userId,
      DeviceId: deviceId,
      ApiKey: token,
      PlaySessionId: playSessionId(),
      Container: 'mp3,aac,m4a|aac,m4b|aac,flac,alac,m4a|alac,wav',
      TranscodingContainer: 'ts',
      TranscodingProtocol: 'hls',
      AudioCodec: 'aac',
      MaxStreamingBitrate: maxKbps > 0 ? maxKbps * 1000 : 140000000,
    })}`;
  }

  /**
   * The song converted on the server, for when the file itself won't play on the phone (iOS's
   * decoder refuses some files Jellyfin offers for direct play). Step 1: AAC over HLS (the
   * direct-play list names no audio file container, so the server always converts or remuxes).
   * Step 2: a plain MP3 stream, in case the HLS conversion fails too.
   */
  fallbackStreamUrl(trackId: string, step: 1 | 2, maxKbps = 0): string {
    const { serverUrl, userId, deviceId, token } = this.session;
    const kbps = maxKbps > 0 ? Math.min(maxKbps, 320) : 320;
    if (step === 2) {
      return `${serverUrl}/Audio/${trackId}/stream.mp3${query({ AudioCodec: 'mp3', AudioBitRate: kbps * 1000, AudioChannels: 2, ApiKey: token })}`;
    }
    return `${serverUrl}/Audio/${trackId}/universal${query({
      UserId: userId,
      DeviceId: deviceId,
      ApiKey: token,
      PlaySessionId: playSessionId(),
      Container: 'ts|aac',
      TranscodingContainer: 'ts',
      TranscodingProtocol: 'hls',
      AudioCodec: 'aac',
      MaxStreamingBitrate: kbps * 1000,
    })}`;
  }
}
