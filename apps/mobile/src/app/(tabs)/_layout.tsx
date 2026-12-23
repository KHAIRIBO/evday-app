import { Redirect, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { IconBot, IconCalculator, IconFolder, IconHome, IconPencil } from '@/components/icon';
import { useSession } from '@/stores/session';
import { Colors, Fonts } from '@/constants/theme';

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  // accessToken is the real gate: it only gets set after a successful
  // verify-email or a successful passcode/biometric unlock (which itself
  // calls /api/auth/refresh). Redirecting to /login is safe even for a
  // brand-new install — login.tsx itself redirects on to /email when
  // there's no stored session to unlock.
  const accessToken = useSession((s) => s.accessToken);
  if (!accessToken) return <Redirect href="/login" />;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.lime,
        tabBarInactiveTintColor: Colors.textFaint,
        tabBarStyle: {
          backgroundColor: Colors.tabbar,
          borderTopColor: Colors.panelBorder,
          borderTopWidth: 1,
          // Android draws the app behind its navigation bar, so leave room for it.
          height: 64 + insets.bottom,
          paddingBottom: insets.bottom,
          paddingTop: 8,
        },
        tabBarLabelStyle: {
          fontFamily: Fonts.semiBold,
          fontSize: 12,
        },
        tabBarItemStyle: {
          paddingTop: 0,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'Home', tabBarIcon: ({ color }) => <IconHome size={20} color={color} /> }}
      />
      <Tabs.Screen
        name="files"
        options={{ title: 'Files', tabBarIcon: ({ color }) => <IconFolder size={20} color={color} /> }}
      />
      <Tabs.Screen
        name="notes"
        options={{ title: 'Notes', tabBarIcon: ({ color }) => <IconPencil size={20} color={color} /> }}
      />
      <Tabs.Screen
        name="calculator"
        options={{ title: 'Calc', tabBarIcon: ({ color }) => <IconCalculator size={20} color={color} /> }}
      />
      <Tabs.Screen
        name="assistant"
        options={{ title: 'AI', tabBarIcon: ({ color }) => <IconBot size={20} color={color} /> }}
      />
    </Tabs>
  );
}
