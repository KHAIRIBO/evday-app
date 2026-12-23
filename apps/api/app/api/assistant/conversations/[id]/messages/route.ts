import { MessageRecord, SendMessageInput } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { logActivity } from '@/lib/activity';
import { assertOwnsConversation, gatherContext, recentHistory, withPersistence } from '@/lib/assistant';
import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ApiError, errorResponse, validationError } from '@/lib/errors';
import { assertMayAsk } from '@/lib/limits';
import { checkRateLimit } from '@/lib/rate-limit';
import { toRecord } from '@/lib/records';
import { getAIProvider } from '@/providers/ai';

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id: conversationId } = await params;
    await assertOwnsConversation(user.id, conversationId);

    const rows = await sql`select * from messages where conversation_id = ${conversationId} order by created_at`;
    return NextResponse.json({ data: rows.map((row) => toRecord(MessageRecord, row)) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: NextRequest, { params }: Params) {
  try {
    const user = await requireUser(req);
    const { id: conversationId } = await params;
    await assertOwnsConversation(user.id, conversationId);

    const parsed = SendMessageInput.safeParse(await req.json());
    if (!parsed.success) return validationError(parsed.error);
    const { message, attachments } = parsed.data;

    await assertMayAsk(user.id);
    const allowed = await checkRateLimit(user.id, 'assistant');
    if (!allowed) throw new ApiError(429, 'RATE_LIMITED', 'Assistant rate limit exceeded — try again later');

    // Read before storing the new question, which is sent separately.
    const history = await recentHistory(conversationId);
    await sql`insert into messages (conversation_id, user_id, role, content) values (${conversationId}, ${user.id}, 'user', ${message})`;

    const context = await gatherContext(user.id, attachments);
    const provider = getAIProvider();
    const rawStream = await provider.stream({ message, context, history });

    const stream = withPersistence(rawStream, async (fullText) => {
      if (!fullText) return; // failed before the first word — nothing to keep
      await sql`insert into messages (conversation_id, user_id, role, content) values (${conversationId}, ${user.id}, 'assistant', ${fullText})`;
      // Named after its first question, so past chats can be told apart.
      const title = history.length === 0 ? message.slice(0, 80) : null;
      await sql`update conversations set updated_at = now(), title = coalesce(${title}, title) where id = ${conversationId}`;
      await logActivity(user.id, 'assistant_reply', 'assistant', conversationId);
    });

    return new Response(stream, {
      headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
