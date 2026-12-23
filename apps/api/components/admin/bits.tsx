import { formatBytes } from '@/lib/format';

/** How full someone's storage is. Turns red from 90%, when uploads will soon be refused. */
export function StorageMeter({ used, limit }: { used: number; limit: number }) {
  const part = limit > 0 ? Math.min(1, used / limit) : 1;
  return (
    <span className="meter">
      <span className="track" data-full={part >= 0.9 || undefined}>
        <span style={{ width: `${Math.max(used > 0 ? 2 : 0, part * 100)}%` }} />
      </span>
      <span className="num">
        {formatBytes(used)} of {formatBytes(limit)}
      </span>
    </span>
  );
}

const DAY = 24 * 3600_000;

/** "5 min ago", "3 days ago", then the date. Counted in elapsed time, so it is right in every time zone. */
export function ago(iso: string | null, now = Date.now()): string {
  if (!iso) return 'Never';
  const passed = now - Date.parse(iso);
  if (passed < 60_000) return 'Just now';
  if (passed < 3600_000) return `${Math.floor(passed / 60_000)} min ago`;
  if (passed < DAY) return `${Math.floor(passed / 3600_000)} h ago`;
  const days = Math.floor(passed / DAY);
  if (days < 30) return days === 1 ? '1 day ago' : `${days} days ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
