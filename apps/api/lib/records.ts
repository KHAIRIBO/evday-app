import type { z } from 'zod';

/** A row the way the app gets it: dates as text, and without anything the contract doesn't name. */
export function toRecord<S extends z.ZodTypeAny>(contract: S, row: object): z.infer<S> {
  return contract.parse(Object.fromEntries(Object.entries(row).map(([name, value]) => [name, value instanceof Date ? value.toISOString() : value])));
}

/** The types the app calls "Docs", as a pattern for SQL. */
export const DOCUMENT_TYPES = '^(application/pdf|application/vnd\\..*|application/msword|text/plain)$';

/** How many items a list request asks for: 1 to 100. */
export function pageSize(limit: string | null, usual: number) {
  const n = Math.trunc(Number(limit));
  return n >= 1 ? Math.min(n, 100) : usual;
}

/** Names the last item of a page. The id keeps items from the same moment apart. */
export const cursorOf = (time: Date, id: string) => `${time.toISOString()}_${id}`;

/** Where the next page starts, or nulls for the first page. */
export function readCursor(cursor: string | null): { time: string | null; id: string | null } {
  const [, time = null, id = null] = /^(\d{4}-\d\d-\d\dT[\d:.]+Z)_([0-9a-f-]{36})$/.exec(cursor ?? '') ?? [];
  return { time, id };
}
