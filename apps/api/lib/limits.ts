import { getSettings, needsDatabaseUpdate } from './controls';
import { ApiError } from './errors';
import { formatBytes } from './format';
import { admin } from './supabase-admin';

/** Refuses an upload that doesn't fit in what's left of the user's storage. */
export async function assertRoomFor(authUserId: string, size: number) {
  const { data: profile, error } = await admin
    .from('profiles')
    .select('id, storage_quota')
    .eq('user_id', authUserId)
    .maybeSingle();
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (!profile) throw new ApiError(404, 'PROFILE_NOT_FOUND', 'No profile for this account');

  const { data: used, error: usedErr } = await admin.rpc('storage_used', { p_profile: profile.id });
  if (needsDatabaseUpdate(usedErr)) return;
  if (usedErr) throw new ApiError(500, 'DB_ERROR', usedErr.message);

  const left = Math.max(0, profile.storage_quota - used);
  if (size > left) {
    throw new ApiError(
      413,
      'STORAGE_FULL',
      `Not enough space. This file is ${formatBytes(size)} and you have ${formatBytes(left)} left. Delete files you don’t need and try again.`,
    );
  }
}

/** Refuses a question when the assistant is off or the user has asked enough for one day. */
export async function assertMayAsk(profileId: string) {
  const { assistantOn, aiDailyLimit } = await getSettings();
  if (!assistantOn) throw new ApiError(403, 'FEATURE_OFF', 'The assistant is turned off right now.');
  if (aiDailyLimit === null) return;

  const { data: asked, error } = await admin.rpc('questions_last_day', { p_profile: profileId });
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);
  if (asked >= aiDailyLimit) {
    throw new ApiError(
      429,
      'DAILY_LIMIT',
      `You’ve reached the limit of ${aiDailyLimit} ${aiDailyLimit === 1 ? 'question' : 'questions'} in 24 hours. Try again later.`,
    );
  }
}
