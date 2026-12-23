-- Admin dashboard (apps/api/app/admin): what the owner can change about the app
-- and its users, a history of those changes, and the numbers the pages show.
-- Safe to run more than once, so it can also be pasted into the Supabase SQL
-- editor of a project that was set up before.

-- ============================================================
-- Users
-- ============================================================

alter table profiles add column if not exists blocked_at timestamptz;
-- Access tokens issued before this moment are refused ("Sign out everywhere").
alter table profiles add column if not exists signed_out_at timestamptz;
alter table profiles add column if not exists last_seen_at timestamptz;

create index if not exists idx_profiles_created_at on profiles(created_at desc);
create index if not exists idx_ai_messages_created_at on ai_messages(created_at desc);

-- The API also logs assistant replies; the first version of this rule refused them.
alter table activity_logs drop constraint if exists activity_logs_resource_type_check;
alter table activity_logs add constraint activity_logs_resource_type_check
  check (resource_type in ('file', 'note', 'folder', 'assistant'));

-- A code sent for the dashboard can't be used in the app, or the other way round.
alter table email_verifications drop constraint if exists email_verifications_purpose_check;
alter table email_verifications add constraint email_verifications_purpose_check
  check (purpose in ('register', 'login', 'admin'));

-- ============================================================
-- App settings: always exactly one row
-- ============================================================

create table if not exists app_settings (
  id boolean primary key default true check (id),
  signups_open boolean not null default true,
  assistant_on boolean not null default true,
  scan_on boolean not null default true,
  maintenance_on boolean not null default false,
  maintenance_message text,
  announcement text,
  announcement_url text,
  default_storage_quota bigint not null default 16106127360 check (default_storage_quota >= 0),
  ai_daily_limit integer check (ai_daily_limit >= 0), -- questions per user per day; null = no limit
  support_email text,
  updated_at timestamptz not null default now()
);

insert into app_settings (id) values (true) on conflict (id) do nothing;

-- ============================================================
-- History of what was changed in the dashboard
-- ============================================================

create table if not exists admin_log (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target text, -- the user's email, so the entry still makes sense after the account is deleted
  details jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_admin_log_created_at on admin_log(created_at desc);

-- No policies on purpose: only the server's secret key can read or write these.
alter table app_settings enable row level security;
alter table admin_log enable row level security;

-- ============================================================
-- Numbers for the dashboard
-- ============================================================

create or replace function storage_used(p_profile uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(size), 0)::bigint from public.files where user_id = p_profile and is_deleted = false;
$$;

create or replace function questions_last_day(p_profile uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)
  from public.ai_messages m join public.ai_conversations c on c.id = m.conversation_id
  where c.user_id = p_profile and m.role = 'user' and m.created_at > now() - interval '24 hours';
$$;

create or replace function admin_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'newUsers', (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    'activeUsers', (select count(*) from public.profiles where last_seen_at >= now() - interval '7 days'),
    'blockedUsers', (select count(*) from public.profiles where blocked_at is not null),
    'files', (select count(*) from public.files where is_deleted = false),
    'storageUsed', (select coalesce(sum(size), 0) from public.files where is_deleted = false),
    'notes', (select count(*) from public.notes),
    'questions', (select count(*) from public.ai_messages where role = 'user' and created_at >= now() - interval '7 days'),
    'days', (
      select jsonb_agg(
        jsonb_build_object('date', to_char(d.day, 'YYYY-MM-DD'), 'signups', coalesce(s.n, 0), 'questions', coalesce(q.n, 0))
        order by d.day
      )
      from generate_series(current_date - 29, current_date, interval '1 day') as d(day)
      left join (
        select date_trunc('day', created_at) as day, count(*) as n
        from public.profiles where created_at >= current_date - 29 group by 1
      ) s on s.day = d.day
      left join (
        select date_trunc('day', created_at) as day, count(*) as n
        from public.ai_messages where role = 'user' and created_at >= current_date - 29 group by 1
      ) q on q.day = d.day
    )
  );
$$;

-- One page of users, or a single user when p_id is given. Counts and sizes
-- only: the dashboard never reads what people keep in their notes and files.
create or replace function admin_users(
  p_search text default '',
  p_status text default 'all', -- all | active | blocked | full
  p_sort text default 'newest', -- newest | seen | storage
  p_limit integer default 25,
  p_offset integer default 0,
  p_id uuid default null
)
returns table (
  id uuid,
  user_id uuid,
  email text,
  display_name text,
  created_at timestamptz,
  last_seen_at timestamptz,
  blocked_at timestamptz,
  storage_quota bigint,
  storage_used bigint,
  files bigint,
  notes bigint,
  questions bigint,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with rows as (
    select
      p.id, p.user_id, p.email, p.display_name, p.created_at, p.last_seen_at, p.blocked_at, p.storage_quota,
      coalesce(f.bytes, 0)::bigint as storage_used,
      coalesce(f.n, 0) as files,
      coalesce(n.n, 0) as notes,
      coalesce(q.n, 0) as questions
    from public.profiles p
    left join (
      select user_id, count(*) as n, sum(size) as bytes from public.files where is_deleted = false group by 1
    ) f on f.user_id = p.id
    left join (select user_id, count(*) as n from public.notes group by 1) n on n.user_id = p.id
    left join (
      select c.user_id, count(*) as n
      from public.ai_messages m join public.ai_conversations c on c.id = m.conversation_id
      where m.role = 'user' group by 1
    ) q on q.user_id = p.id
    where p_id is null or p.id = p_id
  )
  select r.*, count(*) over () as total
  from rows r
  where
    -- position() instead of ilike: % and _ in a search mean just themselves.
    (p_search = '' or position(lower(p_search) in lower(coalesce(r.email, '') || ' ' || coalesce(r.display_name, ''))) > 0)
    and case p_status
      when 'active' then r.last_seen_at >= now() - interval '7 days'
      when 'blocked' then r.blocked_at is not null
      when 'full' then r.storage_used >= r.storage_quota * 0.9
      else true
    end
  order by
    case when p_sort = 'storage' then r.storage_used end desc nulls last,
    case when p_sort = 'seen' then r.last_seen_at end desc nulls last,
    r.created_at desc,
    r.id
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;

create or replace function admin_database()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_rows bigint;
  v_tables jsonb := '[]'::jsonb;
begin
  for v_name in select tablename from pg_catalog.pg_tables where schemaname = 'public' order by tablename loop
    execute format('select count(*) from public.%I', v_name) into v_rows;
    v_tables := v_tables || jsonb_build_object(
      'name', v_name, 'rows', v_rows, 'bytes', pg_catalog.pg_total_relation_size(format('public.%I', v_name)::regclass)
    );
  end loop;
  return jsonb_build_object('bytes', pg_catalog.pg_database_size(pg_catalog.current_database()), 'tables', v_tables);
end;
$$;

-- ============================================================
-- Who may use all this: the server's secret key, nobody else
-- ============================================================

-- Newer Supabase projects no longer hand out table rights by themselves.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;

-- Postgres lets everyone call a new function unless told otherwise, and these
-- skip row level security.
revoke all on function storage_used(uuid) from public, anon, authenticated;
revoke all on function questions_last_day(uuid) from public, anon, authenticated;
revoke all on function admin_overview() from public, anon, authenticated;
revoke all on function admin_users(text, text, text, integer, integer, uuid) from public, anon, authenticated;
revoke all on function admin_database() from public, anon, authenticated;
revoke all on function user_analytics_summary(uuid, text) from public, anon, authenticated;

grant execute on function storage_used(uuid) to service_role;
grant execute on function questions_last_day(uuid) to service_role;
grant execute on function admin_overview() to service_role;
grant execute on function admin_users(text, text, text, integer, integer, uuid) to service_role;
grant execute on function admin_database() to service_role;
grant execute on function user_analytics_summary(uuid, text) to service_role;

notify pgrst, 'reload schema';
