import { sql } from './db';
import { ApiError } from './errors';

/** For a folder someone wants to put something in: it has to exist and be their own. */
export async function assertOwnsFolder(userId: string, folderId: string | null | undefined) {
  if (!folderId) return;
  const [found] = await sql`select 1 from folders where id = ${folderId} and user_id = ${userId}`;
  if (!found) throw new ApiError(404, 'NOT_FOUND', 'That folder no longer exists.');
}
