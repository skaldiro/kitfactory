import type { LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text as RNText } from 'react-native';

import { archivo, color, components, iconSize, padding, spacing, textStyle, type } from '@/theme';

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
      accessibilityState={{ disabled: !!disabled || !!inactive }}
      accessibilityHint={accessibilityHint}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        {
          backgroundColor: inactive ? color.card : (token.backgroundColor ?? 'transparent'),
          borderColor: inactive ? color.edge : token.borderColor,
          borderWidth: inactive ? components['button-secondary'].borderWidth : (token.borderWidth ?? 0),
          borderRadius: token.rounded,
          height: size === 'small' ? spacing.touch : token.height,
          paddingHorizontal: size === 'small' ? spacing['4'] : horizontal,
          opacity: pressed || disabled ? 0.85 : 1,
        },
        wide && styles.wide,
      ]}
    >
      {Lead ? <Lead size={iconSize.regular} color={textColor} strokeWidth={ICON_STROKE} /> : null}
      <RNText style={[textStyle(token.typography), { color: textColor }]}>{label}</RNText>
      {Icon ? <Icon size={iconSize.regular} color={textColor} strokeWidth={ICON_STROKE} /> : null}
    </Pressable>
  );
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
}: {
  label: string;
  onPress?: () => void;
  tone?: 'ink' | 'mist' | 'muted' | 'danger';
  /** `button` when it acts rather than goes somewhere (Archive, Restore). */
  role?: 'link' | 'button';
}) {
  return (
    <Pressable accessibilityRole={role} onPress={onPress} hitSlop={spacing['3']} style={styles.link}>
      <RNText style={[type.small, styles.linkText, { color: color[tone] }]}>{label}</RNText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { flexDirection: 'row', gap: spacing['2'], alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  wide: { alignSelf: 'stretch' },
  link: { minHeight: spacing.touch, justifyContent: 'center' },
  linkText: {
    fontFamily: archivo('600'),
    textDecorationLine: 'underline',
  },
});
