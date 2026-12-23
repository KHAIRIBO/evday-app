// pnpm db:setup
//
// Gets the Supabase database ready and connects the server to it. It wakes the
// project if it's paused (or creates one), runs the files in supabase/migrations
// that it doesn't have yet, and writes the connection into apps/api/.env.
// Running it again is safe: what is already there stays as it is.

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const MIGRATIONS = fileURLToPath(new URL('../../../supabase/migrations/', import.meta.url));
const NAME = 'khairibo';
const AGAIN = 'Then run pnpm db:setup again.';

const say = (text) => console.log(text);
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/** Something the person running this can fix; shown as it is, without a stack trace. */
class Stop extends Error {}

// ============================================================
// Asking
// ============================================================

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    let muted = false;
    const output = new Writable({
      write(chunk, _encoding, done) {
        if (!muted) process.stdout.write(chunk);
        done();
      },
    });
    process.stdin.ref();
    const prompt = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
    prompt.on('SIGINT', () => process.exit(130));
    prompt.question(question, (answer) => {
      prompt.close();
      process.stdin.unref(); // or the finished script would keep waiting for the keyboard
      if (hidden) say('');
      resolve(answer.trim());
    });
    muted = hidden;
  });
}

async function choose(question, options) {
  options.forEach((option, i) => say(`  ${i + 1}  ${option}`));
  for (;;) {
    const number = Number(await ask(`${question} Type its number: `));
    if (Number.isInteger(number) && number >= 1 && number <= options.length) return number - 1;
  }
}

const agrees = async (question) => /^y(es)?$/i.test(await ask(`${question} (y/n) `));

// ============================================================
// apps/api/.env, changed line by line so everything else in it stays
// ============================================================

let env = existsSync(ENV_FILE) ? readFileSync(ENV_FILE, 'utf8') : readFileSync(`${ENV_FILE}.example`, 'utf8');

function getEnv(name) {
  const lines = [...env.matchAll(new RegExp(`^[ \\t]*${name}[ \\t]*=([^\\r\\n]*)`, 'gm'))];
  const value = lines.at(-1)?.[1].trim() ?? '';
  const quoted = value.match(/^(['"])(.*?)\1/);
  return quoted ? quoted[2] : value.replace(/(^|\s)#.*$/, '').trim();
}

function setEnv(name, value) {
  const before = getEnv(name);
  if (before === value) return;
  const eol = env.includes('\r\n') ? '\r\n' : '\n';
  const line = new RegExp(`^[ \\t]*${name}[ \\t]*=[^\\r\\n]*`, 'gm');
  // The old value stays above the new one as a comment, in case it's needed again.
  const entry = `${before ? `# before db:setup: ${name}=${before}${eol}` : ''}${name}=${value}`;
  if (line.test(env)) env = env.replace(line, () => entry);
  else env += `${env && !env.endsWith('\n') ? eol : ''}${entry}${eol}`;
}

// ============================================================
// Supabase
// ============================================================

let token = '';

async function supabase(path, { method = 'GET', body } = {}) {
  for (let attempt = 1; ; attempt++) {
    let res;
    try {
      res = await fetch(`https://api.supabase.com/v1${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new Stop(`Supabase can’t be reached. Check the internet connection. ${AGAIN}`);
    }
    if (res.status === 429 && attempt < 5) {
      await sleep(15_000);
      continue;
    }
    const text = await res.text();
    let data = text;
    try {
      data = JSON.parse(text);
    } catch {
      // not every answer is JSON
    }
    if (res.ok) return data;
    if (res.status === 401) throw new Stop('Supabase didn’t accept the token. Make a new one and run pnpm db:setup again.');
    throw new Stop(`Supabase answered: ${data?.message ?? (text.slice(0, 300) || 'no reason given')} (${res.status})`);
  }
}

async function getToken() {
  if (process.env.SUPABASE_ACCESS_TOKEN) return process.env.SUPABASE_ACCESS_TOKEN.trim();
  say('This needs an access token from your Supabase account, once. It isn’t saved.');
  say('  1  Open https://supabase.com/dashboard/account/tokens');
  say('  2  Press "Generate new token", call it khairibo and copy it');
  say('  3  Paste it here. You won’t see it. Then press Enter');
  const answer = await ask('Token: ', { hidden: true });
  if (!answer) throw new Stop('Nothing was pasted. Run pnpm db:setup again when you have the token.');
  return answer;
}

async function createProject() {
  const organizations = await supabase('/organizations');
  if (!organizations.length) throw new Stop(`Your Supabase account has no organization yet. Make one at https://supabase.com/dashboard/new. ${AGAIN}`);
  const organization =
    organizations.length === 1
      ? organizations[0]
      : organizations[await choose('Which organization should it be in?', organizations.map((o) => o.name))];
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
  const code = zone.startsWith('America/') ? 'americas' : /^(Europe|Africa|Atlantic)\//.test(zone) ? 'emea' : 'apac';
  say(`Creating the project ${NAME}…`);
  return supabase('/projects', {
    method: 'POST',
    body: {
      name: NAME,
      organization_slug: organization.slug,
      // Only for direct connections, which nothing here makes. It can be set anew in the Supabase dashboard.
      db_pass: randomBytes(24).toString('base64url'),
      region_selection: { type: 'smartGroup', code },
    },
  });
}

async function findProject() {
  const projects = (await supabase('/projects')).filter((p) => !['REMOVED', 'GOING_DOWN'].includes(p.status));
  const ref = getEnv('SUPABASE_URL').match(/^https:\/\/([a-z]{20})\.supabase\.co/)?.[1];
  const known = projects.find((p) => p.ref === ref);
  if (known) return known;

  if (ref) say(`The project in apps/api/.env (${ref}) isn’t in this Supabase account. It was deleted, or it belongs to another account.`);
  if (projects.length) {
    say('Your Supabase projects:');
    const picked = await choose('Which one is for khairibo?', [
      ...projects.map((p) => `${p.name} (${p.ref}${p.status === 'INACTIVE' ? ', paused' : ''})`),
      'Create a new one',
    ]);
    if (picked < projects.length) return projects[picked];
  }
  // A paid organization is charged for every project.
  if (!(await agrees('Create a new project? It’s free on Supabase’s free plan.'))) throw new Stop('Nothing was changed.');
  return createProject();
}

async function untilRunning(ref) {
  const page = `https://supabase.com/dashboard/project/${ref}`;
  let resumed = false;
  let waiting = false;
  for (const end = Date.now() + 15 * 60_000; Date.now() < end; await sleep(5000)) {
    const { status } = await supabase(`/projects/${ref}`);
    if (status === 'ACTIVE_HEALTHY') {
      const services = await supabase(`/projects/${ref}/health?services=auth,db,rest,storage`);
      if (services.every((s) => s.status === 'ACTIVE_HEALTHY')) {
        if (waiting) say('');
        return;
      }
    }
    if (/FAILED|REMOVED|GOING_DOWN/.test(status)) throw new Stop(`Supabase couldn’t start the project (${status}). Look at ${page}.`);
    if (status === 'INACTIVE' && !resumed) {
      say('The project is paused. Waking it up…');
      await supabase(`/projects/${ref}/restore`, { method: 'POST' });
      resumed = true;
    }
    if (!waiting) process.stdout.write('Waiting for the database to start. This can take a few minutes ');
    waiting = true;
    process.stdout.write('.');
  }
  throw new Stop(`The project is still starting. Look at ${page}. ${AGAIN}`);
}

// ============================================================
// Tables
// ============================================================

async function migrate(ref) {
  const sql = (query) => supabase(`/projects/${ref}/database/query`, { method: 'POST', body: { query } });

  // What each file from before this script makes. A project set up by hand has it, but no record of the file.
  const [state] = await sql(`
    select
      to_regclass('public.profiles') is not null and to_regclass('public.files') is not null as "20260815120000",
      to_regclass('public.auth_sessions') is not null as "20260815120100",
      exists (select from pg_proc where proname = 'user_analytics_summary' and pronamespace = 'public'::regnamespace) as "20260815120200",
      (select count(*)::int from pg_tables where schemaname = 'public') as tables`);
  if (!state['20260815120000'] && state.tables > 0) {
    say(`This project already has ${state.tables} tables that aren’t khairibo’s, so another app may be using it.`);
    if (!(await agrees('Add khairibo’s tables next to them?'))) throw new Stop('Nothing was changed.');
  }

  // The same record the Supabase CLI keeps, so "supabase db push" also knows what has been run.
  await sql(`
    create schema if not exists supabase_migrations;
    create table if not exists supabase_migrations.schema_migrations (version text not null primary key, statements text[], name text);`);
  const recorded = new Set((await sql('select version from supabase_migrations.schema_migrations')).map((row) => row.version));

  let changed = 0;
  for (const file of readdirSync(MIGRATIONS).filter((f) => /^\d+_\w+\.sql$/.test(f)).sort()) {
    const [, version, name] = file.match(/^(\d+)_(\w+)\.sql$/);
    if (recorded.has(version)) continue;
    const record = `insert into supabase_migrations.schema_migrations (version, name) values ('${version}', '${name}') on conflict do nothing;`;
    if (state[version]) {
      await sql(record);
      continue;
    }
    say(`Running ${file}`);
    // Sent together, Postgres treats them as one: a file that fails halfway leaves nothing behind and isn't recorded.
    await sql(`${readFileSync(MIGRATIONS + file, 'utf8')}\n;\n${record}`);
    changed++;
  }
  if (changed) await sql(`notify pgrst, 'reload schema'`);
  say(changed ? 'The tables are ready.' : 'The tables were already up to date.');
}

// ============================================================
// The server's key
// ============================================================

/** Calls the database the way the server does. */
function call(url, key) {
  return fetch(`${url}/rest/v1/rpc/admin_overview`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: '{}',
  }).catch(() => null);
}

/** Null when the key is refused. New tables can take a moment to show up, so other failures are tried again. */
async function connect(url, key) {
  if (!key) return null;
  let res;
  for (const end = Date.now() + 90_000; Date.now() < end; await sleep(3000)) {
    res = await call(url, key);
    if (res?.ok) return res.json();
    if (res?.status === 401 || res?.status === 403) return null;
  }
  throw new Stop(`The project doesn’t answer at ${url}${res ? ` (${res.status}: ${(await res.text()).slice(0, 200)})` : ''}. Wait a few minutes. ${AGAIN}`);
}

async function getSecretKey(ref) {
  const path = `/projects/${ref}/api-keys?reveal=true`;
  const keys = await supabase(path);
  const secret = keys.find((k) => k.type === 'secret' && k.api_key);
  if (secret) return secret.api_key;
  const made = await supabase(path, { method: 'POST', body: { type: 'secret', name: 'khairibo_server' } }).catch(() => null);
  // Older projects may only have the previous kind of key.
  const key = made?.api_key ?? keys.find((k) => k.name === 'service_role')?.api_key;
  if (!key) {
    throw new Stop(`Supabase didn’t hand out a secret key. Copy one from https://supabase.com/dashboard/project/${ref}/settings/api-keys into SUPABASE_SECRET_KEY in apps/api/.env.`);
  }
  return key;
}

// ============================================================

async function main() {
  token = await getToken();
  const { ref, name } = await findProject();
  say(`Project: ${name} (${ref})`);
  await untilRunning(ref);
  await migrate(ref);

  const url = `https://${ref}.supabase.co`;
  const sameProject = getEnv('SUPABASE_URL').startsWith(url);
  let overview = sameProject ? await connect(url, getEnv('SUPABASE_SECRET_KEY')) : null;
  if (!overview) {
    const key = await getSecretKey(ref);
    overview = await connect(url, key);
    if (!overview) throw new Stop('The project refused its own secret key. Wait a minute and run pnpm db:setup again.');
    setEnv('SUPABASE_URL', url);
    setEnv('SUPABASE_SECRET_KEY', key);
  }
  if (!getEnv('JWT_SECRET')) setEnv('JWT_SECRET', randomBytes(48).toString('base64'));
  if (!getEnv('ADMIN_EMAILS')) {
    const email = await ask('Your email address. It gets the codes that open the dashboard: ');
    if (/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) setEnv('ADMIN_EMAILS', email.toLowerCase());
    else say('That isn’t an email address. Add ADMIN_EMAILS=you@example.com to apps/api/.env yourself.');
  }
  // Next.js sets NODE_ENV itself. Copied to a host along with the rest, "development" would break the website.
  env = env.replace(/^[ \t]*NODE_ENV[ \t]*=/gm, '# $&');
  writeFileSync(ENV_FILE, env);

  say(`\nConnected. The database has ${overview.users} users and ${overview.files} files.`);
  say('Start the server with pnpm api (stop it first if it’s running). Then open:');
  say('  Website     http://localhost:3000');
  say('  Dashboard   http://localhost:3000/admin');
}

main().catch((error) => {
  if (!(error instanceof Stop)) throw error;
  say(`\n${error.message}`);
  process.exitCode = 1;
});
