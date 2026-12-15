/**
 * The Q20 check for catalog v1 (spec 4.1.5): every item packed on Daniel's
 * 5 test trips (eval/trips/01 to 05) traces back to a line the rule list
 * makes for that trip, or is a custom item, or is not a list item at launch.
 * src/features/list/trips.test.ts runs the list generator (W4-01) on every
 * trip here and checks each line; every file in eval/trips needs a trip here.
 *
 * The facts are what the app would know after S02, S03 and S09b for that
 * trip; usual weather is what the trip file says, as a climate band.
 * Selman's 5 trips (W2-11) and the 10 from other families (W2-12) are
 * checked against the catalog in W7-03.
 */
import type { LaundryPlan } from '../model/quantity';
import type { AgeBand, ClimateBand, FactKey, PackingStyle } from '../model/vocab';

/** A trip line maps to catalog items, a custom item, or nothing on the list. */
export type TraceRef =
  /** A catalog id; with `need`, the rule's quantity for this owner is checked too. */
  | string
  | { id: string; need: number }
  /** A custom item (typed by the parent or added by Scout from the note). */
  | { custom: string }
  /** Not a list line at launch. */
  | { outside: string };

/** `owners` is a person's name, several joined by "+", or "Shared". */
export type TraceLine = { owners: string; packed: string; refs: TraceRef[] };

export type Facts = Partial<Record<FactKey, readonly string[]>>;

export type TracePerson = { name: string; band: AgeBand; facts?: Facts };

export type TraceTrip = {
  file: string;
  nights: number;
  style: PackingStyle;
  facts: Facts;
  climate: ClimateBand[];
  wetDaysPerWeek: number;
  /** Each stop's country (ISO 3166-1 alpha-2), for passports and plug adapters. */
  countries: string[];
  laundry: LaundryPlan;
  people: TracePerson[];
  lines: TraceLine[];
  /** Catalog items the rule list adds that the family did not pack or want; checked to be on the list. */
  excess: { id: string; why: string }[];
  /** Catalog items the rule list must leave off this trip (W3-04 review fixes); checked to be absent. */
  absent: { id: string; why: string }[];
};

const L = (owners: string, packed: string, ...refs: TraceRef[]): TraceLine => ({ owners, packed, refs });
const BAGS = { outside: 'Bags are not items; S10b bags are made by hand (spec 4.1.2, Luggage)' };
const ADULTS: TracePerson[] = [
  { name: 'Dad', band: 'adult' },
  { name: 'Mom', band: 'adult' },
];

export const TRACE_V1: TraceTrip[] = [
  {
    file: '01-guadalajara-jun-2026.md',
    nights: 3,
    style: 'light',
    facts: { getting_there: ['flying'], staying_in: ['hotel'], laundry: ['none'], doing: ['sightseeing', 'event'] },
    climate: ['warm'],
    wetDaysPerWeek: 4,
    countries: ['MX'],
    laundry: { kind: 'none' },
    people: [
      ...ADULTS,
      {
        name: 'Milo',
        band: '1to2',
        facts: { travels_with: ['stroller', 'car_seat', 'blackout_shade'], getting_around: ['stroller'], sleeping: ['crib_there'] },
      },
    ],
    lines: [
      L('Dad+Mom', '4 warm-weather outfits', 'clothing-tops', 'clothing-bottoms', 'clothing-underwear', 'clothing-socks'),
      L('Dad+Mom', '1 to 2 extra t-shirts (unused)', 'clothing-tops'),
      L('Dad+Mom', '4 soccer jerseys', { custom: 'For the World Cup match; Scout adds it from the note' }),
      L('Dad+Mom', '1 pair of shoes', 'clothing-shoes'),
      L('Dad+Mom', 'Sunglasses', 'clothing-sunglasses'),
      L('Dad+Mom+Milo', 'Hats', 'clothing-sun-hat'),
      L('Dad+Mom', 'Toiletries', 'toiletries-kit', 'toiletries-toothbrush', 'toiletries-toothpaste'),
      L('Shared', 'Sunscreen', 'toiletries-sunscreen'),
      L('Shared', 'Umbrella (missing)', 'other-umbrella'),
      L('Dad', 'Personal medicines', 'toiletries-medicines'),
      L('Dad+Mom', 'Phone chargers', 'travel-phone-charger'),
      L('Shared', '3 passports', { id: 'travel-passports', need: 3 }),
      L('Milo', '5 outfits', { id: 'clothing-outfits', need: 5 }),
      L('Milo', 'About 20 diapers', { id: 'toiletries-diapers', need: 20 }),
      L('Milo', 'Wipes', 'toiletries-wipes'),
      L('Milo', 'Formula', { custom: 'Milo is 12 months: formula is an under-1 item; past 1 Scout adds it from the note (W3-04 gap)' }),
      L('Milo', 'A few bottles', { custom: 'As formula: bottles are under-1 only (W3-04 gap)' }),
      L('Milo', 'Fruit snacks', 'other-kid-snacks'),
      L('Milo', 'A few toys', 'sleep-toys'),
      L('Milo', 'Diaper bag', 'travel-diaper-bag'),
      L('Milo', 'Travel stroller', 'travel-stroller'),
      L('Milo', 'Car seat (checked, used in taxis)', { id: 'travel-car-seat', need: 1 }),
      L('Milo', 'Blackout cover for the hotel crib', 'sleep-blackout-shade'),
      L('Milo', 'Sound machine', 'sleep-sound-machine'),
    ],
    excess: [{ id: 'clothing-rain-jacket', why: 'Not packed; the family wished for rain gear (umbrella missing)' }],
    absent: [{ id: 'travel-plug-adapter', why: 'Mexico takes US plugs (#62 item 4)' }],
  },
  {
    file: '02-south-lake-tahoe-feb-2026.md',
    nights: 3,
    style: 'ready',
    facts: {
      getting_there: ['driving'],
      staying_in: ['rental'],
      laundry: ['none'],
      doing: ['skiing'],
      ski_gear: ['own'],
    },
    climate: ['cold'],
    wetDaysPerWeek: 2,
    countries: ['US'],
    laundry: { kind: 'none' },
    people: [
      { name: 'Dad', band: 'adult' },
      { name: 'Mom', band: 'adult' },
      {
        name: 'Milo',
        band: 'under1',
        facts: {
          travels_with: ['stroller', 'car_seat', 'travel_crib', 'blackout_shade', 'high_chair'],
          sleeping: ['travel_crib'],
        },
      },
    ],
    lines: [
      L('Dad+Mom', 'A few cold-weather outfits', 'clothing-tops', 'clothing-bottoms', 'clothing-warm-layers', 'clothing-warm-coat'),
      L('Dad+Mom', 'Lounge clothes', 'clothing-lounge'),
      L('Dad+Mom', 'Snowboard and boots (Mom unused)', 'activities-skis'),
      L('Dad+Mom', 'Helmet (Mom unused)', 'activities-helmet'),
      L('Dad+Mom', 'Goggles (Mom unused)', 'activities-goggles'),
      L('Dad+Mom', 'Ski jacket (Mom unused)', 'activities-ski-jacket'),
      L('Dad+Mom', 'Ski bib or pants (Mom unused)', 'activities-ski-pants'),
      L('Dad+Mom', '2 base layers (Mom unused)', { id: 'clothing-base-layers', need: 2 }),
      L('Dad+Mom', 'Gloves (Mom unused)', 'clothing-gloves'),
      L('Dad+Mom', 'Small hydration pack (Mom unused)', 'activities-hydration-pack'),
      L('Dad+Mom', 'Headphones (Mom unused)', 'travel-headphones'),
      L('Dad+Mom', 'Wool socks (Mom unused)', 'clothing-warm-socks'),
      L('Dad+Mom', 'Snacks and protein bars (Mom unused)', 'travel-snacks'),
      L('Dad+Mom+Milo', '1 beanie', 'clothing-winter-hat'),
      L('Dad+Mom', 'Sunglasses', 'clothing-sunglasses'),
      L('Milo', '4 to 5 outfits', { id: 'clothing-outfits', need: 5 }),
      L('Milo', 'A few warm layers', 'clothing-warm-layers'),
      L('Milo', '1 puffy snow bodysuit', 'clothing-snowsuit'),
      L('Milo', 'Mittens', 'clothing-gloves'),
      L('Milo', 'Regular socks', 'clothing-socks'),
      L('Milo', 'About 20 diapers', { id: 'toiletries-diapers', need: 20 }),
      L('Milo', 'Wipes', 'toiletries-wipes'),
      L('Milo', 'Pack and play', 'sleep-travel-crib'),
      L('Milo', 'Blackout cover', 'sleep-blackout-shade'),
      L('Milo', 'Sound machine', 'sleep-sound-machine'),
      L('Milo', 'Car seat', { id: 'travel-car-seat', need: 1 }),
      L('Milo', 'Stroller', 'travel-stroller'),
      L('Milo', 'Stroller weather cover', 'travel-stroller-cover'),
      L('Milo', 'Formula', 'other-formula'),
      L('Milo', 'Bottles', 'other-bottles'),
      L('Milo', 'A little baby food', 'other-baby-food'),
      L('Milo', 'Portable feeding chair', 'other-feeding-chair'),
      L('Shared', 'Car snacks', 'travel-snacks'),
      L('Shared', 'Roof ski rack (installed before the trip)', { outside: 'Fitted to the car before the trip, not packed' }),
      L('Shared', 'Snow brush and scraper (missing)', 'travel-snow-brush'),
      L('Shared', 'Several board games (not all played)', 'sleep-games'),
    ],
    excess: [
      { id: 'activities-skis', why: 'Mom\'s gear went unused: "doing skiing" is a trip fact, so every adult gets ski gear (W3-04 gap)' },
    ],
    absent: [
      { id: 'travel-passports', why: 'A trip inside the US (decision 42)' },
      { id: 'travel-plug-adapter', why: 'A trip inside the US' },
    ],
  },
  {
    file: '03-japan-fiji-jun-2024.md',
    nights: 16,
    style: 'balanced',
    facts: {
      getting_there: ['flying', 'train'],
      staying_in: ['hotel'],
      laundry: ['once'],
      doing: ['sightseeing', 'swimming', 'nice_dinners'],
    },
    climate: ['warm'],
    wetDaysPerWeek: 3,
    countries: ['JP', 'FJ'],
    laundry: { kind: 'once', washDay: 7 },
    people: ADULTS,
    lines: [
      L('Dad+Mom', 'Several pairs of shorts', 'clothing-bottoms'),
      L('Dad+Mom', 'Many shirts', 'clothing-tops'),
      L('Mom', 'Some dresses', 'clothing-bottoms'),
      L('Dad+Mom', '1 to 2 pairs of shoes', 'clothing-shoes', 'clothing-shoes-spare'),
      L('Shared', 'Sunscreen', 'toiletries-sunscreen'),
      L('Dad+Mom', 'Sunglasses', 'clothing-sunglasses'),
      L('Dad+Mom', 'Phone chargers', 'travel-phone-charger'),
      L('Dad', 'Tablet', 'travel-tablet'),
      L('Dad+Mom', '1 to 2 nicer outfits', 'clothing-dressy-outfit'),
      L('Dad+Mom', 'Swimsuits', 'activities-swimsuit'),
      L('Dad+Mom', 'Cover-ups', 'activities-cover-up'),
      L('Dad+Mom', 'Sandals or flip-flops', 'clothing-sandals'),
      L('Dad+Mom', 'Hats', 'clothing-sun-hat'),
      L('Dad+Mom', 'Refillable water bottles', 'activities-water-bottle'),
      L('Dad+Mom', 'Toiletries', 'toiletries-kit', 'toiletries-toothbrush', 'toiletries-toothpaste'),
      L('Dad+Mom', 'Personal medicines', 'toiletries-medicines'),
      L('Shared', '2 passports', { id: 'travel-passports', need: 2 }),
      L('Shared', '2 plug adapters', 'travel-plug-adapter'),
      L('Shared', '1 large checked suitcase', BAGS),
      L('Dad+Mom', '1 backpack', 'activities-day-pack'),
      L('Shared', 'Spare room in the suitcase for shopping', BAGS),
      L('Shared', '1 small duffel (bought on the trip for shopping)', 'other-extra-bag'),
    ],
    excess: [
      { id: 'other-umbrella', why: 'Not brought, not missed' },
      { id: 'other-laundry-kit', why: 'Not on the list; the laundromat had what they needed' },
    ],
    absent: [{ id: 'toiletries-kids-bath', why: 'No child on the trip (#62 item 8)' }],
  },
  {
    file: '04-turkey-greece-sep-2026.md',
    nights: 15,
    style: 'ready',
    facts: {
      getting_there: ['flying', 'ferry'],
      staying_in: ['hotel'],
      laundry: ['once'],
      doing: ['sightseeing', 'beach', 'swimming', 'event'],
      dress_code: ['formal'],
    },
    climate: ['warm'],
    wetDaysPerWeek: 0,
    countries: ['TR', 'GR'],
    laundry: { kind: 'once', washDay: 7 },
    people: [
      ...ADULTS,
      {
        name: 'Milo',
        band: '1to2',
        facts: {
          travels_with: ['stroller', 'car_seat', 'travel_crib', 'blackout_shade'],
          getting_around: ['stroller'],
          sleeping: ['travel_crib'],
        },
      },
    ],
    lines: [
      L('Dad+Mom', 'Lots of warm-weather outfits (Mom: some never worn)', 'clothing-tops', 'clothing-bottoms', 'clothing-underwear', 'clothing-socks'),
      L('Milo', 'Lots of warm-weather outfits', { id: 'clothing-outfits', need: 8 }),
      L('Dad+Mom', 'Suit; midi dress (wedding)', 'clothing-formal-outfit'),
      L('Milo', 'Simple dressy outfit (wedding)', 'clothing-dressy-outfit'),
      L('Dad+Mom', 'Dress shoes; heels', 'clothing-dressy-shoes'),
      L('Dad+Mom', '2 to 3 nicer outfits', { id: 'clothing-dressy-outfit', need: 3 }),
      L('Dad+Mom', '2 to 3 pairs of shoes', 'clothing-shoes', 'clothing-shoes-spare', 'clothing-sandals'),
      L('Milo', '1 pair of shoes', 'clothing-shoes'),
      L('Dad+Mom+Milo', '1 simple jacket', 'clothing-light-layer'),
      L('Dad+Mom', 'Swimsuits', 'activities-swimsuit'),
      L('Milo', 'Swimsuit and swim diapers', 'activities-swimsuit', 'activities-swim-diapers'),
      L('Milo', 'Sun hat and sun gear', 'clothing-sun-hat', 'activities-sun-shirt'),
      L('Dad+Mom', 'Hats', 'clothing-sun-hat'),
      L('Dad+Mom', 'Sunglasses', 'clothing-sunglasses'),
      L('Shared', 'Sunscreen', 'toiletries-sunscreen'),
      L('Dad+Mom', 'Toiletries', 'toiletries-kit', 'toiletries-toothbrush', 'toiletries-toothpaste'),
      L('Milo', 'Toiletries (his share)', 'toiletries-toothbrush'),
      L('Dad+Mom+Milo', 'Personal medicines', 'toiletries-medicines'),
      L('Dad+Mom', 'Phone chargers', 'travel-phone-charger'),
      L('Shared', 'Plug adapters', { id: 'travel-plug-adapter', need: 2 }),
      L('Shared', '3 passports', { id: 'travel-passports', need: 3 }),
      L('Dad', 'Tablet', 'travel-tablet'),
      L('Milo', 'About 80 diapers (about 15 left over)', { id: 'toiletries-diapers', need: 80 }),
      L('Milo', 'Wipes', { id: 'toiletries-wipes', need: 2 }),
      L('Milo', 'Sippy cups', 'other-cups'),
      L('Milo', 'Bib (unused)', 'other-bibs'),
      L('Milo', 'About 30 fruit snack pouches (unused)', 'other-kid-snacks'),
      L('Milo', 'Baby toys (some unused)', 'sleep-toys'),
      L('Milo', 'Sound machine', 'sleep-sound-machine'),
      L('Milo', 'Travel stroller', 'travel-stroller'),
      L('Milo', 'Pack and play (checked)', 'sleep-travel-crib'),
      L('Milo', 'Blackout tent', 'sleep-blackout-shade'),
      L('Milo', 'Car seat (checked)', { id: 'travel-car-seat', need: 1 }),
      L('Shared', '2 large checked suitcases, 1 carry-on', BAGS),
      L('Milo', '1 diaper bag', 'travel-diaper-bag'),
      L('Dad', '1 backpack', 'activities-day-pack'),
    ],
    excess: [],
    absent: [],
  },
  {
    file: '05-barranquilla-dec-2026.md',
    nights: 8,
    style: 'balanced',
    facts: {
      getting_there: ['flying'],
      staying_in: ['hotel', 'family_friends'],
      laundry: ['weekly'],
      doing: ['beach', 'swimming', 'nice_dinners'],
      car_seats: ['not_needed'],
    },
    climate: ['warm'],
    wetDaysPerWeek: 1,
    countries: ['US', 'CO'],
    laundry: { kind: 'every', days: 7 },
    people: [
      ...ADULTS,
      {
        name: 'Milo',
        band: '1to2',
        facts: { travels_with: ['stroller', 'blackout_shade'], getting_around: ['stroller'], sleeping: ['crib_there'] },
      },
    ],
    lines: [
      L('Dad+Mom', '4 tops', 'clothing-tops'),
      L('Dad+Mom', '3 shorts or skirts', { id: 'clothing-bottoms', need: 3 }),
      L('Dad+Mom', '1 travel outfit with a light layer', 'clothing-travel-outfit', 'clothing-light-layer'),
      L('Dad', '8 underwear (corrected from 5)', { id: 'clothing-underwear', need: 8 }),
      L('Mom', 'About 7 underwear (corrected from 5)', 'clothing-underwear'),
      L('Dad+Mom', 'Socks (Dad 5 to 6, Mom 3)', 'clothing-socks'),
      L('Dad+Mom', '2 sleep sets', 'clothing-pajamas'),
      L('Dad+Mom', '2 swimsuits', 'activities-swimsuit', 'activities-swimsuit-second'),
      L('Mom', '1 to 2 shawls for the beach or pool', 'activities-cover-up'),
      L('Dad+Mom', '2 dressier outfits', { id: 'clothing-dressy-outfit', need: 2 }),
      L('Dad+Mom', 'Sneakers, sandals, 1 dressy pair', 'clothing-shoes', 'clothing-sandals', 'clothing-dressy-shoes'),
      L('Dad+Mom', 'Hat and sunglasses', 'clothing-sun-hat', 'clothing-sunglasses'),
      L('Dad', 'Tablet with shows downloaded, and charger', 'travel-tablet'),
      L('Milo', '6 outfits', 'clothing-outfits'),
      L('Milo', '3 pajamas', { id: 'clothing-pajamas', need: 3 }),
      L('Milo', '4 pairs of socks', 'clothing-socks'),
      L('Milo', '1 pair of shoes', 'clothing-shoes'),
      L('Milo', '1 light layer for the plane', 'clothing-light-layer'),
      L('Milo', '1 to 2 dressy outfits', 'clothing-dressy-outfit'),
      L('Milo', '2 swimsuits', 'activities-swimsuit', 'activities-swimsuit-second'),
      L('Milo', '1 sun shirt (to buy)', 'activities-sun-shirt'),
      L('Milo', 'Sun hat', 'clothing-sun-hat'),
      L('Milo', '2 to 3 swim diapers (corrected from 8)', { id: 'activities-swim-diapers', need: 3 }),
      L('Milo', 'About 42 diapers', { id: 'toiletries-diapers', need: 45 }),
      L('Milo', '1 large pack of wipes (corrected from 2)', { id: 'toiletries-wipes', need: 1 }),
      L('Milo', 'Diaper cream, changing pad, diaper bags', 'toiletries-diaper-cream', 'toiletries-changing-pad', 'toiletries-diaper-sacks'),
      L('Milo', '5 bibs (corrected: Scout left them off)', { id: 'other-bibs', need: 5 }),
      L('Milo', '2 straw cups (1 to buy)', { id: 'other-cups', need: 2 }),
      L('Milo', 'Sound machine', 'sleep-sound-machine'),
      L('Milo', 'Blackout tent', 'sleep-blackout-shade'),
      L('Milo', 'Travel stroller (gate-checked)', 'travel-stroller'),
      L('Milo', 'A few toys from home', 'sleep-toys'),
      L('Milo', 'New plane toys (to buy)', 'travel-plane-toys'),
      L('Milo', 'Personal medicines', 'toiletries-medicines'),
      L('Shared', '3 passports', { id: 'travel-passports', need: 3 }),
      L('Shared', 'Check-MIG form, filed online', { custom: "Colombia's entry form; Scout adds it from the note" }),
      L('Shared', 'Miami hotel booking', 'travel-bookings'),
      L('Dad+Mom', 'Toiletries', 'toiletries-kit', 'toiletries-toothbrush', 'toiletries-toothpaste'),
      L('Dad+Mom', 'Personal medicines', 'toiletries-medicines'),
      L('Dad+Mom', 'Phone chargers', 'travel-phone-charger'),
      L('Shared', 'Lots of plane snacks', 'travel-snacks'),
      L('Milo', 'Diaper bag: 2 changes for Milo', 'travel-diaper-bag', 'travel-spare-clothes-kid'),
      L('Dad+Mom', 'A spare shirt each in the diaper bag', 'travel-spare-shirt'),
      L('Shared', '1 checked bag, 1 carry-on', BAGS),
    ],
    excess: [
      { id: 'toiletries-sunscreen', why: 'Removed by the parent: they buy it there' },
      { id: 'other-kid-snacks', why: 'The grandparents cover food and snacks' },
    ],
    absent: [
      { id: 'travel-plug-adapter', why: 'Miami and Colombia take US plugs (#62 item 4)' },
      { id: 'travel-car-seat', why: 'The grandparents have a car seat (K4: not needed)' },
    ],
  },
];
