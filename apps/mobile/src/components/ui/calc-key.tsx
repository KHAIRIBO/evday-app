import { Pressable, StyleSheet, Text, useWindowDimensions } from 'react-native';

import { Colors, Fonts, Radii } from '@/constants/theme';

type CalcKeyProps = {
  label: string;
  variant?: 'default' | 'op' | 'eq' | 'fn';
  onPress?: () => void;
};

export function CalcKey({ label, variant = 'default', onPress }: CalcKeyProps) {
  // Leaves room for the result on short phones.
  const height = useWindowDimensions().height < 720 ? 50 : 64;

  return (
    <Pressable
      accessibilityRole="button"
      style={({ pressed }) => [styles.key, { height }, variant === 'op' && styles.op, variant === 'eq' && styles.eq, pressed && styles.pressed]}
      onPress={onPress}>
      <Text style={[styles.label, variant === 'op' && styles.labelOp, variant === 'eq' && styles.labelEq, variant === 'fn' && styles.labelFn]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: {
    opacity: 0.6,
  },
  key: {
    flex: 1,
    borderRadius: Radii.xxl - 1,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  op: {
    backgroundColor: 'rgba(216,243,74,0.13)',
    borderColor: 'rgba(216,243,74,0.28)',
  },
  eq: {
    backgroundColor: Colors.lime,
    borderColor: Colors.lime,
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 23,
    color: Colors.text,
  },
  labelOp: {
    color: Colors.lime,
  },
  labelEq: {
    color: Colors.limeText,
  },
  labelFn: {
    fontSize: 19,
    color: Colors.textMuted,
  },
});
