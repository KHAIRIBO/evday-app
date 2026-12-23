import { sql } from './db';
import { ApiError } from './errors';

// What the owner decides in the dashboard (/admin), as every request sees it.
// Read at most once every CACHE_MS, so a change applies within seconds without
// each of the phone's calls costing an extra query.
const CACHE_MS = 15_000;

export interface AppSettings {
  signupsOpen: boolean;
  assistantOn: boolean;
  scanOn: boolean;
  maintenanceOn: boolean;
  maintenanceMessage: string | null;
  announcement: string | null;
  announcementUrl: string | null;
  /** Bytes. */
  defaultStorageQuota: number;
  /** Bytes for everyone's files together; null means no limit. */
  totalStorage: number | null;
  /** Questions per user in 24 hours; null means no limit. */
  aiDailyLimit: number | null;
  supportEmail: string | null;
  /** Phones with an older version offer the APK from the website. */
  updateOn: boolean;
  /** They can't be used until it is installed. */
  updateRequired: boolean;
  updateNotes: string | null;
}

/** The APK in public/, as next.config.ts found it. */
export const newestApk = process.env.APK_BUILD ? { version: process.env.APK_VERSION!, build: Number(process.env.APK_BUILD) } : null;

const MB = 1024 ** 2;

const DEFAULTS: AppSettings = {
  signupsOpen: true,
  assistantOn: true,
  scanOn: true,
  maintenanceOn: false,
  maintenanceMessage: null,
  announcement: null,
  announcementUrl: null,
  defaultStorageQuota: 100 * MB,
  // Aiven's free plan has a 1 GB disk, and when it's full nobody can even sign in. This keeps room for everything that isn't a file.
  totalStorage: 500 * MB,
  aiDailyLimit: null,
  supportEmail: null,
  updateOn: true,
  updateRequired: false,
  updateNotes: null,
};

export const DEFAULT_MAINTENANCE_MESSAGE = 'We’re working on khairibo and will be back soon. Your files and notes are safe.';

/** As stored right now, for the dashboard. */
export async function readSettings(): Promise<AppSettings> {
  const [saved] = await sql<{ value: Partial<AppSettings> }>`select value from app_settings`;
  return { ...DEFAULTS, ...saved?.value };
}

// On globalThis because Next.js may load this file once for the API routes and
// once for the dashboard, and a change made in one has to reach the other.
const shared = globalThis as typeof globalThis & { __settings?: { at: number; value: Promise<AppSettings> } };

export function getSettings(): Promise<AppSettings> {
  if (!shared.__settings || Date.now() - shared.__settings.at > CACHE_MS) {
    const entry = { at: Date.now(), value: readSettings() };
    shared.__settings = entry;
    entry.value.catch(() => {
      if (shared.__settings === entry) shared.__settings = undefined; // ask again next time
    });
  }
  return shared.__settings.value;
}

export async function storeSettings(changed: Partial<AppSettings>) {
  await sql`update app_settings set value = value || ${JSON.stringify(changed)}::jsonb`;
  shared.__settings = undefined;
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
