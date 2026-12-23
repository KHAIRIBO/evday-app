import { StartUploadInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { assertRoomFor } from '@/lib/limits';
import { checkRateLimit } from '@/lib/rate-limit';
import { deleteAbandonedUploads, PART_SIZE } from '@/lib/storage';

/** Starts an upload. Its parts go to /api/files/uploads/{id}/{0, 1, 2…}. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = StartUploadInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { name, mimeType, size } = parsed.data;

    await deleteAbandonedUploads();
    // Noted before the check, so two uploads started at the same moment both count.
    const [{ id }] = await sql<{ id: string }>`
      insert into files (user_id, name, mime_type, size) values (${user.id}, ${name}, ${mimeType}, ${size}) returning id`;
    try {
      await assertRoomFor(user, size);
      if (!(await checkRateLimit(user.id, 'upload', size))) throw new ApiError(429, 'RATE_LIMITED', 'Daily upload quota exceeded');
    } catch (error) {
      await sql`delete from files where id = ${id}`;
      throw error;
    }
    return NextResponse.json({ data: { id, partSize: PART_SIZE } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
