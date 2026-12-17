/**
 * Plug types by country, for the plug adapter line (W3-04 review, issue #62
 * item 4), and the US territories that need no passport (W6-08). Home is the US at launch (decision 10): US plugs are types A and B.
 *
 * Only the countries whose standard sockets are types A and B are listed:
 * there a US plug fits and no adapter is packed. Every other country, and
 * any country not listed, gets an adapter, because a missing adapter is
 * worse than a spare one (spec 4.1.3, "Skipping assumes the item comes").
 * Countries with A or B among other types (Brazil, Peru, Thailand, the
 * Philippines, Saudi Arabia, Belize, Aruba) get one too.
 *
 * Source: the IEC "World Plugs" list, read Dec 14, 2026. Voltage is not
 * checked: US phone and tablet chargers take 100 to 240 V.
 *
 * Relative imports only: the Edge Functions may import this file too.
 */

/** ISO 3166-1 alpha-2 codes where sockets take US plugs (types A and B only). */
export const US_PLUG_COUNTRIES: ReadonlySet<string> = new Set([
  // North America
  'US', 'CA', 'MX',
  // US territories
  'PR', 'VI', 'GU', 'MP', 'UM',
  // Central America
  'GT', 'SV', 'HN', 'NI', 'CR', 'PA',
  // Caribbean
  'BS', 'BM', 'KY', 'JM', 'HT', 'DO', 'TC', 'VG', 'AI', 'MS', 'SX', 'CW', 'BB', 'TT', 'AG',
  // South America
  'CO', 'EC', 'VE',
  // Asia and the Pacific
  'JP', 'TW', 'FM', 'MH', 'PW',
  // Africa
  'LR',
]);

/**
 * True when a home plug won't fit at a stop in `country`. Home is the US at
 * launch; another home (Later, decision 10) falls back to "any other country".
 */
export function needsPlugAdapter(country: string, home: string): boolean {
  if (country === home) return false;
  if (home === 'US') return !US_PLUG_COUNTRIES.has(country);
  return true;
}

/**
 * US territories a US citizen enters without a passport (W6-08, issue #64 item 6):
 * Puerto Rico, the US Virgin Islands, Guam and the Northern Mariana Islands.
 * GeoNames gives each its own country code, so without this a Puerto Rico
 * trip asked for passports. American Samoa (AS) checks passports at entry, so
 * it keeps them.
 */
export const US_PASSPORT_FREE: ReadonlySet<string> = new Set(['PR', 'VI', 'GU', 'MP']);

/** True when a stop in `country` needs a passport from `home` (decision 42). */
export function needsPassport(country: string, home: string): boolean {
  if (country === home) return false;
  if (home === 'US') return !US_PASSPORT_FREE.has(country);
  return true;
}
