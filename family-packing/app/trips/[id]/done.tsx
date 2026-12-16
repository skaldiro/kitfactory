import { useLocalSearchParams } from 'expo-router';

import { DoneScreen } from '@/features/trips/DoneScreen';

/** D1 All packed (W5-04). */
export default function TripsIdDoneScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DoneScreen tripId={id} />;
}
