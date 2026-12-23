import { AuthTokens, VerifyCodeInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { assertSignupsOpen, consumeVerificationCode, createUser, issueSession, markSeen } from '@/lib/auth-flow';
import { assertAppOpen, blockedError, getSettings } from '@/lib/controls';
import { sql, type User } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';

export async function POST(req: NextRequest) {
  try {
    const parsed = VerifyCodeInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { email, code } = parsed.data;

    await assertAppOpen();
    const { purpose } = await consumeVerificationCode(email, code, ['register', 'login']);

    // Someone who signs up with an address that already has an account is simply signed in to it.
    let [user] = await sql<User>`select * from users where email = ${email}`;
    if (!user) {
      if (purpose === 'login') throw new ApiError(404, 'NOT_FOUND', 'No account for this email');
      await assertSignupsOpen(); // it may have closed after the code was sent
      user = await createUser(email);
    }
    if (user.blockedAt) throw blockedError((await getSettings()).supportEmail);

    const session = await issueSession(user.id);
    await markSeen(user.id);
    const body = AuthTokens.parse({ ...session, user: { id: user.id, email } });
    return NextResponse.json({ data: body });
  } catch (error) {
    return errorResponse(error);
  }
}
