/**
 * The stored shape of the new-trip draft (S02 to S04). Kept apart from
 * draft.ts so the store can validate drafts without importing the logic.
 */
import { arr, bool, int, isoDate, isoTime, nullable, num, obj, oneOf, opt, str, uuid, type Infer } from '../../lib/schema';
import { PlaceSchema } from '../model/entities';
import { ACTIVITIES, CATEGORIES, CREW_COLORS, FACT_KEYS, STAY_TYPES, TRANSPORT } from '../model/vocab';

/** Kids' ages run 0 to 23 months, then 2 to 17 years (spec S02). Stored here in months. */
export const KID_MAX_MONTHS = 17 * 12;
/** A new kid's stepper starts at 5 yrs (spec S02). */
export const NEW_KID_MONTHS = 5 * 12;
export const NAME_MAX = 30;
export const PLACE_MAX = 120;
export const NOTE_MAX = 2000;
export const TRIP_NAME_MAX = 40;
export const STOPS_MAX = 20;

/**
 * The place a parent picked for a stop (W6-08, issue #64), as the stop will
 * keep it. It belongs to the text it was picked for: typing clears it.
 */
export const DraftPickSchema = obj({
  place: PlaceSchema,
  /** What the suggestion row said ("City in Tuscany, Italy"), shown under the picked place. */
  detail: str({ max: 120 }),
  /** "Where in Italy?" is asked once, after a country, region or county: true once answered or skipped. */
  where_asked: bool(),
});
export type DraftPick = Infer<typeof DraftPickSchema>;

export const DraftStopSchema = obj({
  key: uuid(),
  place: str({ max: PLACE_MAX }),
  start: nullable(isoDate()),
  end: nullable(isoDate()),
  /** Absent in drafts saved before W6-08. */
  pick: opt(nullable(DraftPickSchema)),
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

// What Scout read and asked (W6-02) ------------------------------------------

/** A stop or person by its draft key, so the answer survives reordering and removal. */
export const DraftAboutSchema = obj({ stop_key: opt(uuid()), person_key: opt(uuid()) });
export type DraftAbout = Infer<typeof DraftAboutSchema>;

/** J1's reading of the note: shown as Scout caught chips (S02), saved with the trip. */
export const DraftReadSchema = obj({
  /** The note and the stops' place text as read; a change makes the reading stale. */
  note: str({ max: NOTE_MAX }),
  stops: arr(str({ max: PLACE_MAX })),
  run_id: uuid(),
  facts: arr(
    obj({
      key: oneOf(FACT_KEYS),
      value: arr(str({ min: 1 }), { min: 1, unique: true }),
      about: opt(DraftAboutSchema),
      evidence: str({ max: 60 }),
    }),
  ),
  places: arr(
    obj({
      stop_key: uuid(),
      place_text: str({ max: PLACE_MAX }),
      label: str({ min: 1, max: 80 }),
      country: str({ pattern: /^[A-Z]{2}$/ }),
      lat: num({ min: -90, max: 90 }),
      lon: num({ min: -180, max: 180 }),
    }),
  ),
  items: arr(
    obj({
      /** A person's draft key, or null for Shared. */
      owner_key: nullable(uuid()),
      name: str({ min: 1, max: 60 }),
      category: nullable(oneOf(CATEGORIES)),
      need: int({ min: 1, max: 99 }),
    }),
  ),
});
export type DraftRead = Infer<typeof DraftReadSchema>;

/** One S03 question and where the person is with it. */
export const DraftQuestionSchema = obj({
  fact: oneOf(FACT_KEYS),
  about: opt(DraftAboutSchema),
  because: str({ min: 1, max: 100 }),
  text: str({ min: 1, max: 120 }),
  options: arr(obj({ label: str({ min: 1, max: 40 }), value: str({ min: 1 }) }), { min: 2, max: 4 }),
  skip_value: str({ min: 1 }),
  /** open until answered or skipped; a skip saves `skip_value` as Scout's assumption. */
  state: oneOf(['open', 'answered', 'skipped'] as const),
  answer: nullable(str({ min: 1 })),
});
export type DraftQuestion = Infer<typeof DraftQuestionSchema>;

/** J2's questions, or the fallback set when Scout couldn't help (S03). */
export const DraftAskSchema = obj({
  /** A fingerprint of the trip the questions were asked for; a change asks again. */
  basis: str({ min: 1, max: 40 }),
  run_id: nullable(uuid()),
  source: oneOf(['scout', 'fallback'] as const),
  questions: arr(DraftQuestionSchema, { max: 6 }),
  /** Facts Scout assumed without asking: dashed on S04. */
  assumed: arr(
    obj({
      key: oneOf(FACT_KEYS),
      value: arr(str({ min: 1 }), { min: 1, unique: true }),
      about: opt(DraftAboutSchema),
      reason: str({ min: 1, max: 100 }),
    }),
  ),
  trip_names: arr(str({ min: 1, max: TRIP_NAME_MAX }), { max: 3 }),
});
export type DraftAsk = Infer<typeof DraftAskSchema>;

export const DraftScoutSchema = obj({
  read: nullable(DraftReadSchema),
  /** Scout caught chips removed with one tap: Scout ignores them (S02). */
  dismissed: arr(str({ min: 1 })),
  ask: nullable(DraftAskSchema),
  /** Which of Scout's trip names S04 shows; tapping the name cycles it (R15). */
  name_pick: int({ min: 0, max: 2 }),
});
export type DraftScout = Infer<typeof DraftScoutSchema>;

export const NO_SCOUT: DraftScout = { read: null, dismissed: [], ask: null, name_pick: 0 };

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
  /** Absent in drafts saved before W6-02. */
  scout: opt(DraftScoutSchema),
});
export type TripDraft = Infer<typeof TripDraftSchema>;
