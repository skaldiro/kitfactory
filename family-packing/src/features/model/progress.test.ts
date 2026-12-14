import { IDS, line } from './fixtures';
import {
  isDone,
  progressByOwner,
  progressLabel,
  progressOf,
  quantityLabel,
  togglePacked,
  withNeed,
  withPacked,
  withShopping,
} from './progress';

describe('progress counts item lines, not units (R4)', () => {
  const lines = [
    line({ id: 'a', need: 10, packed: 10 }), // done: 10 units
    line({ id: 'b', need: 1, packed: 0 }),
    line({ id: 'c', need: 3, packed: 2 }), // partial is not done
    line({ id: 'd', need: 2, packed: 2, owner_person_id: null }), // Shared, done
  ];

  it('a line is done when packed is at least need', () => {
    expect(isDone(line({ need: 3, packed: 3 }))).toBe(true);
    expect(isDone(line({ need: 3, packed: 2 }))).toBe(false);
  });

  it('counts 2 of 4 lines, not 14 of 16 units', () => {
    expect(progressOf(lines)).toEqual({ done: 2, total: 4 });
    expect(progressLabel(progressOf(lines))).toBe('2 of 4 packed');
  });

  it('a person and Shared use the same rule', () => {
    const byOwner = progressByOwner(lines);
    expect(byOwner.get(IDS.kid)).toEqual({ done: 1, total: 3 });
    expect(byOwner.get('shared')).toEqual({ done: 1, total: 1 });
  });

  it('an empty list is 0 of 0', () => {
    expect(progressOf([])).toEqual({ done: 0, total: 0 });
  });

  it('shows ×3, or 2 of 3 when partly packed', () => {
    expect(quantityLabel(line({ need: 3, packed: 0 }))).toBe('×3');
    expect(quantityLabel(line({ need: 3, packed: 2 }))).toBe('2 of 3');
    expect(quantityLabel(line({ need: 3, packed: 3 }))).toBe('×3');
  });
});

describe('packing and shopping are independent (R5)', () => {
  it('packing never changes shopping', () => {
    const l = line({ shopping: 'to_buy' });
    expect(togglePacked(l)).toMatchObject({ packed: 3, shopping: 'to_buy' });
    expect(withPacked(l, 2).shopping).toBe('to_buy');
  });

  it('shopping never changes packed', () => {
    expect(withShopping(line({ packed: 2 }), 'bought')).toMatchObject({ packed: 2, shopping: 'bought' });
  });

  it('packed stays within 0 to need', () => {
    expect(withPacked(line({ need: 3 }), 7).packed).toBe(3);
    expect(withPacked(line({ need: 3 }), -1).packed).toBe(0);
  });

  it('lowering need lowers packed with it; need stays 1 to 99', () => {
    expect(withNeed(line({ need: 5, packed: 5 }), 2)).toMatchObject({ need: 2, packed: 2 });
    expect(withNeed(line(), 0).need).toBe(1);
    expect(withNeed(line(), 150).need).toBe(99);
  });

  it('toggling a packed line unpacks it', () => {
    expect(togglePacked(line({ need: 2, packed: 2 })).packed).toBe(0);
  });
});
