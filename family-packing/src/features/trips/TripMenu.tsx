/**
 * M1 Trip menu (spec section 6, design/source/TripMenu.dc.html): a sheet over
 * S05, S06 or an S01b card with the trip's dates and name, then Bags, Pack
 * together, Archive trip (at once, with undo) and Delete trip (C1, red).
 *
 * Not here yet: Edit trip details (S02 in edit mode with the change preview;
 * no build task holds it yet) and New trip from this one (S12, W10-04).
 */
import { router, type Href } from 'expo-router';
import { Archive, Briefcase, Trash2, Users, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Confirm } from '@/components/Confirm';
import { ICON_STROKE } from '@/components/IconButton';
import { Sheet } from '@/components/Sheet';
import { Text } from '@/components/Text';
import { useStore } from '@/features/store/StoreProvider';
import { color, iconSize, motion, spacing } from '@/theme';

import { archiveTrip, deleteTrip, putBack, putTrip } from './actions';
import { leaveNotice, makeNotice, type Notice } from './notice';
import { archivedText, deletedText, deleteConfirm } from './trips';

type Props = {
  visible: boolean;
  tripId: string;
  name: string;
  /** "Nov 20–29" */
  span: string;
  /** For C1's body: "The list and its 160 items go…" */
  lineCount: number;
  /** Archive shows only for a trip whose list is made (`canArchive`). */
  canArchive: boolean;
  onClose: () => void;
  /** After Archive or Delete: the toast with Undo for the screen that shows it. */
  onDone: (notice: Notice) => void;
};

export function TripMenu({ visible, tripId, name, span, lineCount, canArchive, onClose, onDone }: Props) {
  const { store } = useStore();
  const [confirming, setConfirming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const go = (href: Href) => {
    onClose();
    router.push(href);
  };

  const archive = async () => {
    onClose();
    if (!store) return;
    const change = await archiveTrip(store, tripId);
    if (change) onDone(makeNotice(archivedText(name), () => putTrip(store, change.before)));
  };

  // One dialog at a time: the sheet fades out before C1 fades in.
  const askDelete = () => {
    onClose();
    timer.current = setTimeout(() => setConfirming(true), motion.sheet.duration);
  };

  const remove = async () => {
    setConfirming(false);
    if (!store) return;
    const snapshot = await deleteTrip(store, tripId);
    if (snapshot) onDone(makeNotice(deletedText(name), () => putBack(store, snapshot)));
  };

  const words = deleteConfirm({ name }, lineCount);

  return (
    <>
      <Sheet visible={visible} label={span || undefined} title={name} onClose={onClose}>
        <View>
          <MenuRow icon={Briefcase} label="Bags" onPress={() => go({ pathname: '/trips/[id]/bags', params: { id: tripId } })} />
          <MenuRow icon={Users} label="Pack together" onPress={() => go('/household')} />
          {canArchive ? <MenuRow icon={Archive} label="Archive trip" onPress={() => void archive()} /> : null}
          <MenuRow icon={Trash2} label="Delete trip" danger onPress={askDelete} />
        </View>
      </Sheet>
      <Confirm
        visible={confirming}
        icon={Trash2}
        title={words.title}
        body={words.body}
        go="Delete trip"
        back="Keep it"
        onGo={() => void remove()}
        onBack={() => setConfirming(false)}
      />
    </>
  );
}

function MenuRow({ icon: Icon, label, danger, onPress }: { icon: LucideIcon; label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Icon size={iconSize.regular} color={danger ? color.danger : color.ink} strokeWidth={ICON_STROKE} />
      <Text variant="body-strong" tone={danger ? 'danger' : 'ink'} style={styles.flex}>
        {label}
      </Text>
    </Pressable>
  );
}

/** M1 over S05 or S06: Archive and Delete go home, where the toast and Undo show (C1 "After go: Home"). */
export function goHomeWith(notice: Notice) {
  leaveNotice(notice);
  router.dismissTo('/');
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.85 },
  row: {
    minHeight: spacing.button,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'] + 2,
    paddingHorizontal: spacing['2'],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.divider,
  },
});
