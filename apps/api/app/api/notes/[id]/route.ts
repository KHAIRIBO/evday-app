import { NoteRecord, UpdateNoteInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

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
    const [note] = await sql`select * from notes where id = ${id} and user_id = ${user.id}`;
    if (!note) throw new ApiError(404, 'NOT_FOUND', 'Note not found');
    return NextResponse.json({ data: toRecord(NoteRecord, note) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const parsed = UpdateNoteInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { title = null, content, folderId, isPinned = null, isArchived = null } = parsed.data;
    await assertOwnsFolder(user.id, folderId);

    const [note] = await sql`
      update notes set
        title = coalesce(${title}, title),
        content = case when ${content !== undefined}::boolean then ${content ?? null}::text else content end,
        folder_id = case when ${folderId !== undefined}::boolean then ${folderId ?? null}::uuid else folder_id end,
        is_pinned = coalesce(${isPinned}, is_pinned),
        is_archived = coalesce(${isArchived}, is_archived),
        updated_at = now()
      where id = ${id} and user_id = ${user.id}
      returning *`;
    if (!note) throw new ApiError(404, 'NOT_FOUND', 'Note not found');
    return NextResponse.json({ data: toRecord(NoteRecord, note) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const [deleted] = await sql`delete from notes where id = ${id} and user_id = ${user.id} returning id`;
    if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'Note not found');
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
