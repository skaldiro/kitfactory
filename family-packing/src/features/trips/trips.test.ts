import { adultPerson, IDS, kidPerson, line, stop, trip } from '../model/fixtures';
import { progressOf } from '../model/progress';
import { tripHome } from '../pack/workspace';
import {
  allPacked,
  canArchive,
  deleteConfirm,
  doneLine,
  opensDone,
  phaseOf,
  savedCard,
  sortTrips,
  tripRow,
  upcomingCard,
  updatedAgo,
  type TripSummary,
} from './trips';

const ID2 = '99999999-9999-4999-8999-999999999999';
const ID3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ID4 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const people = [adultPerson(), adultPerson({ id: IDS.adultB, first_name: 'Nadia', color: 'mint' }), kidPerson()];

function summary(id: string, start: string, end: string, o: Partial<TripSummary['trip']> = {}, lines = [line()]): TripSummary {
  return {
    trip: trip({ id, name: `Trip ${id.slice(0, 1)}`, ...o }),
    stops: [stop({ trip_id: id, start_date: start, end_date: end })],
    people,
    lines: lines.map((l) => ({ ...l, trip_id: id })),
  };
}

describe('upcoming, past and archived (S01b rules)', () => {
  const today = '2026-12-15';

  it('a trip is upcoming through its last day and past from the day after', () => {
    expect(phaseOf(trip(), [stop({ start_date: '2026-12-10', end_date: '2026-12-15' })], today)).toBe('upcoming');
    expect(phaseOf(trip(), [stop({ start_date: '2026-12-10', end_date: '2026-12-14' })], today)).toBe('past');
    expect(phaseOf(trip(), [], today)).toBe('upcoming');
  });

  it('S01b-2: archived trips are in neither list, whatever their dates', () => {
    const s = sortTrips(
      [
        summary(IDS.trip, '2027-01-02', '2027-01-05', { status: 'archived' }),
        summary(ID2, '2026-08-01', '2026-08-05', { status: 'archived' }),
      ],
      today,
    );
    expect(s.upcoming).toHaveLength(0);
    expect(s.past).toHaveLength(0);
    expect(s.archived).toHaveLength(2);
  });

  it('orders upcoming soonest first and past newest first', () => {
    const s = sortTrips(
      [
        summary(IDS.trip, '2027-03-01', '2027-03-04'),
        summary(ID2, '2026-12-20', '2026-12-22'),
        summary(ID3, '2026-03-01', '2026-03-07'),
        summary(ID4, '2026-08-01', '2026-08-05'),
      ],
      today,
    );
    expect(s.upcoming.map((x) => x.trip.id)).toEqual([ID2, IDS.trip]);
    expect(s.past.map((x) => x.trip.id)).toEqual([ID4, ID3]);
  });
});

describe('S01b cards', () => {
  const today = '2026-11-11';

  it('reads "Nov 20–29 · in 9 days", the stops and "3 people · not started"', () => {
    const s = summary(IDS.trip, '2026-11-20', '2026-11-29');
    s.stops = [
      stop({ start_date: '2026-11-20', end_date: '2026-11-24' }),
      stop({
        id: IDS.stop2,
        position: 2,
        place_text: 'Florence',
        place: null,
        start_date: '2026-11-24',
        end_date: '2026-11-29',
      }),
    ];
    const card = upcomingCard(s, today);
    expect(card.kicker).toBe('Nov 20–29 · in 9 days');
    expect(card.places).toBe('Rome · Florence');
    expect(card.activity).toBe('3 people · not started');
    expect(card.crew).toEqual(['blue', 'mint', 'yellow']);
  });

  it('S01b-1: the card counts what S05 counts', () => {
    const lines = [
      line({ id: IDS.line, need: 3, packed: 3 }),
      line({ id: ID2, need: 2, packed: 1 }),
      line({ id: ID3, need: 1, packed: 0 }),
    ];
    const s = summary(IDS.trip, '2026-11-20', '2026-11-29', {}, lines);
    const card = upcomingCard(s, today);
    const home = tripHome([], s.stops, s.lines, [], today);
    expect(card.progress).toEqual(home.progress);
    expect(card.progress).toEqual(progressOf(lines));
    expect(card.activity).toBe('3 people · 1 of 3 packed');
  });

  it('says all packed once every line is done', () => {
    const s = summary(IDS.trip, '2026-11-20', '2026-11-29', {}, [line({ need: 2, packed: 2 })]);
    expect(upcomingCard(s, today).activity).toBe('3 people · all packed');
  });
});

describe('past and archived rows (S01e)', () => {
  it('past: month and days, stay, travel and item count', () => {
    const row = tripRow(summary(IDS.trip, '2026-08-01', '2026-08-05'));
    expect(row.when).toBe('Aug 2026 · 5 days');
    expect(row.meta).toBe('Rental · flying · 1 item');
    expect(row.short).toBe('Aug 2026 · 1 item');
  });

  it('archived: the archive day on this phone, and "never packed" when nothing was', () => {
    const row = tripRow(
      summary(IDS.trip, '2026-10-09', '2026-10-12', {
        status: 'archived',
        updated_at: new Date(2026, 9, 14, 23, 30).toISOString(),
      }),
    );
    expect(row.when).toBe('Oct 2026 · never packed');
    expect(row.meta).toBe('Archived Oct 14 · 1 item');
  });
});

describe('D1 opens once (D1-1)', () => {
  it('packing the last line opens it', () => {
    expect(opensDone(false, true, null, '2026-12-15')).toBe(true);
  });

  it('unpacking one and repacking it the same day does not open it again', () => {
    expect(opensDone(false, true, '2026-12-15', '2026-12-15')).toBe(false);
  });

  it('a later day opens it again after an unpack and repack', () => {
    expect(opensDone(false, true, '2026-12-14', '2026-12-15')).toBe(true);
  });

  it('a trip that stays packed never opens it', () => {
    expect(opensDone(true, true, null, '2026-12-15')).toBe(false);
  });

  it('all packed means every line done by item lines, and an empty list is not packed', () => {
    expect(allPacked([])).toBe(false);
    expect(
      allPacked([
        { need: 2, packed: 2 },
        { need: 1, packed: 1 },
      ]),
    ).toBe(true);
    expect(allPacked([{ need: 2, packed: 1 }])).toBe(false);
  });

  it('reads "160 of 160 across 4 people"', () => {
    const lines = Array.from({ length: 160 }, () => ({ need: 1, packed: 1 }));
    expect(doneLine(lines, 4)).toBe('160 of 160 across 4 people. Have a great trip.');
  });
});

it('C1-1: Delete trip names the trip and the real item count', () => {
  expect(deleteConfirm({ name: 'Italy' }, 160)).toEqual({
    title: 'Delete Italy for everyone?',
    body: 'The list and its 160 items go for the whole household. Your crew and what Scout learned stay.',
  });
});

describe('canArchive (M1, S01e)', () => {
  it('offers Archive only for a trip whose list is made', () => {
    expect(canArchive({ status: 'ready' })).toBe(true);
    expect(canArchive({ status: 'building' })).toBe(false);
    expect(canArchive({ status: 'draft' })).toBe(false);
    expect(canArchive({ status: 'archived' })).toBe(false);
  });
});

describe('saved on this phone (S01d)', () => {
  const now = new Date('2026-12-15T18:00:00Z');

  it('says how long ago the phone last had the trip', () => {
    expect(updatedAgo('2026-12-15T17:59:30Z', now)).toBe('just now');
    expect(updatedAgo('2026-12-15T17:58:00Z', now)).toBe('2 min ago');
    expect(updatedAgo('2026-12-15T15:00:00Z', now)).toBe('3 hr ago');
    expect(updatedAgo('2026-11-20T12:00:00Z', now)).toBe('on Nov 20');
  });

  it('reads the dates, the newest change and the last known progress', () => {
    const s = summary(ID2, '2026-11-20', '2026-11-29', { updated_at: '2026-12-15T12:00:00.000Z' }, [
      line({ id: ID3, need: 1, packed: 1, updated_at: '2026-12-15T17:58:00.000Z' }),
      line({ id: ID4, need: 2, packed: 0, updated_at: '2026-12-14T17:58:00.000Z' }),
    ]);
    const card = savedCard(s, now);
    expect(card.kicker).toBe('Nov 20–29 · updated 2 min ago');
    expect(card.progress).toBe('1 of 2 packed when we last checked');
    expect(card.label).toBe(`${s.trip.name}, Nov 20–29 · updated 2 min ago, 1 of 2 packed when we last checked`);
  });
});
