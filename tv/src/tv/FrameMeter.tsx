// Settings → About → Frame Rate: a small readout in the corner with how many frames a second
// the TV draws (UI, the thread that animates and draws) and how many the app's JavaScript keeps
// up with (JS, which records the Spicy lyrics and runs the app). Off by default; for telling
// how smooth a screen really is on a given TV ("lyrics: UI 60, JS 30").
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { create } from 'zustand';

import { readPref, writePref } from '@/lib/prefs';
import { TT, TV } from '~/tv/ui';

const KEY = 'rakki.tv.frameMeter';

export const useFrameMeter = create<{ on: boolean }>(() => ({ on: readPref(KEY) === '1' }));

export function setFrameMeter(on: boolean) {
  writePref(KEY, on ? '1' : '0');
  useFrameMeter.setState({ on });
}

/** Mounted once at the root; draws nothing while off. */
export function FrameMeter() {
  const on = useFrameMeter((s) => s.on);
  return on ? <Meter /> : null;
}

function Meter() {
  const uiFrames = useSharedValue(0);
  const [rates, setRates] = useState({ ui: 0, js: 0 });

  useFrameCallback(() => {
    'worklet';
    uiFrames.set(uiFrames.get() + 1);
  });

  useEffect(() => {
    let raf = 0;
    let js = 0;
    const count = () => {
      js++;
      raf = requestAnimationFrame(count);
    };
    raf = requestAnimationFrame(count);
    let lastUi = uiFrames.get();
    let lastAt = Date.now();
    const id = setInterval(() => {
      const now = Date.now();
      const ui = uiFrames.get();
      const s = (now - lastAt) / 1000;
      setRates({ ui: Math.round((ui - lastUi) / s), js: Math.round(js / s) });
      lastUi = ui;
      lastAt = now;
      js = 0;
    }, 1000);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(id);
    };
  }, [uiFrames]);

  return (
    <View style={styles.meter} pointerEvents="none">
      <TT variant="caption" color={tone(rates.ui)}>
        UI {rates.ui}
      </TT>
      <TT variant="caption" color={tone(rates.js)}>
        JS {rates.js}
      </TT>
    </View>
  );
}

function tone(fps: number) {
  return fps >= 50 ? '#7CE38B' : fps >= 28 ? '#FFD166' : '#FF5470';
}

const styles = StyleSheet.create({
  meter: {
    position: 'absolute',
    // Bottom right: clear of the tabs and the player's buttons.
    bottom: TV.edgeY - 14,
    right: TV.edgeX - 24,
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
    backgroundColor: 'rgba(0,0,0,0.72)',
    zIndex: 1000,
  },
});
