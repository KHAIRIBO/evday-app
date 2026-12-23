import { useEffect, useState } from 'react';
import { AppState, BackHandler, Modal, StyleSheet, Text, View } from 'react-native';

import { loadControls } from '@/api/controls';
import { IconClock } from '@/components/icon';
import { LimeButton } from '@/components/ui/buttons';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { useControls } from '@/stores/controls';

const CHECK_EVERY_MS = 60_000;

/**
 * Mounted once, in the root layout. Keeps up with what the owner switches in
 * the dashboard, and covers the app while it is closed for maintenance. What
 * was open underneath stays as it was.
 */
export function MaintenanceHost() {
  const message = useControls((s) => s.maintenance);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    void loadControls();
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void loadControls();
    }, CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void loadControls();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, []);

  async function check() {
    setChecking(true);
    await loadControls();
    setChecking(false);
  }

  return (
    <Modal visible={message !== null} animationType="none" onRequestClose={() => BackHandler.exitApp()} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <View style={styles.badge}>
          <IconClock size={24} color={Colors.limeText} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          Closed for maintenance
        </Text>
        <Text style={styles.message}>{message}</Text>
        <LimeButton label={checking ? 'Checking…' : 'Try again'} onPress={check} disabled={checking} />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four - 6,
    backgroundColor: Colors.ink,
  },
  badge: {
    width: 46,
    height: 46,
    borderRadius: Radii.lg,
    backgroundColor: Colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontFamily: Fonts.extraBold, fontSize: 27, lineHeight: 32, letterSpacing: -0.5, color: Colors.text },
  message: { fontFamily: Fonts.medium, fontSize: 15, lineHeight: 22, color: Colors.textMuted, marginBottom: Spacing.two },
});
