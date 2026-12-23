import { NextResponse } from 'next/server';
import type { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message?: string) {
    super(message ?? code);
  }
}

// For the person using the app. The owner finds what to do about it in the dashboard, also without being signed in.
const OWNER = 'If this is your app, open its dashboard to see what to do.';
const TROUBLE = {
  unreachable: ['DB_UNREACHABLE', `The server can’t reach its database. ${OWNER}`],
  refused: ['DB_REFUSED', `The database doesn’t let the server in. ${OWNER}`],
  outdated: ['DB_OUTDATED', `The database isn’t set up yet. ${OWNER}`],
  full: ['DB_FULL', 'The app’s storage is full, so nothing new can be saved right now.'],
  busy: ['DB_BUSY', 'Too many people are using the app right now. Try again in a moment.'],
} as const;

/** The database can't do its work, for a reason the owner can fix. */
export class DatabaseTrouble extends ApiError {
  constructor(public kind: keyof typeof TROUBLE, public reason: string) {
    super(503, TROUBLE[kind][0], TROUBLE[kind][1]);
  }
}

export function errorResponse(error: unknown) {
  if (error instanceof DatabaseTrouble) console.error(`[db] ${error.kind}: ${error.reason}`);
  if (error instanceof ApiError) {
    return NextResponse.json({ error: { code: error.code, message: error.message } }, { status: error.status });
  }
  // An id in the address that isn't one, so there is nothing with that id.
  if ((error as { code?: unknown } | null)?.code === '22P02') return NextResponse.json({ error: { code: 'NOT_FOUND' } }, { status: 404 });
  console.error(error);
  return NextResponse.json({ error: { code: 'INTERNAL' } }, { status: 500 });
}

export function validationError(error: ZodError) {
  return NextResponse.json({ error: { code: 'VALIDATION', issues: error.issues } }, { status: 422 });
}
