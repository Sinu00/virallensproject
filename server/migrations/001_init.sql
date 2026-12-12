-- Runs as the owner role. app_user is created by migrate.ts before this file.
create extension if not exists vector;
create extension if not exists citext;

-- ---------- users and sessions: no grants to app_user, definer functions only
create table users (
  id uuid primary key default gen_random_uuid(),
  email citext not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table sessions (
  token_hash bytea primary key,
  user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user_idx on sessions(user_id);

alter table users enable row level security;
alter table sessions enable row level security;
revoke all on users, sessions from public;

create function auth_create_user(p_email text, p_hash text) returns uuid
language sql security definer set search_path = public, pg_temp as $$
  insert into users(email, password_hash) values (p_email, p_hash)
  on conflict (email) do nothing returning id
$$;

create function auth_login_lookup(p_email text)
returns table(id uuid, email text, password_hash text)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.email::text, u.password_hash from users u where u.email = p_email
$$;

create function auth_create_session(p_user uuid, p_token_hash bytea, p_ttl interval) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from sessions where user_id = p_user and expires_at < now();
  insert into sessions(token_hash, user_id, expires_at) values (p_token_hash, p_user, now() + p_ttl);
$$;

create function auth_session_user(p_token_hash bytea)
returns table(id uuid, email text)
language sql security definer set search_path = public, pg_temp as $$
  select u.id, u.email::text from sessions s join users u on u.id = s.user_id
  where s.token_hash = p_token_hash and s.expires_at > now()
$$;

create function auth_delete_session(p_token_hash bytea) returns void
language sql security definer set search_path = public, pg_temp as $$
  delete from sessions where token_hash = p_token_hash
$$;

revoke all on function auth_create_user(text, text), auth_login_lookup(text),
  auth_create_session(uuid, bytea, interval), auth_session_user(bytea),
  auth_delete_session(bytea) from public;
grant execute on function auth_create_user(text, text), auth_login_lookup(text),
  auth_create_session(uuid, bytea, interval), auth_session_user(bytea),
  auth_delete_session(bytea) to app_user;

-- ---------- user-owned tables: user_id + RLS on every one
create table documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  current_version int not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index documents_user_idx on documents(user_id, updated_at desc);

-- Metadata only. Raw files are never stored.
create table document_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  version int not null,
  filename text not null,
  page_count int,
  created_at timestamptz not null default now(),
  unique (document_id, version)
);

-- Only chunks of the current version exist. A new version replaces them in one transaction.
create table chunks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  document_id uuid not null references documents(id) on delete cascade,
  version_id uuid not null references document_versions(id) on delete cascade,
  ord int not null,
  page int,
  content text not null,
  embedding vector(1536) not null,
  tsv tsvector generated always as (to_tsvector('english', content)) stored
);
create index chunks_user_doc_idx on chunks(user_id, document_id);
create index chunks_embedding_idx on chunks using hnsw (embedding vector_cosine_ops);
create index chunks_tsv_idx on chunks using gin (tsv);

create table conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  title text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conversations_user_idx on conversations(user_id, updated_at desc);

create table messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  status text check (status in ('answered', 'not_found', 'redacted')),
  created_at timestamptz not null default now()
);
create index messages_conv_idx on messages(conversation_id, created_at);

create table citations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  message_id uuid not null references messages(id) on delete cascade,
  n int not null,
  document_id uuid not null,  -- no FK: deleting a document redacts the message and removes these rows
  document_title text not null,
  version int not null,
  page int,
  quote text not null
);
create index citations_message_idx on citations(message_id);
create index citations_document_idx on citations(user_id, document_id);

do $$
declare t text;
begin
  foreach t in array array['documents','document_versions','chunks','conversations','messages','citations'] loop
    execute format('alter table %I enable row level security', t);
    execute format('alter table %I force row level security', t);
    execute format($p$create policy owner_only on %I
      using (user_id = nullif(current_setting('app.user_id', true), '')::uuid)
      with check (user_id = nullif(current_setting('app.user_id', true), '')::uuid)$p$, t);
    execute format('grant select, insert, update, delete on %I to app_user', t);
  end loop;
end $$;

grant usage on schema public to app_user;
