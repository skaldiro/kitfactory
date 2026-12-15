import { useLocalSearchParams } from 'expo-router';

import { Placeholder } from '@/components/Placeholder';
import { RuleListPreview } from '@/features/list/RuleListViews';

/** S05 is built in W4-02; until then the placeholder shows the trip's rule list (W4-01). */
export default function TripsIdScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Placeholder route="/trips/[id]">
      <RuleListPreview tripId={id} />
    </Placeholder>
  );
}
