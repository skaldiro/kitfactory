// The topographic rings behind the first-run screen (S01a) and the trip ticket
// (S04): one blob outline drawn at several scales, in `contour` on ink.
import { StyleSheet } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { color } from '@/theme';

const BLOB = 'M0-50C32-50 58-28 56 2 54 34 26 54-6 52-38 50-60 26-56-6-52-36-30-50 0-50Z';
const STROKE = 1.25;

export type Rings = { x: number; y: number; rotate?: number; scales: number[] };

/** Decorative only: hidden from screen readers, never takes touches. */
export function Contours({ width, height, rings }: { width: number; height: number; rings: Rings[] }) {
  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {rings.map((ring) => (
        <G key={`${ring.x}-${ring.y}`} transform={`translate(${ring.x} ${ring.y}) rotate(${ring.rotate ?? 0})`}>
          {ring.scales.map((scale) => (
            // Each ring keeps the same line weight whatever its scale.
            <Path key={scale} d={BLOB} transform={`scale(${scale})`} stroke={color.contour} strokeWidth={STROKE / scale} fill="none" />
          ))}
        </G>
      ))}
    </Svg>
  );
}
