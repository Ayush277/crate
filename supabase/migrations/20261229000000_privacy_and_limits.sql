-- Closes two gaps found in the security check of 2026-12-29. Run once in the Supabase SQL editor
-- (or `supabase db push`); running it again changes nothing. Nobody's data is touched.

begin;

-- ---------------------------------------------------------------------------------------------
-- 1. Profiles were readable by anyone, so every account's name, picture and bio could be listed.
--    Now: your own; everyone's for an admin; and, for other people, only the profiles of those
--    whose feedback is shown on the website.

drop policy if exists "Profiles are public" on public.profiles;
drop policy if exists "People see their own profile, admins see all" on public.profiles;
drop policy if exists "Profiles beside public feedback are public" on public.profiles;

create policy "People see their own profile, admins see all" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()));
create policy "Profiles beside public feedback are public" on public.profiles for select to anon, authenticated
  using (exists (select 1 from public.feedback f where f.user_id = profiles.id and not f.hidden));

-- A visitor who isn't signed in gets only what the website shows: no bio, website or join date.
revoke select on public.profiles from anon;
grant select (id, display_name, avatar_url, role, organization) on public.profiles to anon;

-- ---------------------------------------------------------------------------------------------
-- 2. A signed-in person could add files to storage without end. Now each has 100 MB and 200 files
--    of share links, and 10 profile pictures (Crate keeps one and deletes the ones before it).
--    These run as the person asking, who can list only their own files.

create or replace function public.can_add_share() returns boolean language sql stable security invoker set search_path = '' as $$
  select count(*) < 200 and coalesce(sum((metadata ->> 'size')::bigint), 0) < 100 * 1024 * 1024
  from storage.objects where bucket_id = 'shares' and owner_id = (select auth.uid())::text;
$$;
create or replace function public.can_add_picture() returns boolean language sql stable security invoker set search_path = '' as $$
  select count(*) < 10
  from storage.objects where bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text;
$$;
revoke execute on function public.can_add_share(), public.can_add_picture() from public, anon;
grant execute on function public.can_add_share(), public.can_add_picture() to authenticated;

drop policy if exists "Signed-in people add short-link files" on storage.objects;
create policy "Signed-in people add short-link files" on storage.objects for insert to authenticated
  with check (bucket_id = 'shares' and name ~ '^[A-Za-z0-9_-]{16}$' and (select public.can_add_share()));

drop policy if exists "People upload their own pictures" on storage.objects;
create policy "People upload their own pictures" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.can_add_picture()));

commit;
