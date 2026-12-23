import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { IconX } from '@/components/icon';
import { Colors, Fonts, Radii } from '@/constants/theme';

type ChatBubbleProps = {
  from: 'ai' | 'me';
  children: ReactNode;
};

/** Models answer in Markdown; show headings and **bold** as bold instead of raw symbols. */
function renderMarkdown(text: string): ReactNode[] {
  const cleaned = text.replace(/^#{1,6}\s+(.+)$/gm, (_, h: string) => `**${h.replace(/\*\*/g, '')}**`).replace(/^(\s*)[*-]\s+/gm, '$1•  ');
  return cleaned.split(/\*\*([^*\n]+)\*\*/g).map((part, i) =>
    i % 2 ? (
      <Text key={i} style={styles.bold}>
        {part}
      </Text>
    ) : (
      part
    ),
  );
}

export function ChatBubble({ from, children }: ChatBubbleProps) {
  return (
    <View style={[styles.base, from === 'ai' ? styles.ai : styles.me]}>
      {typeof children === 'string' ? (
        <Text selectable style={[styles.text, from === 'me' && styles.textMe]}>
          {from === 'ai' ? renderMarkdown(children) : children}
        </Text>
      ) : (
        children
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  base: {
    maxWidth: '84%',
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 17,
  },
  ai: {
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorder,
    borderBottomLeftRadius: 6,
    alignSelf: 'flex-start',
  },
  me: {
    backgroundColor: Colors.lime,
    borderBottomRightRadius: 6,
    alignSelf: 'flex-end',
  },
  text: {
    fontFamily: Fonts.regular,
    fontSize: 14.5,
    lineHeight: 21,
    color: Colors.text,
  },
  bold: {
    fontFamily: Fonts.bold,
  },
  textMe: {
    fontFamily: Fonts.medium,
    color: Colors.limeText,
  },
});

export function ChatFileChip({ name, size, onRemove }: { name: string; size: string; onRemove?: () => void }) {
  return (
    <View style={chipStyles.row}>
      <Text style={chipStyles.name} numberOfLines={1}>
        {name}
      </Text>
      <Text style={chipStyles.size}>{size}</Text>
      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={12} accessibilityRole="button" accessibilityLabel={`Remove ${name}`}>
          <IconX size={15} />
        </Pressable>
      ) : null}
    </View>
  );
}

const chipStyles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    alignSelf: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.panelBorder,
    borderRadius: Radii.xl,
    maxWidth: '84%',
  },
  name: {
    flexShrink: 1,
    fontFamily: Fonts.semiBold,
    fontSize: 13,
    color: Colors.text,
  },
  size: {
    fontFamily: Fonts.medium,
    fontSize: 12.5,
    color: Colors.textFaint,
  },
});

export function ChatActionChip({ label, accent, onPress }: { label: string; accent?: boolean; onPress?: () => void }) {
  return (
    <Pressable style={[actionStyles.chip, accent && actionStyles.accent]} onPress={onPress}>
      <Text style={[actionStyles.label, accent && actionStyles.labelAccent]}>{label}</Text>
    </Pressable>
  );
}

const actionStyles = StyleSheet.create({
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: Radii.md + 2,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  accent: {
    backgroundColor: Colors.limeSoft,
    borderColor: Colors.limeSoftBorder,
  },
  label: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: 'rgba(255,255,255,0.6)',
  },
  labelAccent: {
    color: Colors.lime,
  },
});
