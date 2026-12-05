// Every outside lookup the plugin makes (0.6.2), counted so the log shows how much Rakki asks
// other services: per service and endpoint, real requests (answered / failed, retries included),
// answers taken from the plugin's own caches, and saved answers used because a service was down.
//
// The log gets a summary (category Jellyfin.Plugin.Rakki.Lookups.LookupLog, lines start with
// "Rakki: LOOKUPS"):
// - every hour that had any lookups,
// - after each Daily Mix run (just that run's lookups).
// The same summaries are kept by the plugin in lookups.log (its data folder, newest last, about
// the last 2 MB), shown on the plugin's page under Outside lookups (GET /Rakki/Lookups/Log).
// Counts start over when Jellyfin restarts. GET /Rakki/Lookups returns the totals since then.

using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;

namespace Jellyfin.Plugin.Rakki.Lookups
{
    /// <summary>One service and endpoint's counts.</summary>
    public sealed class LookupCount
    {
        public string Service { get; set; } = string.Empty;
        public string Endpoint { get; set; } = string.Empty;
        /// <summary>Requests sent (each retry counts).</summary>
        public long Requests { get; set; }
        /// <summary>Requests that got an answer (including "nothing found").</summary>
        public long Answered { get; set; }
        /// <summary>Requests that failed (error status, timeout, no connection).</summary>
        public long Failed { get; set; }
        /// <summary>Answers taken from the plugin's own cache, no request sent.</summary>
        public long Cached { get; set; }
        /// <summary>Saved (old) answers used because the service was down or refused.</summary>
        public long Saved { get; set; }

        public LookupCount Copy() => (LookupCount)MemberwiseClone();
    }

    public static class Lookups
    {
        private static readonly ConcurrentDictionary<string, LookupCount> Counts = new();
        private static readonly Regex IdLike = new(
            @"^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{20,}|[0-9A-Za-z]{22}|\d+)$",
            RegexOptions.Compiled | RegexOptions.IgnoreCase);

        private static readonly object LogLock = new();
        private const long MaxLogBytes = 2 * 1024 * 1024;

        /// <summary>The plugin's own lookup log (lookups.log in its data folder).</summary>
        public static string? LogPath =>
            Plugin.Instance?.DataFolderPath is string dir ? Path.Combine(dir, "lookups.log") : null;

        /// <summary>Adds a summary to the plugin's lookup log; past 2 MB the oldest half goes.</summary>
        public static void Keep(string title, string summary)
        {
            var path = LogPath;
            if (path == null) return;
            lock (LogLock)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path)!);
                File.AppendAllText(path, $"{DateTime.Now:yyyy-MM-dd HH:mm} {title}: {summary}\n\n");
                var info = new FileInfo(path);
                if (info.Length > MaxLogBytes)
                {
                    var text = File.ReadAllText(path);
                    var cut = text.IndexOf("\n\n", text.Length / 2, StringComparison.Ordinal);
                    File.WriteAllText(path, cut < 0 ? string.Empty : text[(cut + 2)..]);
                }
            }
        }

        /// <summary>The plugin's lookup log, or empty.</summary>
        public static string ReadLog()
        {
            var path = LogPath;
            lock (LogLock) return path != null && File.Exists(path) ? File.ReadAllText(path) : string.Empty;
        }

        /// <summary>When counting started (Jellyfin's start).</summary>
        public static DateTime Since { get; } = DateTime.UtcNow;

        private static LookupCount Of(string service, string endpoint) =>
            Counts.GetOrAdd(service + "\u0000" + endpoint, _ => new LookupCount { Service = service, Endpoint = endpoint });

        /// <summary>A request was sent and answered (any status the caller treats as an answer).</summary>
        public static void Answered(string service, string endpoint)
        {
            var c = Of(service, endpoint);
            lock (c)
            {
                c.Requests++;
                c.Answered++;
            }
        }

        /// <summary>A request was sent and failed.</summary>
        public static void Failed(string service, string endpoint)
        {
            var c = Of(service, endpoint);
            lock (c)
            {
                c.Requests++;
                c.Failed++;
            }
        }

        /// <summary>A request, counted by its HTTP status (2xx, 204, 404 = answered).</summary>
        public static void Status(string service, string endpoint, HttpStatusCode status)
        {
            if ((int)status < 400 || status == HttpStatusCode.NotFound) Answered(service, endpoint);
            else Failed(service, endpoint);
        }

        /// <summary>Answered from the plugin's cache: no request.</summary>
        public static void Cached(string service, string endpoint)
        {
            var c = Of(service, endpoint);
            lock (c) c.Cached++;
        }

        /// <summary>A saved answer used because the service didn't answer.</summary>
        public static void Saved(string service, string endpoint)
        {
            var c = Of(service, endpoint);
            lock (c) c.Saved++;
        }

        /// <summary>"host/path" with ids (MBIDs, Spotify ids, numbers) as {id} and no query.</summary>
        public static string EndpointOf(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return url;
            var parts = u.AbsolutePath.Split('/', StringSplitOptions.RemoveEmptyEntries)
                .Select(p => IdLike.IsMatch(p) ? "{id}" : p);
            return u.Host + "/" + string.Join("/", parts);
        }

        /// <summary>A copy of every count.</summary>
        public static List<LookupCount> Snapshot() =>
            Counts.Values.Select(c =>
            {
                lock (c) return c.Copy();
            }).OrderBy(c => c.Service).ThenBy(c => c.Endpoint).ToList();

        /// <summary>What changed since an earlier snapshot.</summary>
        public static List<LookupCount> Diff(List<LookupCount> before)
        {
            var old = before.ToDictionary(c => c.Service + "\u0000" + c.Endpoint);
            var list = new List<LookupCount>();
            foreach (var c in Snapshot())
            {
                if (old.TryGetValue(c.Service + "\u0000" + c.Endpoint, out var o))
                {
                    c.Requests -= o.Requests;
                    c.Answered -= o.Answered;
                    c.Failed -= o.Failed;
                    c.Cached -= o.Cached;
                    c.Saved -= o.Saved;
                }
                if (c.Requests + c.Cached + c.Saved > 0) list.Add(c);
            }
            return list;
        }

        /// <summary>The log lines for some counts: a total per service, then each endpoint.</summary>
        public static string Describe(List<LookupCount> counts)
        {
            if (counts.Count == 0) return "no outside lookups";
            var sb = new StringBuilder();
            sb.Append($"{counts.Sum(c => c.Requests)} requests sent ({counts.Sum(c => c.Failed)} failed), {counts.Sum(c => c.Cached)} answered from cache, {counts.Sum(c => c.Saved)} saved answers used");
            foreach (var service in counts.GroupBy(c => c.Service))
            {
                sb.Append('\n').Append($"  {service.Key}: {service.Sum(c => c.Requests)} requests ({service.Sum(c => c.Answered)} answered, {service.Sum(c => c.Failed)} failed), {service.Sum(c => c.Cached)} cached, {service.Sum(c => c.Saved)} saved");
                foreach (var c in service.OrderByDescending(c => c.Requests + c.Cached))
                {
                    sb.Append('\n').Append($"    {c.Endpoint}: {c.Requests} requests ({c.Answered} answered, {c.Failed} failed), {c.Cached} cached, {c.Saved} saved");
                }
            }
            return sb.ToString();
        }
    }
}
