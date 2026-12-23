import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

/** supabase-js reports getting no answer at all as an ordinary error ending in this text. */
export function isDatabaseUnreachable(error: unknown) {
  // A plain TypeError comes from one of our own fetch calls, not from the database.
  return !(error instanceof TypeError) && /fetch failed$/.test((error as { message?: string } | null)?.message ?? '');
}

export function errorResponse(error: unknown) {
  if (isDatabaseUnreachable(error)) {
    console.error(
      '[db] No answer from Supabase. Free projects are paused after a week without use: open https://supabase.com/dashboard, ' +
        'choose the project and press "Resume project". If it is running, check SUPABASE_URL in apps/api/.env.',
    );
    return NextResponse.json(
      {
        error: {
          code: 'DB_UNREACHABLE',
          message: 'The server can’t reach its database. Check in Supabase that the project isn’t paused.',
        },
      },
      { status: 503 },
    );
  }
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  console.error(error);
  return NextResponse.json({ error: { code: 'INTERNAL' } }, { status: 500 });
}

export function validationError(error: ZodError) {
  return NextResponse.json({ error: { code: 'VALIDATION', issues: error.issues } }, { status: 422 });
}
