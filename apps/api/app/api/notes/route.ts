import { CreateNoteInput, NoteRecord } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { logActivity } from '@/lib/activity';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse, validationError } from '@/lib/errors';
import { assertOwnsFolder } from '@/lib/folders';
import { cursorOf, pageSize, readCursor, toRecord } from '@/lib/records';

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const limit = pageSize(req.nextUrl.searchParams.get('limit'), 30);
    const after = readCursor(req.nextUrl.searchParams.get('cursor'));

    const notes = await sql<{ id: string; updatedAt: Date }>`
      select * from notes
      where user_id = ${user.id} and not is_archived
        and (${after.time}::timestamptz is null or (updated_at, id) < (${after.time}::timestamptz, ${after.id}::uuid))
      order by updated_at desc, id desc limit ${limit}`;

    const last = notes.at(-1);
    return NextResponse.json({
      data: notes.map((note) => toRecord(NoteRecord, note)),
      nextCursor: last && notes.length === limit ? cursorOf(last.updatedAt, last.id) : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = CreateNoteInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { title, content = null, folderId = null } = parsed.data;
    await assertOwnsFolder(user.id, folderId);

    const [note] = await sql<{ id: string }>`
      insert into notes (user_id, title, content, folder_id) values (${user.id}, ${title}, ${content}, ${folderId}) returning *`;
    await logActivity(user.id, 'note_created', 'note', note.id);
    return NextResponse.json({ data: toRecord(NoteRecord, note) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
