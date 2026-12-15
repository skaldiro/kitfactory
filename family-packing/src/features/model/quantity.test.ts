import { stop } from './fixtures';
import {
  WHENEVER_WASH_EVERY_DAYS,
  daysUntilFirstWash,
  quantityFor,
  resolveLaundry,
  type LaundryPlan,
  type QuantityContext,
} from './quantity';

const none: LaundryPlan = { kind: 'none' };
const ctx = (o: Partial<QuantityContext>): QuantityContext => ({ nights: 3, laundry: none, travelers: 3, ...o });
const perDay = { rule: 'per_day' } as const;

describe('per_day: nights + 1, up to the first wash, plus 1 spare (Q30)', () => {
  it('3 nights, no laundry: 4 days + 1 spare', () => {
    expect(quantityFor(perDay, ctx({ nights: 3 }))).toBe(5);
  });

  it('7 nights with laundry unknown plans no wash: 8 days + 1', () => {
    const plan = resolveLaundry(undefined, [stop({ start_date: '2027-07-01', end_date: '2027-07-08' })]);
    expect(plan).toEqual({ kind: 'none' });
    expect(quantityFor(perDay, ctx({ nights: 7, laundry: plan }))).toBe(9);
  });

  it('over 7 nights with laundry unknown assumes one wash a week: 7 + 1', () => {
    const plan = resolveLaundry(undefined, [stop({ start_date: '2027-07-01', end_date: '2027-07-15' })]);
    expect(plan).toEqual({ kind: 'every', days: 7 });
    expect(quantityFor(perDay, ctx({ nights: 14, laundry: plan }))).toBe(8);
  });

  it('laundry "none" stated by the parent means no wash even past 7 nights', () => {
    const plan = resolveLaundry({ value: ['none'] }, [stop({ start_date: '2027-07-01', end_date: '2027-07-11' })]);
    expect(quantityFor(perDay, ctx({ nights: 10, laundry: plan }))).toBe(12);
  });

  it('laundry once, at stop 2 (arrive day 5 of 10): 5 days up to the wash, plus 1', () => {
    const stops = [
      stop({ position: 1, start_date: '2027-07-01', end_date: '2027-07-05' }),
      stop({ position: 2, start_date: '2027-07-05', end_date: '2027-07-10', arrive_by: 'train' }),
    ];
    const plan = resolveLaundry({ value: ['once'], about: { stop: 2 } }, stops);
    expect(plan).toEqual({ kind: 'once', washDay: 5 });
    expect(quantityFor(perDay, ctx({ nights: 9, laundry: plan }))).toBe(6);
  });

  it('one early wash: the days up to it, plus 1, as the spec says', () => {
    expect(daysUntilFirstWash(10, { kind: 'once', washDay: 2 })).toBe(2);
    expect(quantityFor(perDay, ctx({ nights: 9, laundry: { kind: 'once', washDay: 2 } }))).toBe(3);
  });

  it('a wash after the trip ends is no wash', () => {
    expect(daysUntilFirstWash(4, { kind: 'once', washDay: 9 })).toBe(4);
  });

  it('"whenever we want" washes every few days', () => {
    expect(quantityFor(perDay, ctx({ nights: 10, laundry: { kind: 'every', days: WHENEVER_WASH_EVERY_DAYS } }))).toBe(
      WHENEVER_WASH_EVERY_DAYS + 1,
    );
  });

  it('a short trip with weekly laundry is just days + 1', () => {
    expect(quantityFor(perDay, ctx({ nights: 2, laundry: { kind: 'every', days: 7 } }))).toBe(4);
  });

  it('a day trip (0 nights) packs 1 + a spare', () => {
    expect(quantityFor(perDay, ctx({ nights: 0 }))).toBe(2);
  });

  it('never goes over 99', () => {
    expect(quantityFor(perDay, ctx({ nights: 200 }))).toBe(99);
  });
});

describe('the other rules', () => {
  it('fixed', () => {
    expect(quantityFor({ rule: 'fixed', n: 1 }, ctx({ nights: 12 }))).toBe(1);
  });

  it('per_n_days: one per k days, at least 1', () => {
    expect(quantityFor({ rule: 'per_n_days', k: 3 }, ctx({ nights: 9 }))).toBe(4);
    expect(quantityFor({ rule: 'per_n_days', k: 3 }, ctx({ nights: 0 }))).toBe(1);
  });

  it('per_night_child: per day, or per night with nights-only pull-ups', () => {
    const rule = { rule: 'per_night_child', per_day: 6, per_night: 1 } as const;
    expect(quantityFor(rule, ctx({ nights: 4 }))).toBe(30);
    expect(quantityFor(rule, ctx({ nights: 4, nightsOnly: true }))).toBe(4);
  });

  it('per_person_shared: one per traveler, or per n travelers', () => {
    expect(quantityFor({ rule: 'per_person_shared' }, ctx({ travelers: 5 }))).toBe(5);
    expect(quantityFor({ rule: 'per_person_shared', per: 2 }, ctx({ travelers: 5 }))).toBe(3);
  });

  it('per_child_shared: one per matching child (the generator leaves the line off at 0)', () => {
    expect(quantityFor({ rule: 'per_child_shared' }, ctx({ travelers: 5, children: 2 }))).toBe(2);
    expect(quantityFor({ rule: 'per_child_shared' }, ctx({ travelers: 5, children: 0 }))).toBe(1);
  });
});
