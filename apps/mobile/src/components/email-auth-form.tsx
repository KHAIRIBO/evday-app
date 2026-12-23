import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { IconArrowLeft, IconArrowRight } from '@/components/icon';
import { LogoMark } from '@/components/logo';
import { LimeButton } from '@/components/ui/buttons';
import { Colors, Fonts, MaxContentWidth, Radii, Spacing } from '@/constants/theme';

/** The k on the band: a shade of the lime, so it stays behind the title. */
const BAND_MARK = '#c8e33a';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Props = {
  title: string;
  subtitle: string;
  linkPrompt: string;
  linkLabel: string;
  linkHref: '/(auth)/signin' | '/(auth)/signup';
  /** Sign up rather than log in. */
  signingUp?: boolean;
  /** Shows only the texts and the link: there is nothing to fill in while sign-ups are closed. */
  closed?: boolean;
};

/**
 * Shared by signin.tsx and signup.tsx — there's no separate backend call
 * for "login" vs "register" (requestCode hits /register for both, which is
 * idempotent: existing email -> logs in, new email -> creates the
 * account; see api/auth.ts for the one exception). The two screens are a real UX distinction — different
 * copy/link, both landing on the same honest passwordless flow — not two
 * different code paths pretending to be one.
 */
export function EmailAuthForm({ title, subtitle, linkPrompt, linkLabel, linkHref, signingUp = false, closed = false }: Props) {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  // With the keyboard open the lime band gives its height to the form.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = EMAIL_RE.test(email.trim());

  async function submit() {
    if (!valid || loading) return;
    setLoading(true);
    setError(null);
    try {
      await authApi.requestCode(email.trim(), signingUp);
      router.push({ pathname: '/(auth)/verify', params: { email: email.trim(), signingUp: signingUp ? '1' : '' } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send a code — check your connection');
    } finally {
      setLoading(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior="padding">
      {focused && <StatusBar style="dark" />}
      <View style={[styles.band, { paddingTop: insets.top + 12 }]}>
        <View style={styles.bandMark} pointerEvents="none">
          <LogoMark size={300} color={BAND_MARK} />
        </View>
        <Pressable
          style={({ pressed }) => [styles.back, pressed && styles.backPressed]}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(auth)/welcome'))}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Back">
          <IconArrowLeft size={20} color={Colors.limeText} />
        </Pressable>
        <Text style={[styles.title, { marginTop: typing ? 14 : 72 }]} accessibilityRole="header">
          {title}
        </Text>
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + Spacing.four }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <Text style={styles.subtitle}>{subtitle}</Text>

        {!closed && (
          <>
            <View style={styles.fieldWrap}>
              <Text style={styles.fieldLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={email}
                onChangeText={setEmail}
                placeholder="you@example.com"
                placeholderTextColor={Colors.textGhost}
                cursorColor={Colors.lime}
                selectionHandleColor={Colors.lime}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                accessibilityLabel="Email"
                onSubmitEditing={submit}
                returnKeyType="send"
              />
            </View>

            {error ? <Text style={styles.error}>{error}</Text> : null}

            <LimeButton label={loading ? 'Sending…' : 'Continue'} onPress={submit} disabled={!valid || loading}>
              <IconArrowRight size={18} color={Colors.limeText} />
            </LimeButton>
          </>
        )}

        <Pressable style={styles.linkRow} onPress={() => router.replace(linkHref)} accessibilityRole="button">
          <Text style={styles.linkPrompt}>{linkPrompt} </Text>
          <Text style={styles.linkLabel}>{linkLabel}</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.ink,
  },
  band: {
    backgroundColor: Colors.lime,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    paddingHorizontal: Spacing.four,
    paddingBottom: 26,
    overflow: 'hidden',
  },
  bandMark: {
    position: 'absolute',
    right: -46,
    bottom: -62,
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(19,19,19,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPressed: {
    backgroundColor: 'rgba(19,19,19,0.2)',
  },
  flex: {
    flex: 1,
  },
  body: {
    flexGrow: 1,
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingTop: 26,
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  title: {
    fontFamily: Fonts.extraBold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -1,
    color: Colors.limeText,
  },
  subtitle: {
    fontFamily: Fonts.medium,
    fontSize: 15.5,
    lineHeight: 23,
    color: Colors.textMuted,
  },
  fieldWrap: {
  },
  fieldLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 12.5,
    color: Colors.textFaint,
    marginBottom: 7,
  },
  input: {
    height: 58,
    borderRadius: Radii.lg,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.fieldBorder,
    color: Colors.text,
    paddingHorizontal: 16,
    paddingVertical: 0,
    fontFamily: Fonts.medium,
    fontSize: 16,
  },
  error: {
    fontFamily: Fonts.medium,
    fontSize: 13.5,
    color: Colors.danger,
  },
  linkRow: {
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 6,
  },
  linkPrompt: {
    fontFamily: Fonts.medium,
    fontSize: 14,
    color: Colors.textMuted,
  },
  linkLabel: {
    fontFamily: Fonts.semiBold,
    fontSize: 14,
    color: Colors.lime,
  },
});
