import { jwtVerify, SignJWT } from 'jose';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';

// The dashboard's own sign-in, separate from the app's accounts: the addresses
// in ADMIN_EMAILS get a code by email, and a cookie the browser's scripts can't
// read keeps them signed in.
const COOKIE = 'khairibo_admin';
const SESSION_HOURS = 12;

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/** The settings nobody can sign in without. */
export function missingSettings(): string[] {
  const { SUPABASE_URL, SUPABASE_SECRET_KEY, SUPABASE_SERVICE_ROLE_KEY, JWT_SECRET } = process.env;
  const missing: string[] = [];
  if (!SUPABASE_URL) missing.push('SUPABASE_URL');
  if (!SUPABASE_SECRET_KEY && !SUPABASE_SERVICE_ROLE_KEY) missing.push('SUPABASE_SECRET_KEY');
  if (!JWT_SECRET) missing.push('JWT_SECRET');
  if (!adminEmails().length) missing.push('ADMIN_EMAILS');
  return missing;
}

/** Not the key the app's tokens are signed with, so a user's token can never pass for an admin's. */
function key() {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return new TextEncoder().encode(`admin:${secret}`);
}

export async function startAdminSession(email: string) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(email)
    .setAudience('admin')
    .setIssuedAt()
    .setExpirationTime(`${SESSION_HOURS}h`)
    .sign(key());

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Browsers drop secure cookies on plain http, which is how the server runs at home.
    secure: (await headers()).get('x-forwarded-proto') === 'https',
    path: '/admin',
    maxAge: SESSION_HOURS * 3600,
  });
}

export async function endAdminSession() {
  (await cookies()).set(COOKIE, '', { path: '/admin', maxAge: 0 });
}

export async function currentAdmin(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { audience: 'admin' });
    // Taking an address out of ADMIN_EMAILS ends its access at once.
    return payload.sub && adminEmails().includes(payload.sub) ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Every dashboard page and every action calls this first; the layout alone doesn't run on each visit. */
export async function requireAdmin(): Promise<string> {
  const email = await currentAdmin();
  if (!email) redirect('/admin/login');
  return email;
}
