-- Edit links: anyone holding one can change the file, at any time, with nobody else there.
-- Run once in the Supabase SQL editor (or `supabase db push`); running it again changes nothing.
--
-- What's kept is a list of changes, each encrypted in the browser with a key that is only in the link
-- (after the "#", which browsers never send to a server), so nobody here can read the file. Adding a
-- change needs the link's edit code; only a fingerprint of that code is stored. Nobody can list links
-- or read these tables, except that people see (and can delete) the links they made themselves.

begin;

create table if not exists public.edit_links (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{16}$'),
  owner uuid not null default auth.uid() references auth.users (id) on delete cascade,
  -- SHA-256 of the edit code, base64url.
  edit_hash text not null check (edit_hash ~ '^[A-Za-z0-9_-]{43}$'),
  -- The file's name and kind, encrypted.
  meta text not null check (char_length(meta) <= 4096),
  expires_at timestamptz,
  -- The number of the latest change, and how much all of them take.
  n integer not null default 0,
  bytes integer not null default 0,
  created_at timestamptz not null default now(),
  changed_at timestamptz not null default now()
);
create index if not exists edit_links_owner on public.edit_links (owner);

create table if not exists public.edit_changes (
  link text not null references public.edit_links (id) on delete cascade,
  n integer not null,
  data text not null check (data ~ '^[A-Za-z0-9_-]+$'),
  primary key (link, n)
);

alter table public.edit_links enable row level security;
alter table public.edit_changes enable row level security;
revoke all on public.edit_links, public.edit_changes from anon, authenticated;
grant select (id, owner, n, expires_at, created_at, changed_at), delete on public.edit_links to authenticated;

drop policy if exists "People see their own edit links" on public.edit_links;
create policy "People see their own edit links" on public.edit_links for select to authenticated
  using (owner = (select auth.uid()));
drop policy if exists "People delete their own edit links" on public.edit_links;
create policy "People delete their own edit links" on public.edit_links for delete to authenticated
  using (owner = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Making one: signed-in people only, with the file as it is now as its first change.
-- Limits: 6 MB for one file, 50 links and 25 MB for one person, 250 MB for everyone together.

create or replace function public.start_edit_link(p_id text, p_hash text, p_meta text, p_expires timestamptz, p_data text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  mine record;
begin
  if me is null then raise exception 'signed out'; end if;
  if char_length(p_data) > 6 * 1024 * 1024 then raise exception 'too big'; end if;
  delete from public.edit_links where expires_at < now();
  -- One at a time for each person, so several at once can't slip past the limits together.
  perform pg_advisory_xact_lock(hashtextextended(me::text, 7));
  select count(*) as links, coalesce(sum(bytes), 0) as bytes into mine from public.edit_links where owner = me;
  if mine.links >= 50 or mine.bytes + char_length(p_data) > 25 * 1024 * 1024 then raise exception 'too many'; end if;
  if (select coalesce(sum(bytes), 0) from public.edit_links) + char_length(p_data) > 250 * 1024 * 1024 then raise exception 'full'; end if;
  insert into public.edit_links (id, owner, edit_hash, meta, expires_at, n, bytes)
    values (p_id, me, p_hash, p_meta, p_expires, 1, char_length(p_data));
  insert into public.edit_changes (link, n, data) values (p_id, 1, p_data);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Reading: whoever has the id gets the encrypted changes after the ones they have, or, asked with -1,
-- only the encrypted name. Null once it's gone.

create or replace function public.read_edit_link(p_id text, p_after integer default 0)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'meta', case when p_after <= 0 then l.meta end,
    'n', l.n,
    'changes', coalesce(
      (select json_agg(json_build_array(c.n, c.data) order by c.n) from public.edit_changes c where c.link = l.id and p_after >= 0 and c.n > p_after),
      '[]'::json
    )
  )
  from public.edit_links l
  where l.id = p_id and (l.expires_at is null or l.expires_at > now());
$$;

-- Used by the two below, never on its own: the link, locked, if this code may change it.
create or replace function public.edit_link_for(p_id text, p_code text)
returns public.edit_links language plpgsql security definer set search_path = '' as $$
declare
  l public.edit_links;
begin
  select * into l from public.edit_links where id = p_id and (expires_at is null or expires_at > now()) for update;
  if l.id is null then return null; end if;
  -- "is distinct from", so no code at all (null) is refused like a wrong one.
  if l.edit_hash is distinct from translate(rtrim(encode(sha256(convert_to(p_code, 'UTF8')), 'base64'), '='), '+/', '-_') then raise exception 'denied'; end if;
  return l;
end $$;

-- Adds changes, and hands back everyone else's since p_after in the same trip.
create or replace function public.add_edits(p_id text, p_code text, p_after integer, p_data text[])
returns json language plpgsql security definer set search_path = '' as $$
declare
  l public.edit_links := public.edit_link_for(p_id, p_code);
  size integer;
  added integer := coalesce(cardinality(p_data), 0);
  others json;
begin
  if l.id is null then return null; end if;
  if added = 0 or added > 50 then raise exception 'bad'; end if;
  select sum(char_length(d)) into size from unnest(p_data) d;
  if size is null or l.bytes + size > 12 * 1024 * 1024 or (select count(*) from public.edit_changes where link = l.id) + added > 3000 then raise exception 'full'; end if;
  select coalesce(json_agg(json_build_array(c.n, c.data) order by c.n), '[]'::json) into others
    from public.edit_changes c where c.link = l.id and c.n > p_after;
  insert into public.edit_changes (link, n, data)
    select l.id, l.n + d.at, d.data from unnest(p_data) with ordinality as d (data, at);
  update public.edit_links set n = l.n + added, bytes = l.bytes + size, changed_at = now() where id = l.id;
  return json_build_object('n', l.n + added, 'changes', others);
end $$;

-- Tidies: puts one change that holds everything up to p_upto in place of all of those.
create or replace function public.tidy_edits(p_id text, p_code text, p_upto integer, p_data text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  l public.edit_links := public.edit_link_for(p_id, p_code);
begin
  if l.id is null or char_length(p_data) > 8 * 1024 * 1024 then return false; end if;
  -- Someone else has tidied past this point already.
  if not exists (select 1 from public.edit_changes where link = l.id and n = p_upto) then return false; end if;
  delete from public.edit_changes where link = l.id and n <= p_upto;
  insert into public.edit_changes (link, n, data) values (l.id, p_upto, p_data);
  update public.edit_links set bytes = (select sum(char_length(data)) from public.edit_changes where link = l.id) where id = l.id;
  return true;
end $$;

revoke execute on function
  public.start_edit_link(text, text, text, timestamptz, text),
  public.read_edit_link(text, integer),
  public.edit_link_for(text, text),
  public.add_edits(text, text, integer, text[]),
  public.tidy_edits(text, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.start_edit_link(text, text, text, timestamptz, text) to authenticated;
grant execute on function
  public.read_edit_link(text, integer),
  public.add_edits(text, text, integer, text[]),
  public.tidy_edits(text, text, integer, text)
  to anon, authenticated;

commit;
