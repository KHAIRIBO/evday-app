import { useIsFocused, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, Keyframe } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';

import { IconArrowRight } from '@/components/icon';
import { LOGO_PAGES, LOGO_SPINE } from '@/components/logo';
import { GhostButton, LimeButton } from '@/components/ui/buttons';
import { Colors, Fonts, MaxContentWidth, Spacing } from '@/constants/theme';

const out = Easing.out(Easing.cubic);
// The spine drops in, then the two pages open away from it.
const drop = new Keyframe({ 0: { opacity: 0, transform: [{ translateY: -48 }] }, 100: { opacity: 1, transform: [{ translateY: 0 }], easing: out } });
const openUp = new Keyframe({
  0: { opacity: 0, transform: [{ translateX: -28 }, { translateY: 28 }] },
  100: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }], easing: out },
});
const openDown = new Keyframe({
  0: { opacity: 0, transform: [{ translateX: -28 }, { translateY: -28 }] },
  100: { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }], easing: out },
});

/** The first screen on a phone nobody is signed in on. */
export default function WelcomeScreen() {
  const router = useRouter();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const mark = Math.min(width * 0.8, height * 0.4, 380);

  return (
    <View style={styles.screen}>
      {focused && <StatusBar style="dark" />}
      {/* Holding the logo opens the server address: the way back if a wrong one was saved. */}
      <Pressable style={[styles.field, { paddingTop: insets.top }]} onLongPress={() => router.push('/server')} delayLongPress={1200} accessible={false}>
        <View style={{ width: (mark * 50) / 60, height: mark }}>
          <Animated.View style={StyleSheet.absoluteFill} entering={drop.duration(380)}>
            <Svg width="100%" height="100%" viewBox="25 20 50 60">
              <Rect {...LOGO_SPINE} fill={Colors.limeText} />
            </Svg>
          </Animated.View>
          <Animated.View style={StyleSheet.absoluteFill} entering={openUp.duration(420).delay(260)}>
            <Svg width="100%" height="100%" viewBox="25 20 50 60">
              <Path d={LOGO_PAGES[0]} fill={Colors.limeText} />
            </Svg>
          </Animated.View>
          <Animated.View style={StyleSheet.absoluteFill} entering={openDown.duration(420).delay(340)}>
            <Svg width="100%" height="100%" viewBox="25 20 50 60">
              <Path d={LOGO_PAGES[1]} fill={Colors.limeText} />
            </Svg>
          </Animated.View>
        </View>
      </Pressable>

      <View style={[styles.body, { paddingBottom: insets.bottom + Spacing.four }]}>
        <Text style={styles.name} accessibilityRole="header">
          evday <Text style={styles.maker}>by khairibo</Text>
        </Text>
        <Text style={styles.line}>Your files, your notes and an assistant that reads them.</Text>
        <View style={styles.buttons}>
          <LimeButton label="Create account" onPress={() => router.push('/(auth)/signup')}>
            <IconArrowRight size={18} color={Colors.limeText} />
          </LimeButton>
          <GhostButton label="Log in" onPress={() => router.push('/(auth)/signin')} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: Colors.ink,
  },
  field: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.lime,
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
  },
  body: {
    width: '100%',
    maxWidth: MaxContentWidth,
    alignSelf: 'center',
    paddingTop: 30,
    paddingHorizontal: Spacing.four,
  },
  name: {
    fontFamily: Fonts.extraBold,
    fontSize: 44,
    lineHeight: 50,
    letterSpacing: -1.6,
    color: Colors.text,
  },
  maker: {
    fontFamily: Fonts.semiBold,
    fontSize: 20,
    letterSpacing: -0.3,
    color: Colors.textMuted,
  },
  line: {
    fontFamily: Fonts.medium,
    fontSize: 17,
    lineHeight: 25,
    color: Colors.textMuted,
    marginTop: 6,
  },
  buttons: {
    marginTop: 28,
    gap: 12,
  },
});
