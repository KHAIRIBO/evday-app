import { getSettings } from './controls';
import { sql, type User } from './db';
import { ApiError } from './errors';
import { formatBytes } from './format';
import { storageUsed } from './storage';

/** Refuses an upload that doesn't fit. Call it once the upload is noted, so its own size is already counted. */
export async function assertRoomFor(user: User, size: number) {
  const { totalStorage } = await getSettings();
  const { mine, everyone } = await storageUsed(user.id);
  if (mine > user.storageQuota) {
    const left = Math.max(0, user.storageQuota - (mine - size));
    throw new ApiError(
      413,
      'STORAGE_FULL',
      `Not enough space. This file is ${formatBytes(size)} and you have ${formatBytes(left)} left. Delete files you don’t need and try again.`,
    );
  }
  if (totalStorage !== null && everyone > totalStorage) {
    throw new ApiError(413, 'STORAGE_FULL', 'The app’s storage is full, so this file can’t be added right now.');
  }
}

/** Refuses a question when the assistant is off or the user has asked enough for one day. */
export async function assertMayAsk(userId: string) {
  const { assistantOn, aiDailyLimit } = await getSettings();
  if (!assistantOn) throw new ApiError(403, 'FEATURE_OFF', 'The assistant is turned off right now.');
  if (aiDailyLimit === null) return;

  const [{ asked }] = await sql<{ asked: number }>`
    select count(*) as asked from messages where user_id = ${userId} and role = 'user' and created_at > now() - interval '24 hours'`;
  if (asked >= aiDailyLimit) {
    throw new ApiError(
      429,
      'DAILY_LIMIT',
      `You’ve reached the limit of ${aiDailyLimit} ${aiDailyLimit === 1 ? 'question' : 'questions'} in 24 hours. Try again later.`,
    );
  }
}
