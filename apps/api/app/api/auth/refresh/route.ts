import { AuthTokens, RefreshInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { markSeen, renewSession } from '@/lib/auth-flow';
import { assertAppOpen, blockedError, getSettings } from '@/lib/controls';
import { sql } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { hashToken } from '@/lib/tokens';

interface Session {
  id: string;
  userId: string;
  revokedAt: Date | null;
  expired: boolean;
  email: string;
  blockedAt: Date | null;
}

export async function POST(req: NextRequest) {
  try {
    const parsed = RefreshInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    await assertAppOpen();
    const [session] = await sql<Session>`
      select s.id, s.user_id, s.revoked_at, s.expires_at < now() as expired, u.email, u.blocked_at
      from sessions s join users u on u.id = s.user_id
      where s.token_hash = ${hashToken(parsed.data.refreshToken)}`;
    if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid refresh token');

    // Before the check below: blocking also ends the sessions, and the phone should hear the real reason.
    if (session.blockedAt) throw blockedError((await getSettings()).supportEmail);

    if (session.revokedAt) {
      // This exact refresh token was already rotated away once — someone
      // (or something) is replaying an old token. Kill every active
      // session for this user rather than just this one.
      await sql`update sessions set revoked_at = now() where user_id = ${session.userId} and revoked_at is null`;
      throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token reuse detected — all sessions revoked');
    }
    if (session.expired) throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token expired');

    const tokens = await renewSession(session.id, session.userId);
    await markSeen(session.userId);

    const body = AuthTokens.parse({ ...tokens, user: { id: session.userId, email: session.email } });
    return NextResponse.json({ data: body });
  } catch (error) {
    return errorResponse(error);
  }
}
