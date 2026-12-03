// Where the Daily Mixes' worldwide data comes from: ListenBrainz (the default, free) or Last.fm
// (the plugin's key; since December 2026 only with Last.fm Pro), set in the plugin's settings
// (WorldSource). The chosen one answers first; when its answer is empty (it doesn't know the
// artist, or it's down and nothing was saved), the other one fills in. Both fall back to their
// saved answers when they can't be reached, so a build never stops on them.

using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Jellyfin.Plugin.Rakki.LastFm;
using Jellyfin.Plugin.Rakki.ListenBrainz;

namespace Jellyfin.Plugin.Rakki.DailyMix
{
    public class WorldData
    {
        private readonly LastFmClient _lastFm;
        private readonly ListenBrainzClient _lb;

        public WorldData(LastFmClient lastFm, ListenBrainzClient lb)
        {
            _lastFm = lastFm;
            _lb = lb;
        }

        public LastFmClient LastFm => _lastFm;

        public ListenBrainzClient ListenBrainz => _lb;

        /// <summary>Last.fm answers first (chosen in the settings, and there's a key).</summary>
        public static bool LastFmFirst =>
            string.Equals(Plugin.Instance?.Configuration.WorldSource, "LastFm", StringComparison.OrdinalIgnoreCase) && LastFmClient.HasKey;

        public static string SourceName => LastFmFirst ? "Last.fm" : "ListenBrainz";

        public Task<List<LastFmTag>> ArtistTagsAsync(Artist a, CancellationToken ct) =>
            Either(() => _lb.ArtistTagsAsync(a.Name, a.Mbid, ct), () => _lastFm.ArtistTagsAsync(a.Name, ct), l => l.Count == 0);

        public Task<long> ArtistListenersAsync(Artist a, CancellationToken ct) =>
            Either(() => _lb.ArtistListenersAsync(a.Name, a.Mbid, ct), () => _lastFm.ArtistListenersAsync(a.Name, ct), l => l <= 0);

        public Task<List<LastFmSimilar>> SimilarArtistsAsync(Artist a, CancellationToken ct) =>
            Either(() => _lb.SimilarArtistsAsync(a.Name, a.Mbid, ct), () => _lastFm.SimilarArtistsAsync(a.Name, ct), l => l.Count == 0);

        public Task<List<LastFmTopTrack>> TopTracksAsync(Artist a, CancellationToken ct) =>
            Either(() => _lb.TopTracksAsync(a.Name, a.Mbid, ct), () => _lastFm.TopTracksAsync(a.Name, ct), l => l.Count == 0);

        /// <summary>ListenBrainz tags and listeners for many artists at once (a few requests), before the one-by-one asks.</summary>
        public Task PrefetchAsync(IReadOnlyList<(string Name, string? Mbid)> artists, IProgress<string>? stage, CancellationToken ct) =>
            LastFmFirst ? Task.CompletedTask : _lb.PrefetchArtistsAsync(artists, stage, ct);

        public void Save()
        {
            _lb.Save();
            _lastFm.Save();
        }

        private static async Task<T> Either<T>(Func<Task<T>> listenBrainz, Func<Task<T>> lastFm, Func<T, bool> empty)
        {
            var (first, second) = LastFmFirst ? (lastFm, listenBrainz) : (listenBrainz, lastFm);
            var answer = await first().ConfigureAwait(false);
            if (!empty(answer)) return answer;
            // (Last.fm without a key, or refusing it, still fills in from its saved answers.)
            var other = await second().ConfigureAwait(false);
            return empty(other) ? answer : other;
        }
    }
}
