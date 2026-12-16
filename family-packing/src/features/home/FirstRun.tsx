/**
 * S01a · Home, first run (spec 5, S01a; design/source/Main.dc.html). One tap
 * on Plan a trip opens S02 with no account. Renders from code alone, with no
 * network request (S01a-1). The case loops every 8 s while crew items drop in
 * and its ribs fill; with reduced motion nothing moves and the filled case
 * shows (R20, S01a-4).
 */
import { router, useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { ArrowRight } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { cubicBezier, useReducedMotion, type CSSAnimationKeyframes } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/Button';
import { Contours } from '@/components/Contours';
import { LogoCaseReversed } from '@/components/Marks';
import { Toast } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { APP_NAME } from '@/lib/app';
import { archivo, color, crewColors, type CrewName, motion, radius, spacing } from '@/theme';

/** The design frame the positions below come from. */
const FRAME = { width: 390, height: 844 };
const LOOP = '8s';

type Drop = { who: string; label: string; crew: CrewName; x: number; y: number; r: number; dx: number; delay: number };

// Four crew members' items fall into the case, one every 1.6 s (Main.dc.html).
const DROPS: Drop[] = [
  { who: 'L', label: 'Swimsuits ×2', crew: 'yellow', x: 24, y: 16, r: -4, dx: 100, delay: 0 },
  { who: 'I', label: 'The bunny. Obviously.', crew: 'pink', x: 186, y: 52, r: 3, dx: -88, delay: 1.6 },
  { who: 'N', label: 'Hiking boots', crew: 'blue', x: 40, y: 64, r: -3, dx: 98, delay: 3.2 },
  { who: 'S', label: 'Every charger', crew: 'mint', x: 214, y: 12, r: 4, dx: -92, delay: 4.8 },
];

// Each rib fills when its person's item lands: [crew, start %, full %].
const RIBS: [CrewName, number, number][] = [
  ['blue', 60, 66],
  ['mint', 80, 86],
  ['yellow', 20, 26],
  ['pink', 40, 46],
];

const STAGE_HEIGHT = 280;
const CASE = { left: 120, top: 140, width: 150, body: 104, rib: { width: 16, height: 66, gap: 11 } };

const dropKeyframes = (d: Drop): CSSAnimationKeyframes => ({
  '0%': { opacity: 0, transform: [{ translateX: 0 }, { translateY: -14 }, { rotate: `${d.r}deg` }, { scale: 1 }] },
  '4%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: `${d.r}deg` }, { scale: 1 }] },
  '12%': { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { rotate: `${d.r}deg` }, { scale: 1 }] },
  '20%': { opacity: 1, transform: [{ translateX: d.dx }, { translateY: 150 }, { rotate: '0deg' }, { scale: 0.35 }] },
  '22%': { opacity: 0, transform: [{ translateX: d.dx }, { translateY: 150 }, { rotate: '0deg' }, { scale: 0.3 }] },
  '100%': { opacity: 0, transform: [{ translateX: d.dx }, { translateY: 150 }, { rotate: '0deg' }, { scale: 0.3 }] },
});

const ribKeyframes = (start: number, full: number): CSSAnimationKeyframes => ({
  '0%': { transform: [{ scaleY: 0.08 }] },
  [`${start}%`]: { transform: [{ scaleY: 0.08 }] },
  [`${full}%`]: { transform: [{ scaleY: 1 }] },
  '94%': { transform: [{ scaleY: 1 }] },
  '100%': { transform: [{ scaleY: 0.08 }] },
});

const bob: CSSAnimationKeyframes = {
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: -4 }] },
  '100%': { transform: [{ translateY: 0 }] },
};

const ready: CSSAnimationKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: 6 }] },
  '84%': { opacity: 0, transform: [{ translateY: 6 }] },
  '88%': { opacity: 1, transform: [{ translateY: 0 }] },
  '95%': { opacity: 1, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: 0 }] },
};

export function FirstRun() {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [notice, setNotice] = useState<string | null>(null);

  // Light status bar text on the ink screen, dark again everywhere else.
  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle('light');
      return () => setStatusBarStyle('dark');
    }, []),
  );

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), motion['undo-window'].duration);
    return () => clearTimeout(timer);
  }, [notice]);

  const onLayout = (e: LayoutChangeEvent) => setSize(e.nativeEvent.layout);
  const sx = size.width / FRAME.width;
  const sy = size.height / FRAME.height;

  return (
    <View style={styles.screen} onLayout={onLayout}>
      {size.width > 0 ? (
        <Contours
          width={size.width}
          height={size.height}
          rings={[
            { x: 320 * sx, y: 470 * sy, scales: [0.4, 0.9, 1.5, 2.2, 3, 3.9, 4.9] },
            { x: 30 * sx, y: 120 * sy, rotate: 140, scales: [0.7, 1.4, 2.2] },
          ]}
        />
      ) : null}

      <View style={[styles.header, { marginTop: insets.top + spacing['1'] }]}>
        <View style={styles.lockup}>
          <LogoCaseReversed size={spacing['6'] + spacing['1']} />
          <Text variant="heading" tone="mist" accessibilityRole="header">
            {APP_NAME.toLowerCase()}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => setNotice('Sign in comes in a later update. Your trips stay on this phone.')}
          style={styles.signIn}
        >
          <Text tone="mist" style={styles.signInText}>
            Sign in
          </Text>
        </Pressable>
      </View>

      <View style={styles.hero}>
        <Text variant="display" tone="mist" accessibilityRole="header">
          Packing for the whole crew,{' '}
          <Text variant="display" tone="flare">
            minus the thinking.
          </Text>
        </Text>
        <Text tone="on-ink-soft">Tell Scout where you&apos;re going and who&apos;s coming. It makes everyone&apos;s list.</Text>
      </View>

      <View style={styles.stageWrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.stage, { width: size.width || FRAME.width }]}>
          {DROPS.map((d) => (
            <Animated.View
              key={d.who}
              style={[
                styles.drop,
                { left: d.x * (sx || 1), top: d.y, backgroundColor: crewColors(d.crew).fill },
                still
                  ? { transform: [{ rotate: `${d.r}deg` }] }
                  : {
                      animationName: dropKeyframes(d),
                      animationDuration: LOOP,
                      animationDelay: `${d.delay}s`,
                      animationIterationCount: 'infinite',
                      animationFillMode: 'both',
                      animationTimingFunction: cubicBezier(0.5, 0, 0.2, 1),
                    },
              ]}
            >
              <View style={styles.dropDisc}>
                <Text variant="label" style={[styles.plain, { color: crewColors(d.crew).fill }]}>
                  {d.who}
                </Text>
              </View>
              <Text variant="small" style={styles.dropText}>
                {d.label}
              </Text>
            </Animated.View>
          ))}

          <Animated.View
            style={[
              styles.case,
              { left: ((size.width || FRAME.width) - CASE.width) / 2 },
              !still && {
                animationName: bob,
                animationDuration: '4s',
                animationIterationCount: 'infinite',
                animationTimingFunction: 'ease-in-out',
              },
            ]}
          >
            <View style={styles.handle} />
            <View style={styles.caseBody}>
              {RIBS.map(([crew, start, full]) => (
                <View key={crew} style={styles.ribTrack}>
                  <Animated.View
                    style={[
                      styles.rib,
                      { backgroundColor: crewColors(crew).fill },
                      !still && {
                        animationName: ribKeyframes(start, full),
                        animationDuration: LOOP,
                        animationIterationCount: 'infinite',
                        animationFillMode: 'both',
                        animationTimingFunction: cubicBezier(0.3, 1.4, 0.5, 1),
                      },
                    ]}
                  />
                </View>
              ))}
            </View>
            <View style={[styles.wheel, { left: 30 }]} />
            <View style={[styles.wheel, { left: 110 }]} />
          </Animated.View>

          <Animated.View
            style={[
              styles.ready,
              !still && {
                animationName: ready,
                animationDuration: LOOP,
                animationIterationCount: 'infinite',
                animationFillMode: 'both',
                animationTimingFunction: 'ease-out',
              },
            ]}
          >
            <Text variant="small" tone="mist" style={styles.readyText}>
              4 lists, packed.
            </Text>
          </Animated.View>
        </View>
      </View>

      <View style={[styles.panel, { paddingBottom: insets.bottom + spacing['4'] }]}>
        {notice ? <Toast message={notice} /> : null}
        <Button label="Plan a trip" variant="scout" wide trailingIcon={ArrowRight} onPress={() => router.push('/trips/new')} />
        <Text variant="small" tone="muted" style={styles.center}>
          No account needed. Save it once you like it.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.ink },
  header: {
    minHeight: spacing.input,
    marginLeft: spacing['6'],
    marginRight: spacing['3'],
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  signIn: { minHeight: spacing.touch, paddingHorizontal: spacing['3'], justifyContent: 'center' },
  signInText: { fontFamily: archivo('600') },
  hero: { marginTop: spacing['6'] + spacing['3'], marginHorizontal: spacing['6'], gap: spacing['4'] },
  stageWrap: { flex: 1, justifyContent: 'center', overflow: 'hidden' },
  stage: { height: STAGE_HEIGHT },
  plain: { textTransform: 'none', letterSpacing: 0 },
  drop: {
    position: 'absolute',
    height: spacing['6'] + spacing['4'],
    paddingLeft: spacing['2'] + 2,
    paddingRight: spacing['3'] + 2,
    borderRadius: radius.tag,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    shadowColor: color.ink,
    shadowOpacity: 0.35,
    shadowRadius: spacing['2'],
    shadowOffset: { width: 0, height: spacing['1'] + 2 },
    elevation: 6,
  },
  dropDisc: {
    width: spacing['4'] + spacing['1'],
    height: spacing['4'] + spacing['1'],
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropText: { fontFamily: archivo('600'), color: color.ink },
  case: { position: 'absolute', top: CASE.top, width: CASE.width, height: 130 },
  handle: {
    position: 'absolute',
    left: 50,
    top: 0,
    width: 50,
    height: 22,
    borderWidth: 6,
    borderBottomWidth: 0,
    borderColor: color.flare,
    borderTopLeftRadius: radius.control - 2,
    borderTopRightRadius: radius.control - 2,
  },
  caseBody: {
    position: 'absolute',
    top: 18,
    width: CASE.width,
    height: CASE.body,
    borderRadius: radius.card,
    backgroundColor: color.flare,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CASE.rib.gap,
  },
  ribTrack: {
    width: CASE.rib.width,
    height: CASE.rib.height,
    borderRadius: radius.tag,
    backgroundColor: color.ink,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  rib: { width: CASE.rib.width, height: CASE.rib.height, borderRadius: radius.tag, transformOrigin: '50% 100%' },
  wheel: { position: 'absolute', top: 120, width: 10, height: 10, borderRadius: radius.pill, backgroundColor: color.flare },
  ready: { position: 'absolute', left: 0, right: 0, top: 100 },
  readyText: { textAlign: 'center', fontFamily: archivo('700') },
  panel: {
    backgroundColor: color.mist,
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
    paddingTop: spacing['6'],
    paddingHorizontal: spacing['4'] + spacing['1'],
    gap: spacing['3'] + 2,
  },
  center: { textAlign: 'center' },
});
