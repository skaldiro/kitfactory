import { useLocalSearchParams } from 'expo-router';

import { Placeholder } from '@/components/Placeholder';
import { RuleListBuild } from '@/features/list/RuleListViews';

/** S04b is built in W7-02; until then the placeholder runs the rule-list step (W4-01). */
export default function TripsNewGeneratingScreen() {
  const { trip } = useLocalSearchParams<{ trip?: string }>();
  return (
    <Placeholder route="/trips/new/generating">
      <RuleListBuild tripId={trip} />
    </Placeholder>
  );
}
