import { showDialog } from '@/components/ui/dialog';
import { getServerUrl } from '@/lib/server';
import { useControls } from '@/stores/controls';
import { useSession } from '@/stores/session';

// Short enough that a wrong server address doesn't look like a frozen app.
const REQUEST_TIMEOUT_MS = 20_000;
const REFRESH_TIMEOUT_MS = 12_000;

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message?: string,
  ) {
    super(message ?? code);
  }
}

/** The request never got an answer — server off, wrong address, or no network. */
export function networkError() {
  return new ApiError(0, 'NETWORK', 'Can’t reach the server. Check that it’s running and that this phone is on the same network.');
}

/** The server answered, but with a failure. Its own explanation is shown when it gives one. */
export function serverError(status: number, body: any, fallback = 'Something went wrong on the server. Try again.') {
  const error = new ApiError(status, body?.error?.code ?? 'UNKNOWN', body?.error?.message ?? fallback);
  // The owner can close the app while it's in use; MaintenanceHost then covers every screen.
  if (error.code === 'MAINTENANCE') useControls.setState({ maintenance: error.message });
  return error;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch {
    throw networkError();
  } finally {
    clearTimeout(timer);
  }
}

// Every refresh in the app goes through here. The server rotates the refresh
// token and treats a second use of the old one as theft (it revokes every
// session), so two refreshes must never run at the same time.
let refreshPromise: Promise<boolean> | null = null;

/** True when the session was renewed, false when it has ended. Throws when the server couldn't say. */
export function refreshSession(): Promise<boolean> {
  refreshPromise ??= doRefresh().finally(() => {
    refreshPromise = null;
  });
  return refreshPromise;
}

async function doRefresh(): Promise<boolean> {
  const refreshToken = await useSession.getState().getRefreshToken();
  if (!refreshToken) return false;
  const res = await fetchWithTimeout(
    `${getServerUrl()}/api/auth/refresh`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refreshToken }) },
    REFRESH_TIMEOUT_MS,
  );
  const body = await res.json().catch(() => null);
  const blocked = body?.error?.code === 'ACCOUNT_BLOCKED';
  if (res.status === 401 || res.status === 422 || blocked) {
    // Only an explicit rejection ends the session. Being offline must not.
    await useSession.getState().clearSession();
    if (blocked) showDialog('You’re signed out', body.error.message);
    return false;
  }
  if (!res.ok || !body?.data) throw serverError(res.status, body);
  await useSession.getState().setSession(body.data);
  return true;
}

async function rawRequest(path: string, init: RequestInit = {}, timeoutMs = REQUEST_TIMEOUT_MS, retry = true): Promise<any> {
  const token = useSession.getState().accessToken;

  const res = await fetchWithTimeout(
    `${getServerUrl()}${path}`,
    {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init.headers,
      },
    },
    timeoutMs,
  );

  if (res.status === 401 && retry && (await refreshSession())) {
    return rawRequest(path, init, timeoutMs, false);
  }

  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw serverError(res.status, body);
  return body;
}

/** Unwraps `{ data }` — every non-paginated endpoint. */
export async function request<T>(path: string, init?: RequestInit, timeoutMs?: number): Promise<T> {
  const body = await rawRequest(path, init, timeoutMs);
  return body.data as T;
}

/** Keeps `nextCursor` alongside `data` — the paginated list endpoints. */
export async function requestPage<T>(path: string, init?: RequestInit): Promise<{ data: T[]; nextCursor: string | null }> {
  const body = await rawRequest(path, init);
  return { data: body.data, nextCursor: body.nextCursor ?? null };
}
