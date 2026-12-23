import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Fonts } from '@/constants/theme';

type SectionHeaderProps = {
  title: string;
  action?: string;
  onAction?: () => void;
};

export function SectionHeader({ title, action, onAction }: SectionHeaderProps) {
  return (
    <View style={styles.row}>
      <Text style={styles.eyebrow}>{title}</Text>
      {action ? (
        <Pressable onPress={onAction}>
          <Text style={styles.action}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const eyebrowStyle = StyleSheet.create({
  eyebrow: {
    fontFamily: Fonts.bold,
    fontSize: 16,
    letterSpacing: -0.2,
    color: Colors.text,
  },
});

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  eyebrow: eyebrowStyle.eyebrow,
  action: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: Colors.lime,
  },
});
