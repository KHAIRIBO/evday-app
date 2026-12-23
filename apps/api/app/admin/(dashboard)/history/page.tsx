import type { Metadata } from 'next';

import { LocalTime } from '@/components/admin/local-time';
import { DatabaseProblem } from '@/components/admin/problem';
import { getLog, load, type LogEntry } from '@/lib/admin/data';
import { requireAdmin } from '@/lib/admin/session';
import { formatBytes } from '@/lib/format';

export const metadata: Metadata = { title: 'History' };

const SETTING: Record<string, string> = {
  signups_open: 'Sign-ups',
  assistant_on: 'AI assistant',
  scan_on: 'Scan',
  maintenance_on: 'Maintenance mode',
  maintenance_message: 'Maintenance message',
  announcement: 'Announcement',
  announcement_url: 'Announcement link',
  default_storage_quota: 'Storage for new users',
  ai_daily_limit: 'AI questions in 24 hours',
  support_email: 'Contact email',
};

function value(name: string, v: unknown) {
  if (v === true) return 'on';
  if (v === false) return 'off';
  if (v === null) return name === 'ai_daily_limit' ? 'no limit' : 'empty';
  return name === 'default_storage_quota' ? formatBytes(Number(v)) : `“${v}”`;
}

function describe({ action, target, details }: LogEntry) {
  switch (action) {
    case 'sign_in':
      return 'Signed in to the dashboard';
    case 'settings':
      return `Changed ${Object.entries(details ?? {})
        .map(([name, v]) => `${SETTING[name] ?? name} to ${value(name, v)}`)
        .join(', ')}`;
    case 'user_signed_out':
      return `Signed out ${target}`;
    case 'user_blocked':
      return `Blocked ${target}`;
    case 'user_unblocked':
      return `Unblocked ${target}`;
    case 'storage_limit':
      return `Changed the storage limit of ${target} from ${formatBytes(Number(details?.from))} to ${formatBytes(Number(details?.to))}`;
    case 'user_deleted':
      return `Deleted ${target}`;
    default:
      return target ? `${action}: ${target}` : action;
  }
}

export default async function HistoryPage() {
  await requireAdmin();
  const { data, problem } = await load(getLog);
  return (
    <>
      <h1>History</h1>
      <p className="under">The last 100 changes made in this dashboard, and who made them.</p>
      {problem ? (
        <DatabaseProblem problem={problem} />
      ) : data.length ? (
        <ul className="lines">
          {data.map((entry) => (
            <li key={entry.id}>
              <span>
                <b>{describe(entry)}</b>
                <small>{entry.admin_email}</small>
              </span>
              <LocalTime iso={entry.created_at} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty">Nothing has been changed yet.</p>
      )}
    </>
  );
}
