import { sql, type StoredFile } from './db';
import { ApiError } from './errors';

// The contents of uploaded files, kept in the database in parts.

/** Vercel takes at most 4.5 MB per request. Smaller parts also mean less to send again after a lost connection. */
export const PART_SIZE = 2 * 1024 * 1024;

export const partCount = (size: number) => Math.ceil(size / PART_SIZE);

async function readPart(fileId: string, n: number): Promise<Buffer> {
  const [part] = await sql<{ data: Buffer }>`select data from file_parts where file_id = ${fileId} and n = ${n}`;
  if (!part) throw new ApiError(404, 'NOT_FOUND', 'The contents of this file are gone. Delete it and add it again.');
  return part.data;
}

export async function readFile({ id, size }: Pick<StoredFile, 'id' | 'size'>): Promise<Buffer> {
  const parts: Buffer[] = [];
  for (let n = 0; n < partCount(size); n++) parts.push(await readPart(id, n));
  return Buffer.concat(parts);
}

/** The bytes from `start` up to and including `end`, with one part in memory at a time. */
export function streamFile(fileId: string, start: number, end: number): ReadableStream<Uint8Array> {
  let at = start;
  return new ReadableStream({
    async pull(controller) {
      if (at > end) return controller.close();
      try {
        const n = Math.floor(at / PART_SIZE);
        const from = at - n * PART_SIZE;
        const data = (await readPart(fileId, n)).subarray(from, from + end - at + 1);
        if (!data.length) throw new Error(`Part ${n} of file ${fileId} is too short`);
        at += data.length;
        controller.enqueue(new Uint8Array(data));
      } catch (error) {
        controller.error(error);
      }
    },
  });
}

/** Uploads nobody has sent anything for in an hour, for example because the phone lost its connection. */
export async function deleteAbandonedUploads() {
  await sql`delete from files where not ready and updated_at < now() - interval '1 hour'`;
}

/** Bytes in use by one user and by everyone. Uploads on their way count too, or two at once could pass the limit. */
export async function storageUsed(userId: string): Promise<{ mine: number; everyone: number }> {
  const [used] = await sql<{ mine: number; everyone: number }>`
    select coalesce(sum(size) filter (where user_id = ${userId}), 0)::bigint as mine, coalesce(sum(size), 0)::bigint as everyone
    from files`;
  return used;
}
