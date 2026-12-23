import {
  Archivo_400Regular,
  Archivo_500Medium,
  Archivo_600SemiBold,
  Archivo_700Bold,
  Archivo_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/archivo';
import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { UpdateHost } from '@/components/app-update';
import { MaintenanceHost } from '@/components/maintenance';
import { ActionSheetHost } from '@/components/ui/action-sheet';
import { DialogHost } from '@/components/ui/dialog';
import { queryClient } from '@/lib/query-client';
import { useSession } from '@/stores/session';
import { Colors } from '@/constants/theme';

SplashScreen.preventAutoHideAsync();

const navTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: Colors.ink, card: Colors.ink, border: Colors.panelBorder },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Archivo_400Regular,
    Archivo_500Medium,
    Archivo_600SemiBold,
    Archivo_700Bold,
    Archivo_800ExtraBold,
  });
  const [sessionHydrated, setSessionHydrated] = useState(false);

  useEffect(() => {
    useSession.getState().hydrate().then(() => setSessionHydrated(true));
  }, []);

  // Native splash screen stays up (preventAutoHideAsync above) until fonts
  // AND the local passcode/session state are both known, so nothing ever
  // renders with the fallback font or briefly flashes the wrong auth
  // screen before redirecting. A font that can't load must not keep it up.
  if ((!fontsLoaded && !fontError) || !sessionHydrated) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={navTheme}>
        <StatusBar style="light" />
        <AnimatedSplashOverlay />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.ink } }}>
          <Stack.Screen name="(auth)" />
          <Stack.Screen name="(tabs)" />
        </Stack>
        <ActionSheetHost />
        <UpdateHost />
        <MaintenanceHost />
        <DialogHost />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
