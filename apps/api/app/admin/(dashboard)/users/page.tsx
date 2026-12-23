import type { Metadata } from 'next';
import Form from 'next/form';
import Link from 'next/link';

import { ago, plural, StorageMeter } from '@/components/admin/bits';
import { DatabaseProblem } from '@/components/admin/problem';
import { getUsers, load, USER_SORTS, USER_STATUSES, USERS_PER_PAGE } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';

export const metadata: Metadata = { title: 'Users' };

const STATUS_LABEL = { all: 'All', active: 'Active this week', blocked: 'Blocked', full: 'Almost full' };
const SORT_LABEL = { newest: 'Newest', seen: 'Last seen', storage: 'Most storage' };

type Params = { q?: string; status?: string; sort?: string; page?: string; deleted?: string };

const known = <T extends string>(list: readonly T[], value: string | undefined): T => list.find((item) => item === value) ?? list[0];

export default async function UsersPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const params = await searchParams;
  const search = (params.q ?? '').trim().slice(0, 200);
  const status = known(USER_STATUSES, params.status);
  const sort = known(USER_SORTS, params.sort);
  const page = Math.max(1, Math.floor(Number(params.page)) || 1);

  /** The same list with one thing changed; back to the first page unless it's the page that changes. */
  function link(change: Partial<Record<'status' | 'sort' | 'page', string>>) {
    const next = new URLSearchParams();
    const all = { q: search, status, sort, page: '1', ...change };
    if (all.q) next.set('q', all.q);
    if (all.status !== 'all') next.set('status', all.status);
    if (all.sort !== 'newest') next.set('sort', all.sort);
    if (all.page !== '1') next.set('page', all.page);
    const query = next.toString();
    return `/admin/users${query ? `?${query}` : ''}`;
  }

  const { data, problem } = await load(() => getUsers({ search, status, sort, page }));
  const pages = data ? Math.ceil(data.total / USERS_PER_PAGE) : 0;

  return (
    <>
      <h1>Users</h1>
      {params.deleted && (
        <p className="state" role="status">
          The account and everything in it was deleted.
        </p>
      )}

      <div className="tools">
        <Form action="/admin/users" className="search" key={search}>
          <input type="search" name="q" defaultValue={search} placeholder="Search by email or name" aria-label="Search users" />
          {status !== 'all' && <input type="hidden" name="status" value={status} />}
          {sort !== 'newest' && <input type="hidden" name="sort" value={sort} />}
          <button className="btn">Search</button>
        </Form>
        <nav className="chips" aria-label="Show">
          {USER_STATUSES.map((s) => (
            <Link key={s} href={link({ status: s })} aria-current={s === status || undefined}>
              {STATUS_LABEL[s]}
            </Link>
          ))}
        </nav>
        <nav className="chips plain" aria-label="Sort by">
          <span>Sort by</span>
          {USER_SORTS.map((s) => (
            <Link key={s} href={link({ sort: s })} aria-current={s === sort || undefined}>
              {SORT_LABEL[s]}
            </Link>
          ))}
        </nav>
      </div>

      {problem ? (
        <DatabaseProblem problem={problem} />
      ) : data.users.length ? (
        <>
          <p className="count">{plural(data.total, 'user')}</p>
          <ul className="users">
            {data.users.map((u) => (
              <li key={u.id}>
                <Link href={`/admin/users/${u.id}`}>
                  <span className="who">
                    <b>{u.display_name || u.email || 'No email'}</b>
                    {u.display_name && <span>{u.email}</span>}
                  </span>
                  {u.blocked_at && <span className="tag">Blocked</span>}
                  <span className="when">
                    <span>Joined {ago(u.created_at).toLowerCase()}</span>
                    <span>{u.last_seen_at ? `Seen ${ago(u.last_seen_at).toLowerCase()}` : 'Not seen yet'}</span>
                  </span>
                  <StorageMeter used={u.storage_used} limit={u.storage_quota} />
                </Link>
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav className="pages" aria-label="Pages">
              {page > 1 ? <Link href={link({ page: String(page - 1) })}>Previous</Link> : <span />}
              <span>
                Page {page} of {pages}
              </span>
              {page < pages ? <Link href={link({ page: String(page + 1) })}>Next</Link> : <span />}
            </nav>
          )}
        </>
      ) : (
        <p className="empty">
          {search || status !== 'all' || page > 1 ? (
            <>
              No users match this. <Link href="/admin/users">Show all users</Link>
            </>
          ) : (
            'Nobody has signed up yet. Share the website’s address, and new users appear here.'
          )}
        </p>
      )}
    </>
  );
}
