import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconClock, IconDelete } from '@/components/icon';
import { CalcKey } from '@/components/ui/calc-key';
import { IconButton } from '@/components/ui/icon-button';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import {
  evaluate,
  formatExpression,
  formatNumber,
  MAX_LENGTH,
  pressBracket,
  pressDigit,
  pressOperator,
  pressPercent,
  toExpression,
} from '@/lib/calculator';

type Entry = { expr: string; result: number };

export default function CalculatorScreen() {
  const [expr, setExpr] = useState('');
  // The calculation that produced what's on screen; null while typing.
  const [solved, setSolved] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [history, setHistory] = useState<Entry[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);

  const preview = evaluate(expr);
  const showPreview = solved === null && preview !== null && /[+−×÷%(]/.test(expr.slice(1));

  function edit(next: string) {
    setError(false);
    setSolved(null);
    if (next.length <= MAX_LENGTH) setExpr(next);
  }

  // After "=", a digit starts a new calculation; an operator continues from the answer.
  const digit = (d: string) => edit(pressDigit(solved === null ? expr : '', d));
  const operator = (op: string) => edit(pressOperator(expr, op));

  function equals() {
    if (!expr || solved !== null) return;
    if (preview === null) {
      setError(true);
      return;
    }
    setHistory((h) => [{ expr, result: preview }, ...h].slice(0, 30));
    setSolved(expr);
    setExpr(toExpression(preview));
  }

  function clear() {
    setExpr('');
    setSolved(null);
    setError(false);
  }

  const small = error
    ? 'Can’t calculate that'
    : solved !== null
      ? `${formatExpression(solved)} =`
      : showPreview
        ? `= ${formatNumber(preview)}`
        : ' ';

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Calculator</Text>
        <IconButton onPress={() => setHistoryOpen((o) => !o)} accent={historyOpen} accessibilityLabel="History">
          <IconClock size={18} color={historyOpen ? Colors.limeText : Colors.text} />
        </IconButton>
      </View>

      <View style={styles.body}>
        {historyOpen ? (
          <ScrollView style={styles.history} contentContainerStyle={styles.historyContent}>
            {history.length === 0 ? (
              <Text style={styles.empty}>Your calculations will show up here.</Text>
            ) : (
              <>
                {history.map((h, i) => (
                  <Pressable
                    key={i}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.entry, pressed && styles.pressed]}
                    onPress={() => {
                      edit(toExpression(h.result));
                      setHistoryOpen(false);
                    }}>
                    <Text style={styles.entryExpr} numberOfLines={1}>
                      {formatExpression(h.expr)}
                    </Text>
                    <Text style={styles.entryResult} numberOfLines={1}>
                      {formatNumber(h.result)}
                    </Text>
                  </Pressable>
                ))}
                <Pressable onPress={() => setHistory([])} style={styles.clear} accessibilityRole="button">
                  <Text style={styles.clearText}>Clear history</Text>
                </Pressable>
              </>
            )}
          </ScrollView>
        ) : (
          <View style={styles.out}>
            <Text style={[styles.small, error && styles.smallError]} numberOfLines={2} accessibilityLiveRegion="polite">
              {small}
            </Text>
            <Text style={styles.val} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.45}>
              {formatExpression(expr) || '0'}
            </Text>
          </View>
        )}

        <View style={styles.grid}>
          <View style={styles.row}>
            <CalcKey label="AC" variant="fn" onPress={clear} />
            <CalcKey label="( )" variant="fn" onPress={() => edit(pressBracket(expr))} />
            <CalcKey label="%" variant="fn" onPress={() => edit(pressPercent(expr))} />
            <CalcKey label="÷" variant="op" onPress={() => operator('÷')} />
          </View>
          {(
            [
              ['7', '8', '9', '×'],
              ['4', '5', '6', '−'],
              ['1', '2', '3', '+'],
            ] as const
          ).map((row) => (
            <View key={row[0]} style={styles.row}>
              {row.slice(0, 3).map((d) => (
                <CalcKey key={d} label={d} onPress={() => digit(d)} />
              ))}
              <CalcKey label={row[3]} variant="op" onPress={() => operator(row[3])} />
            </View>
          ))}
          <View style={styles.row}>
            <IconButton
              onPress={() => (solved === null ? edit(expr.slice(0, -1)) : clear())}
              style={styles.backspace}
              accessibilityLabel="Delete last digit">
              <IconDelete size={21} strokeWidth={2} />
            </IconButton>
            <CalcKey label="0" onPress={() => digit('0')} />
            <CalcKey label="." onPress={() => digit('.')} />
            <CalcKey label="=" variant="eq" onPress={equals} />
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.ink },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four - 6,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three - 2,
  },
  title: { fontFamily: Fonts.extraBold, fontSize: 25, letterSpacing: -0.5, color: Colors.text },
  body: { flex: 1, paddingHorizontal: Spacing.four - 6, paddingBottom: Spacing.three },
  out: { flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end', paddingBottom: 20, paddingHorizontal: 4 },
  small: { fontFamily: Fonts.medium, fontSize: 18, color: Colors.textMuted, textAlign: 'right' },
  smallError: { color: Colors.danger },
  val: { fontFamily: Fonts.extraBold, fontSize: 54, letterSpacing: -1, color: Colors.text, marginTop: 6, textAlign: 'right' },
  grid: { gap: 10 },
  row: { flexDirection: 'row', gap: 10 },
  // 'auto' undoes the button's own size, so it stretches to match the other keys.
  backspace: { flex: 1, width: 'auto', height: 'auto', borderRadius: Radii.xxl - 1 },
  history: { flex: 1, marginBottom: 14 },
  historyContent: { gap: 2, paddingBottom: 8 },
  empty: { fontFamily: Fonts.medium, fontSize: 15, color: Colors.textMuted, marginTop: 8 },
  entry: { paddingVertical: 10, paddingHorizontal: 8, alignItems: 'flex-end', borderRadius: Radii.md },
  pressed: { backgroundColor: Colors.chipBg },
  entryExpr: { fontFamily: Fonts.medium, fontSize: 14, color: Colors.textMuted },
  entryResult: { fontFamily: Fonts.bold, fontSize: 21, color: Colors.text, marginTop: 2 },
  clear: { alignSelf: 'flex-end', padding: 8 },
  clearText: { fontFamily: Fonts.semiBold, fontSize: 14, color: Colors.lime },
});
