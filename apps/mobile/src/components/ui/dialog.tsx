import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';

import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';

import { afterClose } from './action-sheet';

type DialogButton = { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void };

type DialogState = { title: string; message?: string; buttons: DialogButton[]; visible: boolean };

const useDialog = create<DialogState>(() => ({ title: '', buttons: [], visible: false }));

/**
 * Same arguments as Alert.alert, but in the app's own style. In a browser
 * Alert.alert does nothing at all, which made "Sign out" and "Delete" dead there.
 */
export function showDialog(title: string, message?: string, buttons: DialogButton[] = [{ text: 'OK' }]) {
  useDialog.setState({ title, message, buttons, visible: true });
}

const close = () => useDialog.setState({ visible: false });

/** Mounted once, in the root layout. */
export function DialogHost() {
  const { title, message, buttons, visible } = useDialog();

  function press(button: DialogButton) {
    close();
    afterClose(button.onPress);
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <View style={styles.card} accessibilityViewIsModal>
          <Text style={styles.title} accessibilityRole="header">
            {title}
          </Text>
          {message ? (
            <ScrollView style={styles.body} bounces={false}>
              <Text style={styles.message}>{message}</Text>
            </ScrollView>
          ) : null}
          <View style={styles.buttons}>
            {buttons.map((b) => (
              <Pressable
                key={b.text}
                accessibilityRole="button"
                style={({ pressed }) => [styles.button, !b.style && styles.primary, b.style === 'destructive' && styles.destructive, pressed && styles.pressed]}
                onPress={() => press(b)}>
                <Text style={[styles.label, !b.style && styles.primaryLabel, b.style === 'destructive' && styles.destructiveLabel]}>{b.text}</Text>
              </Pressable>
            ))}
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
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  card: {
    width: '100%',
    maxWidth: 360,
    maxHeight: '80%',
    padding: 20,
    borderRadius: 24,
    backgroundColor: Colors.panel,
  },
  title: { fontFamily: Fonts.bold, fontSize: 18, letterSpacing: -0.2, color: Colors.text },
  body: { flexGrow: 0, marginTop: 8 },
  message: { fontFamily: Fonts.medium, fontSize: 14.5, lineHeight: 21, color: Colors.textMuted },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 20 },
  button: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
    borderRadius: Radii.lg,
    backgroundColor: Colors.chipBg,
  },
  primary: { backgroundColor: Colors.lime },
  destructive: { backgroundColor: 'rgba(255,107,82,0.16)' },
  pressed: { opacity: 0.8 },
  label: { fontFamily: Fonts.semiBold, fontSize: 15, textAlign: 'center', color: Colors.text },
  primaryLabel: { color: Colors.limeText },
  destructiveLabel: { color: Colors.danger },
});
