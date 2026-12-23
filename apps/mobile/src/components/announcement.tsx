import { Linking, Pressable, StyleSheet, Text } from 'react-native';

import { IconBell, IconChevronRight } from '@/components/icon';
import { showDialog } from '@/components/ui/dialog';
import { Colors, Fonts, Radii } from '@/constants/theme';
import { useControls } from '@/stores/controls';

/** The owner's message to everyone, written in the dashboard. */
export function Announcement() {
  const announcement = useControls((s) => s.announcement);
  if (!announcement) return null;
  const { text, url } = announcement;

  function open() {
    if (url) Linking.openURL(url).catch(() => showDialog('Couldn’t open the link', url));
  }

  return (
    <Pressable
      disabled={!url}
      onPress={open}
      accessibilityRole={url ? 'link' : 'text'}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <IconBell size={18} color={Colors.lime} />
      <Text style={styles.text}>{text}</Text>
      {url ? <IconChevronRight size={16} color={Colors.textMuted} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 15,
    paddingVertical: 13,
    borderRadius: Radii.xxl,
    borderWidth: 1,
    borderColor: Colors.limeSoftBorder,
    backgroundColor: Colors.panel,
  },
  pressed: { opacity: 0.8 },
  text: { flex: 1, fontFamily: Fonts.semiBold, fontSize: 14.5, lineHeight: 20, color: Colors.text },
});
