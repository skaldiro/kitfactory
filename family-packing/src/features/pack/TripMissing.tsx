import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { IconButton } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { color, radius, spacing } from '@/theme';

/** S05 and S06 for a trip that isn't on this phone (deleted, or an old link). */
export function TripMissing() {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      <IconButton icon={ChevronLeft} label="All trips" onPress={() => router.replace('/')} />
      <View style={styles.card}>
        <Text variant="body-strong" accessibilityRole="header">
          Trip not found
        </Text>
        <Text tone="muted">It may have been deleted on this phone.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.mist, padding: spacing['screen-edge'], gap: spacing['4'] },
  card: { backgroundColor: color.card, borderRadius: radius.card, padding: spacing['4'], gap: spacing['2'] },
});
