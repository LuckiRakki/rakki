// Short confirmations ("Added to queue"), bottom centre, from the shared overlays store.
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { useOverlays } from '@/ui/overlays';
import { TT, TV } from '~/tv/ui';

const SHOW_MS = 2600;

export function ToastHost() {
  const toast = useOverlays((s) => s.toast);
  // Each toast shows for a while, then goes (a new one replaces it at once).
  const [goneId, setGoneId] = useState<number | null>(null);
  const shown = toast && toast.id !== goneId ? toast : null;
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setGoneId(toast.id), SHOW_MS);
    return () => clearTimeout(id);
  }, [toast]);
  if (!shown) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Animated.View key={shown.id} entering={FadeIn.duration(180)} exiting={FadeOut.duration(220)} style={styles.toast}>
        <TT variant="bodyStrong" color="#0B0B0D">
          {shown.text}
        </TT>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, bottom: TV.edgeY + 8, alignItems: 'center', zIndex: 50 },
  toast: { backgroundColor: '#FFFFFF', borderRadius: 24, paddingHorizontal: 22, paddingVertical: 12 },
});
