import type { LucideIcon } from 'lucide-react-native';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text as RNText } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { archivo, color, components, iconSize, MAX_FONT_SCALE, motion, padding, spacing, textStyle, type } from '@/theme';

import { ICON_STROKE } from './IconButton';

export type ButtonVariant = 'scout' | 'primary' | 'secondary' | 'danger' | 'onDark' | 'ghostOnDark';

const tokenFor = {
  scout: components['button-scout'],
  primary: components['button-primary'],
  secondary: components['button-secondary'],
  danger: components['button-danger'],
  onDark: components['button-on-dark'],
  ghostOnDark: components['button-ghost-on-dark'],
} as const;

type Props = {
  label: string;
  onPress?: () => void;
  /**
   * Decision 29: `scout` (orange) only when the button hands work to Scout or
   * applies what Scout proposed, and at most one per screen. Every other main
   * button is `primary` on light screens and `onDark` on dark screens.
   */
  variant?: ButtonVariant;
  size?: 'regular' | 'small';
  disabled?: boolean;
  /** Fills the width of its container, as every main button at a screen's foot does. */
  wide?: boolean;
  /** An icon after the label, for example ArrowRight on "Continue". */
  trailingIcon?: LucideIcon;
  /** An icon before the label, for example Plus on "Plan a trip" (S01b). */
  leadingIcon?: LucideIcon;
  /**
   * Not ready yet but still tappable, so the screen can say what is missing
   * (S02-3): drawn as a card with an edge outline and muted text, so it reads
   * as waiting on any ground, and announced as dimmed.
   */
  inactive?: boolean;
  accessibilityHint?: string;
  /**
   * Working on it (S01d "Trying again…"): the leading icon turns, the button
   * is announced as busy, and taps are ignored until it settles.
   */
  busy?: boolean;
};

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'regular',
  disabled,
  wide,
  trailingIcon: Icon,
  leadingIcon: Lead,
  inactive,
  accessibilityHint,
  busy,
}: Props) {
  const token = tokenFor[variant] as {
    backgroundColor?: string;
    textColor: string;
    borderColor?: string;
    borderWidth?: number;
    rounded: number;
    height: number;
    typography: Parameters<typeof textStyle>[0];
  };
  const horizontal = padding(components['button-primary'].padding).paddingLeft;
  const textColor = inactive ? color.muted : token.textColor;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!inactive, busy: !!busy }}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      // Busy ignores taps but isn't dimmed: VoiceOver says busy, not unavailable.
      onPress={busy ? undefined : onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: inactive ? color.card : (token.backgroundColor ?? 'transparent'),
          borderColor: inactive ? color.edge : token.borderColor,
          borderWidth: inactive ? components['button-secondary'].borderWidth : (token.borderWidth ?? 0),
          borderRadius: token.rounded,
          minHeight: size === 'small' ? spacing.touch : token.height,
          paddingHorizontal: size === 'small' ? spacing['4'] : horizontal,
          opacity: pressed || disabled ? 0.85 : 1,
        },
        wide && styles.wide,
      ]}
    >
      {Lead ? (
        <Turning on={!!busy}>
          <Lead size={iconSize.regular} color={textColor} strokeWidth={ICON_STROKE} />
        </Turning>
      ) : null}
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={[textStyle(token.typography), { color: textColor }]}>{label}</RNText>
      {Icon ? <Icon size={iconSize.regular} color={textColor} strokeWidth={ICON_STROKE} /> : null}
    </Pressable>
  );
}

/** Turns its child once per scout-stage beat while `on`; reduced motion keeps it still (R20). */
function Turning({ on, children }: { on: boolean; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!on || reduced) {
      cancelAnimation(turn);
      turn.value = 0;
      return;
    }
    // DESIGN.md has no spinner beat; half of Scout's stage beat reads as busy without racing.
    turn.value = withRepeat(withTiming(1, { duration: motion['scout-stage'].duration / 2, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [on, reduced, turn]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value * 360}deg` }] }));
  return <Animated.View style={spin}>{children}</Animated.View>;
}

/**
 * Underlined text link, 14/600 (DESIGN.md, Button). Ink on light, mist on
 * dark, muted for a quiet one (S01e Archive), danger for Delete; never orange.
 */
export function TextLink({
  label,
  onPress,
  tone = 'ink',
  role = 'link',
  accessibilityLabel,
}: {
  label: string;
  onPress?: () => void;
  tone?: 'ink' | 'mist' | 'muted' | 'danger';
  /** `button` when it acts rather than goes somewhere (Archive, Restore). */
  role?: 'link' | 'button';
  /** When the visible label alone is unclear, for example "Change" in a list of rows. */
  accessibilityLabel?: string;
}) {
  return (
    <Pressable accessibilityRole={role} accessibilityLabel={accessibilityLabel} onPress={onPress} hitSlop={spacing['3']} style={styles.link}>
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={[type.small, styles.linkText, { color: color[tone] }]}>{label}</RNText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    gap: spacing['2'],
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
    // Larger text sizes grow the button instead of clipping its label (R19).
    paddingVertical: spacing['2'],
  },
  wide: { alignSelf: 'stretch' },
  link: { minHeight: spacing.touch, justifyContent: 'center' },
  linkText: {
    fontFamily: archivo('600'),
    textDecorationLine: 'underline',
  },
});
