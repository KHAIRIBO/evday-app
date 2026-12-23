import { CreateFolderInput, FolderRecord } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse, validationError } from '@/lib/errors';
import { assertOwnsFolder } from '@/lib/folders';
import { toRecord } from '@/lib/records';

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parentId = req.nextUrl.searchParams.get('parentId') || null;
    const folders = await sql`
      select * from folders where user_id = ${user.id} and parent_id is not distinct from ${parentId}::uuid order by lower(name), id`;
    return NextResponse.json({ data: folders.map((folder) => toRecord(FolderRecord, folder)) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = CreateFolderInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { name, parentId = null } = parsed.data;
    await assertOwnsFolder(user.id, parentId);

    const [folder] = await sql`insert into folders (user_id, name, parent_id) values (${user.id}, ${name}, ${parentId}) returning *`;
    return NextResponse.json({ data: toRecord(FolderRecord, folder) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
