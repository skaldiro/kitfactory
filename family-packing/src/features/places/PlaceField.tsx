/**
 * The S02 place field (W6-08, issue #64, decision 43): one search box over
 * the bundled place list, offline. Suggestions from 2 letters, each saying
 * what and where it is; "Add <what you typed>" is always the last row. Then
 * one follow-up at most: "What's the nearest town?" for the parent's own
 * place, or "Where in Italy?" for a country or big region. Both can be
 * skipped. Nothing is picked for the parent, even when only one place matches.
 */
import { Check, MapPin, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { TextLink } from '@/components/Button';
import { TextField } from '@/components/Form';
import { ICON_STROKE } from '@/components/IconButton';
import { Text } from '@/components/Text';
import { archivo, color, iconSize, radius, spacing } from '@/theme';

import type { DraftPick } from '../trip-draft/draftSchema';
import { isArea } from './kinds';
import { openPlaces } from './open';
import { ownDetail, ownPlace, pickedLine, placeFromHit, withWhere } from './pick';
import { MIN_QUERY, searchPlaces, type PlaceDb, type PlaceHit, type SearchOptions } from './search';

/** GeoNames asks for credit wherever its data shows (CC BY 4.0). */
export const PLACES_CREDIT = 'Places from GeoNames (CC BY 4.0)';

const NAME_MAX = 80;

/** Suggestions for `text`, newest typing wins; empty under 2 letters or while the file opens. */
export function usePlaceSearch(text: string, options: SearchOptions, on: boolean, open: () => Promise<PlaceDb> = openPlaces): PlaceHit[] {
  // An answer to older typing never replaces a newer one, and the last answer
  // stays up while the next one comes, so rows don't flicker as you type.
  const [found, setFound] = useState<PlaceHit[]>([]);
  const key = JSON.stringify(options);
  const ask = on && text.trim().length >= MIN_QUERY ? `${key}\n${text}` : '';
  useEffect(() => {
    if (!ask) return;
    let live = true;
    open()
      .then((db) => searchPlaces(db, text, JSON.parse(key) as SearchOptions))
      // No place file (a broken install): the parent can still add their own place.
      .catch((): PlaceHit[] => [])
      .then((hits) => {
        if (live) setFound(hits);
      });
    return () => {
      live = false;
    };
  }, [ask, text, key, open]);
  return ask ? found : [];
}

type Props = {
  index: number;
  text: string;
  pick: DraftPick | null | undefined;
  /** Countries of the other stops, as picked: they rank higher. */
  tripCountries: readonly string[];
  onText: (text: string) => void;
  onPick: (text: string, pick: DraftPick | null) => void;
  /** Beside the field: S02's remove button. */
  trailing?: React.ReactNode;
  maxLength: number;
  /** Tests pass an opener over the built file. */
  open?: () => Promise<PlaceDb>;
  /** Scrolls the field to the top of the form, so its suggestions show above the keyboard. */
  onReveal?: (field: React.ComponentRef<typeof View>) => void;
};

export function PlaceField({ index, text, pick, tripCountries, onText, onPick, trailing, maxLength, open = openPlaces, onReveal }: Props) {
  const wrap = useRef<React.ComponentRef<typeof View>>(null);
  const reveal = () => {
    if (wrap.current) onReveal?.(wrap.current);
  };
  const [focused, setFocused] = useState(false);
  // The parent's own place, waiting for its nearest town.
  const [adding, setAdding] = useState<string | null>(null);
  const [follow, setFollow] = useState('');
  const asksWhere = !!pick && isArea(pick.place.kind ?? 'own') && pick.place.kind !== 'own' && !pick.where_asked;
  const listing = focused && !pick && adding === null && text.trim().length >= MIN_QUERY;
  const hits = usePlaceSearch(text, { tripCountries: [...tripCountries] }, listing, open);
  const stop = `stop ${index + 1}`;

  const choose = (hit: PlaceHit) => {
    Keyboard.dismiss();
    const place = placeFromHit(hit);
    onPick(hit.name, { place, detail: hit.detail, where_asked: !isArea(hit.kind) });
    setFollow('');
  };

  const startOwn = () => {
    setAdding(text.trim().slice(0, NAME_MAX));
    setFollow('');
  };

  return (
    <View ref={wrap} style={styles.wrap}>
      <View style={styles.inline}>
        <View style={styles.flex}>
          <TextField
            strong
            accessibilityLabel={`Stop ${index + 1}`}
            accessibilityHint="Type 2 letters for suggestions"
            placeholder="City, region or country"
            value={text}
            maxLength={maxLength}
            autoCapitalize="words"
            autoCorrect={false}
            returnKeyType="done"
            onFocus={() => {
              setFocused(true);
              reveal();
            }}
            onBlur={() => setFocused(false)}
            onChangeText={(t) => {
              setAdding(null);
              onText(t);
            }}
          />
        </View>
        {trailing}
      </View>

      {listing ? (
        <View style={styles.panel} accessibilityLabel={`Places for ${stop}`}>
          {hits.map((hit) => (
            <SuggestionRow key={hit.sourceId} hit={hit} onPress={() => choose(hit)} />
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Add ${text.trim()} as your own place`}
            onPress={startOwn}
            style={({ pressed }) => [styles.row, styles.addRow, pressed && styles.pressed]}
          >
            <Plus size={iconSize.regular} color={color.ink} strokeWidth={ICON_STROKE} />
            <Text variant="small" style={[styles.flex, styles.semibold]} numberOfLines={1}>
              Add &ldquo;{text.trim()}&rdquo;
            </Text>
          </Pressable>
          <Text variant="label" tone="muted" style={[styles.plain, styles.credit]}>
            {PLACES_CREDIT}
          </Text>
        </View>
      ) : null}

      {adding !== null ? (
        <FollowUp
          question="What’s the nearest town?"
          hint={`So Scout knows the country and weather for ${adding}. A country is enough.`}
          label={`Nearest town to ${adding}`}
          placeholder="Town or country"
          value={follow}
          onChange={setFollow}
          options={{ tripCountries: [...tripCountries] }}
          open={open}
          onFocus={reveal}
          onChoose={(hit) => {
            Keyboard.dismiss();
            onPick(adding, { place: ownPlace(adding, hit), detail: ownDetail(hit), where_asked: true });
            setAdding(null);
          }}
          onSkip={() => {
            // Unplaced: Scout tries to place it; S04 says what may be missing.
            onPick(adding, null);
            setAdding(null);
          }}
        />
      ) : null}

      {pick && asksWhere ? (
        <FollowUp
          question={`Where in ${text.trim()}?`}
          hint="For the usual weather there. You can skip this."
          label={`Where in ${text.trim()}`}
          placeholder="Town or place"
          value={follow}
          onChange={setFollow}
          options={{ within: { country: pick.place.country, region: pick.place.kind === 'country' ? null : pick.place.region }, pointsOnly: true }}
          open={open}
          onFocus={reveal}
          onChoose={(hit) => {
            Keyboard.dismiss();
            onPick(text, { ...pick, place: withWhere(pick.place, hit), where_asked: true });
          }}
          onSkip={() => onPick(text, { ...pick, where_asked: true })}
        />
      ) : null}

      {pick && !asksWhere ? <PickedLine pick={pick} /> : null}
    </View>
  );
}

function PickedLine({ pick }: { pick: DraftPick }) {
  const line = pickedLine(pick);
  return (
    <View style={styles.picked} accessible accessibilityLabel={`Picked: ${line}`}>
      <Check size={iconSize.regular} color={color.done} strokeWidth={ICON_STROKE} />
      <Text variant="label" tone="muted" style={[styles.plain, styles.flex]} numberOfLines={2}>
        {line}
      </Text>
    </View>
  );
}

function SuggestionRow({ hit, onPress }: { hit: PlaceHit; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${hit.name}, ${hit.detail}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <MapPin size={iconSize.regular} color={color.muted} strokeWidth={ICON_STROKE} />
      <View style={styles.flex}>
        <Text variant="small" style={styles.semibold} numberOfLines={1}>
          {hit.name}
        </Text>
        <Text variant="label" tone="muted" style={styles.plain} numberOfLines={1}>
          {hit.detail}
        </Text>
      </View>
    </Pressable>
  );
}

/** One question after the pick, searched in the same list, with Skip. */
function FollowUp({
  question,
  hint,
  label,
  placeholder,
  value,
  onChange,
  options,
  open,
  onFocus,
  onChoose,
  onSkip,
}: {
  question: string;
  hint: string;
  label: string;
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
  options: SearchOptions;
  open: () => Promise<PlaceDb>;
  onFocus: () => void;
  onChoose: (hit: PlaceHit) => void;
  onSkip: () => void;
}) {
  const hits = usePlaceSearch(value, options, true, open);
  return (
    <View style={styles.follow}>
      <View style={styles.followHead}>
        <Text variant="small" style={[styles.flex, styles.semibold]} accessibilityRole="header">
          {question}
        </Text>
        <TextLink label="Skip" role="button" tone="muted" accessibilityLabel={`Skip: ${question}`} onPress={onSkip} />
      </View>
      <Text variant="label" tone="muted" style={styles.plain}>
        {hint}
      </Text>
      <TextField
        accessibilityLabel={label}
        placeholder={placeholder}
        value={value}
        autoFocus
        onFocus={onFocus}
        maxLength={NAME_MAX}
        autoCapitalize="words"
        autoCorrect={false}
        returnKeyType="done"
        onChangeText={onChange}
      />
      {hits.length > 0 ? (
        <View style={[styles.panel, styles.innerPanel]}>
          {hits.map((hit) => (
            <SuggestionRow key={hit.sourceId} hit={hit} onPress={() => onChoose(hit)} />
          ))}
          <Text variant="label" tone="muted" style={[styles.plain, styles.credit]}>
            {PLACES_CREDIT}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing['2'] - 2 },
  flex: { flex: 1 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'] },
  plain: { textTransform: 'none', letterSpacing: 0 },
  semibold: { fontFamily: archivo('600') },
  panel: {
    marginRight: spacing.input,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: color.edge,
    backgroundColor: color.card,
    overflow: 'hidden',
  },
  row: {
    minHeight: spacing.touch + spacing['1'],
    paddingHorizontal: spacing['3'],
    paddingVertical: spacing['1'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    borderBottomWidth: 1,
    borderBottomColor: color.divider,
  },
  addRow: { minHeight: spacing.touch },
  innerPanel: { marginRight: 0 },
  pressed: { backgroundColor: color['row-highlight'] },
  credit: { paddingHorizontal: spacing['3'], paddingVertical: spacing['1'] + 2 },
  picked: { flexDirection: 'row', alignItems: 'center', gap: spacing['1'] + 2, paddingLeft: spacing['1'], marginRight: spacing.input },
  follow: {
    marginRight: spacing.input,
    padding: spacing['3'],
    borderRadius: radius.control,
    backgroundColor: color.mist,
    gap: spacing['2'],
  },
  followHead: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
});
