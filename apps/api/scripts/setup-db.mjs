// pnpm db:setup
//
// Connects the server to its PostgreSQL database and gets the database ready. It
// asks for the database's address the first time, runs the files in
// apps/api/database that the database doesn't have yet, and writes what the
// server needs into apps/api/.env. Running it again is safe: what is already
// there stays as it is.

import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';

import pg from 'pg';

import { connectionOptions } from '../lib/db-options.mjs';

const ENV_FILE = fileURLToPath(new URL('../.env', import.meta.url));
const SQL_FILES = fileURLToPath(new URL('../database/', import.meta.url));
const AGAIN = 'Then run pnpm db:setup again.';

const say = (text) => console.log(text);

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
    prompt.on('close', () => {
      process.stdin.unref(); // or the finished script would keep waiting for the keyboard
      if (hidden) say('');
      resolve(''); // only counts when it was closed without an answer (Ctrl+D)
    });
    prompt.question(question, (answer) => {
      resolve(answer.trim());
      prompt.close();
    });
    muted = hidden;
  });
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
  if (getEnv(name) === value) return;
  const eol = env.includes('\r\n') ? '\r\n' : '\n';
  const line = new RegExp(`^[ \\t]*${name}[ \\t]*=[^\\r\\n]*`, 'gm');
  const entry = `${name}=${value}`;
  if (line.test(env)) env = env.replace(line, () => entry);
  else env += `${env && !env.endsWith('\n') ? eol : ''}${entry}${eol}`;
}

// ============================================================
// Connecting
// ============================================================

/** Takes an address on its own as well as the whole line hosts offer to copy: psql 'postgres://…' */
async function askAddress() {
  say('Paste the address of your PostgreSQL database and press Enter. You won’t see it.');
  say('At Aiven: open https://console.aiven.io, choose the database and press the copy button next to “Service URI”.');
  const answer = await ask('Address: ', { hidden: true });
  const address = answer.match(/postgres(?:ql)?:\/\/[^\s'"]+/)?.[0];
  if (!address || !URL.canParse(address)) throw new Stop('That isn’t the address of a PostgreSQL database. It starts with postgres:// — run pnpm db:setup again.');
  if (/REVEAL_PASSWORD/.test(address)) throw new Stop('That address has no password in it yet. Use the copy button next to it, which adds the password. Then run pnpm db:setup again.');
  return address;
}

const isRefused = (error) => /^(28|3D000)/.test(error.code ?? '');
const isUntrusted = (error) => /CERT|ALTNAME|ISSUER|VERIFY_LEAF/.test(error.code ?? '');

async function connect(address, ca) {
  const client = new pg.Client({ ...connectionOptions(address, ca), connectionTimeoutMillis: 20_000 });
  client.on('error', () => {}); // a lost connection also makes the query fail, and that is reported
  try {
    await client.connect();
    return client;
  } catch (error) {
    await client.end().catch(() => {});
    if (isRefused(error) || isUntrusted(error)) throw error;
    const { hostname } = new URL(address);
    const aiven = hostname.endsWith('.aivencloud.com')
      ? ' Open https://console.aiven.io and choose the database. It has to say “Running”. If it says “Powered off”, press “Power on” and wait a few minutes.'
      : ' Check that it is running.';
    throw new Stop(`The database at ${hostname} doesn’t answer (${error.code ?? error.message}).${aiven} ${AGAIN}`);
  }
}

/** The certificate the host signs its servers with, which the server sends along. Null when it uses a public one. */
function hostCertificate(client) {
  const { stream } = client.connection;
  if (!stream.encrypted) return null;
  let certificate = stream.getPeerCertificate(true);
  while (certificate.issuerCertificate && certificate.issuerCertificate !== certificate) certificate = certificate.issuerCertificate;
  if (!certificate.ca) return null;
  const pem = certificate.raw.toString('base64').replace(/.{64}/g, '$&\n').trimEnd();
  return Buffer.from(`-----BEGIN CERTIFICATE-----\n${pem}\n-----END CERTIFICATE-----\n`).toString('base64');
}

async function openDatabase() {
  let address = process.env.DATABASE_URL || getEnv('DATABASE_URL') || (await askAddress());
  let ca = address === getEnv('DATABASE_URL') ? getEnv('DATABASE_CA') : '';
  let client;
  while (!client) {
    try {
      client = await connect(address, ca);
    } catch (error) {
      if (isUntrusted(error)) {
        say(`The database has another certificate than before (${error.code}). That is normal after you made a new database or a new certificate for it.`);
        if (!(await agrees('Did you?'))) throw new Stop('Nothing was changed.');
        ca = '';
      } else if (isRefused(error)) {
        say(`The database refused the address: ${error.message}.`);
        address = await askAddress();
        ca = '';
      } else throw error;
    }
  }
  if (!ca) {
    ca = hostCertificate(client) ?? '';
    if (ca) {
      // Once more with the check switched on, the way the server will do it.
      await client.end();
      client = await connect(address, ca).catch((error) => {
        if (!isUntrusted(error)) throw error;
        ca = '';
        return connect(address);
      });
    }
  }
  setEnv('DATABASE_URL', address);
  setEnv('DATABASE_CA', ca);
  return client;
}

// ============================================================
// Tables
// ============================================================

async function createTables(client) {
  const [{ others, record }] = (
    await client.query(`
      select (select count(*)::int from pg_tables where schemaname = 'public') as others, to_regclass('public.setup_files') is not null as record`)
  ).rows;
  if (!record && others) {
    say(`This database already has ${others} ${others === 1 ? 'table' : 'tables'}, so another app may be using it.`);
    if (!(await agrees('Add khairibo’s tables next to them?'))) throw new Stop('Nothing was changed.');
  }

  // All or nothing: a file that fails halfway leaves nothing behind.
  await client.query('begin');
  try {
    await client.query('create table if not exists setup_files (name text primary key, run_at timestamptz not null default now())');
    await client.query('lock table setup_files');
    const done = new Set((await client.query('select name from setup_files')).rows.map((row) => row.name));
    const files = readdirSync(SQL_FILES).filter((name) => name.endsWith('.sql') && !done.has(name)).sort();
    for (const name of files) {
      say(`Running database/${name}`);
      await client.query(readFileSync(SQL_FILES + name, 'utf8')).catch((error) => {
        throw error.code === '42P07' ? new Stop(`The database already has a table with one of khairibo’s names (${error.message}). Use an empty database. Nothing was changed.`) : error;
      });
      await client.query('insert into setup_files (name) values ($1)', [name]);
    }
    await client.query('commit');
    say(files.length ? 'The tables are ready.' : 'The tables were already up to date.');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  }
}

// ============================================================

async function main() {
  const client = await openDatabase();
  try {
    await createTables(client);
    if (!getEnv('JWT_SECRET')) setEnv('JWT_SECRET', randomBytes(48).toString('base64'));
    if (!getEnv('ADMIN_EMAILS')) {
      const email = await ask('Your email address. It gets the codes that open the dashboard: ');
      if (/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) setEnv('ADMIN_EMAILS', email.toLowerCase());
      else say('That isn’t an email address. Add ADMIN_EMAILS=you@example.com to apps/api/.env yourself.');
    }
    // Next.js sets NODE_ENV itself. Copied to a host along with the rest, "development" would break the website.
    env = env.replace(/^[ \t]*NODE_ENV[ \t]*=/gm, '# $&');
    writeFileSync(ENV_FILE, env);

    const { rows } = await client.query('select (select count(*) from users) as users, (select count(*) from files where ready) as files');
    say(`\nConnected. The database has ${rows[0].users} users and ${rows[0].files} files.`);
    say('Start the server with pnpm api (stop it first if it’s running). Then open:');
    say('  Website     http://localhost:3000');
    say('  Dashboard   http://localhost:3000/admin');
    say('Is the website on Vercel? Import apps/api/.env there too, under Environment Variables, and redeploy.');
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  if (!(error instanceof Stop)) throw error;
  say(`\n${error.message}`);
  process.exitCode = 1;
});
