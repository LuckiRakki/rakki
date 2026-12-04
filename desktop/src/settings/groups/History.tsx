// Settings → History and Stats.
import { go } from '~/nav';
import { Stats as StatsIcon } from '~/ui/icons';
import { useSettings } from '@/settings/store';
import { Card, Toggle } from '~/settings/rows';

export function HistoryGroup() {
  const countRadio = useSettings((s) => s.countRadio);
  return (
    <Card>
      <div className="setting">
        <div className="setting-text">
          <div className="setting-label">History and Stats</div>
          <div className="setting-detail">
            Every song you play on any Rakki (and any other Jellyfin app) is kept by the Rakki plugin on your server, so your phone and this computer show the same history, listening time and top artists.
          </div>
        </div>
        <button className="secondary small" onClick={() => go({ name: 'stats' })}>
          <StatsIcon size={16} /> Open
        </button>
      </div>
      <Toggle
        on={countRadio}
        onChange={(v) => useSettings.getState().set('countRadio', v)}
        label="Count Radio Plays"
        detail="Songs you hear on a SUB/WAVE station that are in your library count in History and Stats and get scrobbled, and radio time adds up in Stats' Radio Minutes."
      />
    </Card>
  );
}
