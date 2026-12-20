-- KOMA Launcher Website — Supabase Database Schema & Row Level Security (RLS)
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> New Query -> Run.
-- Safe to run multiple times.

-- 1. User Profiles (PII isolated: owner or admin can read)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (char_length(username) between 2 and 60),
  email text not null check (char_length(email) between 3 and 160),
  role text not null default 'USER' check (role in ('USER', 'ADMIN')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Launcher Releases (public read, admin-only write)
create table if not exists public.releases (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  version text not null check (version ~ '^[0-9]+\.[0-9]+\.[0-9]+([\-+][a-zA-Z0-9._]+)?$'),
  name text not null check (char_length(name) between 1 and 120),
  channel text not null default 'stable' check (channel in ('stable', 'beta')),
  release_date text not null,
  release_date_fa text not null,
  file_name text not null default 'KOMA-Launcher-Setup.exe',
  file_size_bytes bigint not null default 0 check (file_size_bytes >= 0),
  file_size_label text not null default 'GitHub Releases',
  os text not null default 'Windows 10 / 11 (x64)',
  download_url text not null check (download_url ~* '^https?://'),
  sha256 text not null default '',
  mandatory boolean not null default false,
  is_latest boolean not null default false,
  changelog text[] not null default '{}',
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Website News (public read, admin-only write)
create table if not exists public.news (
  id text primary key check (id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  slug text not null,
  title text not null check (char_length(title) between 1 and 200),
  category text not null default 'اطلاعیه',
  author text not null default 'تیم KOMA',
  date text not null,
  date_fa text not null,
  read_time text not null default '۲ دقیقه',
  image_url text not null default '',
  summary text not null check (char_length(summary) between 1 and 500),
  content text[] not null,
  pinned boolean not null default false,
  author_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. Server Status & Maintenance Mode (public read, admin-only write)
create table if not exists public.site_status (
  id text primary key check (id = 'status'),
  online boolean not null default true,
  maintenance boolean not null default false,
  maintenance_message text not null default '',
  estimated_return text not null default '',
  latest_version text not null default '1.0.0',
  minimum_version text not null default '1.0.0',
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.site_status (id)
values ('status')
on conflict (id) do nothing;

-- 5. Security-definer Admin Check (avoids RLS recursion)
create or replace function public.is_admin()
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'ADMIN'
  );
$$;

-- 6. Automatically create a profile row on signup.
-- The owner email receives ADMIN automatically; all other signups receive USER.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  desired_username text;
  desired_role text;
begin
  desired_username := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'username'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'User'
  );
  desired_username := left(desired_username, 60);
  if char_length(desired_username) < 2 then
    desired_username := 'User';
  end if;

  if lower(coalesce(new.email, '')) = 'baharlomohamadmahdi@gmail.com' then
    desired_role := 'ADMIN';
  else
    desired_role := 'USER';
  end if;

  insert into public.profiles (id, username, email, role)
  values (new.id, desired_username, lower(coalesce(new.email, '')), desired_role)
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 7. Enable Row Level Security (RLS) on every table
alter table public.profiles enable row level security;
alter table public.releases enable row level security;
alter table public.news enable row level security;
alter table public.site_status enable row level security;

-- Profiles policies (PII protected)
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
create policy "profiles_select_own_or_admin"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_insert_self_user" on public.profiles;
create policy "profiles_insert_self_user"
  on public.profiles for insert
  with check (auth.uid() = id and role = 'USER');

drop policy if exists "profiles_update_own_username" on public.profiles;
create policy "profiles_update_own_username"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "profiles_update_admin" on public.profiles;
create policy "profiles_update_admin"
  on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

-- Releases policies (public read, admin-only write)
drop policy if exists "releases_select_public" on public.releases;
create policy "releases_select_public"
  on public.releases for select
  using (true);

drop policy if exists "releases_insert_admin" on public.releases;
create policy "releases_insert_admin"
  on public.releases for insert
  with check (public.is_admin());

drop policy if exists "releases_update_admin" on public.releases;
create policy "releases_update_admin"
  on public.releases for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "releases_delete_admin" on public.releases;
create policy "releases_delete_admin"
  on public.releases for delete
  using (public.is_admin());

-- News policies (public read, admin-only write)
drop policy if exists "news_select_public" on public.news;
create policy "news_select_public"
  on public.news for select
  using (true);

drop policy if exists "news_insert_admin" on public.news;
create policy "news_insert_admin"
  on public.news for insert
  with check (public.is_admin());

drop policy if exists "news_update_admin" on public.news;
create policy "news_update_admin"
  on public.news for update
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "news_delete_admin" on public.news;
create policy "news_delete_admin"
  on public.news for delete
  using (public.is_admin());

-- Site status policies (public read, admin-only write)
drop policy if exists "site_status_select_public" on public.site_status;
create policy "site_status_select_public"
  on public.site_status for select
  using (true);

drop policy if exists "site_status_insert_admin" on public.site_status;
create policy "site_status_insert_admin"
  on public.site_status for insert
  with check (public.is_admin());

drop policy if exists "site_status_update_admin" on public.site_status;
create policy "site_status_update_admin"
  on public.site_status for update
  using (public.is_admin())
  with check (public.is_admin());

-- 8. Helper to ensure owner account is promoted even if signed up before running this SQL
update public.profiles
set role = 'ADMIN', updated_at = now()
where lower(email) = 'baharlomohamadmahdi@gmail.com';
