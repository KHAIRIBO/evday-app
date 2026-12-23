import type { Metadata } from 'next';
import Link from 'next/link';

import { ago, plural, StorageMeter } from '@/components/admin/bits';
import { DayBars } from '@/components/admin/day-bars';
import { DatabaseProblem } from '@/components/admin/problem';
import { getOverview, getUsers, load } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { getSettings, type AppSettings } from '@/lib/controls';
import { formatBytes } from '@/lib/format';

export const metadata: Metadata = { title: 'Overview' };

/** What is switched off right now, so nobody forgets that they closed something. */
function closed(s: AppSettings) {
  return [!s.signupsOpen && 'Sign-ups are closed.', !s.assistantOn && 'The AI assistant is off.', !s.scanOn && 'Scan is off.'].filter(Boolean).join(' ');
}

export default async function OverviewPage() {
  await requireAdmin();
  const { data, problem } = await load(async () => {
    const [overview, newest, full, settings] = await Promise.all([getOverview(), getUsers({ limit: 5 }), getUsers({ status: 'full', sort: 'storage', limit: 5 }), getSettings()]);
    return { overview, newest, full, settings };
  });

  if (problem) {
    return (
      <>
        <h1>Overview</h1>
        <DatabaseProblem problem={problem} />
      </>
    );
  }

  const { overview: o, newest, full, settings } = data;
  const off = closed(settings);
  return (
    <>
      <h1>Overview</h1>
      {settings.maintenanceOn ? (
        <p className="state stop">
          Maintenance mode is on. Nobody can use the app. <Link href="/admin/app">Open App control</Link>
        </p>
      ) : (
        off && (
          <p className="state">
            {off} <Link href="/admin/app">Open App control</Link>
          </p>
        )
      )}

      <dl className="figures">
        <div className="lead">
          <dt>Users</dt>
          <dd>{o.users.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>New this week</dt>
          <dd>{o.newUsers.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Active this week</dt>
          <dd>{o.activeUsers.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Blocked</dt>
          <dd>{o.blockedUsers.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Storage used</dt>
          <dd>{formatBytes(o.storageUsed)}</dd>
        </div>
        <div>
          <dt>Files</dt>
          <dd>{o.files.toLocaleString('en')}</dd>
        </div>
        <div>
          <dt>Notes</dt>
          <dd>{o.notes.toLocaleString('en')}</dd>
        </div>
      </dl>

      <div className="charts">
        <DayBars title="New users" unit={['new user', 'new users']} days={o.days.map((d) => ({ date: d.date, count: d.signups }))} />
        <DayBars title="Questions to the assistant" unit={['question', 'questions']} days={o.days.map((d) => ({ date: d.date, count: d.questions }))} />
      </div>

      <div className="split">
        <section>
          <h2>Newest users</h2>
          {newest.users.length ? (
            <ul className="lines">
              {newest.users.map((u) => (
                <li key={u.id}>
                  <Link href={`/admin/users/${u.id}`}>
                    <b>{u.email ?? 'No email'}</b>
                    <span>{ago(u.created_at)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nobody has signed up yet. Share the website’s address, and new users appear here.</p>
          )}
        </section>
        <section>
          <h2>Almost out of storage</h2>
          {full.users.length ? (
            <ul className="lines">
              {full.users.map((u) => (
                <li key={u.id}>
                  <Link href={`/admin/users/${u.id}`}>
                    <b>{u.email ?? 'No email'}</b>
                    <StorageMeter used={u.storage_used} limit={u.storage_quota} />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty">Nobody has used 90% of their storage.</p>
          )}
          {full.total > full.users.length && <Link href="/admin/users?status=full">See all {plural(full.total, 'user')}</Link>}
        </section>
      </div>
    </>
  );
}
