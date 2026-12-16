/**
 * S02b · Date picker (spec 5, S02b; design/source/DatePicker.dc.html): a sheet
 * over S02 for one stop. First tap sets Arrive, second sets Leave; a tap before
 * Arrive restarts. Past days are disabled and announced as in the past.
 */
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text as RNText, View } from 'react-native';

import { Button } from '@/components/Button';
import { ICON_STROKE } from '@/components/IconButton';
import { ScoutMark } from '@/components/Marks';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { archivo, color, iconSize, MAX_FONT_SCALE, radius, spacing, type } from '@/theme';

import {
  dayLabel,
  dayLabelComma,
  dayOfMonth,
  daysBetween,
  monthGrid,
  monthLabel,
  monthOf,
  nightsLabel,
  spokenDay,
} from './dates';
import { checkStopDates, isDated, stopName, type TripDraft } from './draft';

const WEEK = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

type Props = {
  draft: TripDraft;
  index: number;
  /** Today on this phone, `YYYY-MM-DD`. */
  today: string;
  onClose: () => void;
  onSet: (start: string, end: string) => void;
};

export function DatePickerSheet({ draft, index, today, onClose, onSet }: Props) {
  const stop = draft.stops[index];
  const name = stop.place.trim();
  const called = name || `stop ${index + 1}`;
  const [arrive, setArrive] = useState<string | null>(stop.start && stop.start >= today ? stop.start : null);
  const [leave, setLeave] = useState<string | null>(arrive && stop.end ? stop.end : null);
  const first = monthOf(today);
  const [view, setView] = useState(() => monthOf(arrive ?? today));
  const atFirstMonth = view.year === first.year && view.month === first.month;

  const others = useMemo(
    () => draft.stops.map((s, i) => ({ s, i })).filter(({ s, i }) => i !== index && isDated(s)),
    [draft.stops, index],
  );
  const inOtherStop = (day: string) => others.some(({ s }) => s.start !== null && s.end !== null && day >= s.start && day <= s.end);

  const pick = (day: string) => {
    if (day < today) return;
    if (!arrive || leave || day < arrive) {
      setArrive(day);
      setLeave(null);
    } else {
      setLeave(day);
    }
  };

  const move = (by: number) => {
    const m = view.month + by;
    setView({ year: view.year + Math.floor(m / 12), month: ((m % 12) + 12) % 12 });
  };

  const check = arrive && leave ? checkStopDates(draft, index, arrive, leave) : null;

  let line: string;
  if (!arrive) line = `Tap the day you arrive in ${called}.`;
  else if (!leave) line = `Now tap the day you leave ${called}.`;
  else {
    const nights = daysBetween(arrive, leave);
    line = nights === 0 ? `A day stop in ${called}, no nights.` : `${nightsLabel(nights)} in ${called}.`;
    if (check?.kind === 'ok' && check.movesNext) line += ` ${check.movesNext} moves to start the day you leave.`;
    if (check?.kind === 'swallows') line += ` That covers ${check.next}'s dates. Move ${check.next} too?`;
    if (check?.kind === 'before-previous') {
      line = `${check.previous} ends ${dayLabel(check.previousEnd)}, so ${called} can start that day at the earliest.`;
    }
  }

  let cta: { label: string; ready: boolean };
  if (!arrive) cta = { label: 'Pick the day you arrive', ready: false };
  else if (!leave) cta = { label: 'Pick the day you leave', ready: false };
  else if (check?.kind === 'before-previous') cta = { label: 'Pick another day', ready: false };
  else if (check?.kind === 'swallows') cta = { label: `Move ${check.next} too`, ready: true };
  else cta = { label: name ? `Set ${name} dates` : 'Set these dates', ready: true };

  const otherNames = others.map(({ s, i }) => stopName(s, i));

  return (
    <Sheet
      visible
      title={name ? `Dates in ${name}` : `Dates for stop ${index + 1}`}
      label={`Stop ${index + 1} of ${draft.stops.length}`}
      onClose={onClose}
    >
      <View style={styles.fields}>
        <Field label="Arrive" value={arrive ? dayLabelComma(arrive) : 'Pick a day'} active={!arrive} />
        <Field label="Leave" value={leave ? dayLabelComma(leave) : 'Pick a day'} active={!!arrive && !leave} />
      </View>

      <View style={styles.monthRow}>
        <MonthArrow label="Previous month" icon="prev" disabled={atFirstMonth} onPress={() => move(-1)} />
        <Text variant="subhead" accessibilityLiveRegion="polite" style={styles.monthLabel}>
          {monthLabel(view.year, view.month)}
        </Text>
        <MonthArrow label="Next month" icon="next" onPress={() => move(1)} />
      </View>

      <View>
        <View style={styles.week} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {WEEK.map((d, i) => (
            <Text key={i} variant="label" tone="muted" style={styles.weekDay}>
              {d}
            </Text>
          ))}
        </View>
        <View style={styles.grid}>
          {monthGrid(view.year, view.month).map((day, i) => {
            if (!day) return <View key={`blank-${i}`} style={styles.cell} />;
            const past = day < today;
            const isArrive = day === arrive;
            const isLeave = day === leave;
            const edge = isArrive || isLeave;
            const ranged = arrive && leave && arrive !== leave && day >= arrive && day <= leave;
            const other = !edge && inOtherStop(day);
            const bits = [spokenDay(day)];
            if (isArrive) bits.push('arriving');
            if (isLeave) bits.push('leaving');
            if (day === today) bits.push('today');
            if (other) bits.push('another stop');
            if (past) bits.push('in the past');
            return (
              <View
                key={day}
                style={[
                  styles.cell,
                  ranged && styles.band,
                  ranged && isArrive && styles.bandStart,
                  ranged && isLeave && styles.bandEnd,
                ]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={bits.join(', ')}
                  accessibilityState={{ disabled: past, selected: edge }}
                  disabled={past}
                  onPress={() => pick(day)}
                  style={[styles.day, edge && styles.dayEdge, day === today && !edge && styles.dayToday]}
                >
                  <RNText maxFontSizeMultiplier={MAX_FONT_SCALE}
                    style={[
                      type.body,
                      styles.dayText,
                      { color: edge ? color.mist : past ? color.edge : color.ink },
                      edge && styles.dayTextEdge,
                    ]}
                  >
                    {dayOfMonth(day)}
                  </RNText>
                </Pressable>
                {other ? <View style={styles.otherMark} /> : null}
              </View>
            );
          })}
        </View>
      </View>

      {otherNames.length > 0 ? (
        <View style={styles.legend} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={styles.legendItem}>
            <View style={styles.legendDash} />
            <Text variant="label" tone="muted" style={styles.plain}>
              {otherNames.join(', then ')}
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={styles.legendSquare} />
            <Text variant="label" tone="muted" style={styles.plain}>
              {name || `Stop ${index + 1}`}
            </Text>
          </View>
        </View>
      ) : null}

      <View style={styles.scoutLine}>
        <ScoutMark size={iconSize.regular} />
        <Text variant="small" tone="muted" accessibilityLiveRegion="polite" style={styles.flex}>
          {line}
        </Text>
      </View>

      <Button
        label={cta.label}
        wide
        inactive={!cta.ready}
        disabled={!cta.ready}
        onPress={() => arrive && leave && onSet(arrive, leave)}
      />
    </Sheet>
  );
}

function Field({ label, value, active }: { label: string; value: string; active: boolean }) {
  return (
    <View style={[styles.field, { borderColor: active ? color.ink : color.edge }]}>
      <Text variant="label" tone="muted">
        {label}
      </Text>
      <Text style={styles.fieldValue}>{value}</Text>
    </View>
  );
}

function MonthArrow({
  label,
  icon,
  disabled,
  onPress,
}: {
  label: string;
  icon: 'prev' | 'next';
  disabled?: boolean;
  onPress: () => void;
}) {
  const Icon = icon === 'prev' ? ChevronLeft : ChevronRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.arrow}
    >
      <Icon size={iconSize.regular} color={disabled ? color.edge : color.ink} strokeWidth={ICON_STROKE} />
    </Pressable>
  );
}

const CELL = spacing.touch;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  plain: { textTransform: 'none', letterSpacing: 0 },
  fields: { flexDirection: 'row', gap: spacing['2'] },
  field: {
    flex: 1,
    minHeight: spacing.button,
    borderWidth: 1.5,
    borderRadius: radius.control,
    paddingHorizontal: spacing['3'] + 2,
    justifyContent: 'center',
    gap: 2,
  },
  fieldValue: { fontFamily: archivo('600') },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  monthLabel: { flex: 1, textAlign: 'center' },
  arrow: {
    width: spacing.touch,
    height: spacing.touch,
    borderRadius: radius.pill,
    backgroundColor: color.mist,
    alignItems: 'center',
    justifyContent: 'center',
  },
  week: { flexDirection: 'row', marginBottom: spacing['2'] },
  weekDay: { width: `${100 / 7}%`, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing['1'] },
  cell: { width: `${100 / 7}%`, height: CELL },
  band: { backgroundColor: color.mist },
  bandStart: { borderTopLeftRadius: radius.control, borderBottomLeftRadius: radius.control },
  bandEnd: { borderTopRightRadius: radius.control, borderBottomRightRadius: radius.control },
  day: { flex: 1, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  dayEdge: { backgroundColor: color.ink },
  dayToday: { borderWidth: 1.5, borderColor: color.ink },
  dayText: { textAlign: 'center' },
  dayTextEdge: { fontFamily: archivo('700') },
  otherMark: {
    position: 'absolute',
    bottom: spacing['1'] + 1,
    alignSelf: 'center',
    width: spacing['3'] + 2,
    height: 3,
    borderRadius: radius.pill,
    backgroundColor: color.edge,
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing['3'] + 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] - 2 },
  legendDash: { width: spacing['3'] + 2, height: 3, borderRadius: radius.pill, backgroundColor: color.edge },
  legendSquare: { width: spacing['3'] + 2, height: spacing['3'] + 2, borderRadius: spacing['1'], backgroundColor: color.ink },
  scoutLine: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['2'] },
});
