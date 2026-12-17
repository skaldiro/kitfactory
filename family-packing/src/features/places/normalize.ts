/**
 * How place names are compared (W6-08, decision 43). The build script
 * (scripts/places/build.mjs) indexes names with these functions and the
 * search on the phone folds what the parent types with the same ones, so a
 * change here needs a rebuilt place file.
 *
 * - Accents and case never matter: "Cancun" finds Cancún, "zurich" Zürich.
 * - Apostrophes vanish ("Martha's" is "marthas"); other punctuation is a space.
 * - Short forms of whole words match the long form: "St Lucia" finds Saint
 *   Lucia, "Mt Hood" Mount Hood.
 *
 * Relative imports only: Node runs this file directly in the build script.
 */

/** Letters NFD doesn't split into a base letter and an accent. */
const LETTERS: Record<string, string> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ł: 'l',
  ı: 'i',
  þ: 'th',
};

/** Whole-word short forms, read as the long form on both sides. */
const SHORT_FORMS: Record<string, string> = {
  st: 'saint',
  ste: 'sainte',
  mt: 'mount',
  ft: 'fort',
};

/** Lowercase, no accents, words split on anything that isn't a letter or digit. */
export function foldWords(text: string): string[] {
  const folded = text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[ßæœøđðłıþ]/g, (c) => LETTERS[c] ?? c)
    .replace(/['’ʻ`]/g, '');
  return folded.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/** A name as stored: folded, short forms spelled out. */
export function nameKey(name: string): string {
  return foldWords(name)
    .map((w) => SHORT_FORMS[w] ?? w)
    .join(' ');
}

/** Words that never start a key on their own: "de" in Rio de Janeiro, "county" in Orange County. */
const QUIET_WORDS = new Set([
  'and', 'the', 'of', 'de', 'del', 'la', 'le', 'les', 'el', 'los', 'las', 'da', 'do', 'di', 'du', 'des', 'am', 'an', 'im',
  'county', 'parish', 'borough', 'municipality', 'municipio', 'municipal', 'district', 'province', 'provincia',
  'prefecture', 'department', 'departamento', 'region', 'city', 'town', 'township', 'village', 'commune', 'comuna',
]);

/**
 * Every key a name is found by: the whole name, then the name from each later
 * word on, so "tah" finds Lake Tahoe and "lake ta" does too. `pos` is 0 for
 * the whole name and 1 for a later word, which ranks lower.
 */
export function indexKeys(name: string): { key: string; pos: 0 | 1 }[] {
  const words = nameKey(name).split(' ').filter(Boolean);
  if (words.length === 0) return [];
  const keys: { key: string; pos: 0 | 1 }[] = [{ key: words.join(' '), pos: 0 }];
  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    if (word.length < 3 || QUIET_WORDS.has(word)) continue;
    keys.push({ key: words.slice(i).join(' '), pos: 1 });
  }
  return keys;
}

/**
 * What the parent typed, as a key prefix. The last word may still be
 * half-typed, so it keeps its letters ("st" may become "stockholm") unless
 * the text ends after it ("St " or "St.").
 */
export function queryKey(text: string): string {
  const words = foldWords(text);
  const finished = /[^\p{L}\p{N}'’]$/u.test(text);
  return words.map((w, i) => (i < words.length - 1 || finished ? (SHORT_FORMS[w] ?? w) : w)).join(' ');
}

/** Small words a spelled-out name keeps in lowercase: "Rio de Janeiro". */
const LOWER_WORDS = new Set(['de', 'del', 'la', 'las', 'los', 'el', 'da', 'do', 'dos', 'das', 'di', 'of', 'the', 'and', 'on', 'upon', 'en', 'y']);

/**
 * A key spelled as a name: "lake tahoe" is "Lake Tahoe". The place file leaves
 * out a name this spells exactly (scripts/places/build.mjs).
 */
export function titleCase(key: string): string {
  return key
    .split(' ')
    .map((w, i) => (i > 0 && LOWER_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}
