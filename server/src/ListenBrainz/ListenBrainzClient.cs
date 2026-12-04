// ListenBrainz answers the Daily Mixes need (the default since Last.fm asked for Pro, December
// 2026): an artist's genre tags (MusicBrainz's, via ListenBrainz), worldwide listeners, artists
// listened to in the same sittings, and most listened songs. Free, no key.
//
// Artists are known by their MusicBrainz id: from the library's tags (most artists have one),
// else MusicBrainz's search by name (one request a second, as MusicBrainz asks).
//
// Every answer is kept 30 days in <plugin data>/listenbrainz-cache.json (ids 90 days). Each
// request is tried WorldRetries times (settings, default 3) with a wait between; after that the
// answer comes from the saved one however old it is (or none), the build carries on, and it's
// flagged in the log as "SAVED DATA" (a warning when it starts, each answer at Debug level, and
// a warning with the count when the build ends, MixService.cs). After a request has failed all its tries, ListenBrainz is
// left alone for 30 minutes (saved answers only), so an outage doesn't cost every artist the
// same wait. Old answers are only dropped when new ones are saved.
//
// MusicBrainz (only asked for artists without an id in the library's tags) is apart from that:
// when it's busy for one artist, that artist goes without its id tonight and the others carry
// on. Only when 3 artists in a row get no answer is MusicBrainz left alone for 15 minutes, and
// ListenBrainz is still asked for every artist whose id is known (0.6.1: before, one busy
// MusicBrainz answer switched the whole build to saved data).

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Jellyfin.Plugin.Rakki.LastFm;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Rakki.ListenBrainz
{
    public class ListenBrainzClient
    {
        private const string Api  = "https://api.listenbrainz.org/1/";
        private const string Labs = "https://labs.api.listenbrainz.org/";
        private const string Mb   = "https://musicbrainz.org/ws/2/";
        /// <summary>The one similar-artists dataset ListenBrainz runs (its maintainers say to always use it).</summary>
        private const string SimilarAlgorithm = "session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30";
        private const string UserAgent = "Rakki-Jellyfin-Plugin/0.6.1 ( https://github.com/LuckiRakki/rakki )";
        private static readonly TimeSpan Keep    = TimeSpan.FromDays(30);
        private static readonly TimeSpan KeepId  = TimeSpan.FromDays(90);
        /// <summary>ListenBrainz allows 30 requests per 10 seconds.</summary>
        private static readonly TimeSpan Gap     = TimeSpan.FromMilliseconds(350);
        private static readonly TimeSpan MbGap   = TimeSpan.FromMilliseconds(1100);
        private static readonly TimeSpan DownFor = TimeSpan.FromMinutes(30);
        private static readonly TimeSpan MbDownFor = TimeSpan.FromMinutes(15);
        private const int MbFailuresBeforeDown = 3;
        private const int TagBatch = 25;
        private const int ListenerBatch = 100;

        private sealed class Kept
        {
            public DateTime At { get; set; }
            public JsonElement Value { get; set; }
        }

        private readonly IHttpClientFactory _http;
        private readonly ILogger<ListenBrainzClient> _logger;
        private readonly SemaphoreSlim _one = new(1, 1);
        private readonly SemaphoreSlim _mbOne = new(1, 1);
        private readonly object _lock = new();
        private Dictionary<string, Kept>? _cache;
        private int _unsaved;
        private DateTime _last = DateTime.MinValue;
        private DateTime _mbLast = DateTime.MinValue;
        private DateTime _downUntil = DateTime.MinValue;
        private DateTime _mbDownUntil = DateTime.MinValue;
        private int _mbFailures;

        public ListenBrainzClient(IHttpClientFactory http, ILogger<ListenBrainzClient> logger)
        {
            _http = http;
            _logger = logger;
        }

        /// <summary>Requests sent since the server started (answers from the cache don't count).</summary>
        public int Requests { get; private set; }

        /// <summary>Lookups answered from saved data because ListenBrainz didn't answer (since the server started).</summary>
        public int SavedAnswers { get; private set; }

        /// <summary>Of those, lookups with nothing saved either (the build went without).</summary>
        public int MissingAnswers { get; private set; }

        /// <summary>ListenBrainz failed all its tries lately: saved answers only until then.</summary>
        public bool Down => DateTime.UtcNow < _downUntil;

        /// <summary>MusicBrainz's search failed for several artists in a row: ids from saved data only until then.</summary>
        public bool MbDown => DateTime.UtcNow < _mbDownUntil;

        private static int Tries => Math.Clamp(Plugin.Instance?.Configuration.WorldRetries ?? 3, 1, 10);

        /// <summary>Where the cache lives when there's no plugin (tests).</summary>
        internal static string? FolderOverride { get; set; }

        private static string CachePath => Path.Combine(
            FolderOverride ?? Plugin.Instance?.DataFolderPath ?? throw new InvalidOperationException("Plugin not initialised."),
            "listenbrainz-cache.json");

        // ── What the mixes ask ───────────────────────────────────────────────────────

        /// <summary>The artist's genre tags, strongest first, counts scaled so the strongest is 100.</summary>
        public async Task<List<LastFmTag>> ArtistTagsAsync(string artist, string? mbid, CancellationToken ct)
        {
            var id = await MbidAsync(artist, mbid, ct).ConfigureAwait(false);
            if (id == null) return new List<LastFmTag>();
            var json = await GetAsync("tags|" + id, Keep, () => FetchTagsAsync(new[] { id }, ct), $"tags for {artist}", ct).ConfigureAwait(false);
            return ReadTags(json);
        }

        /// <summary>Worldwide listeners (people, not listens); 0 when unknown.</summary>
        public async Task<long> ArtistListenersAsync(string artist, string? mbid, CancellationToken ct)
        {
            var id = await MbidAsync(artist, mbid, ct).ConfigureAwait(false);
            if (id == null) return 0;
            var json = await GetAsync("listeners|" + id, Keep, () => FetchListenersAsync(new[] { id }, ct), $"listeners for {artist}", ct).ConfigureAwait(false);
            return json.ValueKind == JsonValueKind.Number ? json.GetInt64() : 0;
        }

        /// <summary>Artists listened to in the same sittings, closest first, match 0–1 (the closest is 1).</summary>
        public async Task<List<LastFmSimilar>> SimilarArtistsAsync(string artist, string? mbid, CancellationToken ct)
        {
            var id = await MbidAsync(artist, mbid, ct).ConfigureAwait(false);
            if (id == null) return new List<LastFmSimilar>();
            var json = await GetAsync("similar|" + id, Keep, async () =>
            {
                var answer = await FetchJsonAsync($"{Labs}similar-artists/json?artist_mbids={id}&algorithm={SimilarAlgorithm}", null, false, ct).ConfigureAwait(false);
                var rows = new List<(string Name, double Score)>();
                Rows(answer, rows, id, 0);
                var top = rows.Count > 0 ? Math.Max(1, rows.Max(r => r.Score)) : 1;
                var list = rows.OrderByDescending(r => r.Score).Take(100)
                    .Select(r => new LastFmSimilar { Name = r.Name, Match = Math.Round(r.Score / top, 3) }).ToList();
                return JsonSerializer.SerializeToElement(list);
            }, $"similar artists for {artist}", ct).ConfigureAwait(false);
            return json.ValueKind == JsonValueKind.Array ? json.Deserialize<List<LastFmSimilar>>() ?? new() : new();
        }

        /// <summary>The artist's most listened songs worldwide (up to 200), most first.</summary>
        public async Task<List<LastFmTopTrack>> TopTracksAsync(string artist, string? mbid, CancellationToken ct)
        {
            var id = await MbidAsync(artist, mbid, ct).ConfigureAwait(false);
            if (id == null) return new List<LastFmTopTrack>();
            var json = await GetAsync("top|" + id, Keep, async () =>
            {
                var answer = await FetchJsonAsync($"{Api}popularity/top-recordings-for-artist/{id}", null, false, ct).ConfigureAwait(false);
                // One entry per song: the single and the album version count together.
                // (Answers come most listened first, so the first version of a title names it.)
                var byTitle = new Dictionary<string, LastFmTopTrack>(StringComparer.Ordinal);
                if (answer.ValueKind == JsonValueKind.Array)
                {
                    foreach (var r in answer.EnumerateArray())
                    {
                        var name = Str(r, "recording_name");
                        if (name.Length == 0) continue;
                        var plays = Long(r, "total_listen_count");
                        var key = DailyMix.Library.TitleKey(name);
                        if (byTitle.TryGetValue(key, out var had)) had.Playcount += plays;
                        else byTitle[key] = new LastFmTopTrack { Name = name, Playcount = plays };
                    }
                }
                return JsonSerializer.SerializeToElement(byTitle.Values.OrderByDescending(t => t.Playcount).Take(200).ToList());
            }, $"top songs for {artist}", ct).ConfigureAwait(false);
            return json.ValueKind == JsonValueKind.Array ? json.Deserialize<List<LastFmTopTrack>>() ?? new() : new();
        }

        /// <summary>
        /// Tags and listeners for many artists in a few requests (25 and 100 at a time) before the
        /// build asks one by one. Missing ids are looked up first. Failures are left to the
        /// one-by-one asks (which fall back to saved data).
        /// </summary>
        public async Task PrefetchArtistsAsync(IReadOnlyList<(string Name, string? Mbid)> artists, IProgress<string>? stage, CancellationToken ct)
        {
            var ids = new List<string>();
            var done = 0;
            foreach (var (name, mbid) in artists)
            {
                ct.ThrowIfCancellationRequested();
                if (done++ % 25 == 0) stage?.Report($"MusicBrainz ids: {done} of {artists.Count} artists");
                if (await MbidAsync(name, mbid, ct).ConfigureAwait(false) is string id) ids.Add(id);
            }
            ids = ids.Distinct().ToList();
            if (Down) return;
            var needTags = ids.Where(id => !Fresh("tags|" + id, Keep)).ToList();
            for (var i = 0; i < needTags.Count && !Down; i += TagBatch)
            {
                stage?.Report($"ListenBrainz tags: {i} of {needTags.Count} artists");
                var batch = needTags.Skip(i).Take(TagBatch).ToList();
                try
                {
                    await FetchTagsAsync(batch, ct).ConfigureAwait(false);
                }
                catch (WorldUnavailableException e)
                {
                    MarkDown(e, "artists' tags and listeners");
                    break;
                }
            }
            var needListeners = ids.Where(id => !Fresh("listeners|" + id, Keep)).ToList();
            for (var i = 0; i < needListeners.Count && !Down; i += ListenerBatch)
            {
                stage?.Report($"ListenBrainz listeners: {i} of {needListeners.Count} artists");
                try
                {
                    await FetchListenersAsync(needListeners.Skip(i).Take(ListenerBatch).ToList(), ct).ConfigureAwait(false);
                }
                catch (WorldUnavailableException e)
                {
                    MarkDown(e, "artists' tags and listeners");
                    break;
                }
            }
            Save();
        }

        // ── MusicBrainz ids ──────────────────────────────────────────────────────────

        /// <summary>The artist's MusicBrainz id: the library's (from tags), else MusicBrainz's search (kept 90 days).</summary>
        public async Task<string?> MbidAsync(string artist, string? hint, CancellationToken ct)
        {
            if (hint != null && Guid.TryParse(hint, out var g)) return g.ToString("D");
            var name = artist.Trim();
            if (name.Length == 0) return null;
            var key = "mbid|" + name.ToLowerInvariant();
            if (TryKept(key, KeepId, out var kept)) return kept.ValueKind == JsonValueKind.String ? kept.GetString() : null;
            if (MbDown) return Stale(key, $"the MusicBrainz id of {artist}") is { ValueKind: JsonValueKind.String } s ? s.GetString() : null;
            try
            {
                var q = Uri.EscapeDataString("artist:\"" + name.Replace("\"", string.Empty, StringComparison.Ordinal) + "\"");
                var answer = await FetchJsonAsync($"{Mb}artist/?query={q}&fmt=json&limit=5", null, true, ct).ConfigureAwait(false);
                string? found = null;
                var want = DailyMix.Library.NameKey(name);
                if (answer.TryGetProperty("artists", out var list) && list.ValueKind == JsonValueKind.Array)
                {
                    foreach (var a in list.EnumerateArray())
                    {
                        if (Long(a, "score") < 80) continue;
                        var same = DailyMix.Library.NameKey(Str(a, "name")) == want
                            || (a.TryGetProperty("aliases", out var al) && al.ValueKind == JsonValueKind.Array
                                && al.EnumerateArray().Any(x => DailyMix.Library.NameKey(Str(x, "name")) == want));
                        if (same)
                        {
                            found = Str(a, "id");
                            break;
                        }
                    }
                }
                Store(key, found != null ? JsonSerializer.SerializeToElement(found) : JsonSerializer.SerializeToElement<string?>(null));
                _mbFailures = 0;
                return found;
            }
            catch (WorldUnavailableException e)
            {
                // Only this artist goes without (ListenBrainz isn't touched); MusicBrainz is left
                // alone after several artists in a row.
                if (++_mbFailures >= MbFailuresBeforeDown && !MbDown)
                {
                    _mbDownUntil = DateTime.UtcNow + MbDownFor;
                    _logger.LogWarning("Rakki: SAVED DATA: {Message} for {Count} artists in a row (last: {Artist}); artists without a MusicBrainz id in their tags use saved ids for the next {Minutes} minutes (ListenBrainz is still asked for the rest)",
                        e.Message, _mbFailures, artist, MbDownFor.TotalMinutes);
                }
                else if (_mbFailures < MbFailuresBeforeDown)
                {
                    _logger.LogInformation("Rakki: {Message} for the MusicBrainz id of {Artist}; it goes without tonight", e.Message, artist);
                }
                return Stale(key, $"the MusicBrainz id of {artist}") is { ValueKind: JsonValueKind.String } s ? s.GetString() : null;
            }
        }

        // ── Fetching ─────────────────────────────────────────────────────────────────

        /// <summary>Tags for up to 25 artists in one request; each artist's are kept on its own.</summary>
        private async Task<JsonElement> FetchTagsAsync(IReadOnlyList<string> ids, CancellationToken ct)
        {
            var answer = await FetchJsonAsync($"{Api}metadata/artist/?artist_mbids={string.Join(",", ids)}&inc=tag", null, false, ct).ConfigureAwait(false);
            var byId = new Dictionary<string, JsonElement>(StringComparer.OrdinalIgnoreCase);
            if (answer.ValueKind == JsonValueKind.Array)
            {
                foreach (var a in answer.EnumerateArray())
                {
                    var id = Str(a, "artist_mbid") is { Length: > 0 } x ? x : Str(a, "mbid");
                    if (id.Length == 0) continue;
                    var tags = a.TryGetProperty("tag", out var t) && t.TryGetProperty("artist", out var at) && at.ValueKind == JsonValueKind.Array
                        ? at.EnumerateArray().Select(e => new LastFmTag { Name = Str(e, "tag"), Count = (int)Long(e, "count") }).Where(e => e.Name.Length > 0).ToList()
                        : new List<LastFmTag>();
                    // Scaled like Last.fm's (the strongest tag 100), strongest first.
                    var max = tags.Count > 0 ? Math.Max(1, tags.Max(e => e.Count)) : 1;
                    var scaled = tags.Select(e => new LastFmTag { Name = e.Name, Count = (int)Math.Round(100.0 * e.Count / max) })
                        .OrderByDescending(e => e.Count).Take(15).ToList();
                    byId[id] = JsonSerializer.SerializeToElement(scaled);
                }
            }
            JsonElement first = JsonSerializer.SerializeToElement(new List<LastFmTag>());
            foreach (var id in ids)
            {
                var v = byId.TryGetValue(id, out var found) ? found : JsonSerializer.SerializeToElement(new List<LastFmTag>());
                Store("tags|" + id, v);
                if (id == ids[0]) first = v;
            }
            return first;
        }

        /// <summary>Listeners for up to 100 artists in one request; each artist's kept on its own.</summary>
        private async Task<JsonElement> FetchListenersAsync(IReadOnlyList<string> ids, CancellationToken ct)
        {
            var body = JsonSerializer.Serialize(new Dictionary<string, object> { ["artist_mbids"] = ids });
            var answer = await FetchJsonAsync($"{Api}popularity/artist", body, false, ct).ConfigureAwait(false);
            var byId = new Dictionary<string, long>(StringComparer.OrdinalIgnoreCase);
            if (answer.ValueKind == JsonValueKind.Array)
            {
                foreach (var a in answer.EnumerateArray()) byId[Str(a, "artist_mbid")] = Long(a, "total_user_count");
            }
            JsonElement first = JsonSerializer.SerializeToElement(0L);
            foreach (var id in ids)
            {
                var v = JsonSerializer.SerializeToElement(byId.GetValueOrDefault(id));
                Store("listeners|" + id, v);
                if (id == ids[0]) first = v;
            }
            return first;
        }

        /// <summary>
        /// One request, tried WorldRetries times (waiting longer each time, or as long as a busy
        /// server says). Throws WorldUnavailableException when every try failed.
        /// </summary>
        private async Task<JsonElement> FetchJsonAsync(string url, string? postBody, bool musicBrainz, CancellationToken ct)
        {
            var gate = musicBrainz ? _mbOne : _one;
            var tries = Tries;
            Exception? lastError = null;
            await gate.WaitAsync(ct).ConfigureAwait(false);
            try
            {
                for (var attempt = 1; attempt <= tries; attempt++)
                {
                    var since = musicBrainz ? _mbLast : _last;
                    var wait = since + (musicBrainz ? MbGap : Gap) - DateTime.UtcNow;
                    if (wait > TimeSpan.Zero) await Task.Delay(wait, ct).ConfigureAwait(false);
                    if (musicBrainz) _mbLast = DateTime.UtcNow;
                    else _last = DateTime.UtcNow;
                    Requests++;

                    TimeSpan? retryAfter = null;
                    try
                    {
                        using var client = _http.CreateClient();
                        client.Timeout = TimeSpan.FromSeconds(20);
                        using var request = new HttpRequestMessage(postBody == null ? HttpMethod.Get : HttpMethod.Post, url);
                        request.Headers.TryAddWithoutValidation("User-Agent", UserAgent);
                        request.Headers.TryAddWithoutValidation("Accept", "application/json");
                        if (postBody != null) request.Content = new StringContent(postBody, Encoding.UTF8, "application/json");
                        using var response = await client.SendAsync(request, ct).ConfigureAwait(false);
                        var status = response.StatusCode;
                        Lookups.Lookups.Status(musicBrainz ? "MusicBrainz" : "ListenBrainz", Lookups.Lookups.EndpointOf(url), status is HttpStatusCode.BadRequest ? HttpStatusCode.OK : status);
                        if (status is HttpStatusCode.NoContent or HttpStatusCode.NotFound) return JsonDocument.Parse("null").RootElement.Clone();
                        // A bad id: nothing to know (not an outage).
                        if (status == HttpStatusCode.BadRequest) return JsonDocument.Parse("null").RootElement.Clone();
                        if (!response.IsSuccessStatusCode)
                        {
                            if (response.Headers.RetryAfter?.Delta is TimeSpan d) retryAfter = d;
                            else if (response.Headers.TryGetValues("X-RateLimit-Reset-In", out var v) && int.TryParse(v.FirstOrDefault(), out var s)) retryAfter = TimeSpan.FromSeconds(s);
                            throw new HttpRequestException($"answered {(int)status}", null, status);
                        }
                        var text = await response.Content.ReadAsStringAsync(ct).ConfigureAwait(false);
                        using var doc = JsonDocument.Parse(text.Length > 0 ? text : "null");
                        return doc.RootElement.Clone();
                    }
                    catch (Exception e) when (!ct.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or JsonException)
                    {
                        lastError = e;
                        // Error statuses were counted when they came; timeouts and lost connections here.
                        if (e is TaskCanceledException or HttpRequestException { StatusCode: null }) Lookups.Lookups.Failed(musicBrainz ? "MusicBrainz" : "ListenBrainz", Lookups.Lookups.EndpointOf(url));
                        _logger.LogDebug("Rakki: {Service} try {Attempt} of {Tries} failed ({Message}): {Url}",
                            musicBrainz ? "MusicBrainz" : "ListenBrainz", attempt, tries, e.Message, url);
                        if (attempt < tries)
                        {
                            // MusicBrainz sheds search load with 503 and no Retry-After: give it longer.
                            var pause = retryAfter + TimeSpan.FromSeconds(1) ?? TimeSpan.FromSeconds((musicBrainz ? 5 : 3) * attempt);
                            await Task.Delay(pause > TimeSpan.FromSeconds(15) ? TimeSpan.FromSeconds(15) : pause, ct).ConfigureAwait(false);
                        }
                    }
                }
            }
            finally
            {
                gate.Release();
            }
            throw new WorldUnavailableException($"{(musicBrainz ? "MusicBrainz" : "ListenBrainz")} didn't answer after {tries} tries ({lastError?.Message})");
        }

        // ── The cache, and falling back to it ────────────────────────────────────────

        private async Task<JsonElement> GetAsync(string key, TimeSpan keep, Func<Task<JsonElement>> fetch, string what, CancellationToken ct)
        {
            if (TryKept(key, keep, out var kept)) return kept;
            if (Down) return Stale(key, what);
            try
            {
                var answer = await fetch().ConfigureAwait(false);
                ct.ThrowIfCancellationRequested();
                Store(key, answer);
                return answer;
            }
            catch (WorldUnavailableException e)
            {
                MarkDown(e, what);
                return Stale(key, what);
            }
        }

        private void MarkDown(Exception e, string what)
        {
            if (!Down)
            {
                _logger.LogWarning("Rakki: SAVED DATA: {Message} for {What}; Daily Mixes use saved ListenBrainz answers for the next {Minutes} minutes",
                    e.Message, what, DownFor.TotalMinutes);
            }
            _downUntil = DateTime.UtcNow + DownFor;
        }

        /// <summary>The saved answer however old (flagged in the log), else nothing.</summary>
        private JsonElement Stale(string key, string what)
        {
            var (lookupService, lookupWhat) = LookupOf(key);
            Lookups.Lookups.Saved(lookupService, lookupWhat);
            lock (_lock)
            {
                Load();
                if (_cache!.TryGetValue(key, out var k))
                {
                    SavedAnswers++;
                    _logger.LogDebug("Rakki: SAVED DATA: {What} from {Date:yyyy-MM-dd} (ListenBrainz didn't answer)", what, k.At);
                    return k.Value;
                }
            }
            SavedAnswers++;
            MissingAnswers++;
            _logger.LogDebug("Rakki: SAVED DATA: nothing saved for {What}; going without", what);
            return JsonDocument.Parse("null").RootElement.Clone();
        }

        private bool Fresh(string key, TimeSpan keep) => TryKept(key, keep, out _, false);

        /// <summary>For the lookup counts: "MusicBrainz artist id" or "ListenBrainz tags" etc. from a cache key.</summary>
        private static (string Service, string What) LookupOf(string key)
        {
            var kind = key.Split('|')[0];
            return kind == "mbid" ? ("MusicBrainz", "artist id (cached)") : ("ListenBrainz", kind + " (cached)");
        }

        private bool TryKept(string key, TimeSpan keep, out JsonElement value, bool count = true)
        {
            lock (_lock)
            {
                Load();
                if (_cache!.TryGetValue(key, out var k) && DateTime.UtcNow - k.At < keep)
                {
                    value = k.Value;
                    if (count)
                    {
                        var (service, what) = LookupOf(key);
                        Lookups.Lookups.Cached(service, what);
                    }
                    return true;
                }
            }
            value = default;
            return false;
        }

        private void Store(string key, JsonElement value)
        {
            lock (_lock)
            {
                Load();
                _cache![key] = new Kept { At = DateTime.UtcNow, Value = value };
                _unsaved++;
            }
            if (_unsaved >= 100) Save();
        }

        /// <summary>Writes new answers to disk (also every 100 answers). Drops answers past their time.</summary>
        public void Save()
        {
            lock (_lock)
            {
                if (_cache == null || _unsaved == 0) return;
                var now = DateTime.UtcNow;
                var keep = _cache.Where(kv => now - kv.Value.At < (kv.Key.StartsWith("mbid|", StringComparison.Ordinal) ? KeepId : Keep))
                    .ToDictionary(kv => kv.Key, kv => kv.Value);
                var tmp = CachePath + ".tmp";
                File.WriteAllText(tmp, JsonSerializer.Serialize(keep));
                File.Move(tmp, CachePath, true);
                _unsaved = 0;
            }
        }

        private void Load()
        {
            if (_cache != null) return;
            try
            {
                _cache = File.Exists(CachePath)
                    ? JsonSerializer.Deserialize<Dictionary<string, Kept>>(File.ReadAllText(CachePath)) ?? new()
                    : new();
            }
            catch (Exception e)
            {
                _logger.LogWarning(e, "Rakki: ListenBrainz cache unreadable, starting a new one");
                _cache = new();
            }
        }

        // ── Reading answers ──────────────────────────────────────────────────────────

        private static List<LastFmTag> ReadTags(JsonElement json) =>
            json.ValueKind == JsonValueKind.Array ? json.Deserialize<List<LastFmTag>>() ?? new() : new();

        /// <summary>The labs answer's rows ({ artist_mbid, name, score }) wherever they sit.</summary>
        private static void Rows(JsonElement v, List<(string Name, double Score)> into, string self, int depth)
        {
            if (depth > 4) return;
            if (v.ValueKind == JsonValueKind.Array)
            {
                foreach (var x in v.EnumerateArray()) Rows(x, into, self, depth + 1);
                return;
            }
            if (v.ValueKind != JsonValueKind.Object) return;
            if (v.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String && v.TryGetProperty("score", out _))
            {
                if (!string.Equals(Str(v, "artist_mbid"), self, StringComparison.OrdinalIgnoreCase)) into.Add((n.GetString()!, Long(v, "score")));
                return;
            }
            foreach (var p in v.EnumerateObject()) Rows(p.Value, into, self, depth + 1);
        }

        private static string Str(JsonElement e, string name) =>
            e.ValueKind == JsonValueKind.Object && e.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? string.Empty : string.Empty;

        private static long Long(JsonElement e, string name)
        {
            if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(name, out var v)) return 0;
            if (v.ValueKind == JsonValueKind.Number) return v.TryGetInt64(out var l) ? l : (long)v.GetDouble();
            return v.ValueKind == JsonValueKind.String && long.TryParse(v.GetString(), out var p) ? p : 0;
        }
    }

    /// <summary>Every try of a request failed (the caller falls back to saved data).</summary>
    public sealed class WorldUnavailableException : Exception
    {
        public WorldUnavailableException(string message) : base(message) { }
    }
}
