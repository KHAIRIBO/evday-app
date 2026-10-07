-- Auth infrastructure for the API's custom passwordless email-code flow.
-- This migration complements 20260815120000_initial_schema.sql.

alter table profiles add column if not exists email text;
create unique index if not exists idx_profiles_email on profiles(email) where email is not null;

create table if not exists email_verifications (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('register', 'login')),
  code_hash text not null,
  attempts integer not null default 0,
  max_attempts integer not null default 5,
  consumed_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_email_verifications_lookup
  on email_verifications(email, purpose, consumed_at, expires_at);

create table if not exists auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  refresh_token_hash text not null unique,
  replaced_by uuid references auth_sessions(id),
  revoked_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_auth_sessions_user_id on auth_sessions(user_id);
create index if not exists idx_auth_sessions_token_hash on auth_sessions(refresh_token_hash);

alter table email_verifications enable row level security;
alter table auth_sessions enable row level security;

grant all on email_verifications to service_role;
grant all on auth_sessions to service_role;

notify pgrst, 'reload schema';