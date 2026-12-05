// Writes the hourly lookup summary to Jellyfin's log and the plugin's lookups.log (see Lookups.cs),
// and serves the totals at GET /Rakki/Lookups and the plugin's log at GET /Rakki/Lookups/Log
// (admins only; the plugin's page shows both under Outside lookups).

using System;
using System.Collections.Generic;
using System.Net.Mime;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

namespace Jellyfin.Plugin.Rakki.Lookups
{
    public sealed class LookupLog : IHostedService, IDisposable
    {
        private readonly ILogger<LookupLog> _logger;
        private Timer? _timer;
        private List<LookupCount> _last = new();

        public LookupLog(ILogger<LookupLog> logger) => _logger = logger;

        public Task StartAsync(CancellationToken cancellationToken)
        {
            _last = Lookups.Snapshot();
            _timer = new Timer(_ => Hourly(), null, TimeSpan.FromHours(1), TimeSpan.FromHours(1));
            return Task.CompletedTask;
        }

        private void Hourly()
        {
            try
            {
                var now = Lookups.Snapshot();
                var hour = Lookups.Diff(_last);
                _last = now;
                if (hour.Count == 0) return;
                var summary = Lookups.Describe(hour);
                _logger.LogInformation("Rakki: LOOKUPS in the last hour: {Summary}", summary);
                Lookups.Keep("Last hour", summary);
            }
            catch (Exception e)
            {
                _logger.LogDebug(e, "Rakki: couldn't write the lookup summary");
            }
        }

        public Task StopAsync(CancellationToken cancellationToken)
        {
            _timer?.Change(Timeout.Infinite, Timeout.Infinite);
            return Task.CompletedTask;
        }

        public void Dispose() => _timer?.Dispose();
    }

    public sealed class LookupTotals
    {
        public DateTime Since { get; set; }
        public List<LookupCount> Counts { get; set; } = new();
    }

    [ApiController]
    [Route("Rakki")]
    [Authorize(Policy = "RequiresElevation")]
    [Produces(MediaTypeNames.Application.Json)]
    public class LookupsController : ControllerBase
    {
        /// <summary>Every outside lookup since Jellyfin started, per service and endpoint.</summary>
        [HttpGet("Lookups")]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public ActionResult<LookupTotals> Totals() =>
            new LookupTotals { Since = DateTime.SpecifyKind(Lookups.Since, DateTimeKind.Utc), Counts = Lookups.Snapshot() };

        /// <summary>The plugin's own lookup log (hourly and Daily Mix summaries), oldest first.</summary>
        [HttpGet("Lookups/Log")]
        [Produces(MediaTypeNames.Text.Plain)]
        [ProducesResponseType(StatusCodes.Status200OK)]
        public ActionResult<string> Log() => Content(Lookups.ReadLog(), MediaTypeNames.Text.Plain);
    }
}
