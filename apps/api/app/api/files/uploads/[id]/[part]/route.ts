import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ApiError, errorResponse } from '@/lib/errors';
import { PART_SIZE, partCount } from '@/lib/storage';

/** One part of an upload: PART_SIZE bytes, or what is left for the last one. Sending a part again replaces it. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string; part: string }> }) {
  try {
    const user = await requireUser(req);
    const { id, part } = await params;
    const [upload] = await sql<{ size: number }>`select size from files where id = ${id} and user_id = ${user.id} and not ready`;
    if (!upload) throw new ApiError(404, 'NOT_FOUND', 'This upload took too long and was cancelled. Add the file again.');

    const n = Number(part);
    if (!/^\d+$/.test(part) || n >= partCount(upload.size)) throw new ApiError(404, 'NOT_FOUND', 'This file has no such part');
    const expected = Math.min(PART_SIZE, upload.size - n * PART_SIZE);
    // The announced length is checked first, so a request that is far too big isn't read into memory.
    const announced = Number(req.headers.get('content-length') ?? 0);
    const data = announced > expected ? null : Buffer.from(await req.arrayBuffer());
    if (data?.length !== expected) throw new ApiError(422, 'WRONG_SIZE', 'The file changed while it was being sent. Add it again.');

    await sql`
      with saved as (
        insert into file_parts (file_id, n, data) select id, ${n}, ${data} from files where id = ${id} and not ready
        on conflict (file_id, n) do update set data = excluded.data returning file_id
      )
      update files set updated_at = now() where id in (select file_id from saved)`;
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
