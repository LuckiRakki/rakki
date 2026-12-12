// Devices: your other Rakki apps (phone, computer, another TV) and what they're playing. Bring
// their music to the TV ("Play Here"), or send the TV's there ("Play There"). Your phone and
// computer can do the same with the TV from their own Devices.
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { useAuth } from '@/auth/store';
import { artistLine } from '@/lib/items';
import { engine } from '@/player/engine';
import { openPlayerWhenReady } from '@/player/openPlayer';
import { usePlayer } from '@/player/store';
import { otherRakkiDevices, pullFrom, pushTo, type RakkiDevice } from '@/remote/devices';
import { Artwork } from '@/ui/Artwork';
import { Ionicons } from '@/ui/Icon';
import { showToast } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { PillButton } from '~/tv/Buttons';
import { FocusScope } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { TT, TV } from '~/tv/ui';

const REFRESH_MS = 5000;

/** A TV, a phone or tablet by its name, else a computer (as the phone's Devices shows them). */
function deviceIcon(d: { name: string }) {
  if (/\btv\b|television/i.test(d.name)) return 'tv-outline' as const;
  return /iphone|ipad|ios|android|phone/i.test(d.name) ? ('phone-portrait-outline' as const) : ('laptop-outline' as const);
}
let moving = false;

async function playHere(d: RakkiDevice) {
  const client = useAuth.getState().client;
  if (!client || moving) return;
  moving = true;
  try {
    const h = await pullFrom(client, d);
    if (!h.items.length) return showToast(`Nothing to take over from ${d.name}`);
    usePlayer.getState().playQueue(h.items, { startIndex: h.index, shuffle: false });
    if (h.positionSec > 1) setTimeout(() => usePlayer.getState().seek(h.positionSec), 700);
    await h.release();
    showToast(`Playing on this TV (from ${d.name})`);
    openPlayerWhenReady(() => router.replace('/player'));
  } catch {
    showToast(`Couldn’t take over from ${d.name}`);
  } finally {
    moving = false;
  }
}

async function playThere(d: RakkiDevice) {
  const client = useAuth.getState().client;
  const p = usePlayer.getState();
  if (!client || moving) return;
  if (!p.queue.length) return showToast('Play something here first, then send it');
  moving = true;
  showToast(`Sending to ${d.name}…`);
  try {
    const ok = await pushTo(client, d, p.queue.map((e) => e.item), p.index, engine.getProgress().position);
    if (!ok) return showToast(`${d.name} didn’t start. Open Rakki there and try again.`);
    if (usePlayer.getState().playing) usePlayer.getState().toggle();
    showToast(`Playing on ${d.name}`);
  } catch {
    showToast(`Couldn’t reach ${d.name}`);
  } finally {
    moving = false;
  }
}

export default function DevicesScreen() {
  const t = useTheme();
  const client = useAuth((s) => s.client);
  const hasQueue = usePlayer((s) => s.queue.length > 0);
  const [devices, setDevices] = useState<RakkiDevice[] | null>(null);

  useEffect(() => {
    if (!client) return;
    let alive = true;
    const load = () =>
      otherRakkiDevices(client)
        .then((list) => alive && setDevices(list))
        .catch(() => alive && setDevices((d) => d ?? []));
    void load();
    const id = setInterval(load, REFRESH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [client]);

  return (
    <FocusScope>
      <ScrollView contentContainerStyle={{ paddingTop: TV.edgeY + 18, paddingBottom: TV.edgeY + 40, paddingHorizontal: TV.edgeX + 16 }} style={{ backgroundColor: 'rgba(8,8,10,0.55)' }}>
        <TT variant="display">Devices</TT>
        <TT variant="body" color={t.colors.textSecondary} style={{ marginTop: 6, maxWidth: 640 }}>
          Your other Rakki apps signed in as you. Bring their music to this TV, or send this TV’s music there.
        </TT>
        <View style={{ marginTop: 24, gap: 12, maxWidth: 820 }}>
          {devices === null ? (
            <TT variant="body" color={t.colors.textMuted}>
              Looking for your devices…
            </TT>
          ) : devices.length === 0 ? (
            <TT variant="body" color={t.colors.textMuted}>
              No other Rakki is open right now. Open Rakki on your phone or computer and it shows up here.
            </TT>
          ) : (
            devices.map((d, i) => (
              <TVFocusGuideView
                key={d.sessionId}
                autoFocus
                style={{ flexDirection: 'row', alignItems: 'center', gap: 16, padding: 14, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.06)' }}>
                {d.item ? <Artwork item={d.item} size={56} rounded={8} /> : <Ionicons name={deviceIcon(d)} size={30} color={t.colors.textSecondary} style={{ width: 56, textAlign: 'center' }} />}
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name={deviceIcon(d)} size={16} color={t.colors.textSecondary} />
                    <TT variant="bodyStrong" numberOfLines={1}>
                      {d.name}
                    </TT>
                  </View>
                  <TT variant="caption" numberOfLines={1} color={t.colors.textMuted} style={{ marginTop: 3 }}>
                    {d.item ? `${d.paused ? 'Paused' : 'Playing'}: ${d.item.Name} · ${artistLine(d.item)}` : 'Nothing playing'}
                  </TT>
                </View>
                {d.item ? <PillButton primary preferred={i === 0} icon="tv-outline" label="Play Here" memo={`here:${d.sessionId}`} onPress={() => void playHere(d)} /> : null}
                {hasQueue && d.controllable ? <PillButton icon="send" label="Play There" memo={`there:${d.sessionId}`} preferred={i === 0 && !d.item} onPress={() => void playThere(d)} /> : null}
              </TVFocusGuideView>
            ))
          )}
        </View>
      </ScrollView>
    </FocusScope>
  );
}
