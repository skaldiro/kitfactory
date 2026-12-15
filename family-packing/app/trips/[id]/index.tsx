import { useLocalSearchParams } from 'expo-router';

import { TripHomeScreen } from '@/features/pack/TripHomeScreen';

/** S05 Trip home (W4-02). */
export default function TripsIdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <TripHomeScreen tripId={id} />;
}
