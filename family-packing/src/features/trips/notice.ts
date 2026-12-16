/**
 * The undo toast that follows a trip action to another screen: Archive or
 * Delete in M1 over S05 or S06 goes home (C1 "After go: Home"), and home
 * shows "Archived Italy" with Undo for what is left of the 5-second window
 * (R9, M1-2).
 */
import { useCallback, useEffect, useState } from 'react';

import { motion } from '@/theme';

export type Notice = {
  text: string;
  undo?: () => Promise<void>;
  until: number;
};

let pending: Notice | null = null;

export function makeNotice(text: string, undo?: () => Promise<void>, now: number = Date.now()): Notice {
  return { text, undo, until: now + motion['undo-window'].duration };
}

/** Leaves a toast for the next screen that calls `takeNotice`. */
export function leaveNotice(notice: Notice): void {
  pending = notice;
}

/** The toast left for this screen, if its undo window is still open. Taking it clears it. */
export function takeNotice(now: number = Date.now()): Notice | null {
  const n = pending;
  pending = null;
  return n && n.until > now ? n : null;
}

/**
 * A screen's toast: shown until its window closes. `undo` runs the notice's
 * undo, hides the toast and then calls `after` (to reload the screen).
 */
export function useNotice(after?: () => void) {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), Math.max(0, notice.until - Date.now()));
    return () => clearTimeout(t);
  }, [notice]);

  const undo = useCallback(() => {
    const n = notice;
    setNotice(null);
    if (!n?.undo) return;
    void n.undo().then(after, after);
  }, [notice, after]);

  return { notice, show: setNotice, undo };
}
