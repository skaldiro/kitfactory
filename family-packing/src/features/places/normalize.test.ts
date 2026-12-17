import { indexKeys, nameKey, queryKey, titleCase } from './normalize';

describe('place names as search keys (W6-08)', () => {
  it('ignore accents, case, apostrophes and punctuation', () => {
    expect(nameKey('Cancún')).toBe('cancun');
    expect(nameKey('ÇEŞME')).toBe('cesme');
    expect(nameKey("Martha's Vineyard")).toBe('marthas vineyard');
    expect(nameKey('Donostia / San Sebastián')).toBe('donostia san sebastian');
    expect(nameKey('Straße')).toBe(nameKey('Strasse'));
  });

  it('spell out St, Mt and Ft, as whole words only', () => {
    expect(nameKey('St. Thomas')).toBe(nameKey('Saint Thomas'));
    expect(nameKey('Mt Hood')).toBe(nameKey('Mount Hood'));
    expect(nameKey('Stowe')).toBe('stowe');
  });

  it('leave the word being typed as typed, so "st" still finds Stowe', () => {
    expect(queryKey('st')).toBe('st');
    expect(queryKey('st ')).toBe(nameKey('saint'));
    expect(queryKey('St Tho')).toBe('saint tho');
  });

  it('index later words, but not on their own when they are filler', () => {
    const keys = indexKeys('Las Vegas').map((k) => k.key);
    expect(keys).toContain('las vegas');
    expect(keys).toContain('vegas');
    expect(indexKeys('Orange County').map((k) => k.key)).not.toContain('county');
  });

  it('spell a key back out for display', () => {
    expect(titleCase('rio de janeiro')).toBe('Rio de Janeiro');
  });
});
