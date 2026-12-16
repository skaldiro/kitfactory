/** Small pieces the new-trip screens share. */
import { router } from 'expo-router';
import { ChevronLeft, type LucideIcon } from 'lucide-react-native';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { IconButton, ICON_STROKE } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { archivo, color, components, iconSize, MAX_FONT_SCALE, radius, spacing, textStyle } from '@/theme';

/** Back, the step label, and an optional action on the right (S02, S04). */
export function StepHeader({
  step,
  backLabel = 'Back',
  onBack,
  right,
}: {
  step: string;
  backLabel?: string;
  onBack?: () => void;
  right?: React.ReactNode;
}) {
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')));
  return (
    <View style={styles.header}>
      <IconButton icon={ChevronLeft} label={backLabel} onPress={back} />
      <Text variant="label" tone="muted" style={styles.step}>
        {step}
      </Text>
      <View style={styles.right}>{right}</View>
    </View>
  );
}

/** A white card section with an uppercase label and an optional note on the right. */
export function Section({
  label,
  aside,
  children,
  gap = spacing['3'],
}: {
  label: string;
  aside?: string;
  children: React.ReactNode;
  gap?: number;
}) {
  return (
    <View style={[styles.card, { gap }]}>
      <SectionLabel label={label} aside={aside} />
      {children}
    </View>
  );
}

export function SectionLabel({ label, aside }: { label: string; aside?: string }) {
  return (
    <View style={styles.labelRow}>
      <Text variant="label" tone="muted" accessibilityRole="header">
        {label}
      </Text>
      {aside ? (
        <Text variant="label" tone="muted" style={styles.aside}>
          {aside}
        </Text>
      ) : null}
    </View>
  );
}

/** A quiet full-width action on mist, inside a card: "Add a stop", "Add someone". */
export function QuietButton({ label, icon: Icon, onPress }: { label: string; icon: LucideIcon; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.quiet, { opacity: pressed ? 0.85 : 1 }]}
    >
      <Icon size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
      <RNText maxFontSizeMultiplier={MAX_FONT_SCALE} style={[textStyle(components.chip.typography), styles.quietText]}>{label}</RNText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: spacing.input, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  step: { flex: 1, textAlign: 'center' },
  right: { minWidth: spacing.touch, alignItems: 'flex-end' },
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'] },
  labelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: spacing['2'] },
  aside: { textTransform: 'none', letterSpacing: 0 },
  quiet: {
    minHeight: spacing.touch,
    borderRadius: radius.control,
    backgroundColor: color.mist,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['2'],
  },
  quietText: { fontFamily: archivo('600'), color: color.ink },
});
