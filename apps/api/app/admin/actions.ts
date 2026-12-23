'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { explain, getUser, writeLog, type AdminUser } from '@/lib/admin/data';
import { adminEmails, endAdminSession, requireAdmin, startAdminSession } from '@/lib/admin/session';
import { consumeVerificationCode, requestVerificationCode } from '@/lib/auth-flow';
import { forgetControls } from '@/lib/controls';
import { formatBytes } from '@/lib/format';
import { admin } from '@/lib/supabase-admin';

export interface FormState {
  ok?: string;
  error?: string;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

async function must(query: PromiseLike<{ error: unknown }>) {
  const { error } = await query;
  if (error) throw error;
}

// ============================================================
// Signing in
// ============================================================

export interface LoginState {
  step: 'email' | 'code';
  email: string;
  error?: string;
}

export async function sendCode(_: LoginState, form: FormData): Promise<LoginState> {
  const email = text(form, 'email').toLowerCase();
  if (!z.string().email().safeParse(email).success) return { step: 'email', email, error: 'Enter a valid email address.' };
  try {
    // Any other address gets the same next step and no email, so the page doesn't tell who the admin is.
    if (adminEmails().includes(email)) await requestVerificationCode(email, 'admin');
    return { step: 'code', email };
  } catch (error) {
    console.error('[admin] sign-in code not sent:', (error as Error).message);
    return { step: 'email', email, error: explain(error) };
  }
}

export async function signIn(_: LoginState, form: FormData): Promise<LoginState> {
  const email = text(form, 'email').toLowerCase();
  const code = text(form, 'code').replace(/\s/g, '');
  const refused = { step: 'code' as const, email, error: 'That code isn’t right. Use the one in the newest email.' };
  if (!/^\d{6}$/.test(code)) return { step: 'code', email, error: 'Enter the 6 digits from the email.' };
  if (!adminEmails().includes(email)) return refused;
  try {
    await consumeVerificationCode(email, code, ['admin']);
  } catch (error) {
    return (error as { code?: string }).code === 'CODE_INVALID' ? refused : { step: 'code', email, error: explain(error) };
  }
  await startAdminSession(email);
  await writeLog(email, 'sign_in');
  redirect('/admin');
}

export async function signOut() {
  await endAdminSession();
  redirect('/admin/login');
}

// ============================================================
// App control
// ============================================================

const optional = (max: number) =>
  z
    .string()
    .max(max, `Keep it under ${max} characters.`)
    .transform((value) => value || null);

const Settings = z.object({
  maintenance_message: optional(300),
  announcement: optional(200),
  announcement_url: optional(500).refine((url) => !url || /^https?:\/\/\S+$/i.test(url), 'The link has to start with http:// or https://.'),
  default_storage_quota: z.coerce
    .number({ message: 'Enter the storage as a number of GB.' })
    .min(0, 'Storage can’t be less than 0.')
    .max(10_000, 'That’s more than 10,000 GB. Check the number.')
    .transform((gb) => Math.round(gb * 1024 ** 3)),
  ai_daily_limit: z
    .string()
    .refine((value) => /^\d{0,6}$/.test(value), 'Enter the questions per day as a whole number, or leave it empty.')
    .transform((value) => (value === '' ? null : Number(value))),
  support_email: optional(200).refine((email) => !email || z.string().email().safeParse(email).success, 'The contact email isn’t a valid address.'),
});

const SWITCHES = ['signups_open', 'assistant_on', 'scan_on', 'maintenance_on'] as const;

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = Settings.safeParse(Object.fromEntries(Object.keys(Settings.shape).map((name) => [name, text(form, name)])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const next: Record<string, unknown> = { ...parsed.data };
  for (const name of SWITCHES) next[name] = form.get(name) === 'on';

  try {
    const { data: before, error } = await admin.from('app_settings').select('*').eq('id', true).single();
    if (error) throw error;
    const changed = Object.fromEntries(Object.entries(next).filter(([name, value]) => before[name] !== value));
    if (!Object.keys(changed).length) return { ok: 'Nothing was changed.' };

    await must(admin.from('app_settings').update({ ...changed, updated_at: new Date().toISOString() }).eq('id', true));
    forgetControls();
    await writeLog(me, 'settings', null, changed);
  } catch (error) {
    return { error: explain(error) };
  }
  revalidatePath('/admin', 'layout');
  return { ok: 'Saved. Phones pick it up within a minute.' };
}

// ============================================================
// One user
// ============================================================

/** Runs a change on the user named in the form, and turns a failure into a message instead of a crash. */
async function changeUser(form: FormData, change: (user: AdminUser, me: string) => Promise<FormState>): Promise<FormState> {
  const me = await requireAdmin();
  const id = text(form, 'id');
  try {
    const user = z.string().uuid().safeParse(id).success ? await getUser(id) : null;
    if (!user) return { error: 'This account no longer exists.' };
    const result = await change(user, me);
    revalidatePath('/admin', 'layout');
    return result;
  } catch (error) {
    console.error('[admin]', error);
    return { error: explain(error) };
  }
}

/** Refuses the access tokens already on the user's phones and stops new ones from being issued. */
async function endSessions(user: AdminUser, profile: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  await must(admin.from('profiles').update({ ...profile, signed_out_at: now }).eq('id', user.id));
  await must(admin.from('auth_sessions').update({ revoked_at: now }).eq('user_id', user.user_id).is('revoked_at', null));
  forgetControls();
}

export async function signOutUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    await endSessions(user);
    await writeLog(me, 'user_signed_out', user.email);
    return { ok: 'Signed out on every phone.' };
  });
}

export async function blockUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    await endSessions(user, { blocked_at: new Date().toISOString() });
    await writeLog(me, 'user_blocked', user.email);
    return { ok: 'Blocked.' };
  });
}

export async function unblockUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    await must(admin.from('profiles').update({ blocked_at: null }).eq('id', user.id));
    await writeLog(me, 'user_unblocked', user.email);
    return { ok: 'Unblocked. They can sign in again.' };
  });
}

export async function setStorageLimit(_: FormState, form: FormData): Promise<FormState> {
  const amount = Number(text(form, 'amount').replace(',', '.'));
  const unit = text(form, 'unit') === 'MB' ? 1024 ** 2 : 1024 ** 3;
  if (!text(form, 'amount') || !Number.isFinite(amount) || amount < 0) return { error: 'Enter a number, for example 5.' };
  const bytes = Math.round(amount * unit);
  if (bytes > 10_000 * 1024 ** 3) return { error: 'That’s more than 10,000 GB. Check the number.' };

  return changeUser(form, async (user, me) => {
    await must(admin.from('profiles').update({ storage_quota: bytes }).eq('id', user.id));
    await writeLog(me, 'storage_limit', user.email, { from: user.storage_quota, to: bytes });
    return { ok: `The limit is now ${formatBytes(bytes)}.` };
  });
}

/** Everything the user uploaded, including files the app lists as deleted and uploads that never finished. */
async function deleteStoredFiles(authUserId: string) {
  const bucket = admin.storage.from('files');
  const folder = `user/${authUserId}/files`;
  for (;;) {
    const { data: found, error } = await bucket.list(folder, { limit: 500 });
    if (error) throw error;
    if (!found.length) return;
    const { data: removed, error: removeErr } = await bucket.remove(found.map((file) => `${folder}/${file.name}`));
    if (removeErr) throw removeErr;
    if (!removed.length) throw new Error('The stored files couldn’t be deleted, so the account was kept. Try again.');
  }
}

export async function deleteUser(_: FormState, form: FormData): Promise<FormState> {
  const result = await changeUser(form, async (user, me) => {
    const name = user.email ?? user.id;
    if (text(form, 'confirm').toLowerCase() !== name.toLowerCase()) return { error: `Type ${name} to confirm.` };

    // Blocked first, so nothing new arrives while the files are being deleted.
    await endSessions(user, { blocked_at: user.blocked_at ?? new Date().toISOString() });
    await deleteStoredFiles(user.user_id);
    if (user.email) await must(admin.from('email_verifications').delete().eq('email', user.email));
    // Deleting the sign-in account takes the profile, notes, chats and everything else with it.
    await must(admin.auth.admin.deleteUser(user.user_id));
    await writeLog(me, 'user_deleted', name, { files: user.files, bytes: user.storage_used });
    return { ok: 'Deleted.' };
  });
  if (result.ok) redirect('/admin/users?deleted=1');
  return result;
}
