import type { Problem } from '@/lib/admin/data';

const ADMIN_FILE = 'supabase/migrations/20261223120000_admin.sql';

/** Shown in place of a page's numbers when the database can't give them: what is wrong and what to do. */
export function DatabaseProblem({ problem }: { problem: Problem }) {
  if (problem.kind === 'unreachable') {
    return (
      <section className="problem">
        <h2>The database isn’t connected</h2>
        <p>The server can’t reach the Supabase project in apps/api/.env. A free project is paused after a week without use, and that is the usual reason.</p>
        <ol>
          <li>
            Open{' '}
            <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">
              supabase.com/dashboard
            </a>{' '}
            and choose the project.
          </li>
          <li>If it says it’s paused, press “Resume project” and wait a few minutes.</li>
          <li>Reload this page.</li>
        </ol>
        <p>
          No project there any more? Run <code>pnpm db:setup</code> in the project folder. It creates one and connects it.
        </p>
      </section>
    );
  }
  if (problem.kind === 'outdated') {
    return (
      <section className="problem">
        <h2>The database needs one more step</h2>
        <p>It is connected, but the dashboard’s tables aren’t there yet.</p>
        <ol>
          <li>
            Run <code>pnpm db:setup</code> in the project folder.
          </li>
          <li>Reload this page.</li>
        </ol>
        <p>
          Or by hand: in Supabase open SQL Editor, paste everything from <code>{ADMIN_FILE}</code> and press Run.
        </p>
      </section>
    );
  }
  return (
    <section className="problem">
      <h2>The database answered with an error</h2>
      <p>
        <code>{problem.message}</code>
      </p>
      <p>Reload the page. If it stays, the server’s window shows more about it.</p>
    </section>
  );
}
