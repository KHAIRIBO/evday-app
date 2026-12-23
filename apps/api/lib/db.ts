import { attachDatabasePool } from '@vercel/functions';
import pg from 'pg';

import { connectionOptions } from './db-options.mjs';
import { ApiError, DatabaseTrouble } from './errors';

// Everything the app keeps is in one PostgreSQL database, uploaded files
// included. Its tables are in database/*.sql.

// Counts and sizes in bytes. None comes near the size where a number loses digits.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

function connect(): pg.Pool {
  const address = process.env.DATABASE_URL?.trim();
  if (!address) throw new ApiError(503, 'NOT_CONFIGURED', 'The server has no database settings yet.');
  const pool = new pg.Pool({
    ...connectionOptions(address, process.env.DATABASE_CA),
    application_name: 'khairibo',
    // Aiven's free plan allows 20 connections in all, and Vercel can run several servers at once.
    max: 4,
    idleTimeoutMillis: 10_000,
    // The phone gives up after 20 seconds; this leaves time to tell it what's wrong.
    connectionTimeoutMillis: 10_000,
    statement_timeout: 30_000,
  });
  pool.on('error', (error) => console.error('[db] an unused connection was lost:', error.message)); // the next query opens a new one
  attachDatabasePool(pool); // on Vercel: closes unused connections before the server is put to sleep
  return pool;
}

// On globalThis because Next.js may load this file once for the API routes and
// once for the dashboard, and they should share one set of connections.
const shared = globalThis as typeof globalThis & { __pool?: pg.Pool };

/** Names the kind of trouble when it is one the owner can fix; any other error stays as it is. */
function explained(error: unknown): unknown {
  const { code = '', message = '' } = (error ?? {}) as { code?: string; message?: string };
  if (/^(28|3D000)/.test(code) || /CERT|ALTNAME|ISSUER|VERIFY_LEAF/.test(code)) return new DatabaseTrouble('refused', message);
  if (/^(42P01|42703|3F000)$/.test(code)) return new DatabaseTrouble('outdated', message);
  if (/^(53100|25006)$/.test(code)) return new DatabaseTrouble('full', message); // no space left; Aiven then only allows reading
  if (code === '53300') return new DatabaseTrouble('busy', message);
  if (/^(08|57P0)|^(ENOTFOUND|EAI_AGAIN|ECONN\w+|ETIMEDOUT|EPIPE|\w*UNREACH)$/.test(code) || /timeout exceeded when trying to connect|connection terminated|connection timeout/i.test(message)) {
    return new DatabaseTrouble('unreachable', message || code);
  }
  return error;
}

const camelCase = (row: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(row).map(([name, value]) => [name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase()), value]));

/**
 * Runs one statement and returns its rows, with created_at as createdAt and so
 * on. Every ${value} is sent apart from the text, so nothing in it can change
 * what the statement does.
 *
 * It connects on first use: a host such as Vercel loads this file while it
 * builds, and may have no settings yet.
 */
export async function sql<Row = Record<string, unknown>>(text: TemplateStringsArray, ...values: unknown[]): Promise<Row[]> {
  shared.__pool ??= connect();
  const statement = text.reduce((before, part, i) => `${before}$${i}${part}`);
  for (let wait = 200; ; wait *= 2) {
    try {
      return (await shared.__pool.query(statement, values)).rows.map(camelCase) as Row[];
    } catch (error) {
      // Every connection is taken. Nothing has run yet, so it can simply be asked again.
      if ((error as { code?: string }).code !== '53300' || wait > 2000) throw explained(error);
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  }
}

// ============================================================
// Rows, as sql() returns them
// ============================================================

export interface User {
  id: string;
  email: string;
  displayName: string | null;
  avatarUrl: string | null;
  storageQuota: number;
  createdAt: Date;
  updatedAt: Date;
  lastSeenAt: Date | null;
  blockedAt: Date | null;
  signedOutAt: Date | null;
}

export interface StoredFile {
  id: string;
  userId: string;
  folderId: string | null;
  name: string;
  mimeType: string;
  size: number;
  isFavorite: boolean;
  scanText: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export type CodePurpose = 'register' | 'login' | 'admin';
