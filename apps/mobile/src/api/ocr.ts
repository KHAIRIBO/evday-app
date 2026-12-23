import type { OcrResultT } from '@workspace/shared/schema';

import { request } from './client';

// The server waits for a vision model to read the whole page.
const OCR_TIMEOUT_MS = 90_000;

export const ocrApi = {
  process: (fileId: string) =>
    request<OcrResultT>('/api/ocr/process', { method: 'POST', body: JSON.stringify({ fileId }) }, OCR_TIMEOUT_MS),
};
