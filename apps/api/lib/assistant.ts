import type { ChatTurn } from '@/providers/ai';

import { ApiError } from './errors';
import { fileText } from './file-text';
import { admin } from './supabase-admin';

export async function assertOwnsConversation(profileId: string, conversationId: string) {
  const { data, error } = await admin
    .from('ai_conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('user_id', profileId)
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!data) throw new ApiError(404, 'NOT_FOUND', 'Conversation not found');
}

const MAX_HISTORY_MESSAGES = 20;
const MAX_HISTORY_CHARS = 12_000;

/** The latest turns of a chat, oldest first — without them every question is the AI's first. */
export async function recentHistory(conversationId: string): Promise<ChatTurn[]> {
  const { data, error } = await admin
    .from('ai_messages')
    .select('role, content')
    .eq('conversation_id', conversationId)
    .in('role', ['user', 'assistant'])
    .order('created_at', { ascending: false })
    .limit(MAX_HISTORY_MESSAGES);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  return trimHistory(data);
}

/** Takes rows newest first; keeps what fits, and starts on a question because some providers require it. */
export function trimHistory(rows: { role: string; content: string | null }[]): ChatTurn[] {
  const turns: ChatTurn[] = [];
  let size = 0;
  for (const { role, content } of rows) {
    if (!content) continue; // a reply that failed before its first word
    size += content.length;
    if (size > MAX_HISTORY_CHARS) break;
    turns.unshift({ role: role as ChatTurn['role'], content });
  }
  while (turns[0]?.role === 'assistant') turns.shift();
  return turns;
}

// Around ten pages: enough for a contract, still cheap on a paid model.
const MAX_CONTEXT_CHARS = 30_000;

/**
 * Pulls the text of any attached files into a single context string for
 * the AI provider. Only attachments the requesting user actually owns are
 * included — an attachment id for someone else's file is silently
 * dropped, not an error, since it just means less context, not a security
 * hole (files is still scoped by user_id in the query below).
 */
export async function gatherContext(profileId: string, attachments?: string[]): Promise<string | undefined> {
  if (!attachments?.length) return undefined;

  const { data: files, error } = await admin
    .from('files')
    .select('id, name, mime_type, size, storage_path, ocr_results(extracted_text)')
    .in('id', attachments)
    .eq('user_id', profileId);
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!files?.length) return undefined;

  let context = '';
  for (const file of files) {
    const room = MAX_CONTEXT_CHARS - context.length;
    if (room <= 0) break;
    const text = await fileText(file);
    const cut = text.length > room ? '\n[The rest of this file was left out because it is too long. Say so if it matters.]' : '';
    context += `--- ${file.name} ---\n${text.slice(0, room)}${cut}\n\n`;
  }

  return context;
}

/**
 * Wraps an AI provider's SSE ReadableStream to also accumulate the full
 * text and persist it once the stream ends — bytes pass through to the
 * client unchanged and immediately, the DB write happens in the
 * transform's flush(), after the response has already been sent.
 */
export function withPersistence(source: ReadableStream, onDone: (fullText: string) => Promise<void>): ReadableStream {
  let full = '';
  const decoder = new TextDecoder();

  const transform = new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      const text = decoder.decode(chunk, { stream: true });
      for (const line of text.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const payload = line.slice(6).trim();
        if (payload === '[DONE]') continue;
        try {
          const obj = JSON.parse(payload);
          if (typeof obj.text === 'string') full += obj.text;
        } catch {
          // not a JSON data line — ignore
        }
      }
      controller.enqueue(chunk);
    },
    async flush() {
      await onDone(full);
    },
  });

  return source.pipeThrough(transform);
}
