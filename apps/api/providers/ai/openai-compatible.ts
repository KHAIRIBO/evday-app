import { ApiError } from '@/lib/errors';

import type { AIProvider, AIRequest } from './index';
import { OCR_PROMPT } from './prompts';

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } };
type Message = { role: 'system' | 'user' | 'assistant'; content: string | Part[] };

/** What the person using the app sees; the gateway's raw answer goes to the server log. */
function readableError(status: number): string {
  if (status === 429) return 'The AI service is busy or its daily limit is used up. Try again later.';
  if (status === 402) return 'The AI account is out of credit.';
  if (status === 401 || status === 403) return 'The AI service refused the server’s key.';
  return 'The AI service isn’t answering right now. Try again in a moment.';
}

/**
 * Shared implementation for any OpenAI-compatible chat-completions gateway
 * (POST {baseUrl}/chat/completions, Bearer auth, choices[0].delta.content
 * SSE shape). OmniRoute and OpenRouter are both just this with a different
 * base URL/key — no reason to duplicate the SSE re-framing logic twice.
 */
export class OpenAICompatibleProvider implements AIProvider {
  constructor(
    private providerName: string,
    private apiKey: string,
    private baseUrl: string,
    private model: string,
    private extraHeaders: Record<string, string> = {},
  ) {}

  private buildMessages({ message, context, history = [] }: AIRequest): Message[] {
    return [
      ...(context ? [{ role: 'system', content: `Use the following context to answer the user's question:\n\n${context}` } as const] : []),
      ...history,
      { role: 'user', content: message },
    ];
  }

  private async request(messages: Message[], stream: boolean) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        'Content-Type': 'application/json',
        ...this.extraHeaders,
      },
      body: JSON.stringify({ model: this.model, stream, messages }),
    }).catch((error) => {
      console.error(`[ai] could not reach ${this.providerName}:`, error);
      throw new ApiError(502, 'AI_UNAVAILABLE', readableError(0));
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[ai] ${this.providerName} request failed (${res.status}): ${body.slice(0, 500)}`);
      throw new ApiError(502, 'AI_UNAVAILABLE', readableError(res.status));
    }
    return res;
  }

  async stream(input: AIRequest): Promise<ReadableStream> {
    const res = await this.request(this.buildMessages(input), true);
    if (!res.body) throw new Error(`${this.providerName} response had no body`);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    // Re-emits the gateway's OpenAI-shaped SSE (choices[0].delta.content) as
    // our own `data: {"text": "..."}` shape — the same one every other
    // provider's stream() produces, so withPersistence() and the client
    // don't need to know which provider answered.
    const { providerName } = this;
    return new ReadableStream({
      async start(controller) {
        let buffer = '';
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data: ')) continue;
              const payload = trimmed.slice(6);
              if (payload === '[DONE]') continue;
              try {
                const json = JSON.parse(payload);
                if (json.error) {
                  // The gateway answered 200 and then failed part-way through.
                  console.error(`[ai] ${providerName} failed mid-reply:`, JSON.stringify(json.error).slice(0, 500));
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: readableError(Number(json.error.code)) })}\n\n`));
                  continue;
                }
                const text = json.choices?.[0]?.delta?.content;
                if (text) controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
              } catch {
                // partial line split across chunks — safe to ignore, it
                // completes (or gets dropped) on the next read
              }
            }
          }
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        } catch (err) {
          console.error(`[ai] ${providerName} stream broke:`, err);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: 'The reply was cut off. Try again.' })}\n\n`));
        } finally {
          controller.close();
        }
      },
    });
  }

  async complete(input: AIRequest): Promise<string> {
    return this.answer(this.buildMessages(input));
  }

  /** Needs a model that accepts images. Takes a link or a data: URL. */
  async readImage(imageUrl: string): Promise<string> {
    const text = await this.answer([
      {
        role: 'user',
        content: [
          { type: 'text', text: OCR_PROMPT },
          { type: 'image_url', image_url: { url: imageUrl } },
        ],
      },
    ]);
    return text.trim();
  }

  private async answer(messages: Message[]): Promise<string> {
    const res = await this.request(messages, false);
    const json = await res.json();
    if (json.error) {
      console.error(`[ai] ${this.providerName} failed:`, JSON.stringify(json.error).slice(0, 500));
      throw new ApiError(502, 'AI_UNAVAILABLE', readableError(Number(json.error.code)));
    }
    return json.choices?.[0]?.message?.content ?? '';
  }
}
