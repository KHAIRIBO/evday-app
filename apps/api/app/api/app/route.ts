import { AppState } from '@workspace/shared/schema';
import { NextResponse } from 'next/server';

import { DEFAULT_MAINTENANCE_MESSAGE, getSettings, newestApk } from '@/lib/controls';
import { errorResponse } from '@/lib/errors';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const s = await getSettings();
    const body = AppState.parse({
      maintenance: s.maintenanceOn ? (s.maintenanceMessage ?? DEFAULT_MAINTENANCE_MESSAGE) : null,
      announcement: s.announcement ? { text: s.announcement, url: s.announcementUrl } : null,
      signupsOpen: s.signupsOpen,
      assistantOn: s.assistantOn,
      scanOn: s.scanOn,
      update: newestApk && s.updateOn ? { ...newestApk, required: s.updateRequired, notes: s.updateNotes } : null,
    });
    return NextResponse.json({ data: body }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return errorResponse(error);
  }
}
