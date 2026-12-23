import { Redirect, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ApiError, refreshSession } from '@/api/client';
import { IconFolder } from '@/components/icon';
import { PasscodeDots } from '@/components/ui/dots';
import { Keypad } from '@/components/ui/keypad';
import { useSession } from '@/stores/session';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';

const PASSCODE_LENGTH = 4;

export default function LoginScreen() {
  const router = useRouter();
  const hasStoredSession = useSession((s) => s.hasStoredSession);
  const hasPasscode = useSession((s) => s.hasPasscode);
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [serverFailed, setServerFailed] = useState(false);

  // No refresh token on this device at all — nothing to unlock. Straight
  // to the login screen (covers first-ever launch and post-logout).
  if (!hasStoredSession) return <Redirect href="/(auth)/signin" />;
  // A session exists but passcode setup never finished (app closed
  // mid-flow) — finish it before unlocking into the app.
  if (!hasPasscode) return <Redirect href="/(auth)/passcode-setup" />;

  async function unlockWithFreshSession() {
    setBusy(true);
    setError(null);
    try {
      if (await refreshSession()) {
        router.replace('/(tabs)');
        return;
      }
      // The server ended the session. refreshSession cleared it, so this
      // screen redirects to sign-in.
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Couldn’t unlock. Try again.');
      setServerFailed(true);
    }
    setBusy(false);
    setDigits('');
  }

  async function handleDigit(d: string) {
    if (digits.length >= PASSCODE_LENGTH || busy) return;
    const next = digits + d;
    setError(null);
    setDigits(next);
    if (next.length !== PASSCODE_LENGTH) return;

    const ok = await useSession.getState().verifyPasscode(next);
    if (ok) {
      await unlockWithFreshSession();
    } else {
      setError('Wrong passcode. Try again.');
      setTimeout(() => setDigits(''), 300);
    }
  }

  async function handleBiometric() {
    if (busy) return;
    setError(null);
    try {
      const LocalAuthentication = await import('expo-local-authentication');
      const available = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
      if (!available) {
        setError('No fingerprint or face is set up on this phone. Use your passcode.');
        return;
      }
      const result = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock your workspace' });
      if (result.success) await unlockWithFreshSession();
    } catch {
      setError('Fingerprint and face unlock aren’t available. Use your passcode.');
    }
  }

  async function forgotPasscode() {
    // This screen redirects to sign-in by itself once the session is gone.
    await useSession.getState().clearSession();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.body}>
        <View style={styles.badge}>
          <IconFolder size={24} color={Colors.limeText} strokeWidth={2} />
        </View>
        <Text style={styles.title}>Welcome back</Text>
        <Text style={styles.subtitle}>Enter your passcode, or use your fingerprint or face.</Text>
      </View>

      <PasscodeDots length={PASSCODE_LENGTH} filled={digits.length} />
      <Text style={[styles.status, error && styles.statusError]} accessibilityLiveRegion="polite">
        {error ?? (busy ? 'Unlocking…' : ' ')}
      </Text>

      <View style={styles.keypadWrap}>
        <Keypad onDigit={handleDigit} onDelete={() => setDigits((d) => d.slice(0, -1))} onBiometric={handleBiometric} />
      </View>

      <View style={styles.links}>
        <Pressable onPress={forgotPasscode} accessibilityRole="button">
          <Text style={styles.forgot}>Forgot passcode?</Text>
        </Pressable>
        {serverFailed && (
          <Pressable onPress={() => router.push('/server')} accessibilityRole="button">
            <Text style={styles.forgot}>Server address</Text>
          </Pressable>
        )}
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
  keypadWrap: {
    marginTop: 18,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 28,
  },
  forgot: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.lime,
    textAlign: 'center',
    paddingVertical: 18,
  },
  status: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    minHeight: 20,
    color: Colors.textMuted,
    textAlign: 'center',
    marginTop: 14,
  },
  statusError: {
    color: Colors.danger,
  },
});
