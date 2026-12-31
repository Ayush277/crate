-- Edit links last 7 days at most. Once one has ended, everything kept for it is deleted by itself.
-- Run once in the Supabase SQL editor (or `supabase db push`), after 20270101000000_edit_links.sql;
-- running it again changes nothing. The last line says whether the hourly cleaning is on.
--
-- It also counts what links grow by, not only what they start with, so shared files can never fill
-- the free database that accounts use too: 12 MB for one link with its changes, 40 MB for all of one
-- person's, 300 MB for everyone together. (Making a new one stops earlier, at 25 MB and 250 MB, so
-- the links people have already sent keep room for changes.)

begin;

-- The ones made before this follow the same rule.
update public.edit_links set expires_at = created_at + interval '7 days'
  where expires_at is null or expires_at > created_at + interval '7 days';
alter table public.edit_links alter column expires_at set default now() + interval '7 days';
alter table public.edit_links alter column expires_at set not null;

-- ---------------------------------------------------------------------------------------------
-- Making one: as before, but whatever end was asked for, never later than in 7 days.

create or replace function public.start_edit_link(p_id text, p_hash text, p_meta text, p_expires timestamptz, p_data text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  week timestamptz := now() + interval '7 days';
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
    values (p_id, me, p_hash, p_meta, least(coalesce(p_expires, week), week), 1, char_length(p_data));
  insert into public.edit_changes (link, n, data) values (p_id, 1, p_data);
end $$;

-- ---------------------------------------------------------------------------------------------
-- Reading: as before, and with the name comes when the link ends.

create or replace function public.read_edit_link(p_id text, p_after integer default 0)
returns json language sql stable security definer set search_path = '' as $$
  select json_build_object(
    'meta', case when p_after <= 0 then l.meta end,
    'ends', case when p_after <= 0 then l.expires_at end,
    'n', l.n,
    'changes', coalesce(
      (select json_agg(json_build_array(c.n, c.data) order by c.n) from public.edit_changes c where c.link = l.id and p_after >= 0 and c.n > p_after),
      '[]'::json
    )
  )
  from public.edit_links l
  where l.id = p_id and l.expires_at > now();
$$;

-- ---------------------------------------------------------------------------------------------
-- Growing. Used by the two below, never on its own: whether there's room for this much more.

create or replace function public.edit_room(p_link public.edit_links, p_more bigint)
returns boolean language sql stable security definer set search_path = '' as $$
  select p_link.bytes + p_more <= 12 * 1024 * 1024
    and (select coalesce(sum(bytes), 0) from public.edit_links where owner = p_link.owner) + p_more <= 40 * 1024 * 1024
    and (select coalesce(sum(bytes), 0) from public.edit_links) + p_more <= 300 * 1024 * 1024;
$$;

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
  if size is null or not public.edit_room(l, size) or (select count(*) from public.edit_changes where link = l.id) + added > 3000 then raise exception 'full'; end if;
  select coalesce(json_agg(json_build_array(c.n, c.data) order by c.n), '[]'::json) into others
    from public.edit_changes c where c.link = l.id and c.n > p_after;
  insert into public.edit_changes (link, n, data)
    select l.id, l.n + d.at, d.data from unnest(p_data) with ordinality as d (data, at);
  update public.edit_links set n = l.n + added, bytes = l.bytes + size, changed_at = now() where id = l.id;
  return json_build_object('n', l.n + added, 'changes', others);
end $$;

create or replace function public.tidy_edits(p_id text, p_code text, p_upto integer, p_data text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  l public.edit_links := public.edit_link_for(p_id, p_code);
  more bigint;
begin
  if l.id is null or p_data is null or char_length(p_data) > 8 * 1024 * 1024 then return false; end if;
  -- Someone else has tidied past this point already.
  if not exists (select 1 from public.edit_changes where link = l.id and n = p_upto) then return false; end if;
  -- Tidying nearly always makes it smaller. If not, there has to be room for that as well.
  select char_length(p_data) - coalesce(sum(char_length(data)), 0) into more from public.edit_changes where link = l.id and n <= p_upto;
  if more > 0 and not public.edit_room(l, more) then return false; end if;
  delete from public.edit_changes where link = l.id and n <= p_upto;
  insert into public.edit_changes (link, n, data) values (l.id, p_upto, p_data);
  update public.edit_links set bytes = (select sum(char_length(data)) from public.edit_changes where link = l.id) where id = l.id;
  return true;
end $$;

-- The replaced ones keep who may call them.
revoke execute on function public.edit_room(public.edit_links, bigint) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Every hour, the ones that have ended go, with all their changes. Their space is then free for new
-- ones. Without the scheduler (pg_cron, part of Supabase) that happens when somebody
-- makes a new link instead; nobody can open an ended one either way.

do $$
begin
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('crate-ended-edit-links', '7 * * * *', 'delete from public.edit_links where expires_at < now()');
  -- The scheduler keeps a line for each run and never clears them itself.
  perform cron.schedule('crate-old-run-lines', '30 3 * * 0', 'delete from cron.job_run_details where end_time < now() - interval ''7 days''');
  perform set_config('crate.cleaning', 'on', false);
exception when others then
  perform set_config('crate.cleaning', sqlerrm, false);
end $$;

commit;

select case when current_setting('crate.cleaning', true) = 'on'
  then 'Done. Edit links last 7 days, and ended ones are deleted every hour.'
  else 'Done. Edit links last 7 days. Ended ones are deleted when a new one is made, because the hourly cleaning could not be turned on: ' || coalesce(current_setting('crate.cleaning', true), 'unknown')
end as result;
