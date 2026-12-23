import { extractText, getDocumentProxy } from 'unpdf';

import { readImageText } from '@/providers/ai';
import { getStorageProvider } from '@/providers/storage';

import { ApiError } from './errors';
import { admin } from './supabase-admin';

const MAX_READ_BYTES = 25 * 1024 * 1024;

interface StoredText {
  extracted_text: string | null;
}

export interface StoredFile {
  id: string;
  mime_type: string | null;
  size: number | null;
  storage_path: string;
  ocr_results: StoredText | StoredText[] | null;
}

/**
 * The text inside a stored file, for the assistant to answer from. When there
 * is none, returns a bracketed note telling the assistant why, so it can say
 * so instead of answering as if nothing had been attached.
 */
export async function fileText(file: StoredFile): Promise<string> {
  const known = [file.ocr_results ?? []].flat().find((r) => r.extracted_text);
  if (known?.extracted_text) return known.extracted_text;

  const mime = file.mime_type ?? '';
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf';
  const isText = mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml';
  if (!isImage && !isPdf && !isText) {
    return '[This type of file can’t be read. Tell the user that you can read photos, PDFs and text files.]';
  }
  if ((file.size ?? 0) > MAX_READ_BYTES) return '[This file is too big to read. Tell the user the limit is 25 MB.]';

  const { url } = await getStorageProvider().createSignedDownloadUrl(file.storage_path);

  if (isImage) {
    const text = await readImageText(url);
    if (!text) return '[No text was found in this photo. Tell the user you can only read the words in a photo.]';
    // Reading a photo is slow and can cost money: keep the result for the next question.
    const { error } = await admin
      .from('ocr_results')
      .insert({ file_id: file.id, extracted_text: text, processing_status: 'completed' });
    if (error) console.error('[file-text] could not keep the extracted text', error.message);
    return text;
  }

  const res = await fetch(url);
  if (!res.ok) throw new ApiError(502, 'STORAGE_ERROR', 'Couldn’t open the attached file. Try again.');
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (isText) return new TextDecoder().decode(bytes);

  try {
    const { text } = await extractText(await getDocumentProxy(bytes), { mergePages: true });
    return text.trim() || '[This PDF has no text in it, so it is probably a scan. Suggest attaching a photo of the page instead.]';
  } catch (error) {
    console.error('[file-text] could not read PDF', error);
    return '[This PDF couldn’t be opened. Tell the user it may be damaged or locked with a password.]';
  }
}
