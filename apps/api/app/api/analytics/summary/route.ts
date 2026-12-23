import { AnalyticsSummary } from '@workspace/shared/schema';
import { NextRequest, NextResponse } from 'next/server';

import { requireUser } from '@/lib/auth';
import { sql } from '@/lib/db';
import { errorResponse } from '@/lib/errors';
import { DOCUMENT_TYPES } from '@/lib/records';

/** How far back each period goes, and the bars its chart has. */
const PERIODS = {
  week: { days: 7, bars: 7, unit: 'day', label: 'YYYY-MM-DD' },
  month: { days: 30, bars: 30, unit: 'day', label: 'YYYY-MM-DD' },
  year: { days: 365, bars: 12, unit: 'month', label: 'YYYY-MM' },
};

export async function GET(req: NextRequest) {
  try {
    const user = await requireUser(req);
    const period = req.nextUrl.searchParams.get('period') as keyof typeof PERIODS;
    const { days, bars, unit, label } = Object.hasOwn(PERIODS, period) ? PERIODS[period] : PERIODS.week;

    // "This week" in the names means: in the chosen period. A delta is the difference with the period before it.
    const [summary] = await sql`
      with
        kinds as (
          select
            case
              when mime_type like 'image/%' then 'image'
              when mime_type like 'video/%' then 'video'
              when mime_type ~ ${DOCUMENT_TYPES} then 'document'
              else 'other'
            end as kind,
            sum(size) as bytes
          from files where user_id = ${user.id} and ready
          group by 1
        ),
        bars as (
          select b.start, count(a.id) as n
          from generate_series(
            date_trunc(${unit}, now()) - ${`${bars - 1} ${unit}`}::interval,
            date_trunc(${unit}, now()),
            ${`1 ${unit}`}::interval
          ) as b (start)
          left join activity a on a.user_id = ${user.id} and a.created_at >= b.start and a.created_at < b.start + ${`1 ${unit}`}::interval
          group by 1
        ),
        added as (
          select
            count(*) filter (where created_at >= now() - ${days} * interval '1 day') as now,
            count(*) filter (where created_at < now() - ${days} * interval '1 day') as before
          from files where user_id = ${user.id} and ready and created_at >= now() - ${2 * days} * interval '1 day'
        ),
        asked as (
          select
            count(*) filter (where created_at >= now() - ${days} * interval '1 day') as now,
            count(*) filter (where created_at < now() - ${days} * interval '1 day') as before
          from messages where user_id = ${user.id} and role = 'user' and created_at >= now() - ${2 * days} * interval '1 day'
        )
      select
        (select coalesce(sum(bytes), 0)::bigint from kinds) as storage_used,
        (select coalesce(json_agg(json_build_object('kind', kind, 'bytes', bytes) order by bytes desc), '[]') from kinds) as breakdown,
        added.now as files_this_week,
        added.now - added.before as files_delta,
        asked.now as ai_queries,
        asked.now - asked.before as ai_delta,
        (select json_agg(json_build_object('date', to_char(start, ${label}), 'count', n) order by start) from bars) as activity
      from added, asked`;

    return NextResponse.json({ data: AnalyticsSummary.parse({ ...summary, storageQuota: user.storageQuota }) });
  } catch (error) {
    return errorResponse(error);
  }
}
