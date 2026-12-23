import { extractText, getDocumentProxy } from 'unpdf';

import { MAX_PHOTO_BYTES, readImageText } from '@/providers/ai';

import { sql, type StoredFile } from './db';
import { readFile } from './storage';

const MAX_READ_BYTES = 25 * 1024 * 1024;

/**
 * The text inside a stored file, for the assistant to answer from. When there
 * is none, returns a bracketed note telling the assistant why, so it can say
 * so instead of answering as if nothing had been attached.
 */
export async function fileText(file: StoredFile): Promise<string> {
  if (file.scanText) return file.scanText;

  const mime = file.mimeType;
  const isImage = mime.startsWith('image/');
  const isPdf = mime === 'application/pdf';
  const isText = mime.startsWith('text/') || mime === 'application/json' || mime === 'application/xml';
  if (!isImage && !isPdf && !isText) {
    return '[This type of file can’t be read. Tell the user that you can read photos, PDFs and text files.]';
  }
  if (file.size > MAX_READ_BYTES) return '[This file is too big to read. Tell the user the limit is 25 MB.]';
  if (isImage && file.size > MAX_PHOTO_BYTES) return '[This photo is too big to read. Tell the user the limit for photos is 7 MB.]';

  const bytes = await readFile(file);

  if (isImage) {
    const text = await readImageText(bytes, mime);
    if (!text) return '[No text was found in this photo. Tell the user you can only read the words in a photo.]';
    // Reading a photo is slow and can cost money: keep the result for the next question.
    await sql`update files set scan_status = 'completed', scan_text = ${text}, scanned_at = now() where id = ${file.id}`.catch((error) =>
      console.error('[file-text] could not keep the extracted text', (error as Error).message),
    );
    return text;
  }

  if (isText) return new TextDecoder().decode(bytes);

  try {
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(bytes)), { mergePages: true });
    return text.trim() || '[This PDF has no text in it, so it is probably a scan. Suggest attaching a photo of the page instead.]';
  } catch (error) {
    console.error('[file-text] could not read PDF', error);
    return '[This PDF couldn’t be opened. Tell the user it may be damaged or locked with a password.]';
  }
}
