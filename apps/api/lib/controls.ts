import { ApiError } from './errors';
import { admin } from './supabase-admin';

// What the owner decides in the dashboard (/admin), as every request sees it.
// Read at most once every CACHE_MS, so a change applies within seconds without
// each of the phone's calls costing extra queries.
const CACHE_MS = 15_000;

// Access tokens live 15 minutes, so a sign-out older than that no longer matters.
const SIGN_OUT_WINDOW_MS = 16 * 60_000;

export interface AppSettings {
  signupsOpen: boolean;
  assistantOn: boolean;
  scanOn: boolean;
  maintenanceOn: boolean;
  maintenanceMessage: string | null;
  announcement: string | null;
  announcementUrl: string | null;
  defaultStorageQuota: number;
  /** Questions per user in 24 hours; null means no limit. */
  aiDailyLimit: number | null;
  supportEmail: string | null;
}

const DEFAULTS: AppSettings = {
  signupsOpen: true,
  assistantOn: true,
  scanOn: true,
  maintenanceOn: false,
  maintenanceMessage: null,
  announcement: null,
  announcementUrl: null,
  defaultStorageQuota: 16106127360,
  aiDailyLimit: null,
  supportEmail: null,
};

export const DEFAULT_MAINTENANCE_MESSAGE = 'We’re working on khairibo and will be back soon. Your files and notes are safe.';

interface Controls {
  settings: AppSettings;
  /** Users signed out from the dashboard, and when: their older access tokens are refused. */
  signedOut: Map<string, number>;
}

/** The dashboard's part of the database is missing: supabase/migrations/…_admin.sql hasn't been run yet. */
export function needsDatabaseUpdate(error: unknown) {
  const code = (error as { code?: string } | null)?.code ?? '';
  return ['PGRST202', 'PGRST204', 'PGRST205', '42P01', '42703', '42883'].includes(code);
}

async function load(): Promise<Controls> {
  const [settings, signedOut] = await Promise.all([
    admin.from('app_settings').select('*').maybeSingle(),
    admin
      .from('profiles')
      .select('user_id, signed_out_at')
      .gt('signed_out_at', new Date(Date.now() - SIGN_OUT_WINDOW_MS).toISOString()),
  ]);

  // Without the dashboard's tables the app works as it did before there was one.
  const error = settings.error ?? signedOut.error;
  if (needsDatabaseUpdate(error)) return { settings: DEFAULTS, signedOut: new Map() };
  if (error) throw new ApiError(500, 'DB_ERROR', error.message);

  const row = settings.data;
  return {
    settings: row
      ? {
          signupsOpen: row.signups_open,
          assistantOn: row.assistant_on,
          scanOn: row.scan_on,
          maintenanceOn: row.maintenance_on,
          maintenanceMessage: row.maintenance_message,
          announcement: row.announcement,
          announcementUrl: row.announcement_url,
          defaultStorageQuota: row.default_storage_quota,
          aiDailyLimit: row.ai_daily_limit,
          supportEmail: row.support_email,
        }
      : DEFAULTS,
    signedOut: new Map((signedOut.data ?? []).map((u) => [u.user_id, Date.parse(u.signed_out_at)])),
  };
}

// On globalThis because Next.js may load this file once for the API routes and
// once for the dashboard, and a change made in one has to reach the other.
const shared = globalThis as typeof globalThis & { __controls?: { at: number; value: Promise<Controls> } };

export function getControls(): Promise<Controls> {
  if (!shared.__controls || Date.now() - shared.__controls.at > CACHE_MS) {
    const entry = { at: Date.now(), value: load() };
    shared.__controls = entry;
    entry.value.catch(() => {
      if (shared.__controls === entry) shared.__controls = undefined; // ask again next time
    });
  }
  return shared.__controls.value;
}

export function forgetControls() {
  shared.__controls = undefined;
}

export async function getSettings(): Promise<AppSettings> {
  return (await getControls()).settings;
}

export async function assertAppOpen() {
  const { maintenanceOn, maintenanceMessage } = await getSettings();
  if (maintenanceOn) throw new ApiError(503, 'MAINTENANCE', maintenanceMessage ?? DEFAULT_MAINTENANCE_MESSAGE);
}

export function blockedError(supportEmail: string | null) {
  return new ApiError(
    403,
    'ACCOUNT_BLOCKED',
    `This account has been blocked.${supportEmail ? ` If you think that’s a mistake, write to ${supportEmail}.` : ''}`,
  );
}
