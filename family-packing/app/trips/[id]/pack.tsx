import { useLocalSearchParams } from 'expo-router';

import { PackScreen } from '@/features/pack/PackScreen';
import { FILTERS, type Filter } from '@/features/pack/workspace';

/** S06 Packing workspace and S06b collapsed header (W4-02). `person` and `filter` come from S05. */
export default function TripsIdPackScreen() {
  const { id, person, filter } = useLocalSearchParams<{ id: string; person?: string; filter?: string }>();
  const known = FILTERS.find((f) => f.key === filter)?.key as Filter | undefined;
  return <PackScreen tripId={id} person={person} filter={known} />;
}
