import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

import { Colors, Fonts, Radii } from '@/constants/theme';

export type SheetAction = { label: string; onPress: () => void; destructive?: boolean };

type SheetState = { title: string; actions: SheetAction[]; visible: boolean };

const useSheet = create<SheetState>(() => ({ title: '', actions: [], visible: false }));

/**
 * Used instead of Alert.alert for menus: Android alerts show at most three
 * buttons and silently drop the rest, which was hiding "Cancel".
 */
export function showActionSheet(title: string, actions: SheetAction[]) {
  useSheet.setState({ title, actions, visible: true });
}

const close = () => useSheet.setState({ visible: false });

/**
 * Runs something once a closing Modal is out of the way: iOS can't open a
 * picker or another Modal over it, and a browser hands focus back to the page
 * only when it is gone.
 */
export function afterClose(run?: () => void) {
  if (run) setTimeout(run, Platform.select({ android: 250, web: 360, default: 500 }));
}

/** Mounted once, in the root layout. */
export function ActionSheetHost() {
  const { title, actions, visible } = useSheet();
  const insets = useSafeAreaInsets();

  function run(action: SheetAction) {
    close();
    afterClose(action.onPress);
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
      <View style={styles.root}>
        <Pressable style={styles.scrim} onPress={close} accessibilityLabel="Close menu" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + 12 }]}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <ScrollView style={styles.actions} bounces={false}>
            {actions.map((a, i) => (
              <Pressable
                key={`${a.label}-${i}`}
                accessibilityRole="button"
                style={({ pressed }) => [styles.action, pressed && styles.pressed]}
                onPress={() => run(a)}>
                <Text style={[styles.label, a.destructive && styles.destructive]} numberOfLines={1}>
                  {a.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable accessibilityRole="button" style={({ pressed }) => [styles.cancel, pressed && styles.pressed]} onPress={close}>
            <Text style={styles.label}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  scrim: { ...StyleSheet.absoluteFill },
  sheet: {
    backgroundColor: Colors.panel,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 12,
    paddingTop: 20,
    maxHeight: '80%',
  },
  title: { fontFamily: Fonts.bold, fontSize: 17, color: Colors.text, paddingHorizontal: 12, paddingBottom: 10 },
  actions: { flexGrow: 0 },
  action: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 12, borderRadius: Radii.md },
  pressed: { backgroundColor: 'rgba(255,255,255,0.08)' },
  label: { fontFamily: Fonts.medium, fontSize: 16, color: Colors.text },
  destructive: { color: Colors.danger },
  cancel: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radii.xl,
    backgroundColor: Colors.chipBg,
    marginTop: 8,
  },
});
