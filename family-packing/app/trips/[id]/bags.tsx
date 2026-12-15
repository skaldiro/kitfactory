import { useLocalSearchParams } from 'expo-router';

import { BagsScreen } from '@/features/pack/BagsScreen';

/** S10 Bags with S10b Bag setup (W5-03). */
export default function TripsIdBagsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <BagsScreen tripId={id} />;
}
