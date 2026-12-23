import { Image } from 'expo-image';
import * as SplashScreen from 'expo-splash-screen';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Keyframe } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { Colors } from '@/constants/theme';

const fadeOut = new Keyframe({ 0: { opacity: 1 }, 100: { opacity: 0 } });

/** Same mark, size and background as the native splash, so handing over from it is invisible. */
export function AnimatedSplashOverlay() {
  const [animate, setAnimate] = useState(false);
  const [visible, setVisible] = useState(true);

  if (!visible) return null;

  const image = <Image style={styles.image} source={require('@/assets/images/splash-icon.png')} />;

  return animate ? (
    <Animated.View
      pointerEvents="none"
      entering={fadeOut.duration(280).withCallback((finished) => {
        'worklet';
        if (finished) scheduleOnRN(setVisible, false);
      })}
      style={styles.overlay}>
      {image}
    </Animated.View>
  ) : (
    <View
      onLayout={() => {
        SplashScreen.hideAsync().finally(() => setAnimate(true));
      }}
      style={styles.overlay}>
      {image}
    </View>
  );
}

const styles = StyleSheet.create({
  image: { width: 76, height: 76 },
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
  },
});
