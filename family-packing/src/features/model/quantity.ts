/**
 * Quantity rules the catalog uses (spec 4.1.5, Q30). W4-01's list generator
 * calls these; W3-03 tunes the numbers in the catalog, not here.
 */
import type { Condition } from '../catalog/format';
import { nightsBetween } from './age';
import type { Stop, TripFact } from './entities';
import { NEED_MAX, NEED_MIN } from './vocab';

export type QuantityRule =
  /** Always n (toothbrush 1). */
  | { rule: 'fixed'; n: number }
  /** Days = nights + 1, up to the first wash, plus 1 spare. No style caps (Q30). */
  | { rule: 'per_day' }
  /** One per k days, at least 1 (pajamas every 3 days). */
  | { rule: 'per_n_days'; k: number }
  /** Diapers and pull-ups: per day, or per night when K1 says nights only. */
  | { rule: 'per_night_child'; per_day: number; per_night: number }
  /** One per `per` travelers (default 1), owned by Shared (adapters: per 2). */
  | { rule: 'per_person_shared'; per?: number }
  /**
   * One per child on the trip for whom `who` holds (every child without it),
   * owned by Shared (car seats, #60). No such child: the line is left off.
   */
  | { rule: 'per_child_shared'; who?: Condition };

/** When laundry can happen on a trip. */
export type LaundryPlan =
  | { kind: 'none' }
  /** One wash, at the end of trip day `washDay` (1-based). */
  | { kind: 'once'; washDay: number }
  /** A wash every `days` days. */
  | { kind: 'every'; days: number };

/** "Whenever we want" is planned as a wash every 3 days. W3-03 may tune it. */
export const WHENEVER_WASH_EVERY_DAYS = 3;
/** Laundry unknown or skipped over 7 nights: one wash a week (Q30). */
export const UNKNOWN_LAUNDRY_NIGHTS = 7;

export const boundNeed = (n: number) => Math.min(NEED_MAX, Math.max(NEED_MIN, Math.ceil(n)));

/**
 * The laundry plan from the trip's laundry fact. With no fact: no wash for
 * 7 nights or fewer, one a week beyond. "Once" washes on the arrive day of
 * the stop the fact names.
 */
export function resolveLaundry(
  fact: Pick<TripFact, 'value' | 'about'> | undefined,
  stops: readonly Pick<Stop, 'position' | 'start_date' | 'end_date'>[],
): LaundryPlan {
  const ordered = [...stops].sort((a, b) => a.position - b.position);
  const tripStart = ordered[0].start_date;
  const nights = nightsBetween(tripStart, ordered[ordered.length - 1].end_date);
  const value = fact?.value[0];
  switch (value) {
    case 'none':
      return { kind: 'none' };
    case 'weekly':
      return { kind: 'every', days: 7 };
    case 'whenever':
      return { kind: 'every', days: WHENEVER_WASH_EVERY_DAYS };
    case 'once': {
      const stop = ordered.find((s) => s.position === fact?.about?.stop) ?? ordered[0];
      return { kind: 'once', washDay: nightsBetween(tripStart, stop.start_date) + 1 };
    }
    default:
      return nights > UNKNOWN_LAUNDRY_NIGHTS ? { kind: 'every', days: 7 } : { kind: 'none' };
  }
}

/**
 * Days the clothes must cover: the days up to the first wash (spec 4.1.5,
 * Q30), or the whole trip with no wash.
 *
 * With one wash early in a long trip this covers only the days before it,
 * as the spec says. Covering the longer side of the wash instead is a
 * proposed spec change in the W2-08 pull request, not decided here.
 */
export function daysUntilFirstWash(days: number, plan: LaundryPlan): number {
  switch (plan.kind) {
    case 'none':
      return days;
    case 'every':
      return Math.min(days, plan.days);
    case 'once':
      return Math.min(Math.max(plan.washDay, 1), days);
  }
}

export type QuantityContext = {
  nights: number;
  laundry: LaundryPlan;
  /** People on the trip, for Shared items. */
  travelers: number;
  /** Children `who` holds for, for `per_child_shared` (from `childrenWhere`). */
  children?: number;
  /** The K1 answer for this child is "Nights only". */
  nightsOnly?: boolean;
};

/** The need for one line, always 1 to 99. */
export function quantityFor(rule: QuantityRule, ctx: QuantityContext): number {
  const days = ctx.nights + 1;
  switch (rule.rule) {
    case 'fixed':
      return boundNeed(rule.n);
    case 'per_day':
      return boundNeed(daysUntilFirstWash(days, ctx.laundry) + 1);
    case 'per_n_days':
      return boundNeed(days / rule.k);
    case 'per_night_child':
      return boundNeed(ctx.nightsOnly ? ctx.nights * rule.per_night : days * rule.per_day);
    case 'per_person_shared':
      return boundNeed(ctx.travelers / (rule.per ?? 1));
    case 'per_child_shared':
      return boundNeed(ctx.children ?? 0);
  }
}
