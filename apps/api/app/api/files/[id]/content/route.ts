import { NextRequest } from 'next/server';

import { verifyFileLink } from '@/lib/auth';
import { sql, type StoredFile } from '@/lib/db';
import { ApiError, errorResponse } from '@/lib/errors';
import { streamFile } from '@/lib/storage';

type Params = { params: Promise<{ id: string }> };

/** The first and last byte a "Range" header asks for: null for the whole file, false when the file has no such bytes. */
function readRange(header: string | null, size: number): [start: number, end: number] | null | false {
  const [, from, to] = /^bytes=(\d*)-(\d*)$/.exec(header ?? '') ?? [];
  if (!from && !to) return null;
  const start = from ? Number(from) : Math.max(0, size - Number(to)); // "-500" means the last 500
  const end = from && to ? Math.min(Number(to), size - 1) : size - 1;
  return start <= end && start < size ? [start, end] : false;
}

/** What is in a file, for the links from /signed-url. A video player asks for it in pieces. */
export async function GET(req: NextRequest, { params }: Params) {
  try {
    const { id } = await params;
    await verifyFileLink(id, req.nextUrl.searchParams.get('token'));
    const [file] = await sql<StoredFile>`
      select f.* from files f join users u on u.id = f.user_id where f.id = ${id} and f.ready and u.blocked_at is null`;
    if (!file) throw new ApiError(404, 'NOT_FOUND', 'File not found');

    // People can upload anything, so a browser must never run it as part of this website:
    // it only shows pictures, sound and video, and everything else becomes a download.
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(file.mimeType) ? file.mimeType.toLowerCase() : 'application/octet-stream';
    const shown = /^(image|audio|video)\//.test(type) && !type.includes('svg');
    const headers = new Headers({
      'Content-Type': type.startsWith('text/') ? `${type}; charset=utf-8` : type,
      'Content-Disposition': `${shown ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; media-src 'self'; img-src 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
    });

    const range = readRange(req.headers.get('range'), file.size);
    if (range === false) {
      headers.set('Content-Range', `bytes */${file.size}`);
      return new Response(null, { status: 416, headers });
    }
    const [start, end] = range ?? [0, file.size - 1];
    headers.set('Content-Length', String(end - start + 1));
    if (range) headers.set('Content-Range', `bytes ${start}-${end}/${file.size}`);
    return new Response(streamFile(file.id, start, end), { status: range ? 206 : 200, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
