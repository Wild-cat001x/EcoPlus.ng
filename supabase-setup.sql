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

grant select, update on public.profiles to authenticated;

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

-- Public posts are opt-in. Use a nickname, state only, and avoid identifying details.
create table if not exists public.community_posts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 1 and 30),
  state text not null,
  action_type text not null,
  notes text not null check (char_length(notes) <= 1000),
  image_path text,
  created_at timestamptz not null default now()
);
alter table public.community_posts enable row level security;
drop policy if exists "Anyone can view community posts" on public.community_posts;
create policy "Anyone can view community posts" on public.community_posts
  for select to anon, authenticated using (true);
drop policy if exists "Members can publish own community posts" on public.community_posts;
create policy "Members can publish own community posts" on public.community_posts
  for insert to authenticated with check ((select auth.uid()) = owner_id);
drop policy if exists "Members can delete own community posts" on public.community_posts;
create policy "Members can delete own community posts" on public.community_posts
  for delete to authenticated using ((select auth.uid()) = owner_id);
grant select on public.community_posts to anon, authenticated;
grant insert, delete on public.community_posts to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('community-photos', 'community-photos', true, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = 5242880, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

drop policy if exists "Public can view community photos" on storage.objects;
create policy "Public can view community photos" on storage.objects
  for select to anon, authenticated using (bucket_id = 'community-photos');
drop policy if exists "Members upload own community photos" on storage.objects;
create policy "Members upload own community photos" on storage.objects
  for insert to authenticated with check (
    bucket_id = 'community-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
drop policy if exists "Members delete own community photos" on storage.objects;
create policy "Members delete own community photos" on storage.objects
  for delete to authenticated using (
    bucket_id = 'community-photos' and (storage.foldername(name))[1] = (select auth.uid())::text
  );
