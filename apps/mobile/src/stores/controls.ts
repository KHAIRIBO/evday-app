import { create } from 'zustand';

import type { AppStateT } from '@workspace/shared/schema';

/** What the owner set in the dashboard's App control. Everything is on until the server says otherwise. */
export const useControls = create<AppStateT>(() => ({
  maintenance: null,
  announcement: null,
  signupsOpen: true,
  assistantOn: true,
  scanOn: true,
  update: null,
}));
