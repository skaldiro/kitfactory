import type { LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, Text as RNText, TextInput, View, type TextInputProps } from 'react-native';

import { archivo, color, components, iconSize, MAX_FONT_SCALE, padding, spacing, textStyle } from '@/theme';

import { ICON_STROKE } from './IconButton';

type FieldProps = Omit<TextInputProps, 'style' | 'placeholderTextColor'> & {
  /** Required: every field is named for screen readers, even when a visible label sits nearby. */
  accessibilityLabel: string;
  /** Place names read heavier than other fields (S02). */
  strong?: boolean;
  /** Multiline note with no box of its own, inside a card (S02 "Anything else?"). */
  bare?: boolean;
  /** Takes the free width in a row beside other controls (S10b bag name). */
  grow?: boolean;
};

/** Input: card, 1.5 edge outline (decision 35), ink when focused, 48 tall. */
export function TextField({ strong, bare, grow, onFocus, onBlur, ...rest }: FieldProps) {
  const token = components.input;
  const [focused, setFocused] = useState(false);
  return (
    <TextInput maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...rest}
      placeholderTextColor={color.muted}
      onFocus={(e) => {
        setFocused(true);
        onFocus?.(e);
      }}
      onBlur={(e) => {
        setFocused(false);
        onBlur?.(e);
      }}
      style={[
        textStyle(token.typography),
        // A line height on a one-line TextInput pushes the text below centre on iOS.
        !bare && { lineHeight: undefined },
        { color: token.textColor },
        strong && { fontFamily: archivo('600') },
        grow && styles.grow,
        bare
          ? styles.bare
          : [
              padding(token.padding),
              {
                minHeight: token.height,
                backgroundColor: token.backgroundColor,
                borderColor: focused ? token.focusBorderColor : token.borderColor,
                borderWidth: token.borderWidth,
                borderRadius: token.rounded,
              },
            ],
      ]}
    />
  );
}

type SegmentedProps<T extends string> = {
  /** Names the group, for example "Leo: adult or kid". */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  /** Stretch across the row, segments sharing the width (S07, S07b Shopping). */
  fill?: boolean;
  /** On a mist screen the track is card white (S01e tabs); in sheets it stays mist. */
  onMist?: boolean;
};

/** Segmented: a mist track, the chosen segment in ink. Each segment reports whether it is selected. */
export function Segmented<T extends string>({ label, options, value, onChange, fill, onMist }: SegmentedProps<T>) {
  const token = components.segmented;
  const inner = token.height - token.padding * 2;
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.track, fill && styles.trackFill, { minHeight: token.height, padding: token.padding, borderRadius: token.rounded, backgroundColor: onMist ? color.card : token.backgroundColor }]}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, checked: on }}
            accessibilityLabel={option.label}
            onPress={() => onChange(option.value)}
            hitSlop={(spacing.touch - inner) / 2}
            style={[
              styles.segment,
              fill && styles.segmentFill,
              { minHeight: inner, borderRadius: token.rounded - token.padding, backgroundColor: on ? color.ink : 'transparent' },
            ]}
          >
            <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={[textStyle(components.chip.typography), styles.segmentText, { color: on ? color.mist : color.ink }]}>
              {option.label}
            </RNText>
          </Pressable>
        );
      })}
    </View>
  );
}

type StepperProps = {
  /** Names the group, for example "Age of Leo". */
  label: string;
  value: string;
  onMinus: () => void;
  onPlus: () => void;
  canMinus: boolean;
  canPlus: boolean;
  minusLabel: string;
  plusLabel: string;
  minusIcon: LucideIcon;
  plusIcon: LucideIcon;
};

/**
 * Stepper: minus, the value, plus, on a mist track 44 tall. An end it can't
 * pass shows its icon in edge. Screen readers get one adjustable control
 * ("Age of Leo, 3 yrs"; swipe up or down to change it) instead of three stops.
 */
export function Stepper(props: StepperProps) {
  const token = components.stepper;
  const { minusIcon: Minus, plusIcon: Plus } = props;
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={props.label}
      accessibilityValue={{ text: props.value }}
      accessibilityActions={[
        { name: 'increment', label: props.plusLabel },
        { name: 'decrement', label: props.minusLabel },
      ]}
      onAccessibilityAction={(e) => {
        if (e.nativeEvent.actionName === 'increment' && props.canPlus) props.onPlus();
        if (e.nativeEvent.actionName === 'decrement' && props.canMinus) props.onMinus();
      }}
      style={[styles.stepper, { minHeight: token.height, borderRadius: token.rounded, backgroundColor: token.backgroundColor }]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.minusLabel}
        accessibilityState={{ disabled: !props.canMinus }}
        disabled={!props.canMinus}
        onPress={props.onMinus}
        style={styles.stepButton}
      >
        <Minus size={iconSize.regular} color={props.canMinus ? color.ink : color.edge} strokeWidth={ICON_STROKE} />
      </Pressable>
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} accessibilityLiveRegion="polite" style={[textStyle(components['button-primary'].typography), styles.stepValue]}>
        {props.value}
      </RNText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={props.plusLabel}
        accessibilityState={{ disabled: !props.canPlus }}
        disabled={!props.canPlus}
        onPress={props.onPlus}
        style={styles.stepButton}
      >
        <Plus size={iconSize.regular} color={props.canPlus ? color.ink : color.edge} strokeWidth={ICON_STROKE} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  bare: { minHeight: spacing.button + spacing['6'], padding: 0, textAlignVertical: 'top' },
  track: { flexDirection: 'row', alignSelf: 'flex-start' },
  trackFill: { alignSelf: 'stretch' },
  segment: { minWidth: spacing.button, paddingHorizontal: spacing['2'], alignItems: 'center', justifyContent: 'center' },
  segmentFill: { minWidth: 0, flex: 1 },
  segmentText: { fontFamily: archivo('600') },
  stepper: { flexDirection: 'row', alignItems: 'center' },
  stepButton: { width: spacing.touch, height: spacing.touch, alignItems: 'center', justifyContent: 'center' },
  stepValue: { minWidth: spacing.button + spacing['1'], textAlign: 'center', color: color.ink },
});
