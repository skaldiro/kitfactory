# Place file

`build.mjs` makes the bundled place file the S02 place search reads (W6-08, issue #64, decision 43):

- `assets/places/places.db`, an SQLite file the app copies on first use of the place field.
- `src/features/places/version.ts`, the file's content hash. A new hash makes phones replace their copy.

```bash
node scripts/places/build.mjs
```

The first run downloads the GeoNames files below into `scripts/places/.cache/` (gitignored, about 40 MB). Later runs reuse them, so the same inputs build the same file. Delete `.cache/` to pick up newer GeoNames data, then check the search tests still pass. The build fails when the file is over 5 MB compressed (gzip -9), or when an input row doesn't resolve.

## Sources

- GeoNames (https://www.geonames.org, CC BY 4.0): `countryInfo.txt`, `admin1CodesASCII.txt`, `admin2Codes.txt` and `cities1000.zip`. The app credits it under the suggestions ("Places from GeoNames (CC BY 4.0)").
- `vacation-places.tsv`: places families go that aren't towns, regions or countries: parks, lakes, islands, coasts, ski areas, theme parks, wine regions and resorts. One row each, reviewed by a founder:
  - `id`: a short slug, never reused (stored as `kitmunk:<id>` on stops).
  - `name`, `kind` (park, island, lake, coast, wine, ski, resort, theme_park or area), `country` (ISO code), `region` (its first-level region as GeoNames names it, or empty).
  - `lat`, `lon`: where weather is looked up.
  - `other_names`: `;`-separated, for example `Disney World;WDW`.
  - `fame`: 1 to 3, how often US families go. It ranks the place.
  - `checked_against`: `geonames:<id>` when a GeoNames feature with that name is there (its coordinates are used), or the Wikipedia page that confirms it. When that GeoNames id is a country, region, county or town of the same name (Bali, Niseko), the row replaces it, so the place shows once, as the vacation kind.
- `other-names.tsv`: extra names for places already in the file (Firenze, NYC, Holland). Each row names the place by name, country, optional region and kind.

## What's left out, and why

Budget is 5 MB compressed, so the file keeps only what search needs: GeoNames alternate names (mostly transliterations) are not imported; the county a town sits in is kept for US towns only; later words of a name ("vegas" in Las Vegas) are searchable for towns over 50,000 people and for every region and vacation place. A county named like its biggest town is stored as that town.
