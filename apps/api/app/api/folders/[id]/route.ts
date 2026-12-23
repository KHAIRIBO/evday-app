import { FolderRecord, UpdateFolderInput } from '@workspace/shared/schema';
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
    const [folder] = await sql`select * from folders where id = ${id} and user_id = ${user.id}`;
    if (!folder) throw new ApiError(404, 'NOT_FOUND', 'Folder not found');
    return NextResponse.json({ data: toRecord(FolderRecord, folder) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const parsed = UpdateFolderInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { name = null, parentId } = parsed.data;
    await assertOwnsFolder(user.id, parentId);
    if (parentId) {
      // Moved into itself, it would no longer be reachable from anywhere.
      const [inside] = await sql`
        with recursive inside as (
          select id from folders where id = ${id}
          union select f.id from folders f join inside on f.parent_id = inside.id
        )
        select 1 from inside where id = ${parentId}`;
      if (inside) throw new ApiError(422, 'VALIDATION', 'A folder can’t be moved into itself.');
    }

    const [folder] = await sql`
      update folders set
        name = coalesce(${name}, name),
        parent_id = case when ${parentId !== undefined}::boolean then ${parentId ?? null}::uuid else parent_id end,
        updated_at = now()
      where id = ${id} and user_id = ${user.id}
      returning *`;
    if (!folder) throw new ApiError(404, 'NOT_FOUND', 'Folder not found');
    return NextResponse.json({ data: toRecord(FolderRecord, folder) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** Folders inside it go too. Files and notes stay, outside any folder (see the foreign keys in database/). */
export async function DELETE(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const [deleted] = await sql`delete from folders where id = ${id} and user_id = ${user.id} returning id`;
    if (!deleted) throw new ApiError(404, 'NOT_FOUND', 'Folder not found');
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
