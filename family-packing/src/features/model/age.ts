/**
 * A kid's age on a trip date (spec 4.1.2, decision 13). Adults have no age.
 *
 * - With birth month and year: whole months from the 1st of the birth month.
 * - Otherwise: the age entered in S02 or S09b plus the whole months since
 *   `age_set_on`. An age entered in years counts from the start of that year
 *   ("3 yrs" is 36 months), so it adds a year each year after it was set.
 */
import type { Person, Stop } from './entities';
import type { AgeBand } from './vocab';

type YMD = { y: number; m: number; d: number };

export function parseDate(date: string): YMD {
  const [y, m, d] = date.split('-').map(Number);
  return { y, m, d };
}

/** Whole calendar months from `from` to `to` (negative when `to` is earlier). */
export function wholeMonthsBetween(from: string, to: string): number {
  const a = parseDate(from);
  const b = parseDate(to);
  let months = (b.y - a.y) * 12 + (b.m - a.m);
  if (months > 0 && b.d < a.d) months -= 1;
  if (months < 0 && b.d > a.d) months += 1;
  return months;
}

/** Nights between two `YYYY-MM-DD` dates. */
export function nightsBetween(start: string, end: string): number {
  const a = parseDate(start);
  const b = parseDate(end);
  return Math.round((Date.UTC(b.y, b.m - 1, b.d) - Date.UTC(a.y, a.m - 1, a.d)) / 86_400_000);
}

/** Age in whole months on `date`, or null for an adult. Never negative. */
export function ageInMonthsOn(person: Person, date: string): number | null {
  if (person.kind === 'adult') return null;
  if (person.birth_month != null && person.birth_year != null) {
    const born = `${person.birth_year}-${String(person.birth_month).padStart(2, '0')}-01`;
    return Math.max(0, wholeMonthsBetween(born, date));
  }
  const years = person.age_years ?? 0;
  const atSet = person.age_months ?? years * 12;
  const setOn = person.age_set_on ?? date;
  return Math.max(0, atSet + wholeMonthsBetween(setOn, date));
}

export function ageBandForMonths(months: number | null): AgeBand {
  if (months === null) return 'adult';
  if (months < 12) return 'under1';
  if (months < 36) return '1to2';
  if (months < 72) return '3to5';
  if (months < 156) return '6to12';
  if (months < 216) return '13to17';
  return 'adult';
}

export function ageBandOn(person: Person, date: string): AgeBand {
  return ageBandForMonths(ageInMonthsOn(person, date));
}

/** The date ages are computed on: the first stop's arrive date. */
export function tripAgeDate(stops: readonly Pick<Stop, 'position' | 'start_date'>[]): string {
  if (stops.length === 0) throw new Error('A trip needs at least one stop with dates');
  return [...stops].sort((a, b) => a.position - b.position)[0].start_date;
}

/** The age caption: "8 mos" under 2, "3 yrs" after, "Adult" for adults (S02). */
export function ageLabel(months: number | null): string {
  if (months === null) return 'Adult';
  if (months < 24) return `${months} mo${months === 1 ? '' : 's'}`;
  const years = Math.floor(months / 12);
  return `${years} yr${years === 1 ? '' : 's'}`;
}
