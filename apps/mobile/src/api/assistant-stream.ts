// expo/fetch (not the global fetch) supports streaming response bodies on
// device — see architecture.md's "AI streaming" section.
// eslint-disable-next-line no-restricted-imports
import { fetch as expoFetch } from 'expo/fetch';

import { getServerUrl } from '@/lib/server';
import { useSession } from '@/stores/session';

import { ApiError, networkError, refreshSession } from './client';

function post(conversationId: string, message: string, attachments: string[] | undefined) {
  const token = useSession.getState().accessToken;
  return expoFetch(`${getServerUrl()}/api/assistant/conversations/${conversationId}/messages`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ message, attachments }),
  }).catch(() => {
    throw networkError();
  });
}

/**
 * Streams one assistant reply token-by-token, calling onToken per chunk.
 * A 401 is checked before the server stores or streams anything, so it is
 * safe to refresh the 15-minute access token and send once more.
 */
export async function streamAssistantMessage(
  conversationId: string,
  message: string,
  attachments: string[] | undefined,
  onToken: (text: string) => void,
): Promise<void> {
  let res = await post(conversationId, message, attachments);
  if (res.status === 401) {
    if (!(await refreshSession())) throw new ApiError(401, 'UNAUTHORIZED', 'Your session expired. Sign in again.');
    res = await post(conversationId, message, attachments);
  }

  if (!res.ok || !res.body) {
    const body = await res.json().catch(() => null);
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'UNKNOWN',
      body?.error?.message ?? 'The assistant couldn’t answer. Try again in a moment.',
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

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
      // Keep reading to the very end: the server stores the reply after the last
      // word and only then closes, so stopping early would reload a chat without it.
      if (payload === '[DONE]') continue;
      let json: { text?: unknown; error?: unknown };
      try {
        json = JSON.parse(payload);
      } catch {
        continue; // malformed chunk — skip it, keep the reply going
      }
      if (json.error) throw new Error(String(json.error));
      if (typeof json.text === 'string') onToken(json.text);
    }
  }
}
