import { CreateFileInput, FileRecord } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { logActivity } from '@/lib/activity';
import { requireUser } from '@/lib/auth';
import { sql, type StoredFile } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { assertOwnsFolder } from '@/lib/folders';
import { cursorOf, DOCUMENT_TYPES, pageSize, readCursor, toRecord } from '@/lib/records';

/** Turns a finished upload into a file. Doing it twice gives the same file, in case the first answer got lost. */
export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = CreateFileInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { uploadId, folderId = null } = parsed.data;
    await assertOwnsFolder(user.id, folderId);

    const [file] = await sql<StoredFile>`
      update files set ready = true, folder_id = ${folderId}, created_at = now(), updated_at = now()
      where id = ${uploadId} and user_id = ${user.id} and not ready
        and size = (select coalesce(sum(octet_length(data)), 0) from file_parts where file_id = ${uploadId})
      returning *`;
    if (file) {
      await logActivity(user.id, 'file_upload', 'file', file.id, { name: file.name, size: file.size });
      return NextResponse.json({ data: toRecord(FileRecord, file) }, { status: 201 });
    }

    const [existing] = await sql<StoredFile & { ready: boolean }>`select * from files where id = ${uploadId} and user_id = ${user.id}`;
    if (!existing) throw new ApiError(404, 'NOT_FOUND', 'This upload took too long and was cancelled. Add the file again.');
    if (!existing.ready) throw new ApiError(409, 'UPLOAD_INCOMPLETE', 'Part of the file didn’t arrive. Add the file again.');
    return NextResponse.json({ data: toRecord(FileRecord, existing) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** The Files screen's chips. "scan" is a file whose text was read by Scan or the assistant. */
const TYPE_PATTERNS: Record<string, string> = { image: '^image/', video: '^video/', document: DOCUMENT_TYPES };

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const query = req.nextUrl.searchParams;
    const limit = pageSize(query.get('limit'), 30);
    const after = readCursor(query.get('cursor'));
    const folderId = query.get('folderId');
    const type = query.get('type') ?? '';
    const pattern = TYPE_PATTERNS[type] ?? null;

    const files = await sql<StoredFile>`
      select * from files
      where user_id = ${user.id} and ready
        and (${folderId}::uuid is null or folder_id = ${folderId}::uuid)
        and (not ${query.get('favorite') === 'true'}::boolean or is_favorite)
        and (not ${type === 'scan'}::boolean or scan_status is not null)
        and (${pattern}::text is null or mime_type ~ ${pattern}::text)
        and position(lower(${query.get('search') ?? ''}::text) in lower(name)) > 0
        and (${after.time}::timestamptz is null or (created_at, id) < (${after.time}::timestamptz, ${after.id}::uuid))
      order by created_at desc, id desc limit ${limit}`;

    const last = files.at(-1);
    return NextResponse.json({
      data: files.map((file) => toRecord(FileRecord, file)),
      nextCursor: last && files.length === limit ? cursorOf(last.createdAt, last.id) : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
