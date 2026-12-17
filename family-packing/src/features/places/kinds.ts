/**
 * What a place is, as stored in the bundled place file (scripts/places/build.mjs,
 * KIND_CODES) and in a stop's place (entities.ts, PlaceSchema), and how a
 * suggestion row says it: "City in Tuscany, Italy" (W6-08, issue #64).
 *
 * Relative imports only: entities.ts imports this file, and the Edge Functions
 * import entities.ts.
 */

/** Places from the file: GeoNames' countries, regions, counties and towns, then the curated vacation kinds. */
export const PLACE_KINDS = [
  'country',
  'region',
  'county',
  'city',
  'park',
  'island',
  'lake',
  'coast',
  'wine',
  'ski',
  'resort',
  'theme_park',
  'area',
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** A stop's place can also be the parent's own ("Grandma's farm"). */
export const STOP_PLACE_KINDS = [...PLACE_KINDS, 'own'] as const;
export type StopPlaceKind = (typeof STOP_PLACE_KINDS)[number];

/** places.kind in the file. 5 is a town that is also its county (most municipalities). */
export const KIND_BY_CODE: Readonly<Record<number, PlaceKind>> = {
  1: 'country',
  2: 'region',
  3: 'county',
  4: 'city',
  5: 'city',
  10: 'park',
  11: 'island',
  12: 'lake',
  13: 'coast',
  14: 'wine',
  15: 'ski',
  16: 'resort',
  17: 'theme_park',
  18: 'area',
};

/** Countries and first- and second-level regions have no single point: weather asks where in them. */
export function isArea(kind: StopPlaceKind): boolean {
  return kind === 'country' || kind === 'region' || kind === 'county';
}

const VACATION_LABELS: Partial<Record<PlaceKind, string>> = {
  park: 'Park',
  island: 'Island',
  lake: 'Lake',
  coast: 'Coast',
  wine: 'Wine region',
  ski: 'Ski area',
  resort: 'Resort',
  theme_park: 'Theme park',
  area: 'Area',
};

/** What a first-level region is called in the countries US families visit most. */
const REGION_LABELS: Record<string, string> = {
  US: 'State',
  MX: 'State',
  AU: 'State',
  BR: 'State',
  IN: 'State',
  DE: 'State',
  MY: 'State',
  VE: 'State',
  CA: 'Province',
  AR: 'Province',
  CN: 'Province',
  ZA: 'Province',
  JP: 'Prefecture',
  CO: 'Department',
  FR: 'Region',
};

/** And a second-level one. US Louisiana has parishes and Alaska boroughs. */
function countyLabel(country: string, region: string | null): string {
  if (country === 'US') return region === 'Louisiana' ? 'Parish' : region === 'Alaska' ? 'Borough' : 'County';
  if (country === 'GB' || country === 'IE') return 'County';
  if (country === 'IT' || country === 'ES') return 'Province';
  if (country === 'MX' || country === 'BR' || country === 'CO' || country === 'PT') return 'Municipality';
  return 'Area';
}

/** "Florence" in a sentence: the US is "US" (spec 4.1.2 sample copy), others their name. */
export function countryShort(code: string, name: string): string {
  return code === 'US' ? 'US' : name;
}

/**
 * The second half of a suggestion row: "City in Tuscany, Italy",
 * "County in California, US", "Region in Italy", "Country".
 * `town` is true for towns under 10,000 people.
 */
export function placeDetail(p: {
  kind: PlaceKind;
  country: string;
  countryName: string;
  region: string | null;
  town?: boolean;
}): string {
  const where = [p.kind === 'region' ? null : p.region, countryShort(p.country, p.countryName)].filter(Boolean).join(', ');
  switch (p.kind) {
    case 'country':
      return 'Country';
    case 'region':
      return `${REGION_LABELS[p.country] ?? 'Region'} in ${where}`;
    case 'county':
      return `${countyLabel(p.country, p.region)} in ${where}`;
    case 'city':
      return `${p.town ? 'Town' : 'City'} in ${where}`;
    default:
      return `${VACATION_LABELS[p.kind] ?? 'Place'} in ${where}`;
  }
}
