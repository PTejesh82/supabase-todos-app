-- Todos table used by the "todos" Edge Function.
create table if not exists public.todos (
  id          bigint generated always as identity primary key,
  title       text        not null check (char_length(title) between 1 and 200),
  done        boolean     not null default false,
  created_at  timestamptz not null default now()
);

-- RLS on with NO policies: browsers cannot read/write this table directly
-- with the publishable key. Only the Edge Function (using the secret/admin
-- client) can access it, so the API is the single entry point.
alter table public.todos enable row level security;

insert into public.todos (title) values
  ('Try the Supabase test app'),
  ('Add a todo from the UI');
