/**
 * The stored shape of the new-trip draft (S02 to S04). Kept apart from
 * draft.ts so the store can validate drafts without importing the logic.
 */
import { arr, bool, int, isoDate, isoTime, nullable, obj, oneOf, str, uuid, type Infer } from '../../lib/schema';
import { ACTIVITIES, CREW_COLORS, STAY_TYPES, TRANSPORT } from '../model/vocab';

/** Kids' ages run 0 to 23 months, then 2 to 17 years (spec S02). Stored here in months. */
export const KID_MAX_MONTHS = 17 * 12;
/** A new kid's stepper starts at 5 yrs (spec S02). */
export const NEW_KID_MONTHS = 5 * 12;
export const NAME_MAX = 30;
export const PLACE_MAX = 120;
export const NOTE_MAX = 2000;
export const TRIP_NAME_MAX = 40;
export const STOPS_MAX = 20;

export const DraftStopSchema = obj({
  key: uuid(),
  place: str({ max: PLACE_MAX }),
  start: nullable(isoDate()),
  end: nullable(isoDate()),
});
export type DraftStop = Infer<typeof DraftStopSchema>;

export const DraftPersonSchema = obj({
  key: uuid(),
  /** The crew profile this row came from, or null for someone new on this trip. */
  crew_id: nullable(uuid()),
  name: str({ max: NAME_MAX }),
  kind: oneOf(['adult', 'child'] as const),
  /** Kids only; kept when switching back and forth. */
  months: int({ min: 0, max: KID_MAX_MONTHS }),
  color: oneOf(CREW_COLORS),
});
export type DraftPerson = Infer<typeof DraftPersonSchema>;

export const TripDraftSchema = obj({
  started_at: isoTime(),
  /** True once the person changed anything: Back then asks before discarding (R12). */
  touched: bool(),
  stops: arr(DraftStopSchema, { min: 1, max: STOPS_MAX }),
  people: arr(DraftPersonSchema),
  getting_there: arr(oneOf(TRANSPORT), { unique: true }),
  staying_in: arr(oneOf(STAY_TYPES), { unique: true }),
  activities: arr(oneOf(ACTIVITIES), { unique: true }),
  note: str({ max: NOTE_MAX }),
  /** Set when the person renames the trip on S04; null means the default name. */
  name: nullable(str({ max: TRIP_NAME_MAX })),
});
export type TripDraft = Infer<typeof TripDraftSchema>;
