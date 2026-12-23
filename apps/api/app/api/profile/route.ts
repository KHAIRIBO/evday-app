import { ProfileRecord, UpdateProfileInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse, validationError } from '@/lib/errors';
import { toRecord } from '@/lib/records';

export async function GET(req: NextRequest) {
  try {
    return NextResponse.json({ data: toRecord(ProfileRecord, await requireUser(req)) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = UpdateProfileInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    await sql`update users set display_name = ${parsed.data.displayName}, updated_at = now() where id = ${user.id}`;
    return NextResponse.json({ data: { message: 'Profile updated' } });
  } catch (error) {
    return errorResponse(error);
  }
}
