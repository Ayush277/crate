-- Crate accounts: profiles, profile pictures and public feedback (decision 0072).
-- Run once in the Supabase SQL editor (or `supabase db push`). Safe to read top to bottom:
-- every table has row-level security, and nothing here can read anyone's files, because
-- Crate never sends files to this database.

-- ---------------------------------------------------------------------------------------------
-- Profiles: one per signed-in person, created on their first Google sign-in.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  -- Only pictures in this project's "avatars" bucket or Google's own profile pictures, so a
  -- profile can't point everyone who reads feedback at a tracking image somewhere else.
  avatar_url text check (
    avatar_url is null
    or (
      char_length(avatar_url) <= 500
      and (
        avatar_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/avatars/[0-9a-f-]{36}/[A-Za-z0-9._-]+$'
        or avatar_url ~ '^https://lh3\.googleusercontent\.com/[A-Za-z0-9/_=.-]+$'
      )
    )
  ),
  role text not null default '' check (char_length(role) <= 80),
  organization text not null default '' check (char_length(organization) <= 80),
  bio text not null default '' check (char_length(bio) <= 280),
  website text not null default '' check (website = '' or (char_length(website) <= 200 and website ~ '^https://[^\s]+$')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

-- Profiles are shown beside public feedback and in live editing, so anyone may read them.
create policy "Profiles are public" on public.profiles for select using (true);
create policy "People create their own profile" on public.profiles for insert to authenticated with check (id = (select auth.uid()));
create policy "People edit their own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();

-- First sign-in: start the profile from the Google account's name and picture.
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare
  pic text := coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture');
begin
  insert into public.profiles (id, display_name, avatar_url)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''), 60),
    case when pic ~ '^https://lh3\.googleusercontent\.com/[A-Za-z0-9/_=.-]+$' and char_length(pic) <= 500 then pic end
  )
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------------------------
-- Admins: added by hand in the SQL editor (see docs/setup/accounts.md). Nobody can add themselves.

create table public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

alter table public.admins enable row level security;
create policy "People can see whether they are an admin" on public.admins for select to authenticated using (user_id = (select auth.uid()));

create function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;

-- Feedback needs a real profile: a name and a picture.
create function public.has_profile_picture() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and avatar_url is not null and btrim(display_name) <> ''
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- Feedback: one per person (they can change it), stars, the features they like, and a comment.

create table public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  features text[] not null default '{}' check (
    features <@ array['live', 'pdf', 'sheets', 'docs', 'search', 'ask', 'convert', 'languages']::text[]
    and cardinality(features) <= 8
  ),
  comment text not null default '' check (char_length(comment) <= 500),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.feedback enable row level security;

create policy "Feedback is public unless hidden" on public.feedback for select
  using (not hidden or user_id = (select auth.uid()) or (select public.is_admin()));
create policy "People with a profile picture give feedback" on public.feedback for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.has_profile_picture()));
create policy "People change their own feedback" on public.feedback for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and (select public.has_profile_picture()));
create policy "Admins moderate feedback" on public.feedback for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "People delete their own feedback, admins any" on public.feedback for delete to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Only admins hide or show feedback; an author's edit keeps whatever it was.
create function public.feedback_guard() returns trigger language plpgsql set search_path = '' as $$
begin
  if not public.is_admin() then
    new.hidden := case when tg_op = 'INSERT' then false else old.hidden end;
  end if;
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();
  return new;
end $$;

create trigger feedback_guard before insert or update on public.feedback for each row execute function public.feedback_guard();

-- The numbers on the website: how many people, average stars, and likes per feature.
create function public.feedback_summary() returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'count', count(*),
    'average', coalesce(round(avg(stars)::numeric, 2), 0),
    'features', coalesce(
      (select json_object_agg(f, n) from (
        select unnest(features) as f, count(*) as n from public.feedback where not hidden group by 1
      ) likes),
      '{}'::json
    )
  )
  from public.feedback where not hidden;
$$;

-- Deleting an account removes the profile and feedback with it (cascades). The app removes the
-- person's pictures from storage first.
create function public.delete_my_account() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;

-- ---------------------------------------------------------------------------------------------
-- Privileges: nothing beyond what the policies above allow.

revoke all on public.profiles, public.feedback, public.admins from anon, authenticated;
grant select on public.profiles, public.feedback to anon, authenticated;
grant insert, update on public.profiles to authenticated;
grant insert, update, delete on public.feedback to authenticated;
grant select on public.admins to authenticated;

revoke execute on function public.delete_my_account(), public.is_admin(), public.has_profile_picture(), public.feedback_summary() from public;
grant execute on function public.feedback_summary(), public.is_admin() to anon, authenticated;
grant execute on function public.has_profile_picture(), public.delete_my_account() to authenticated;
revoke execute on function public.handle_new_user(), public.feedback_guard(), public.touch_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Profile pictures: a public bucket (pictures are shown on the website), PNG, JPEG, GIF or WebP
-- up to 2 MB, and each person writes only inside their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/png', 'image/jpeg', 'image/gif', 'image/webp'])
on conflict (id) do nothing;

create policy "People list their own pictures" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People upload their own pictures" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People replace their own pictures" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "People delete their own pictures" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
