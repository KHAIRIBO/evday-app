import { createClient } from '@supabase/supabase-js';

// Server-only client. SUPABASE_SECRET_KEY is Supabase's current key name;
// keep the legacy variable as a fallback for existing deployments.
const secretKey = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;

export const admin = createClient(process.env.SUPABASE_URL!, secretKey!, {
  auth: { persistSession: false },
});
