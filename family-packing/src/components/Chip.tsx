import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { color, components, crewColors, type CrewName, MAX_FONT_SCALE, padding, spacing, textStyle } from '@/theme';

type Props = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** A person chip (S07b For) leads with their crew dot; Shared's dot turns mist when selected. */
  crew?: CrewName | 'shared';
};

/** One chip style: 40 tall, edge outline, ink when selected (DESIGN.md, Chip). */
export function Chip({ label, selected = false, onPress, crew }: Props) {
  const chip = components.chip;
  const on = components['chip-selected'];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={(spacing.touch - chip.height) / 2}
      style={[
        styles.base,
        crew && styles.withDot,
        padding(chip.padding),
        {
          minHeight: chip.height,
          borderRadius: chip.rounded,
          borderWidth: chip.borderWidth,
          borderColor: selected ? on.backgroundColor : chip.borderColor,
          backgroundColor: selected ? on.backgroundColor : chip.backgroundColor,
        },
      ]}
    >
      {crew ? (
        <View
          style={[styles.dot, { backgroundColor: selected && crew === 'shared' ? color.mist : crewColors(crew).fill }]}
        />
      ) : null}
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={[textStyle(chip.typography), { color: selected ? color.mist : chip.textColor }]}>
        {label}
      </RNText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { justifyContent: 'center', alignSelf: 'flex-start' },
  withDot: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  dot: { width: spacing['3'], height: spacing['3'], borderRadius: spacing['3'] / 2 },
});
