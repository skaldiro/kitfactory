import { Stack } from 'expo-router';

import { DraftProvider } from '@/features/trip-draft/DraftProvider';
import { color } from '@/theme';

/** The new-trip flow shares one draft, kept on the phone until the trip is created or discarded (R12). */
export default function NewTripLayout() {
  return (
    <DraftProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.mist } }} />
    </DraftProvider>
  );
}
