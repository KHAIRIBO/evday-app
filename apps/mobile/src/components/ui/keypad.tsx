import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { Colors, Fonts, Radii } from '@/constants/theme';

import { IconDelete, IconFingerprint } from '../icon';

type KeypadProps = {
  onDigit: (digit: string) => void;
  onDelete: () => void;
  onBiometric?: () => void;
  showBiometric?: boolean;
};

const ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
];

/** Shorter keys on short phones, so the whole pad fits without scrolling. */
function useKeyHeight() {
  return useWindowDimensions().height < 720 ? 54 : 68;
}

function Key({ digit, onDigit }: { digit: string; onDigit: (d: string) => void }) {
  const height = useKeyHeight();
  return (
    <Pressable accessibilityRole="button" style={({ pressed }) => [styles.key, { height }, pressed && styles.pressed]} onPress={() => onDigit(digit)}>
      <Text style={styles.keyLabel}>{digit}</Text>
    </Pressable>
  );
}

export function Keypad({ onDigit, onDelete, onBiometric, showBiometric = true }: KeypadProps) {
  const height = useKeyHeight();
  const ghost = ({ pressed }: { pressed: boolean }) => [styles.ghostKey, { height }, pressed && styles.pressed];
  return (
    <View style={styles.grid}>
      {ROWS.map((row) => (
        <View key={row[0]} style={styles.row}>
          {row.map((d) => (
            <Key key={d} digit={d} onDigit={onDigit} />
          ))}
        </View>
      ))}
      <View style={styles.row}>
      {showBiometric ? (
        <Pressable style={ghost} onPress={onBiometric} accessibilityRole="button" accessibilityLabel="Unlock with fingerprint or face">
          <IconFingerprint size={26} color={Colors.lime} strokeWidth={1.7} />
        </Pressable>
      ) : (
        <View style={[styles.ghostKey, { height }]} />
      )}
      <Key digit="0" onDigit={onDigit} />
      <Pressable style={ghost} onPress={onDelete} accessibilityRole="button" accessibilityLabel="Delete">
        <IconDelete size={24} color="#fff" strokeWidth={1.8} />
      </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    gap: 12,
  },
  row: {
    flexDirection: 'row',
    gap: 12,
  },
  pressed: {
    opacity: 0.6,
  },
  key: {
    flex: 1,
    borderRadius: Radii.xxl,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keyLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 25,
    color: Colors.text,
  },
  ghostKey: {
    flex: 1,
    borderRadius: Radii.xxl,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
