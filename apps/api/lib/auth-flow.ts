import { REFRESH_TOKEN_TTL_SECONDS, signAccessToken } from './auth';
import { getSettings } from './controls';
import { type CodePurpose, sql, type User } from './db';
import { sendVerificationCode } from './email';
import { ApiError } from './errors';
import { generateEmailCode, generateRefreshToken, hashToken } from './tokens';

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;

/** The same answer for every address, so it doesn't tell which ones have an account. */
export async function assertSignupsOpen() {
  if (!(await getSettings()).signupsOpen) {
    throw new ApiError(403, 'SIGNUPS_CLOSED', 'New sign-ups are closed right now. If you already have an account, log in instead.');
  }
}

/**
 * Register and login are both just "send a code to this email" — the
 * difference is only in what verify-email does once the code comes back
 * (create an account vs. require one already exists). For login we still
 * insert+send only if the account exists, but return the same generic
 * response either way so the endpoint doesn't leak which emails have
 * accounts.
 *
 * Cooldown and hourly cap are enforced here, server-side, against the codes
 * actually sent — not just the mobile UI's 60s countdown, which is a courtesy
 * display, not a security boundary. Anyone can call this endpoint directly.
 */
export async function requestVerificationCode(email: string, purpose: CodePurpose) {
  if (purpose === 'login') {
    const [account] = await sql`select 1 from users where email = ${email}`;
    if (!account) return;
  }

  const recent = await sql<{ secondsAgo: number }>`
    select extract(epoch from now() - created_at)::float8 as seconds_ago from codes
    where email = ${email} and created_at > now() - interval '1 hour'
    order by created_at desc`;
  if (recent.length && recent[0].secondsAgo < RESEND_COOLDOWN_SECONDS) {
    throw new ApiError(
      429,
      'RESEND_COOLDOWN',
      `Please wait ${Math.ceil(RESEND_COOLDOWN_SECONDS - recent[0].secondsAgo)}s before requesting another code`,
    );
  }
  if (recent.length >= MAX_CODES_PER_HOUR) {
    throw new ApiError(429, 'RATE_LIMITED', 'Too many verification codes requested — try again in an hour');
  }

  const { code, hash } = generateEmailCode();
  await sql`delete from codes where created_at < now() - interval '1 day'`; // no longer of any use
  await sql`
    insert into codes (email, purpose, code_hash, expires_at)
    values (${email}, ${purpose}, ${hash}, now() + ${`${CODE_TTL_MINUTES} minutes`}::interval)`;
  try {
    await sendVerificationCode(email, code);
  } catch (error) {
    console.error('[email] code not sent:', (error as Error).message);
    throw new ApiError(502, 'EMAIL_NOT_SENT', 'The email with the code couldn’t be sent. Try again in a minute.');
  }
}

/**
 * Distinguishes expired / wrong-code / too-many-attempts rather than one
 * generic "invalid" for all three — the mobile screen shows a different
 * message for each.
 */
export async function consumeVerificationCode(email: string, code: string, purposes: CodePurpose[]): Promise<{ purpose: CodePurpose }> {
  const [sent] = await sql<{ id: string; purpose: CodePurpose; codeHash: string; attempts: number; expired: boolean }>`
    select id, purpose, code_hash, attempts, expires_at < now() as expired from codes
    where email = ${email} and purpose = any(${purposes}::text[]) and consumed_at is null
    order by created_at desc limit 1`;
  if (!sent) throw new ApiError(400, 'CODE_INVALID', 'No verification code found for this email — request a new one');
  if (sent.expired) throw new ApiError(400, 'CODE_EXPIRED', 'This code has expired. Request a new code.');
  if (sent.attempts >= MAX_ATTEMPTS) throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Too many attempts — request a new code');

  // The guess is counted before it is checked, and only if nobody else counted one
  // in between. Otherwise many guesses sent at once would all pass the limit above.
  const [counted] = await sql`
    update codes set attempts = attempts + 1
    where id = ${sent.id} and attempts = ${sent.attempts} and consumed_at is null returning 1`;
  if (!counted) throw new ApiError(429, 'TOO_MANY_ATTEMPTS', 'Another attempt is being checked. Try again.');

  if (hashToken(code) !== sent.codeHash) throw new ApiError(400, 'CODE_INVALID', 'Invalid verification code');

  await sql`update codes set consumed_at = now() where id = ${sent.id}`;
  return { purpose: sent.purpose };
}

const FIRST_FOLDERS = ['Documents', 'Photos', 'Important', 'Archive'];

/** Creates the account with its first folders, or returns the one another request created a moment earlier. */
export async function createUser(email: string): Promise<User> {
  const { defaultStorageQuota } = await getSettings();
  const [created] = await sql<User>`
    with account as (
      insert into users (email, storage_quota) values (${email}, ${defaultStorageQuota})
      on conflict (email) do nothing returning *
    ), first_folders as (
      insert into folders (user_id, name) select id, unnest(${FIRST_FOLDERS}::text[]) from account
    )
    select * from account`;
  if (created) return created;
  const [existing] = await sql<User>`select * from users where email = ${email}`;
  return existing;
}

const SESSION_LENGTH = `${REFRESH_TOKEN_TTL_SECONDS} seconds`;

export async function issueSession(userId: string) {
  const { token: accessToken, expiresIn } = await signAccessToken(userId);
  const { token: refreshToken, hash } = generateRefreshToken();
  await sql`insert into sessions (user_id, token_hash, expires_at) values (${userId}, ${hash}, now() + ${SESSION_LENGTH}::interval)`;
  return { accessToken, refreshToken, expiresIn };
}

/**
 * Ends a session and starts the next one. It's a single statement, so it does
 * both or neither: a phone can't end up with only a token that is refused.
 */
export async function renewSession(id: string, userId: string) {
  const { token: accessToken, expiresIn } = await signAccessToken(userId);
  const { token: refreshToken, hash } = generateRefreshToken();
  const [renewed] = await sql`
    with old as (
      update sessions set revoked_at = now() where id = ${id} and revoked_at is null returning user_id
    ), outdated as (
      delete from sessions where user_id = ${userId} and expires_at < now()
    )
    insert into sessions (user_id, token_hash, expires_at)
    select user_id, ${hash}, now() + ${SESSION_LENGTH}::interval from old returning 1`;
  if (!renewed) throw new ApiError(401, 'UNAUTHORIZED', 'This session was just renewed or ended');
  return { accessToken, refreshToken, expiresIn };
}

/** "Last seen" in the dashboard. A failure is ignored: it must never stop someone from signing in. */
export async function markSeen(userId: string) {
  await sql`update users set last_seen_at = now() where id = ${userId}`.catch(() => {});
}
