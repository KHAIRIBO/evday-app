import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts, Radii } from '@/constants/theme';

type QuickActionProps = {
  icon: ReactNode;
  label: string;
  onPress?: () => void;
};

export function QuickAction({ icon, label, onPress }: QuickActionProps) {
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.item, pressed && styles.pressed]} onPress={onPress}>
      <View style={styles.icon}>{icon}</View>
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  item: {
    flexBasis: '31%',
    flexGrow: 1,
    alignItems: 'center',
    gap: 7,
    paddingVertical: 16,
    paddingHorizontal: 4,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorderSoft,
    borderRadius: Radii.xl,
  },
  // Icons differ by a pixel or two; a fixed box keeps the labels on one line.
  icon: {
    height: 22,
    justifyContent: 'center',
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 12,
    color: 'rgba(255,255,255,0.72)',
  },
});
