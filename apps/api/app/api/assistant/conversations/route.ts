import { ConversationRecord, CreateConversationInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse, validationError } from '@/lib/errors';
import { toRecord } from '@/lib/records';

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const rows = await sql`select * from conversations where user_id = ${user.id} order by updated_at desc`;
    return NextResponse.json({ data: rows.map((row) => toRecord(ConversationRecord, row)) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const parsed = CreateConversationInput.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return validationError(parsed.error);

    const [conversation] = await sql`
      insert into conversations (user_id, title, model)
      values (${user.id}, ${parsed.data.title ?? null}, 'claude-sonnet-5') returning *`;
    return NextResponse.json({ data: toRecord(ConversationRecord, conversation) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
