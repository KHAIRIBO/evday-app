import { ActivityLogRecord } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse } from '@/lib/errors';
import { pageSize, toRecord } from '@/lib/records';

// The home screen's "Today / Yesterday" feed.
export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const rows = await sql`
      select * from activity where user_id = ${user.id}
      order by created_at desc limit ${pageSize(req.nextUrl.searchParams.get('limit'), 20)}`;
    return NextResponse.json({ data: rows.map((row) => toRecord(ActivityLogRecord, row)) });
  } catch (error) {
    return errorResponse(error);
  }
}
