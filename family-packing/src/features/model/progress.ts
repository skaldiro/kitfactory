/**
 * Progress counts item lines, not units (R4): a line is done when packed is
 * at least need. A person's ring and the trip total use the same rule.
 * Packing and shopping are independent (R5).
 */
import type { ItemLine } from './entities';
import { NEED_MAX, NEED_MIN, type Shopping } from './vocab';

export type Progress = { done: number; total: number };

type Countable = Pick<ItemLine, 'need' | 'packed'>;

export const isDone = (line: Countable) => line.packed >= line.need;

export function progressOf(lines: readonly Countable[]): Progress {
  return { done: lines.filter(isDone).length, total: lines.length };
}

/** Progress per owner: a person id, or `shared` for Shared lines. */
export function progressByOwner(lines: readonly Pick<ItemLine, 'need' | 'packed' | 'owner_person_id'>[]) {
  const byOwner = new Map<string, Progress>();
  for (const line of lines) {
    const key = line.owner_person_id ?? 'shared';
    const p = byOwner.get(key) ?? { done: 0, total: 0 };
    p.total += 1;
    if (isDone(line)) p.done += 1;
    byOwner.set(key, p);
  }
  return byOwner;
}

/** "74 of 160 packed", never a bare percentage. */
export const progressLabel = (p: Progress) => `${p.done} of ${p.total} packed`;

/** "×3", or "2 of 3" when partly packed (S06 rows). */
export function quantityLabel(line: Countable): string {
  return line.packed > 0 && line.packed < line.need ? `${line.packed} of ${line.need}` : `×${line.need}`;
}

/** Set the packed count, kept within 0 to need. Shopping is untouched. */
export function withPacked<L extends Countable>(line: L, packed: number): L {
  return { ...line, packed: Math.min(line.need, Math.max(0, Math.round(packed))) };
}

/** Tap the check box: all packed, or back to none. */
export function togglePacked<L extends Countable>(line: L): L {
  return withPacked(line, isDone(line) ? 0 : line.need);
}

/** Set the need (1 to 99). Packed is lowered to match if it would exceed it. */
export function withNeed<L extends Countable>(line: L, need: number): L {
  const n = Math.min(NEED_MAX, Math.max(NEED_MIN, Math.round(need)));
  return { ...line, need: n, packed: Math.min(line.packed, n) };
}

/** Set the shopping state. Packed is untouched. */
export function withShopping<L extends { shopping: Shopping }>(line: L, shopping: Shopping): L {
  return { ...line, shopping };
}
