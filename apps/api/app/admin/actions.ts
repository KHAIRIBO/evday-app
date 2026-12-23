'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';

import { explain, getUser, writeLog, type AdminUser } from '@/lib/admin/data';
import { adminEmails, endAdminSession, requireAdmin, startAdminSession } from '@/lib/admin/session';
import { consumeVerificationCode, requestVerificationCode } from '@/lib/auth-flow';
import { readSettings, storeSettings, type AppSettings } from '@/lib/controls';
import { sql } from '@/lib/db';
import { formatBytes } from '@/lib/format';

export interface FormState {
  ok?: string;
  error?: string;
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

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
    const mailTrouble = (error as { code?: string }).code === 'EMAIL_NOT_SENT';
    return {
      step: 'email',
      email,
      error: mailTrouble ? 'The email couldn’t be sent. Check the KP_SMTP settings; Gmail needs an app password there.' : explain(error),
    };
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

/** Turns a typed number of MB into bytes. */
function toBytes(value: string, ctx: z.RefinementCtx): number {
  const mb = /^\d+([.,]\d+)?$/.test(value) ? Number(value.replace(',', '.')) : NaN;
  if (mb <= 10_000_000) return Math.round(mb * 1024 ** 2);
  ctx.addIssue({
    code: 'custom',
    message: Number.isNaN(mb) ? 'Enter the storage as a number of MB, for example 100.' : 'That’s more than 10,000,000 MB. Check the number.',
  });
  return z.NEVER;
}

const Settings = z.object({
  maintenanceMessage: optional(300),
  announcement: optional(200),
  announcementUrl: optional(500).refine((url) => !url || /^https?:\/\/\S+$/i.test(url), 'The link has to start with http:// or https://.'),
  updateNotes: optional(300),
  defaultStorageQuota: z.string().transform(toBytes),
  totalStorage: z.string().transform((value, ctx) => (value === '' ? null : toBytes(value, ctx))),
  aiDailyLimit: z
    .string()
    .refine((value) => /^\d{0,6}$/.test(value), 'Enter the questions per day as a whole number, or leave it empty.')
    .transform((value) => (value === '' ? null : Number(value))),
  supportEmail: optional(200).refine((email) => !email || z.string().email().safeParse(email).success, 'The contact email isn’t a valid address.'),
});

const SWITCHES = ['signupsOpen', 'assistantOn', 'scanOn', 'maintenanceOn', 'updateOn', 'updateRequired'] as const;

export async function saveSettings(_: FormState, form: FormData): Promise<FormState> {
  const me = await requireAdmin();
  const parsed = Settings.safeParse(Object.fromEntries(Object.keys(Settings.shape).map((name) => [name, text(form, name)])));
  if (!parsed.success) return { error: parsed.error.issues[0].message };

  const switches = Object.fromEntries(SWITCHES.map((name) => [name, form.get(name) === 'on'])) as Pick<AppSettings, (typeof SWITCHES)[number]>;
  const next: AppSettings = { ...parsed.data, ...switches };

  try {
    const before = await readSettings();
    const changed = Object.fromEntries(Object.entries(next).filter(([name, value]) => before[name as keyof AppSettings] !== value));
    if (!Object.keys(changed).length) return { ok: 'Nothing was changed.' };

    await storeSettings(changed);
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

export async function signOutUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    // signed_out_at refuses the tokens already on their phones; ending the sessions stops new ones.
    await sql`
      with ended as (update sessions set revoked_at = now() where user_id = ${user.id} and revoked_at is null)
      update users set signed_out_at = now() where id = ${user.id}`;
    await writeLog(me, 'user_signed_out', user.email);
    return { ok: 'Signed out on every phone.' };
  });
}

export async function blockUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    await sql`
      with ended as (update sessions set revoked_at = now() where user_id = ${user.id} and revoked_at is null)
      update users set signed_out_at = now(), blocked_at = now() where id = ${user.id}`;
    await writeLog(me, 'user_blocked', user.email);
    return { ok: 'Blocked.' };
  });
}

export async function unblockUser(_: FormState, form: FormData): Promise<FormState> {
  return changeUser(form, async (user, me) => {
    await sql`update users set blocked_at = null where id = ${user.id}`;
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
    await sql`update users set storage_quota = ${bytes} where id = ${user.id}`;
    await writeLog(me, 'storage_limit', user.email, { from: user.storageQuota, to: bytes });
    return { ok: `The limit is now ${formatBytes(bytes)}.` };
  });
}

export async function deleteUser(_: FormState, form: FormData): Promise<FormState> {
  const result = await changeUser(form, async (user, me) => {
    if (text(form, 'confirm').toLowerCase() !== user.email) return { error: `Type ${user.email} to confirm.` };

    // Their files, notes, chats and sessions go with the account (see the foreign keys in database/).
    await sql`
      with unused as (delete from codes where email = ${user.email})
      delete from users where id = ${user.id}`;
    await writeLog(me, 'user_deleted', user.email, { files: user.files, bytes: user.storageUsed });
    return { ok: 'Deleted.' };
  });
  if (result.ok) redirect('/admin/users?deleted=1');
  return result;
}
