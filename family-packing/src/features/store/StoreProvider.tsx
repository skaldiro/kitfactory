/**
 * Opens the on-phone store once for the whole app and hands it to screens.
 * Screens read `useStore()`: `store` is null until the store is open, and
 * `error` says why it couldn't open (for example data from a newer app).
 */
import { createContext, useContext, useEffect, useState } from 'react';

import { openStore } from './open';
import { sqliteBackend } from './sqlite';
import type { KeyValueBackend, Store } from './store';

type StoreState = { store: Store | null; error: Error | null };

const StoreContext = createContext<StoreState>({ store: null, error: null });

export function StoreProvider({
  children,
  backend,
}: {
  children: React.ReactNode;
  /** Tests pass memoryBackend(); the app uses the SQLite file. */
  backend?: KeyValueBackend;
}) {
  const [state, setState] = useState<StoreState>({ store: null, error: null });

  useEffect(() => {
    let live = true;
    openStore(backend ?? sqliteBackend()).then(
      (store) => live && setState({ store, error: null }),
      (error: unknown) => live && setState({ store: null, error: error instanceof Error ? error : new Error(String(error)) }),
    );
    return () => {
      live = false;
    };
  }, [backend]);

  return <StoreContext.Provider value={state}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreState {
  return useContext(StoreContext);
}
