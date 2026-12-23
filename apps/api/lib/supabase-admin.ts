import { createClient } from '@supabase/supabase-js';

import { ApiError } from './errors';

// Server-only client. SUPABASE_SECRET_KEY is Supabase's current key name;
// keep the legacy variable as a fallback for existing deployments.
function connect() {
  const url = process.env.SUPABASE_URL;
  const secretKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !secretKey) throw new ApiError(503, 'NOT_CONFIGURED', 'The server has no database settings yet.');
  return createClient(url, secretKey, { auth: { persistSession: false } });
}

type Client = ReturnType<typeof connect>;
let client: Client | undefined;

/** Connects on first use: a host such as Vercel loads this file while it builds, and may have no settings yet. */
export const admin = new Proxy({} as Client, {
  get(_, name) {
    client ??= connect();
    const value: unknown = Reflect.get(client, name);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});
