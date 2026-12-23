import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { loadControls } from '@/api/controls';
import { IconArrowLeft } from '@/components/icon';
import { LimeButton } from '@/components/ui/buttons';
import { IconButton } from '@/components/ui/icon-button';
import { Colors, Fonts, Radii, Spacing } from '@/constants/theme';
import { queryClient } from '@/lib/query-client';
import { checkServer, getServerUrl, normalizeServerUrl, saveServerUrl } from '@/lib/server';

/** Where the app finds its API. Reachable from Profile, and by holding the logo on the welcome and lock screens. */
export default function ServerScreen() {
  const router = useRouter();
  const [value, setValue] = useState(getServerUrl());
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const url = normalizeServerUrl(value);
    if (!url) {
      setError('That isn’t a valid address. It should look like 192.168.1.20:3000');
      return;
    }
    setChecking(true);
    setError(null);
    const ok = await checkServer(url);
    setChecking(false);
    if (!ok) {
      setError(`Nothing answered at ${url}. Check that the server is running and that this phone is on the same Wi-Fi.`);
      return;
    }
    await saveServerUrl(url);
    // Screens that failed against the old address should try again on the way back.
    void queryClient.invalidateQueries();
    void loadControls();
    router.back();
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <IconButton onPress={() => router.back()} accessibilityLabel="Back">
            <IconArrowLeft size={19} />
          </IconButton>
          <View>
            <Text style={styles.title}>Server address</Text>
            <Text style={styles.subtitle}>
              The computer or website that stores your files and notes. At home, this is your computer’s Wi-Fi address and port 3000.
            </Text>
          </View>
          <TextInput
            style={styles.input}
            value={value}
            onChangeText={(t) => {
              setValue(t);
              setError(null);
            }}
            placeholder="192.168.1.20:3000"
            placeholderTextColor={Colors.textGhost}
            cursorColor={Colors.lime}
            selectionHandleColor={Colors.lime}
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={save}
            returnKeyType="done"
            accessibilityLabel="Server address"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <LimeButton label={checking ? 'Checking…' : 'Check and save'} onPress={save} disabled={checking || !value.trim()} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1, backgroundColor: Colors.ink, paddingHorizontal: Spacing.four - 6 },
  body: { paddingTop: Spacing.two, paddingBottom: Spacing.four, gap: Spacing.three },
  title: { fontFamily: Fonts.extraBold, fontSize: 27, letterSpacing: -0.5, color: Colors.text },
  subtitle: { fontFamily: Fonts.medium, fontSize: 14.5, lineHeight: 21, color: Colors.textMuted, marginTop: 8 },
  input: {
    height: 54,
    borderRadius: Radii.lg,
    backgroundColor: Colors.panel,
    borderWidth: 1,
    borderColor: Colors.fieldBorder,
    color: Colors.text,
    paddingHorizontal: 14,
    paddingVertical: 0,
    fontFamily: Fonts.medium,
    fontSize: 16,
  },
  error: { fontFamily: Fonts.medium, fontSize: 14, lineHeight: 20, color: Colors.danger },
});
