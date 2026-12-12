// The panel that says Rakki closed by itself last time, with the crash code and what was going on
// (tv/crash.ts). It opens a moment after launch, once the first page has focus; Back or OK closes
// it and focus goes back to the page.
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/ui/theme';
import { CRASH_CODES, dismissCrashReport, useCrashReport, type CrashReport } from '~/tv/crash';
import { PanelRow, PanelTitle, SidePanel, useBackCloses, useGiveBack } from '~/tv/Panel';
import { TT } from '~/tv/ui';

/** Let the first page take focus first, so the panel gives it back there. */
const OPEN_AFTER_MS = 1800;

export function CrashReportHost() {
  const report = useCrashReport((s) => s.report);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!report) return;
    const id = setTimeout(() => setReady(true), OPEN_AFTER_MS);
    return () => clearTimeout(id);
  }, [report]);
  return report && ready ? <Report report={report} /> : null;
}

function when(at: number): string {
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return today ? `today at ${time}` : `${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} at ${time}`;
}

function Report({ report }: { report: CrashReport }) {
  const t = useTheme();
  const giveBack = useGiveBack();
  const close = useMemo(
    () => () => {
      dismissCrashReport();
      setTimeout(giveBack, 30);
    },
    [giveBack],
  );
  useBackCloses(close);
  const rows: [string, string][] = [
    ['Where', report.screen],
    ['What was on', report.doing],
    ['Version', `${report.version}${report.update ? ` (update ${report.update})` : ''}, open ${report.openMin} min`],
  ];
  return (
    <SidePanel head={<PanelTitle title="Rakki closed last time" sub={`Crash code ${report.code}, ${when(report.at)}`} />}>
      <View style={{ paddingHorizontal: 4, paddingBottom: 6, gap: 10 }}>
        <TT variant="body">{CRASH_CODES[report.code]}</TT>
        {report.message ? (
          <View style={{ padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.08)' }}>
            <TT variant="caption" color={t.colors.text} numberOfLines={4}>
              {report.message}
            </TT>
          </View>
        ) : null}
        {rows.map(([label, value]) => (
          <View key={label}>
            <TT variant="label">{label}</TT>
            <TT variant="bodyStrong" numberOfLines={2} style={{ marginTop: 2 }}>
              {value}
            </TT>
          </View>
        ))}
        <TT variant="caption">Also sent to your server&apos;s log.</TT>
      </View>
      <PanelRow icon="checkmark" label="OK" preferred onPress={close} />
    </SidePanel>
  );
}
