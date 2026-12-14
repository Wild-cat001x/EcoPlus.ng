-- Run this once in Supabase Dashboard > SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null default 'EcoPulse member',
  school text not null default 'Community',
  state text not null default 'FCT Abuja',
  points integer not null default 0 check (points >= 0),
  vouchers jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Members can view their own profile" on public.profiles;
create policy "Members can view their own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "Members can update their own profile" on public.profiles;
create policy "Members can update their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

create or replace function public.create_ecopulse_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, name, school, state)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'name', 'EcoPulse member'),
    coalesce(new.raw_user_meta_data ->> 'school', 'Community'),
    coalesce(new.raw_user_meta_data ->> 'state', 'FCT Abuja')
  );
  return new;
end;
$$;

drop trigger if exists on_ecopulse_user_created on auth.users;
create trigger on_ecopulse_user_created
  after insert on auth.users
  for each row execute procedure public.create_ecopulse_profile();

create table if not exists public.action_reports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  state text not null,
  action_type text not null,
  location text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now()
);
alter table public.action_reports enable row level security;
drop policy if exists "Members manage own reports" on public.action_reports;
create policy "Members manage own reports" on public.action_reports
  for all to authenticated using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.action_reports to authenticated;
