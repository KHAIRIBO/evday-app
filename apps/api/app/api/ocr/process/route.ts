import { OcrProcessInput, OcrResult } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { getSettings } from '@/lib/controls';
import { sql, type StoredFile } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { toRecord } from '@/lib/records';
import { readFile } from '@/lib/storage';
import { MAX_PHOTO_BYTES, readImageText } from '@/providers/ai';

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    if (!(await getSettings()).scanOn) throw new ApiError(403, 'FEATURE_OFF', 'Scanning is turned off right now.');
    const parsed = OcrProcessInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);

    const [file] = await sql<StoredFile>`select * from files where id = ${parsed.data.fileId} and user_id = ${user.id} and ready`;
    if (!file) throw new ApiError(404, 'NOT_FOUND', 'File not found');
    if (!file.mimeType.startsWith('image/')) {
      throw new ApiError(422, 'UNSUPPORTED_TYPE', 'OCR currently only supports image files');
    }
    if (file.size > MAX_PHOTO_BYTES) throw new ApiError(413, 'TOO_BIG', 'This photo is too big to read. The limit is 7 MB.');

    await sql`update files set scan_status = 'pending', scanned_at = now() where id = ${file.id}`;
    try {
      const text = await readImageText(await readFile(file), file.mimeType);
      // A file is scanned once at a time, so the result goes by the file's id.
      const [result] = await sql`
        update files set scan_status = 'completed', scan_text = ${text}, scanned_at = now() where id = ${file.id}
        returning id, id as file_id, scan_text as extracted_text, scan_status as processing_status, scanned_at as created_at`;
      if (!result) throw new ApiError(404, 'NOT_FOUND', 'File not found'); // deleted in the meantime
      return NextResponse.json({ data: toRecord(OcrResult, result) });
    } catch (error) {
      await sql`update files set scan_status = 'failed' where id = ${file.id}`;
      throw error;
    }
  } catch (error) {
    return errorResponse(error);
  }
}
