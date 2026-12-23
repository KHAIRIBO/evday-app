import { FileRecord, UpdateFileInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { logActivity } from '@/lib/activity';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { assertOwnsFolder } from '@/lib/folders';
import { toRecord } from '@/lib/records';

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const [file] = await sql`select * from files where id = ${id} and user_id = ${user.id} and ready`;
    if (!file) throw new ApiError(404, 'NOT_FOUND', 'File not found');
    return NextResponse.json({ data: toRecord(FileRecord, file) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const parsed = UpdateFileInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { name = null, folderId, isFavorite = null } = parsed.data;
    await assertOwnsFolder(user.id, folderId);

    const [file] = await sql`
      update files set
        name = coalesce(${name}, name),
        is_favorite = coalesce(${isFavorite}, is_favorite),
        folder_id = case when ${folderId !== undefined}::boolean then ${folderId ?? null}::uuid else folder_id end,
        updated_at = now()
      where id = ${id} and user_id = ${user.id} and ready
      returning *`;
    if (!file) throw new ApiError(404, 'NOT_FOUND', 'File not found');
    return NextResponse.json({ data: toRecord(FileRecord, file) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** For good: what was in the file goes with it. */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const [deleted] = await sql`delete from files where id = ${id} and user_id = ${user.id} and ready returning id`;
    if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'File not found');

    await logActivity(user.id, 'file_delete', 'file', id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
