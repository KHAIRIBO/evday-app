import { secureStorage } from '@/lib/secure-storage';

const SERVER_URL_KEY = 'khairibo.serverUrl';

// EXPO_PUBLIC_* is baked in at build time. An installed APK can't be rebuilt
// every time the computer running the API gets a new Wi-Fi address, so the
// address can also be changed in the app (see app/server).
const DEFAULT_URL = normalizeServerUrl(process.env.EXPO_PUBLIC_API_URL ?? '') ?? '';

let current = DEFAULT_URL;

/** Adds a missing http://, strips trailing slashes. Null when it isn't a usable address. */
export function normalizeServerUrl(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  return /^https?:\/\/[a-z0-9.-]+(:\d{1,5})?(\/\S*)?$/i.test(withScheme) ? withScheme : null;
}

export function getServerUrl(): string {
  return current;
}

export async function loadServerUrl(): Promise<void> {
  current = (await secureStorage.getItem(SERVER_URL_KEY)) || DEFAULT_URL;
}

export async function saveServerUrl(url: string): Promise<void> {
  await secureStorage.setItem(SERVER_URL_KEY, url);
  current = url;
}

/** True only when the address answers like this app's own API. */
export async function checkServer(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${url}/api/health`, { signal: controller.signal });
    const body = await res.json();
    return res.ok && body?.data?.ok === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
