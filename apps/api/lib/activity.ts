import { sql } from './db';

/**
 * Notes what someone did, for the home screen's activity chart and feed. Never
 * throws into the caller; a logging failure shouldn't fail the change that
 * triggered it.
 */
export async function logActivity(
  userId: string,
  action: string,
  resourceType: 'file' | 'note' | 'folder' | 'assistant',
  resourceId: string | null = null,
  metadata: Record<string, unknown> | null = null,
) {
  await sql`
    insert into activity (user_id, action, resource_type, resource_id, metadata)
    values (${userId}, ${action}, ${resourceType}, ${resourceId}, ${metadata})`.catch((error) =>
    console.error('[activity] failed to log', action, (error as Error).message),
  );
}
