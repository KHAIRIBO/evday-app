import { AuthTokens, VerifyCodeInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { assertSignupsOpen, consumeVerificationCode, issueSession } from '@/lib/auth-flow';
import { assertAppOpen, blockedError, getSettings } from '@/lib/controls';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { markSeen } from '@/lib/profile';
import { admin } from '@/lib/supabase-admin';

export async function POST(req: NextRequest) {
  try {
    const parsed = VerifyCodeInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { email, code } = parsed.data;

    await assertAppOpen();
    const { purpose } = await consumeVerificationCode(email, code, ['register', 'login']);

    // Every column, not just the ones used: blocked_at is missing until the dashboard's database file has been run.
    const { data: existing, error } = await admin.from('profiles').select('*').eq('email', email).maybeSingle();
    if (error) throw new ApiError(500, 'DB_ERROR', error.message);
    const { supportEmail, defaultStorageQuota } = await getSettings();
    if (existing?.blocked_at) throw blockedError(supportEmail);

    let userId: string;
    if (existing) {
      // Idempotent: a code already consumed once (retry, or a login code
      // used right after register) just signs the existing account in.
      userId = existing.user_id;
    } else {
      if (purpose === 'login') {
        throw new ApiError(404, 'NOT_FOUND', 'No account for this email');
      }
      await assertSignupsOpen(); // it may have closed after the code was sent
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        email_confirm: true,
      });
      if (createErr || !created.user) {
        throw new ApiError(500, 'DB_ERROR', createErr?.message ?? 'Failed to create user');
      }
      userId = created.user.id;

      const { error: profileErr } = await admin.from('profiles').insert({ user_id: userId, email, storage_quota: defaultStorageQuota });
      if (profileErr) throw new ApiError(500, 'DB_ERROR', profileErr.message);
      // Default folders (Documents/Photos/Important/Archive) are created
      // by the on_profile_created trigger.
    }

    const session = await issueSession(userId);
    await markSeen(userId);
    const body = AuthTokens.parse({ ...session, user: { id: userId, email } });
    return NextResponse.json({ data: body });
  } catch (error) {
    return errorResponse(error);
  }
}
