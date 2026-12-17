/**
 * A parent's pick as the place a stop keeps (W6-08, issue #64, spec 4.1.2
 * "Per stop: place"). A pick always wins: Scout's J1 never replaces it and
 * only places stops nobody picked.
 */
import type { Stop } from '../model/entities';
import type { DraftPick } from '../trip-draft/draftSchema';
import { isArea } from './kinds';
import { placeLabel, type PlaceHit } from './search';

export type StopPlace = NonNullable<Stop['place']>;

/** A place picked from the suggestions. Countries, regions and counties have no coordinates. */
export function placeFromHit(hit: PlaceHit): StopPlace {
  return {
    label: placeLabel(hit),
    country: hit.country,
    lat: hit.lat,
    lon: hit.lon,
    resolved_by: 'user',
    kind: hit.kind,
    region: hit.region,
    subregion: hit.subregion,
    source_id: hit.sourceId,
    near: null,
  };
}

/**
 * The parent's own place ("Grandma's farm"): their name, with the country,
 * region and coordinates of the nearest town they picked. Picking just a
 * country gives the country and no coordinates.
 */
export function ownPlace(name: string, near: PlaceHit): StopPlace {
  const point = !isArea(near.kind);
  return {
    label: name.trim().slice(0, 80),
    country: near.country,
    lat: point ? near.lat : null,
    lon: point ? near.lon : null,
    resolved_by: 'user',
    kind: 'own',
    region: near.kind === 'country' ? null : near.region,
    subregion: point || near.kind === 'county' ? near.subregion : null,
    source_id: near.sourceId,
    near: placeLabel(near),
  };
}

/**
 * A big area made exact by "Where in Italy?": the stop keeps the area as
 * picked, with the coordinates (and region) of the place inside it.
 */
export function withWhere(area: StopPlace, inside: PlaceHit): StopPlace {
  if (inside.lat === null || inside.lon === null) return area;
  return {
    ...area,
    lat: inside.lat,
    lon: inside.lon,
    region: area.region ?? inside.region,
    subregion: area.subregion ?? inside.subregion,
    near: placeLabel(inside),
  };
}

/** True when the stop's place has no point yet: weather must not treat it as exact (W6-03). */
export function needsWhere(place: StopPlace): boolean {
  return place.lat === null || place.lon === null;
}

/** "Your place near Rome, Lazio, Italy"; "Your place in Italy" when the parent picked just a country or region. */
export function ownDetail(near: PlaceHit): string {
  return `Your place ${isArea(near.kind) ? 'in' : 'near'} ${placeLabel(near)}`;
}

/** What the stop's place is, under the field once picked: "City in Tuscany, Italy", "Country · around Florence". */
export function pickedLine(pick: DraftPick): string {
  const place: StopPlace = pick.place;
  if (place.kind === 'own' || !place.near) return pick.detail;
  return `${pick.detail} · around ${place.near.split(',')[0]}`;
}
