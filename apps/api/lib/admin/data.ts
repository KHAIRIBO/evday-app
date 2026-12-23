import { needsDatabaseUpdate } from '../controls';
import { ApiError, isDatabaseUnreachable } from '../errors';
import { admin } from '../supabase-admin';

// What the dashboard reads. Counts, sizes and dates only: never the contents of
// anyone's notes, files or chats, and no file names.

/** Why a page has nothing to show, so it can say what to do about it. */
export type Problem = { kind: 'unreachable' | 'outdated' | 'other'; message: string };

export function problemOf(error: unknown): Problem {
  const message = (error as { message?: string } | null)?.message || 'Unknown error';
  if (isDatabaseUnreachable(error)) return { kind: 'unreachable', message };
  if (needsDatabaseUpdate(error)) return { kind: 'outdated', message };
  return { kind: 'other', message };
}

/** One line for a form; the pages explain database problems at length. */
export function explain(error: unknown): string {
  if (error instanceof ApiError && !isDatabaseUnreachable(error)) return error.message;
  const { kind, message } = problemOf(error);
  if (kind === 'unreachable') return 'The server can’t reach its database. Check in Supabase that the project isn’t paused.';
  if (kind === 'outdated') return 'The database is missing the dashboard’s tables. Run “pnpm db:setup” in the project folder.';
  return message;
}

export async function load<T>(read: () => Promise<T>): Promise<{ data: T; problem?: undefined } | { data?: undefined; problem: Problem }> {
  try {
    return { data: await read() };
  } catch (error) {
    const problem = problemOf(error);
    if (problem.kind === 'other') console.error('[admin]', error);
    return { problem };
  }
}

async function rows<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query;
  if (error) throw error;
  return data as T;
}

export interface Overview {
  users: number;
  newUsers: number;
  activeUsers: number;
  blockedUsers: number;
  files: number;
  storageUsed: number;
  notes: number;
  questions: number;
  days: { date: string; signups: number; questions: number }[];
}

export const getOverview = () => rows<Overview>(admin.rpc('admin_overview'));

export interface AdminUser {
  id: string;
  user_id: string;
  email: string | null;
  display_name: string | null;
  created_at: string;
  last_seen_at: string | null;
  blocked_at: string | null;
  storage_quota: number;
  storage_used: number;
  files: number;
  notes: number;
  questions: number;
  total: number;
}

export const USER_STATUSES = ['all', 'active', 'blocked', 'full'] as const;
export const USER_SORTS = ['newest', 'seen', 'storage'] as const;
export const USERS_PER_PAGE = 25;

export async function getUsers(options: { search?: string; status?: string; sort?: string; page?: number; limit?: number }) {
  const limit = options.limit ?? USERS_PER_PAGE;
  const users = await rows<AdminUser[]>(
    admin.rpc('admin_users', {
      p_search: options.search ?? '',
      p_status: options.status ?? 'all',
      p_sort: options.sort ?? 'newest',
      p_limit: limit,
      p_offset: ((options.page ?? 1) - 1) * limit,
    }),
  );
  return { users, total: users[0]?.total ?? 0 };
}

export async function getUser(profileId: string): Promise<AdminUser | null> {
  const users = await rows<AdminUser[]>(admin.rpc('admin_users', { p_id: profileId, p_limit: 1 }));
  return users[0] ?? null;
}

export interface UserActivity {
  sessions: { id: string; created_at: string }[];
  actions: { id: string; action: string; created_at: string }[];
}

export async function getUserActivity(user: AdminUser): Promise<UserActivity> {
  const [sessions, actions] = await Promise.all([
    rows<UserActivity['sessions']>(
      admin
        .from('auth_sessions')
        .select('id, created_at')
        .eq('user_id', user.user_id)
        .is('revoked_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }),
    ),
    rows<UserActivity['actions']>(
      admin
        .from('activity_logs')
        .select('id, action, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10),
    ),
  ]);
  return { sessions, actions };
}

export interface DatabaseInfo {
  bytes: number;
  tables: { name: string; rows: number; bytes: number }[];
}

export const getDatabase = () => rows<DatabaseInfo>(admin.rpc('admin_database'));

/** The project's id inside SUPABASE_URL, e.g. https://abcd.supabase.co → abcd. */
export function projectRef(): string | null {
  return /^https:\/\/([a-z0-9]+)\.supabase\.co/.exec(process.env.SUPABASE_URL ?? '')?.[1] ?? null;
}

export interface LogEntry {
  id: string;
  admin_email: string;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export const getLog = () =>
  rows<LogEntry[]>(admin.from('admin_log').select('*').order('created_at', { ascending: false }).limit(100));

export async function writeLog(adminEmail: string, action: string, target?: string | null, details?: Record<string, unknown>) {
  const { error } = await admin.from('admin_log').insert({ admin_email: adminEmail, action, target, details });
  // The change itself is already made; a missing line in the history must not look like it failed.
  if (error) console.error('[admin] could not write the history', action, error.message);
}
