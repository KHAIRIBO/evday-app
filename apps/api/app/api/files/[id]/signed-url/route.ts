import { NextRequest, NextResponse } from 'next/server';

import { requireUser, signFileLink } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ApiError, errorResponse } from '@/lib/errors';

type Params = { params: Promise<{ id: string }> };

/** A link to what is in the file, that works for an hour without signing in. It starts with "/": the app knows the server's address. */
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    const [file] = await sql<{ id: string }>`select id from files where id = ${id} and user_id = ${user.id} and ready`;
    if (!file) throw new ApiError(404, 'NOT_FOUND', 'File not found');
    return NextResponse.json({ data: { url: `/api/files/${file.id}/content?token=${await signFileLink(file.id)}` } });
  } catch (error) {
    return errorResponse(error);
  }
}
