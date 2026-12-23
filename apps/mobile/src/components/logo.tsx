import { View } from 'react-native';
import Svg, { G, Path, Rect } from 'react-native-svg';

import { Colors } from '@/constants/theme';

/** The k: a spine with two pages opening from it, drawn in a 100 × 100 box. */
export const LOGO_PAGES = [
  'M45 48V44A24 24 0 0 1 69 20H75V24A24 24 0 0 1 51 48Z',
  'M45 52V56A24 24 0 0 0 69 80H75V76A24 24 0 0 0 51 52Z',
] as const;
export const LOGO_SPINE = { x: 25, y: 20, width: 16, height: 60, rx: 3 } as const;

/** Only the k. `size` is its height. */
export function LogoMark({ size, color = Colors.limeText }: { size: number; color?: string }) {
  return (
    <Svg width={(size * 50) / 60} height={size} viewBox="25 20 50 60">
      <G fill={color}>
        <Rect {...LOGO_SPINE} />
        <Path d={LOGO_PAGES[0]} />
        <Path d={LOGO_PAGES[1]} />
      </G>
    </Svg>
  );
}

/** The app icon: the k on a lime tile. */
export function LogoTile({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.24,
        backgroundColor: Colors.lime,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <LogoMark size={size * 0.6} />
    </View>
  );
}
