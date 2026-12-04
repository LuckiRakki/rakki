// Wires the plugin's services into Jellyfin. Controllers and scheduled tasks are found by
// Jellyfin itself; their dependencies are registered here.

using Jellyfin.Plugin.Rakki.DailyMix;
using Jellyfin.Plugin.Rakki.Edits;
using Jellyfin.Plugin.Rakki.History;
using Jellyfin.Plugin.Rakki.LastFm;
using Jellyfin.Plugin.Rakki.Skips;
using Jellyfin.Plugin.Rakki.SpicyLyrics;
using Jellyfin.Plugin.Rakki.SpicyLyrics.LyricsSearch;
using Jellyfin.Plugin.Rakki.SpicyLyrics.Scraping;
using Jellyfin.Plugin.Rakki.SpicyLyrics.SpicyApi;
using MediaBrowser.Controller;
using MediaBrowser.Controller.Plugins;
using Microsoft.Extensions.DependencyInjection;

namespace Jellyfin.Plugin.Rakki
{
    public class PluginServiceRegistrator : IPluginServiceRegistrator
    {
        public void RegisterServices(IServiceCollection serviceCollection, IServerApplicationHost applicationHost)
        {
            serviceCollection.AddHttpClient();
            serviceCollection.AddSingleton<LastFmClient>();
            serviceCollection.AddSingleton<ListenBrainz.ListenBrainzClient>();
            serviceCollection.AddSingleton<DailyMix.WorldData>();
            serviceCollection.AddSingleton<MixService>();
            serviceCollection.AddSingleton<MixPublisher>();
            serviceCollection.AddSingleton<SkipTracker>();
            // Every play, for History and Stats (2.0).
            serviceCollection.AddSingleton<HistoryTracker>();
            serviceCollection.AddHostedService<StartupService>();
            // Hourly summary of outside lookups (Lookups/Lookups.cs).
            serviceCollection.AddHostedService<Lookups.LookupLog>();

            // Lyrics (merged from the Spicy Lyrics TTML plugin): .ttml sidecars, the Spicy
            // Lyrics API fallback, the KPoe scraper and lyrics search.
            serviceCollection.AddSingleton<TTMLLyricProvider>();
            serviceCollection.AddSingleton<KPoeClient>();
            serviceCollection.AddSingleton<SpotifyResolver>();
            serviceCollection.AddSingleton<SpicyLyricsClient>();
            serviceCollection.AddSingleton<SpicyLyricsService>();
            serviceCollection.AddSingleton<LyricsIndex>();

            // Audio edits and lyrics made in Rakki, kept apart from the music files.
            serviceCollection.AddSingleton<SongEdits>();
            // Which lyrics each song shows when it has several kinds (0.4).
            serviceCollection.AddSingleton<LyricsSources>();
        }
    }
}
