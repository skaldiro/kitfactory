import type { LucideIcon } from 'lucide-react-native';
import { useEffect, useRef } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { color, components, iconSize, radius, spacing } from '@/theme';

import { Button } from './Button';
import { ICON_STROKE } from './IconButton';
import { Text } from './Text';

type Props = {
  visible: boolean;
  icon: LucideIcon;
  /** Names the thing: "Discard this trip?" */
  title: string;
  /** One sentence on what happens and what stays. */
  body: string;
  go: string;
  back: string;
  /** Red go button and icon tint for permanent loss; ink for Sign out, which loses nothing. */
  danger?: boolean;
  onGo: () => void;
  onBack: () => void;
};

/**
 * C1 destructive confirm (spec 9): a card over the scrim with an icon disc,
 * title, body, a go button and a back button. Back is listed last but is the
 * safe choice; go fires once, so a double tap does nothing more.
 */
export function Confirm({ visible, icon: Icon, title, body, go, back, danger = true, onGo, onBack }: Props) {
  const insets = useSafeAreaInsets();
  const fired = useRef(false);
  // Each time the dialog opens, go may fire once again.
  useEffect(() => {
    if (visible) fired.current = false;
  }, [visible]);
  const goOnce = () => {
    if (fired.current) return;
    fired.current = true;
    onGo();
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onBack}>
      <View style={[styles.scrim, { backgroundColor: components.sheet.scrim }]}>
        <Pressable style={styles.flex} accessibilityRole="button" accessibilityLabel={back} onPress={onBack} />
        <View
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={[styles.card, { marginBottom: insets.bottom + spacing['3'] }]}
        >
          <View style={[styles.disc, { backgroundColor: danger ? color['danger-tint'] : color.mist }]}>
            <Icon size={iconSize.large} color={danger ? color.danger : color.ink} strokeWidth={ICON_STROKE} />
          </View>
          <View style={styles.words}>
            <Text variant="heading" accessibilityRole="header">
              {title}
            </Text>
            <Text tone="muted">{body}</Text>
          </View>
          <View style={styles.buttons}>
            <Button label={go} variant={danger ? 'danger' : 'primary'} wide onPress={goOnce} />
            <Button label={back} variant="secondary" wide onPress={onBack} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { flex: 1, justifyContent: 'flex-end' },
  card: {
    marginHorizontal: spacing['3'],
    backgroundColor: color.card,
    borderRadius: radius.card,
    paddingTop: spacing['6'],
    paddingHorizontal: spacing['4'] + spacing['1'],
    paddingBottom: spacing['4'] + spacing['1'],
    gap: spacing['4'],
  },
  disc: { width: spacing.input, height: spacing.input, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  words: { gap: spacing['2'] },
  buttons: { gap: spacing['2'], marginTop: spacing['1'] },
});
