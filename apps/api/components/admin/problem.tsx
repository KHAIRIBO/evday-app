import { Fragment } from 'react';

import { isAtAiven, type Problem } from '@/lib/admin/data';

// Vercel sets this on its servers. There, the settings don't come from apps/api/.env.
const onVercel = () => Boolean(process.env.VERCEL);

/** What to do with a changed apps/api/.env before the server uses it. */
function Restart() {
  if (!onVercel()) return <li>Stop the server and start it again.</li>;
  return (
    <>
      <li>On Vercel, open this project, then Environment Variables. Press “Add New”, choose “Import .env”, pick that file and save.</li>
      <li>Open Deployments and choose Redeploy in the menu of the newest one. Settings only apply to new deployments.</li>
    </>
  );
}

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
      <ol>
        <li>
          On your computer, run <code>pnpm db:setup</code> in the project folder. It connects the database, asks for your email address and saves both in <code>apps/api/.env</code>.
        </li>
        <Restart />
      </ol>
    </section>
  );
}

function OpenAiven() {
  return (
    <>
      Open{' '}
      <a href="https://console.aiven.io" target="_blank" rel="noreferrer">
        console.aiven.io
      </a>{' '}
      and choose the database.
    </>
  );
}

/** Shown in place of a page's numbers when the database can't give them: what is wrong and what to do. */
export function DatabaseProblem({ problem }: { problem: Problem }) {
  const reason = (
    <p>
      The exact error: <code>{problem.message}</code>
    </p>
  );
  switch (problem.kind) {
    case 'unreachable':
      return (
        <section className="problem">
          <h2>The database doesn’t answer</h2>
          {isAtAiven() ? (
            <>
              <p>Aiven switches a free database off when nobody has used it for a while. That is the usual reason, and nothing in it is lost.</p>
              <ol>
                <li>
                  <OpenAiven />
                </li>
                <li>If it says “Powered off”, press “Power on”. Wait until it says “Running”, which takes a few minutes.</li>
                <li>Reload this page.</li>
              </ol>
            </>
          ) : (
            <p>Check that the database in DATABASE_URL is running, then reload this page.</p>
          )}
          {reason}
        </section>
      );
    case 'refused':
      return (
        <section className="problem">
          <h2>The database doesn’t let the server in</h2>
          <p>Its password or its certificate has changed, or the address in the settings has a mistake.</p>
          <ol>
            {isAtAiven() && (
              <li>
                <OpenAiven /> Copy its Service URI.
              </li>
            )}
            <li>
              On your computer, run <code>pnpm db:setup</code> in the project folder. It asks for the address and saves it in <code>apps/api/.env</code>.
            </li>
            <Restart />
          </ol>
          {reason}
        </section>
      );
    case 'outdated':
      return (
        <section className="problem">
          <h2>The database needs one more step</h2>
          <p>It is connected, but some of the app’s tables aren’t there yet.</p>
          <ol>
            <li>
              On your computer, run <code>pnpm db:setup</code> in the project folder.
            </li>
            <li>Reload this page.</li>
          </ol>
          {reason}
        </section>
      );
    case 'busy':
      return (
        <section className="problem">
          <h2>The database is busy</h2>
          <p>All its connections are in use. Wait a moment and reload this page.</p>
          {reason}
        </section>
      );
    case 'full':
      return (
        <section className="problem">
          <h2>The database is full</h2>
          <p>
            Nothing new can be saved until it has more room. {isAtAiven() ? 'At Aiven, choose a bigger plan for it.' : 'Give it more disk space.'} “Storage for everyone together” in App control keeps this from
            happening again.
          </p>
          {reason}
        </section>
      );
    default:
      return (
        <section className="problem">
          <h2>The database answered with an error</h2>
          {reason}
          <p>Reload the page. If it stays, the server’s log shows more about it.</p>
        </section>
      );
  }
}
