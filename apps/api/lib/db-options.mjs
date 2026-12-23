// How to connect to the address in DATABASE_URL. Shared by the server (lib/db.ts)
// and "pnpm db:setup" (scripts/setup-db.mjs), so both do it the same way.

/**
 * `sslmode=require`, which hosts such as Aiven put in the address, means: encrypt,
 * but don't check who answers. With the host's certificate in DATABASE_CA that is
 * checked as well. "pnpm db:setup" fills it in.
 *
 * @param {string} address
 * @param {string} [ca] the certificate as base64
 * @returns {{ connectionString: string, ssl: false | { rejectUnauthorized?: boolean, ca?: string } }}
 */
export function connectionOptions(address, ca) {
  const url = new URL(address);
  const here = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname);
  const mode = url.searchParams.get('sslmode') ?? (here ? 'disable' : 'require');
  // The driver would read sslmode in its own way and ignore the ssl option below.
  for (const name of [...url.searchParams.keys()]) if (/^(ssl|uselibpq)/.test(name)) url.searchParams.delete(name);
  const connectionString = url.toString();
  if (mode === 'disable') return { connectionString, ssl: false };
  if (ca) return { connectionString, ssl: { ca: Buffer.from(ca, 'base64').toString() } };
  return { connectionString, ssl: mode.startsWith('verify') ? {} : { rejectUnauthorized: false } };
}
