/**
 * Calendar dates for the trip form (S02, S02b, S04). Dates are `YYYY-MM-DD`
 * strings and all arithmetic is in UTC, so a phone's time zone or a daylight
 * saving change never shifts a day. Wording follows R16: "Nov 20–29" for a
 * trip, "Nov 23 → 26" for a stop.
 */

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DAY_MS = 86_400_000;

function toUtc(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today on this phone, as a calendar date in the phone's own time zone. */
export function todayOn(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDays(date: string, days: number): string {
  return fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS));
}

export function daysBetween(start: string, end: string): number {
  return Math.round((toUtc(end).getTime() - toUtc(start).getTime()) / DAY_MS);
}

export function dateOf(year: number, monthIndex: number, day: number): string {
  return fromUtc(new Date(Date.UTC(year, monthIndex, day)));
}

function parts(date: string) {
  const d = toUtc(date);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay() };
}

/** "Fri Nov 20" */
export function dayLabel(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.dow]} ${MONTHS[p.m]} ${p.d}`;
}

/** "Fri, Nov 20" (S02b's Arrive and Leave fields) */
export function dayLabelComma(date: string): string {
  const p = parts(date);
  return `${WEEKDAYS[p.dow]}, ${MONTHS[p.m]} ${p.d}`;
}

/** "Friday, November 20, 2026", for screen readers. */
export function spokenDay(date: string): string {
  const p = parts(date);
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][p.dow];
  return `${weekday}, ${MONTH_NAMES[p.m]} ${p.d}, ${p.y}`;
}

/** A stop: "Nov 23 → 26", or "Nov 30 → Dec 2" across months. */
export function stopRange(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  const sameMonth = a.y === b.y && a.m === b.m;
  return `${MONTHS[a.m]} ${a.d} → ${sameMonth ? b.d : `${MONTHS[b.m]} ${b.d}`}`;
}

/** A trip: "Nov 20–29", or "Nov 28–Dec 3" across months. */
export function tripSpan(start: string, end: string): string {
  const a = parts(start);
  const b = parts(end);
  if (start === end) return `${MONTHS[a.m]} ${a.d}`;
  const sameMonth = a.y === b.y && a.m === b.m;
  return `${MONTHS[a.m]} ${a.d}–${sameMonth ? b.d : `${MONTHS[b.m]} ${b.d}`}`;
}

/** "Aug 2026" (S01b and S01e past rows). */
export function monthYear(date: string): string {
  const p = parts(date);
  return `${MONTHS[p.m]} ${p.y}`;
}

/** "Oct 14" */
export function monthDay(date: string): string {
  const p = parts(date);
  return `${MONTHS[p.m]} ${p.d}`;
}

export function nightsLabel(nights: number): string {
  return `${nights} night${nights === 1 ? '' : 's'}`;
}

export function monthLabel(year: number, monthIndex: number): string {
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

export function monthOf(date: string): { year: number; month: number } {
  const p = parts(date);
  return { year: p.y, month: p.m };
}

/**
 * The cells of one month, Sunday first: null for the blanks before the 1st,
 * then each day's date.
 */
export function monthGrid(year: number, monthIndex: number): (string | null)[] {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const count = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: first.getUTCDay() }, () => null);
  for (let d = 1; d <= count; d += 1) cells.push(dateOf(year, monthIndex, d));
  return cells;
}

export function dayOfMonth(date: string): number {
  return parts(date).d;
}
