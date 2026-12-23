-- Everything khairibo keeps, for any PostgreSQL database. "pnpm db:setup" runs
-- the files in this folder in order, each one once. To change a table later,
-- add a new file; don't edit one that has been run.
--
-- Only the server connects to the database. It looks up whose data is whose in
-- every query (see requireUser in lib/auth.ts).
--
-- Times are kept to the millisecond, like dates in JavaScript, so a list can
-- continue exactly where its previous page ended.

create table users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique, -- always lower case
  display_name text,
  avatar_url text,
  storage_quota bigint not null check (storage_quota >= 0), -- bytes
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now(),
  last_seen_at timestamptz(3),
  blocked_at timestamptz(3),
  signed_out_at timestamptz(3) -- access tokens from before this moment are refused
);
create index users_created on users (created_at desc);

-- Phones that are signed in.
create table sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  token_hash text not null unique,
  revoked_at timestamptz(3), -- renewed by the phone since, or signed out
  expires_at timestamptz(3) not null,
  created_at timestamptz(3) not null default now()
);
create index sessions_user on sessions (user_id);

-- Sign-in codes sent by email. An 'admin' code opens the dashboard and nothing
-- else; the other two only work in the app.
create table codes (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  purpose text not null check (purpose in ('register', 'login', 'admin')),
  code_hash text not null,
  attempts integer not null default 0,
  consumed_at timestamptz(3),
  expires_at timestamptz(3) not null,
  created_at timestamptz(3) not null default now()
);
create index codes_email on codes (email, created_at desc);

create table folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  parent_id uuid references folders (id) on delete cascade,
  name text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now()
);
create index folders_user on folders (user_id, parent_id);
create index folders_parent on folders (parent_id);

create table files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  folder_id uuid references folders (id) on delete set null,
  name text not null,
  mime_type text not null,
  size bigint not null check (size >= 0),
  ready boolean not null default false, -- false while its parts are still arriving
  is_favorite boolean not null default false,
  scan_status text check (scan_status in ('pending', 'completed', 'failed')), -- null: never scanned
  scan_text text,
  scanned_at timestamptz(3),
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now()
);
create index files_user on files (user_id, created_at desc, id desc);
create index files_folder on files (folder_id);
create index files_arriving on files (updated_at) where not ready;

-- What is inside the files, in parts of 2 MB (PART_SIZE in lib/storage.ts).
create table file_parts (
  file_id uuid not null references files (id) on delete cascade,
  n integer not null,
  data bytea not null,
  primary key (file_id, n)
);
-- Photos and videos are compressed already; trying again only costs time.
alter table file_parts alter column data set storage external;

create table notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  folder_id uuid references folders (id) on delete set null,
  title text not null,
  content text,
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now()
);
create index notes_user on notes (user_id, updated_at desc, id desc);
create index notes_folder on notes (folder_id);

-- Chats with the assistant.
create table conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  title text,
  model text not null,
  created_at timestamptz(3) not null default now(),
  updated_at timestamptz(3) not null default now()
);
create index conversations_user on conversations (user_id, updated_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  created_at timestamptz(3) not null default now()
);
create index messages_conversation on messages (conversation_id, created_at);
create index messages_user on messages (user_id, created_at desc);
create index messages_created on messages (created_at desc);

-- What people did and when, for the home screen. No contents.
create table activity (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users (id) on delete cascade,
  action text not null,
  resource_type text not null check (resource_type in ('file', 'note', 'folder', 'assistant')),
  resource_id uuid,
  metadata jsonb,
  created_at timestamptz(3) not null default now()
);
create index activity_user on activity (user_id, created_at desc);

-- What the owner set in the dashboard, by the names in lib/controls.ts. Always
-- exactly one row; anything missing in it has its standard value.
create table app_settings (
  id boolean primary key default true check (id),
  value jsonb not null default '{}'
);
insert into app_settings default values;

-- Changes made in the dashboard.
create table admin_log (
  id uuid primary key default gen_random_uuid(),
  admin_email text not null,
  action text not null,
  target text, -- the user's email, so the entry still makes sense after the account is deleted
  details jsonb,
  created_at timestamptz(3) not null default now()
);
create index admin_log_created on admin_log (created_at desc);
