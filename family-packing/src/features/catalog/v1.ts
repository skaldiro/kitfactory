/**
 * Catalog v1 (W3-03): the items the rule-based list is built from, drafted
 * from Daniel's 5 test trips (eval/trips/01 to 05) and the activity groups
 * in spec 4.1.2. The JSON file is the source of truth; edit it, bump
 * `catalog_version`, and keep catalog-v1.test.ts passing.
 *
 * Relative imports only: the Edge Functions may import this file too.
 */
import raw from './catalog-v1.json';
import { parseCatalog, type CatalogFile } from './format';

/** The catalog as shipped. Throws if the file fails its format check, which the tests rule out. */
export function loadCatalogV1(): CatalogFile {
  const result = parseCatalog(raw);
  if (!result.ok) {
    throw new Error(`catalog v1 is invalid: ${result.issues.map((i) => `${i.path} ${i.message}`).join('; ')}`);
  }
  return result.value;
}
