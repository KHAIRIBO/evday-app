import { AuthTokens, RefreshInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { REFRESH_TOKEN_TTL_SECONDS, signAccessToken } from '@/lib/auth';
import { assertAppOpen, blockedError, getSettings } from '@/lib/controls';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { markSeen } from '@/lib/profile';
import { admin } from '@/lib/supabase-admin';
import { generateRefreshToken, hashToken } from '@/lib/tokens';

export async function POST(req: NextRequest) {
  try {
    const parsed = RefreshInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    await assertAppOpen();
    const hash = hashToken(parsed.data.refreshToken);
    const { data: session, error } = await admin
      .from('auth_sessions')
      .select('id, user_id, revoked_at, expires_at')
      .eq('refresh_token_hash', hash)
      .maybeSingle();

    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
    if (!session) throw new ApiError(401, 'UNAUTHORIZED', 'Invalid refresh token');

    // Everything that can fail comes before the swap: once the old token is
    // revoked, a phone that never got the new one looks like a thief.
    // Every column, not just the ones used: blocked_at is missing until the dashboard's database file has been run.
    const { data: profile, error: profileErr } = await admin
      .from('profiles')
      .select('*')
      .eq('user_id', session.user_id)
      .maybeSingle();
    if (profileErr) throw new ApiError(500, 'DB_ERROR', profileErr.message);
    // Before the check below: blocking also ends the sessions, and the phone should hear the real reason.
    if (profile?.blocked_at) throw blockedError((await getSettings()).supportEmail);

    if (session.revoked_at) {
      // This exact refresh token was already rotated away once — someone
      // (or something) is replaying an old token. Kill every active
      // session for this user rather than just this one.
      await admin
        .from('auth_sessions')
        .update({ revoked_at: new Date().toISOString() })
        .eq('user_id', session.user_id)
        .is('revoked_at', null);
      throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token reuse detected — all sessions revoked');
    }
    if (new Date(session.expires_at) < new Date()) {
      throw new ApiError(401, 'UNAUTHORIZED', 'Refresh token expired');
    }

    const { token: accessToken, expiresIn } = await signAccessToken(session.user_id);

    const { token: newRefreshToken, hash: newHash } = generateRefreshToken();
    const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString();

    const { data: newSession, error: insertErr } = await admin
      .from('auth_sessions')
      .insert({ user_id: session.user_id, refresh_token_hash: newHash, expires_at: newExpiresAt })
      .select('id')
      .single();
    if (insertErr) throw new ApiError(500, 'DB_ERROR', insertErr.message);

    await admin
      .from('auth_sessions')
      .update({ revoked_at: new Date().toISOString(), replaced_by: newSession.id })
      .eq('id', session.id);

    await markSeen(session.user_id);

    const body = AuthTokens.parse({
      accessToken,
      refreshToken: newRefreshToken,
      expiresIn,
      user: { id: session.user_id, email: profile?.email ?? '' },
    });
    return NextResponse.json({ data: body });
  } catch (error) {
    return errorResponse(error);
  }
}
