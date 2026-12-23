import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse } from '@/lib/errors';

/** Cancels an upload, so what has arrived of it doesn't take up space for another hour. */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const { id } = await params;
    await sql`delete from files where id = ${id} and user_id = ${user.id} and not ready`;
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
