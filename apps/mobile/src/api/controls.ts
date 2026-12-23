import { queryClient } from '@/lib/query-client';
import { useControls } from '@/stores/controls';
import type { AppStateT } from '@workspace/shared/schema';

import { request } from './client';

/** Asks the server what is switched on. When it can't be reached, the last answer stays. */
export async function loadControls(): Promise<void> {
  const wasClosed = useControls.getState().maintenance !== null;
  try {
    const next = await request<AppStateT>('/api/app');
    useControls.setState(next);
    // Screens that failed while the app was closed load again.
    if (wasClosed && !next.maintenance) void queryClient.invalidateQueries();
  } catch {
    // Offline, or a server from before the dashboard existed.
  }
}
