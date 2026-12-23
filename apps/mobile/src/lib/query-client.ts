import { QueryClient } from '@tanstack/react-query';

// Module-level so the session store can empty it on sign-out — otherwise
// the next account signed in on this device briefly sees the last one's data.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Retry server hiccups only. Repeating an unreachable or rejected request
      // just doubles the wait before the person sees what's wrong.
      retry: (failures, error) => failures < 1 && ((error as { status?: number }).status ?? 500) >= 500,
    },
  },
});
