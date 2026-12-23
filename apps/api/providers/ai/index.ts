export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface AIRequest {
  message: string;
  /** Text of the attached files. */
  context?: string;
  /** Earlier turns of the same chat, oldest first. */
  history?: ChatTurn[];
}

export interface AIProvider {
  stream(input: AIRequest): Promise<ReadableStream>;
  complete(input: AIRequest): Promise<string>;
}

import { ApiError } from '@/lib/errors';

import { AnthropicProvider, extractTextFromImage } from './anthropic';
import { OmniRouteProvider } from './omniroute';
import { OpenRouterProvider } from './openrouter';
// TODO: openai.ts (direct), gemini.ts — not implemented. ANTHROPIC_API_KEY,
// OMNIROUTE_API_KEY, and OPENROUTER_API_KEY are wired up; other
// AI_PROVIDER values throw below.

const registry: Record<string, () => AIProvider> = {
  anthropic: () => {
    const key = process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('ANTHROPIC_API_KEY is not set');
    return new AnthropicProvider(key);
  },
  omniroute: () => {
    const key = process.env.OMNIROUTE_API_KEY;
    if (!key) throw new Error('OMNIROUTE_API_KEY is not set');
    const baseUrl = process.env.OMNIROUTE_BASE_URL ?? 'http://localhost:20128/v1';
    const model = process.env.OMNIROUTE_MODEL;
    if (!model) throw new Error('OMNIROUTE_MODEL is not set — pick a model configured in your OmniRoute dashboard');
    return new OmniRouteProvider(key, baseUrl, model);
  },
  openrouter: () => {
    const key = process.env.OPENROUTER_API_KEY;
    if (!key) throw new Error('OPENROUTER_API_KEY is not set');
    // Unlike OmniRoute's arbitrary self-hosted config, OpenRouter has a
    // stable public model catalog — safe to default rather than require
    // manual setup. Overridable per-deployment via OPENROUTER_MODEL.
    const model = process.env.OPENROUTER_MODEL ?? 'openai/gpt-4o-mini';
    return new OpenRouterProvider(key, model);
  },
};

export const getAIProvider = (name = process.env.AI_PROVIDER ?? 'anthropic') => {
  const factory = registry[name];
  if (!factory) throw new Error(`Unknown or unimplemented AI provider: ${name}`);
  return factory();
};

/** The AI services take 10 MB of base64, which is a third larger than the photo itself. */
export const MAX_PHOTO_BYTES = 7 * 1024 * 1024;

/**
 * Reads the words in a photo, with whichever configured service can see
 * images. Separate from getAIProvider() because the chat model is often
 * text-only (most free OpenRouter ones are). The photo itself is sent, not a
 * link: while the server runs at home, no link to it works from outside.
 */
export async function readImageText(photo: Buffer, mimeType: string): Promise<string> {
  const { ANTHROPIC_API_KEY, OPENROUTER_API_KEY, OPENROUTER_VISION_MODEL } = process.env;
  const base64 = photo.toString('base64');
  if (ANTHROPIC_API_KEY) return extractTextFromImage(ANTHROPIC_API_KEY, base64, mimeType);
  // openrouter/free picks a free model that accepts images, so it keeps
  // working when any single free model is withdrawn.
  if (OPENROUTER_API_KEY) return new OpenRouterProvider(OPENROUTER_API_KEY, OPENROUTER_VISION_MODEL || 'openrouter/free').readImage(`data:${mimeType};base64,${base64}`);
  throw new ApiError(500, 'CONFIG_ERROR', 'Reading photos needs OPENROUTER_API_KEY or ANTHROPIC_API_KEY on the server.');
}
