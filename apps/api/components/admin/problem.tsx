import { Fragment } from 'react';

import type { Problem } from '@/lib/admin/data';

const ADMIN_FILE = 'supabase/migrations/20261223120000_admin.sql';

// Vercel sets this on its servers. There, the settings don't come from apps/api/.env.
const onVercel = () => Boolean(process.env.VERCEL);

/** Shown instead of the sign-in form when the server lacks settings nobody can sign in without. */
export function SettingsMissing({ names }: { names: string[] }) {
  return (
    <section className="problem">
      <h2>The server needs its settings</h2>
      <p>
        Missing:{' '}
        {names.map((name, i) => (
          <Fragment key={name}>
            {i > 0 && ', '}
            <code>{name}</code>
          </Fragment>
        ))}
      </p>
      {onVercel() ? (
        <ol>
          <li>
            On your computer, run <code>pnpm db:setup</code> in the project folder. It completes the file <code>apps/api/.env</code>.
          </li>
          <li>On Vercel, open this project, then Environment Variables. Press “Add New”, choose “Import .env”, pick that file and save.</li>
          <li>Open Deployments and choose Redeploy in the menu of the newest one. Settings only apply to new deployments.</li>
        </ol>
      ) : (
        <ol>
          <li>
            Stop the server and run <code>pnpm db:setup</code> in the project folder. It connects the database and asks for your email address.
          </li>
          <li>Start the server again.</li>
        </ol>
      )}
    </section>
  );
}

/** Shown in place of a page's numbers when the database can't give them: what is wrong and what to do. */
export function DatabaseProblem({ problem }: { problem: Problem }) {
  if (problem.kind === 'unreachable') {
    return (
      <section className="problem">
        <h2>The database isn’t connected</h2>
        <p>The server can’t reach its Supabase project. A free project is paused after a week without use, and that is the usual reason.</p>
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
          {onVercel() && ' Then import apps/api/.env on Vercel again and redeploy.'}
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
