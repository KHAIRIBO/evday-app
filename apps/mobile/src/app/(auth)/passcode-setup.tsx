import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconArrowLeft, IconFolder } from '@/components/icon';
import { IconButton } from '@/components/ui/icon-button';
import { PasscodeDots } from '@/components/ui/dots';
import { Keypad } from '@/components/ui/keypad';
import { useSession } from '@/stores/session';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';

const PASSCODE_LENGTH = 4;

export default function PasscodeSetupScreen() {
  const router = useRouter();
  // First-time setup (post-verify) has no redirectTo and lands in the app
  // as before. Reached from Profile's "Change passcode" instead, it
  // carries redirectTo=/profile so saving returns you there, not Home.
  const { redirectTo } = useLocalSearchParams<{ redirectTo?: string }>();
  const [stage, setStage] = useState<'create' | 'confirm'>('create');
  const [first, setFirst] = useState('');
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);

  function handleDigit(d: string) {
    if (digits.length >= PASSCODE_LENGTH) return;
    const next = digits + d;
    setError(null);
    setDigits(next);
    if (next.length !== PASSCODE_LENGTH) return;

    if (stage === 'create') {
      setTimeout(() => {
        setFirst(next);
        setDigits('');
        setStage('confirm');
      }, 200);
      return;
    }

    // confirm stage
    if (next === first) {
      setTimeout(async () => {
        await useSession.getState().setPasscode(next);
        router.replace(redirectTo && redirectTo.startsWith('/') ? (redirectTo as never) : '/(tabs)');
      }, 200);
    } else {
      setError('Those passcodes didn’t match. Choose one again.');
      setTimeout(() => {
        setFirst('');
        setDigits('');
        setStage('create');
      }, 400);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        {redirectTo ? (
          <IconButton onPress={() => router.back()} style={styles.back} accessibilityLabel="Back">
            <IconArrowLeft size={19} />
          </IconButton>
        ) : (
          <View style={styles.badge}>
            <IconFolder size={24} color={Colors.limeText} strokeWidth={2} />
          </View>
        )}
        <Text style={styles.title}>{stage === 'create' ? 'Create a\npasscode' : 'Confirm your\npasscode'}</Text>
        <Text style={styles.subtitle}>
          {stage === 'create'
            ? 'You’ll use it to open the app. It never leaves this phone.'
            : 'Enter it once more to confirm.'}
        </Text>
      </View>

      <PasscodeDots length={PASSCODE_LENGTH} filled={digits.length} />
      <Text style={styles.error} accessibilityLiveRegion="polite">
        {error ?? ' '}
      </Text>

      <View style={styles.keypadWrap}>
        <Keypad onDigit={handleDigit} onDelete={() => setDigits((d) => d.slice(0, -1))} showBiometric={false} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.ink,
    paddingHorizontal: Spacing.four - 6,
  },
  // Takes the spare height, which puts the keypad within thumb reach.
  body: {
    flex: 1,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.three,
  },
  badge: {
    width: 46,
    height: 46,
    borderRadius: Radii.lg,
    backgroundColor: Colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  back: {
    marginBottom: 20,
  },
  title: {
    fontFamily: Fonts.extraBold,
    fontSize: 27,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: Colors.text,
  },
  subtitle: {
    fontFamily: Fonts.medium,
    fontSize: 14.5,
    lineHeight: 21,
    color: Colors.textMuted,
    marginTop: 10,
  },
  error: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 20,
    color: Colors.danger,
    textAlign: 'center',
    marginTop: 14,
  },
  keypadWrap: {
    marginTop: 18,
    paddingBottom: Spacing.four,
  },
});
