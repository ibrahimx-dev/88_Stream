-- ============================================================================
-- 88_Stream Stage 9: Two-Role Authentication (`admin` | `user`)
-- Creates `stream88.profiles` linked to `auth.users(id)` with RLS.
-- ============================================================================

create table if not exists stream88.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  role text not null default 'user'
    check (role in ('admin', 'user')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_email on stream88.profiles(email);
create index if not exists idx_profiles_role on stream88.profiles(role);

alter table stream88.profiles enable row level security;

create or replace function stream88.is_app_admin()
returns boolean
language sql
stable
security definer
set search_path = stream88
as $$
  select exists (
    select 1 from stream88.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- Users can read their own profile; admins can read all profiles
create policy "profiles_select_own_or_admin" on stream88.profiles
  for select using (id = auth.uid() or stream88.is_app_admin());

-- Users can update their own profile (name), admins can update any profile
create policy "profiles_update_own_or_admin" on stream88.profiles
  for update using (id = auth.uid() or stream88.is_app_admin())
  with check (
    stream88.is_app_admin()
    or (
      id = auth.uid()
      and role = (select p.role from stream88.profiles p where p.id = auth.uid())
    )
  );

-- Auto-create profile row when a new user signs up in auth.users
create or replace function stream88.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = stream88
as $$
begin
  insert into stream88.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    'user'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_stream88 on auth.users;
create trigger on_auth_user_created_stream88
  after insert on auth.users
  for each row execute function stream88.handle_new_user_profile();

grant all on stream88.profiles to anon, authenticated, service_role;
