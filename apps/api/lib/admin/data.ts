import { sql } from '../db';
import { ApiError, DatabaseTrouble } from '../errors';

// What the dashboard reads. Counts, sizes and dates only: never the contents of
// anyone's notes, files or chats, and no file names.

/** Why a page has nothing to show, so it can say what to do about it. */
export type Problem = { kind: DatabaseTrouble['kind'] | 'other'; message: string };

export function problemOf(error: unknown): Problem {
  if (error instanceof DatabaseTrouble) return { kind: error.kind, message: error.reason };
  return { kind: 'other', message: (error as { message?: string } | null)?.message || 'Unknown error' };
}

/** One line for a form; the pages explain database problems at length. */
export function explain(error: unknown): string {
  const { kind, message } = problemOf(error);
  if (kind === 'full') return 'The database is full, so this can’t be saved. It needs a bigger plan.';
  if (kind === 'busy') return 'The database is busy. Try again in a moment.';
  if (kind !== 'other') return 'The database can’t be used right now. Reload this page to see what to do.';
  return error instanceof ApiError ? error.message : `The database answered with an error: ${message}`;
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

/** Fails like any other page would when the database can't be used. */
export const checkDatabase = () => sql`select 1 from codes limit 1`;

export interface Overview {
  users: number;
  newUsers: number;
  activeUsers: number;
  blockedUsers: number;
  files: number;
  storageUsed: number;
  notes: number;
  days: { date: string; signups: number; questions: number }[];
}

export async function getOverview(): Promise<Overview> {
  const [overview] = await sql<Overview>`
    select u.*, f.*, (select count(*) from notes) as notes, d.days
    from
      (
        select
          count(*) as users,
          count(*) filter (where created_at >= now() - interval '7 days') as new_users,
          count(*) filter (where last_seen_at >= now() - interval '7 days') as active_users,
          count(blocked_at) as blocked_users
        from users
      ) u,
      (select count(*) as files, coalesce(sum(size), 0)::bigint as storage_used from files where ready) f,
      (
        select json_agg(
          json_build_object(
            'date', to_char(day, 'YYYY-MM-DD'),
            'signups', (select count(*) from users where created_at >= day and created_at < day + interval '1 day'),
            'questions', (select count(*) from messages where role = 'user' and created_at >= day and created_at < day + interval '1 day')
          ) order by day
        ) as days
        from generate_series(current_date - interval '29 days', current_date, interval '1 day') as day
      ) d`;
  return overview;
}

export interface AdminUser {
  id: string;
  email: string;
  displayName: string | null;
  createdAt: Date;
  lastSeenAt: Date | null;
  blockedAt: Date | null;
  storageQuota: number;
  storageUsed: number;
  files: number;
  notes: number;
  questions: number;
}

export const USER_STATUSES = ['all', 'active', 'blocked', 'full'] as const;
export const USER_SORTS = ['newest', 'seen', 'storage'] as const;
export const USERS_PER_PAGE = 25;

interface UserFilter {
  id?: string;
  search?: string;
  status?: (typeof USER_STATUSES)[number];
  sort?: (typeof USER_SORTS)[number];
  page?: number;
  limit?: number;
}

export async function getUsers({ id, search = '', status = 'all', sort = 'newest', page = 1, limit = USERS_PER_PAGE }: UserFilter) {
  const users = await sql<AdminUser & { total: number }>`
    with everyone as (
      select
        u.id, u.email, u.display_name, u.created_at, u.last_seen_at, u.blocked_at, u.storage_quota,
        coalesce(f.bytes, 0)::bigint as storage_used,
        coalesce(f.n, 0) as files,
        coalesce(n.n, 0) as notes,
        coalesce(q.n, 0) as questions
      from users u
      left join (select user_id, count(*) as n, sum(size) as bytes from files where ready group by 1) f on f.user_id = u.id
      left join (select user_id, count(*) as n from notes group by 1) n on n.user_id = u.id
      left join (select user_id, count(*) as n from messages where role = 'user' group by 1) q on q.user_id = u.id
      where ${id ?? null}::uuid is null or u.id = ${id ?? null}::uuid
    )
    select *, count(*) over () as total
    from everyone
    where
      -- position() instead of like: % and _ in a search mean just themselves.
      position(lower(${search}::text) in lower(email || ' ' || coalesce(display_name, ''))) > 0
      and case ${status}::text
        when 'active' then last_seen_at >= now() - interval '7 days'
        when 'blocked' then blocked_at is not null
        when 'full' then storage_used >= storage_quota * 0.9
        else true
      end
    order by
      case when ${sort}::text = 'storage' then storage_used end desc nulls last,
      case when ${sort}::text = 'seen' then last_seen_at end desc nulls last,
      created_at desc,
      id
    limit ${limit} offset ${(page - 1) * limit}`;
  return { users: users as AdminUser[], total: users[0]?.total ?? 0 };
}

export const getUser = async (id: string): Promise<AdminUser | null> => (await getUsers({ id })).users[0] ?? null;

export async function getUserActivity(userId: string) {
  const [sessions, actions] = await Promise.all([
    sql<{ id: string }>`select id from sessions where user_id = ${userId} and revoked_at is null and expires_at > now()`,
    sql<{ id: string; action: string; createdAt: Date }>`
      select id, action, created_at from activity where user_id = ${userId} order by created_at desc limit 10`,
  ]);
  return { sessions, actions };
}

export interface DatabaseInfo {
  bytes: number;
  tables: { name: string; rows: number; bytes: number }[];
}

export async function getDatabase(): Promise<DatabaseInfo> {
  const [[{ bytes }], tables] = await Promise.all([
    sql<{ bytes: number }>`select pg_database_size(current_database()) as bytes`,
    sql<DatabaseInfo['tables'][number]>`
      select name, rows, pg_total_relation_size(name::regclass) as bytes
      from (
        select 'users' as name, count(*) as rows from users
        union all select 'files', count(*) from files
        union all select 'file_parts', count(*) from file_parts
        union all select 'folders', count(*) from folders
        union all select 'notes', count(*) from notes
        union all select 'conversations', count(*) from conversations
        union all select 'messages', count(*) from messages
        union all select 'activity', count(*) from activity
        union all select 'sessions', count(*) from sessions
        union all select 'codes', count(*) from codes
        union all select 'app_settings', count(*) from app_settings
        union all select 'admin_log', count(*) from admin_log
      ) as t`,
  ]);
  return { bytes, tables };
}

/** True when the database is at Aiven, so the pages can link to where it is managed. */
export function isAtAiven(): boolean {
  return /\.aivencloud\.com[:/]/.test(process.env.DATABASE_URL ?? '');
}

export interface LogEntry {
  id: string;
  adminEmail: string;
  action: string;
  target: string | null;
  details: Record<string, unknown> | null;
  createdAt: Date;
}

export const getLog = () => sql<LogEntry>`select * from admin_log order by created_at desc limit 100`;

export async function writeLog(adminEmail: string, action: string, target: string | null = null, details: Record<string, unknown> | null = null) {
  // The change itself is already made; a missing line in the history must not look like it failed.
  await sql`insert into admin_log (admin_email, action, target, details) values (${adminEmail}, ${action}, ${target}, ${details})`.catch((error) =>
    console.error('[admin] could not write the history', action, (error as Error).message),
  );
}
