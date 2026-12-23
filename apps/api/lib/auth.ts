import { jwtVerify, SignJWT } from 'jose';
import type { NextRequest } from 'next/server';

import { assertAppOpen } from './controls';
import { sql, type User } from './db';
import { ApiError } from './errors';

const ACCESS_TOKEN_TTL_SECONDS = 15 * 60; // 15 min
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const FILE_LINK_TTL_SECONDS = 60 * 60; // 1 hour

/** Each kind of token has its own key, so one can never pass for another. */
function secretKey(kind = '') {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return new TextEncoder().encode(kind + secret);
}

export async function signAccessToken(userId: string): Promise<{ token: string; expiresIn: number }> {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secretKey());
  return { token, expiresIn: ACCESS_TOKEN_TTL_SECONDS };
}

async function verifyAccessToken(token: string): Promise<{ id: string; issuedAt: number }> {
  try {
    const { payload } = await jwtVerify(token, secretKey());
    if (!payload.sub || !payload.iat) throw new Error('missing sub or iat');
    return { id: payload.sub, issuedAt: payload.iat * 1000 };
  } catch {
    throw new ApiError(401, 'UNAUTHORIZED', 'Invalid or expired access token');
  }
}

/**
 * Verifies the bearer JWT and returns the account it belongs to. Every route
 * handler must call this instead of trusting a user id from the request body —
 * the id here comes only from a token this server itself signed.
 *
 * It also applies what the owner decided in the dashboard: maintenance mode,
 * and signing out, blocking or deleting this user. The phone answers a 401 by
 * asking for a new token, and /api/auth/refresh then says why there isn't one.
 */
export async function requireUser(req: NextRequest): Promise<User> {
  const header = req.headers.get('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Missing bearer token');
  const { id, issuedAt } = await verifyAccessToken(token);

  await assertAppOpen();
  const [user] = await sql<User>`select * from users where id = ${id}`;
  if (!user || user.blockedAt || (user.signedOutAt && issuedAt < user.signedOutAt.getTime())) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Signed out');
  }
  return user;
}

/** For a link to one file, which a video player or an image can open without the access token. */
export async function signFileLink(fileId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(fileId)
    .setExpirationTime(`${FILE_LINK_TTL_SECONDS}s`)
    .sign(secretKey('file:'));
}

export async function verifyFileLink(fileId: string, token: string | null) {
  try {
    await jwtVerify(token ?? '', secretKey('file:'), { subject: fileId });
  } catch {
    throw new ApiError(403, 'LINK_EXPIRED', 'This link has expired. Open the file in the app again.');
  }
}
