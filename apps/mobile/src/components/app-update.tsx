import { useState } from 'react';
import { BackHandler, Linking, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { LogoTile } from '@/components/logo';
import { GhostButton, LimeButton } from '@/components/ui/buttons';
import { showDialog } from '@/components/ui/dialog';
import { Colors, Fonts, Spacing } from '@/constants/theme';
import { APP_BUILD } from '@/lib/app-version';
import { getServerUrl } from '@/lib/server';
import { useControls } from '@/stores/controls';

/** The version on the website when it is newer than this one. An APK is of no use on an iPhone. */
export function useAppUpdate() {
  const update = useControls((s) => s.update);
  return Platform.OS !== 'ios' && update && update.build > APP_BUILD ? update : null;
}

/** The browser downloads the APK; Android then installs it over this version. */
export function downloadUpdate(build: number) {
  // The build in the address keeps a browser from handing out the APK it downloaded last time.
  const url = `${getServerUrl()}/khairibo.apk?v=${build}`;
  Linking.openURL(url).catch(() => showDialog('Couldn’t open the download', url));
}

/** Mounted once, in the root layout. "Later" hides it until the app is opened again. */
export function UpdateHost() {
  const update = useAppUpdate();
  const closed = useControls((s) => s.maintenance !== null);
  const [skipped, setSkipped] = useState(0);

  if (!update) return null;
  const { version, build, required, notes } = update;
  const later = () => setSkipped(build);

  return (
    <Modal
      visible={!closed && (required || skipped < build)}
      transparent
      animationType="fade"
      onRequestClose={required ? () => BackHandler.exitApp() : later}
      statusBarTranslucent
      navigationBarTranslucent>
      <View style={styles.root}>
        <View style={styles.card} accessibilityViewIsModal>
          <LogoTile size={56} />
          <Text style={styles.title} accessibilityRole="header">
            {required ? 'Update to continue' : 'New version ready'}
          </Text>
          <Text style={styles.message}>
            {`khairibo ${version} is here. Download it, then open the file to install it. Your files and notes stay.`}
          </Text>
          {notes ? (
            <ScrollView style={styles.notes} bounces={false}>
              <Text style={styles.notesText}>{notes}</Text>
            </ScrollView>
          ) : null}
          <View style={styles.buttons}>
            <LimeButton label="Update now" onPress={() => downloadUpdate(build)} style={styles.centered} />
            {required ? null : <GhostButton label="Later" onPress={later} />}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.four,
    backgroundColor: 'rgba(0,0,0,0.72)',
  },
  card: { width: '100%', maxWidth: 360, maxHeight: '85%', padding: 22, borderRadius: 24, backgroundColor: Colors.panel },
  title: { marginTop: 18, fontFamily: Fonts.extraBold, fontSize: 23, lineHeight: 28, letterSpacing: -0.4, color: Colors.text },
  message: { marginTop: 8, fontFamily: Fonts.medium, fontSize: 14.5, lineHeight: 21, color: Colors.textMuted },
  notes: { flexGrow: 0, flexShrink: 1, marginTop: 14 },
  notesText: { fontFamily: Fonts.semiBold, fontSize: 14.5, lineHeight: 21, color: Colors.text },
  buttons: { marginTop: 22, gap: 10 },
  centered: { justifyContent: 'center' },
});
