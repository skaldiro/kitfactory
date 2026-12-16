/**
 * Opens D1 when packing the last line makes the whole trip done (D1 rules,
 * D1-1), from any screen that packs: S06 and S10. Records the day on the trip
 * so it opens at most once a day. A trip that is already packed when the
 * screen opens doesn't open it.
 */
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';

import { motion } from '@/theme';

import type { ItemLine } from '../model/entities';
import type { Store } from '../store/store';
import { todayOn } from '../trip-draft/dates';
import { markDoneShown } from './actions';
import { allPacked, opensDone } from './trips';

/** A beat for the check mark to land before D1 slides in. */
const DELAY = motion.check.duration + motion.sheet.duration;

export function useAllPackedOpensDone(store: Store, tripId: string, shownOn: string | null, lines: readonly ItemLine[]) {
  const was = useRef<boolean | null>(null);
  const shown = useRef(shownOn);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A reload brings the stored day, for example after S10 opened D1 and S06 regains focus.
  useEffect(() => {
    if (shownOn && (!shown.current || shownOn > shown.current)) shown.current = shownOn;
  }, [shownOn]);

  useEffect(() => {
    const now = allPacked(lines);
    const before = was.current;
    was.current = now;
    // Unpacked again (Undo) before D1 opened: it doesn't open.
    if (!now && timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const today = todayOn(new Date());
    if (before === null || !opensDone(before, now, shown.current, today)) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      shown.current = today;
      void markDoneShown(store, tripId, today).catch(() => undefined);
      router.push({ pathname: '/trips/[id]/done', params: { id: tripId } });
    }, DELAY);
  }, [store, tripId, lines]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
}
