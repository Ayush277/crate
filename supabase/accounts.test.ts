// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

/**
 * Runs the real migration on Postgres (PGlite) with small stand-ins for the parts of Supabase it
 * relies on: the auth.users table and auth.uid(), the anon and authenticated roles, and the
 * storage schema. Then checks every rule as a visitor, as signed-in people and as an admin.
 */
const SUPABASE_STANDIN = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb not null default '{}');
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id bigserial primary key, bucket_id text, name text, metadata jsonb, owner uuid, owner_id text default current_setting('request.jwt.claim.sub', true));
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
  $$;
  alter table storage.objects enable row level security;
  grant usage on schema storage to anon, authenticated;
  grant select, insert, update, delete on storage.objects to anon, authenticated;
  grant usage, select on sequence storage.objects_id_seq to authenticated;
  grant usage on schema public to anon, authenticated;
  grant execute on function storage.foldername(text) to anon, authenticated;
`;

const ASHA = "11111111-1111-4111-8111-111111111111";
const BEN = "22222222-2222-4222-8222-222222222222";
const ADMIN = "33333333-3333-4333-8333-333333333333";
const PIC = (id: string) => `https://abcd1234.supabase.co/storage/v1/object/public/avatars/${id}/me.gif`;
const GOOGLE_PIC = "https://lh3.googleusercontent.com/a/ACg8ocK_x-y=s96-c";

let db: PGlite;

/** Runs SQL as a role ("anon", or a user id for "authenticated"), as Supabase's API would. */
async function as<T = Record<string, unknown>>(who: "anon" | "postgres" | string, sql: string, params: unknown[] = []): Promise<T[]> {
  return db.transaction(async (tx) => {
    if (who === "anon") await tx.exec("set local role anon");
    else if (who !== "postgres") {
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [who]);
      await tx.exec("set local role authenticated");
    }
    return (await tx.query<T>(sql, params)).rows;
  });
}

async function fails(who: string, sql: string, params: unknown[] = []) {
  await expect(as(who, sql, params)).rejects.toThrow();
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STANDIN);
  await db.exec(readFileSync(new URL("./migrations/20261212000000_accounts.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("./migrations/20261213000000_short_links.sql", import.meta.url), "utf8"));
  await db.exec(readFileSync(new URL("./migrations/20261229000000_privacy_and_limits.sql", import.meta.url), "utf8"));
  // Twice: running it again by mistake changes nothing.
  for (let i = 0; i < 2; i++) await db.exec(readFileSync(new URL("./migrations/20270101000000_edit_links.sql", import.meta.url), "utf8"));
  for (let i = 0; i < 2; i++) await db.exec(readFileSync(new URL("./migrations/20270101120000_edit_links_seven_days.sql", import.meta.url), "utf8"));
  // Three Google sign-ups: Asha with a Google picture, Ben without, and an admin.
  await db.query("insert into auth.users (id, raw_user_meta_data) values ($1, $2), ($3, $4), ($5, $6)", [
    ASHA, { full_name: "Asha Rao", picture: GOOGLE_PIC },
    BEN, { name: "Ben Ito", avatar_url: "https://evil.example/pixel.gif" },
    ADMIN, { full_name: "Crate admin", picture: GOOGLE_PIC },
  ]);
  await db.query("insert into public.admins (user_id) values ($1)", [ADMIN]);
});

describe("accounts schema", () => {
  it("creates a profile on first sign-in, keeping only a Google picture", async () => {
    const rows = await as<{ id: string; display_name: string; avatar_url: string | null }>(ADMIN, "select id, display_name, avatar_url from public.profiles order by display_name");
    expect(rows).toEqual([
      { id: ASHA, display_name: "Asha Rao", avatar_url: GOOGLE_PIC },
      { id: BEN, display_name: "Ben Ito", avatar_url: null },
      { id: ADMIN, display_name: "Crate admin", avatar_url: GOOGLE_PIC },
    ]);
  });

  it("shows other people's profiles only beside feedback the website shows", async () => {
    const ids = async (who: string) => (await as<{ id: string }>(who, "select id from public.profiles order by id")).map((r) => r.id);
    expect(await ids("anon")).toEqual([]);
    expect(await ids(BEN)).toEqual([BEN]);
    expect(await ids(ADMIN)).toEqual([ASHA, BEN, ADMIN]);
    await as(ASHA, "insert into public.feedback (user_id, stars) values ($1, 5)", [ASHA]);
    expect(await ids("anon")).toEqual([ASHA]);
    expect(await ids(BEN)).toEqual([ASHA, BEN]);
    expect(await as("anon", "select f.stars, p.display_name from public.feedback f join public.profiles p on p.id = f.user_id")).toEqual([{ stars: 5, display_name: "Asha Rao" }]);
    await fails("anon", "select bio from public.profiles");
    await fails("anon", "select * from public.profiles");
    await as(ADMIN, "update public.feedback set hidden = true where user_id = $1", [ASHA]);
    expect(await ids("anon")).toEqual([]);
    expect(await ids(BEN)).toEqual([BEN]);
    await as(ASHA, "delete from public.feedback where user_id = $1", [ASHA]);
  });

  it("lets people edit only their own profile, within limits", async () => {
    await as(ASHA, "update public.profiles set role = 'Designer', organization = 'Northwind', website = 'https://asha.example' where id = $1", [ASHA]);
    const changed = await as(ASHA, "update public.profiles set role = 'Hacker' where id = $1 returning id", [BEN]);
    expect(changed).toEqual([]);
    expect((await as<{ role: string }>(BEN, "select role from public.profiles where id = $1", [BEN]))[0]!.role).toBe("");
    await fails(ASHA, "update public.profiles set display_name = repeat('x', 61) where id = $1", [ASHA]);
    await fails(ASHA, "update public.profiles set website = 'javascript:alert(1)' where id = $1", [ASHA]);
    await fails(ASHA, "update public.profiles set avatar_url = 'https://evil.example/pixel.gif' where id = $1", [ASHA]);
    await fails(ASHA, "update public.profiles set avatar_url = 'https://abcd1234.supabase.co/storage/v1/object/public/avatars/../x' where id = $1", [ASHA]);
    await as(ASHA, "update public.profiles set avatar_url = $2 where id = $1", [ASHA, PIC(ASHA)]);
    await fails("anon", "update public.profiles set role = 'x' where id = $1", [ASHA]);
    await fails(BEN, "insert into public.profiles (id) values ($1)", [ASHA]);
  });

  it("only lets people with a name and a picture give feedback, once each", async () => {
    await fails(BEN, "insert into public.feedback (user_id, stars) values ($1, 5)", [BEN]);
    await fails("anon", "insert into public.feedback (user_id, stars) values ($1, 5)", [ASHA]);
    await fails(ASHA, "insert into public.feedback (user_id, stars) values ($1, 5)", [BEN]);
    await as(ASHA, "insert into public.feedback (user_id, stars, features, comment) values ($1, 5, '{live,pdf}', 'Love the live editing')", [ASHA]);
    await fails(ASHA, "insert into public.feedback (user_id, stars) values ($1, 4)", [ASHA]);
    await fails(ASHA, "update public.feedback set stars = 6 where user_id = $1", [ASHA]);
    await fails(ASHA, "update public.feedback set features = '{rockets}' where user_id = $1", [ASHA]);
    await fails(ASHA, "update public.feedback set comment = repeat('x', 501) where user_id = $1", [ASHA]);
    // An upsert, as the app sends it, updates the same row.
    await as(ASHA, "insert into public.feedback (user_id, stars, features) values ($1, 4, '{live,search}') on conflict (user_id) do update set stars = excluded.stars, features = excluded.features", [ASHA]);
    const mine = await as<{ stars: number; features: string[] }>("anon", "select stars, features from public.feedback");
    expect(mine).toEqual([{ stars: 4, features: ["live", "search"] }]);
  });

  it("lets Ben give feedback once he adds a picture, and counts it publicly", async () => {
    await as(BEN, "update public.profiles set avatar_url = $2 where id = $1", [BEN, PIC(BEN)]);
    await as(BEN, "insert into public.feedback (user_id, stars, features) values ($1, 3, '{live,sheets}')", [BEN]);
    const [{ s }] = await as<{ s: { count: number; average: number; features: Record<string, number> } }>("anon", "select public.feedback_summary() as s");
    expect(s).toEqual({ count: 2, average: 3.5, features: { live: 2, search: 1, sheets: 1 } });
  });

  it("lets only admins hide feedback, and hidden feedback leaves the public view", async () => {
    await as(BEN, "update public.feedback set hidden = true where user_id = $1", [BEN]);
    expect((await as<{ hidden: boolean }>(BEN, "select hidden from public.feedback where user_id = $1", [BEN]))[0]!.hidden).toBe(false);
    const hidden = await as(ASHA, "update public.feedback set hidden = true where user_id = $1 returning id", [BEN]);
    expect(hidden).toEqual([]);
    await as(ADMIN, "update public.feedback set hidden = true where user_id = $1", [BEN]);
    expect(await as("anon", "select user_id from public.feedback")).toEqual([{ user_id: ASHA }]);
    // Ben still sees his own, and editing it doesn't unhide it.
    await as(BEN, "update public.feedback set comment = 'please show me' where user_id = $1", [BEN]);
    expect((await as<{ hidden: boolean }>(BEN, "select hidden from public.feedback where user_id = $1", [BEN]))[0]!.hidden).toBe(true);
    const [{ s }] = await as<{ s: { count: number } }>("anon", "select public.feedback_summary() as s");
    expect(s.count).toBe(1);
    await as(ADMIN, "update public.feedback set hidden = false where user_id = $1", [BEN]);
  });

  it("keeps the admin list private and unchangeable from the app", async () => {
    expect(await as(ASHA, "select * from public.admins")).toEqual([]);
    expect(await as(ADMIN, "select user_id from public.admins")).toEqual([{ user_id: ADMIN }]);
    await fails(ASHA, "insert into public.admins (user_id) values ($1)", [ASHA]);
    expect((await as<{ a: boolean }>(ASHA, "select public.is_admin() as a"))[0]!.a).toBe(false);
  });

  it("lets admins delete any feedback and people only their own", async () => {
    expect(await as(ASHA, "delete from public.feedback where user_id = $1 returning id", [BEN])).toEqual([]);
    expect(await as(ADMIN, "delete from public.feedback where user_id = $1 returning user_id", [BEN])).toEqual([{ user_id: BEN }]);
  });

  it("keeps each person's pictures in their own folder", async () => {
    await as(ASHA, "insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${ASHA}/me.gif`]);
    await fails(ASHA, "insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${BEN}/me.gif`]);
    expect(await as(BEN, "delete from storage.objects where name like $1 returning id", [`${ASHA}/%`])).toEqual([]);
    const [bucket] = await as<{ public: boolean; file_size_limit: number; allowed_mime_types: string[] }>("postgres", "select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'");
    expect(bucket).toEqual({ public: true, file_size_limit: 2097152, allowed_mime_types: ["image/png", "image/jpeg", "image/gif", "image/webp"] });
  });

  it("lets signed-in people add short-link files, and only the maker delete them", async () => {
    await fails("anon", "insert into storage.objects (bucket_id, name) values ('shares', 'AAAAAAAAAAAAAAAA')");
    await fails(ASHA, "insert into storage.objects (bucket_id, name) values ('shares', '../escape-attempt')");
    await as(ASHA, "insert into storage.objects (bucket_id, name) values ('shares', 'abcdEFGH1234-_xy')");
    expect(await as(BEN, "delete from storage.objects where bucket_id = 'shares' returning id", [])).toEqual([]);
    expect(await as(ASHA, "delete from storage.objects where bucket_id = 'shares' returning name", [])).toEqual([{ name: "abcdEFGH1234-_xy" }]);
  });

  it("stops one person from filling the storage", async () => {
    const share = "insert into storage.objects (bucket_id, name, metadata) values ('shares', $1, jsonb_build_object('size', $2::bigint))";
    const id = (n: number) => String(n).padStart(16, "0");
    for (let i = 0; i < 10; i++) await as(ASHA, share, [id(i), 10 * 1024 * 1024]);
    await fails(ASHA, share, [id(10), 1]);
    await as(BEN, share, [id(11), 1]);
    await as(ASHA, "delete from storage.objects where bucket_id = 'shares' and name = $1", [id(0)]);
    await as(ASHA, share, [id(12), 1]);
    for (let i = 0; i < 199; i++) await as(BEN, share, [id(100 + i), 1]);
    await fails(BEN, share, [id(400), 1]);
    for (let i = 0; i < 10; i++) await as(BEN, "insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${BEN}/${i}.png`]);
    await fails(BEN, "insert into storage.objects (bucket_id, name) values ('avatars', $1)", [`${BEN}/x.png`]);
    await as("postgres", "delete from storage.objects");
  });

  describe("Edit links", () => {
    const LINK = "abcdEFGH1234-_xy";
    const CODE = "cccccccccccccccccccccc";
    const HASH = createHash("sha256").update(CODE).digest("base64url");
    const start = "select public.start_edit_link($1, $2, 'name', $3, $4)";
    const read = async (after: number, id = LINK) => (await as<{ v: { meta: string | null; n: number; changes: [number, string][] } | null }>("anon", "select public.read_edit_link($1, $2) as v", [id, after]))[0]!.v;
    const add = async (after: number, data: string[], code: string | null = CODE) => (await as<{ v: { n: number; changes: [number, string][] } | null }>("anon", "select public.add_edits($1, $2, $3, $4) as v", [LINK, code, after, data]))[0]!.v;

    it("are made only by signed-in people, and read by anyone who has one", async () => {
      await fails("anon", start, [LINK, HASH, null, "AA"]);
      await as(ASHA, start, [LINK, HASH, null, "AA"]);
      expect(await read(0)).toEqual({ meta: "name", ends: expect.any(String), n: 1, changes: [[1, "AA"]] });
      expect(await read(-1)).toEqual({ meta: "name", ends: expect.any(String), n: 1, changes: [] });
      expect(await read(0, "ZZZZZZZZZZZZZZZZ")).toBeNull();
      await fails("anon", "select * from public.edit_links");
      await fails("anon", "select * from public.edit_changes");
      await fails(BEN, "select * from public.edit_changes");
      expect(await as(BEN, "select id from public.edit_links")).toEqual([]);
      await fails(ASHA, "select edit_hash from public.edit_links");
    });

    it("take changes only with the edit code", async () => {
      await expect(add(1, ["XX"], "wrong")).rejects.toThrow("denied");
      await expect(add(1, ["XX"], null)).rejects.toThrow("denied");
      await fails("anon", "select public.tidy_edits($1, null, 1, 'XX')", [LINK]);
      await fails("anon", "select public.edit_link_for($1, $2)", [LINK, CODE]);
      await fails(ASHA, "select public.edit_link_for($1, $2)", [LINK, CODE]);
      expect((await read(-1))?.n).toBe(1);
      expect(await add(1, ["BB", "CC"])).toEqual({ n: 3, changes: [] });
      // Somebody who hadn't seen those gets them as theirs go in.
      expect(await add(1, ["DD"])).toEqual({ n: 4, changes: [[2, "BB"], [3, "CC"]] });
      await fails("anon", "select public.add_edits($1, $2, 4, array['<b>'])", [LINK, CODE]);
      await fails("anon", "select public.add_edits($1, $2, 4, array[]::text[])", [LINK, CODE]);
    });

    it("are tidied without anyone missing a change", async () => {
      const tidy = async (upto: number, data: string) => (await as<{ v: boolean }>("anon", "select public.tidy_edits($1, $2, $3, $4) as v", [LINK, CODE, upto, data]))[0]!.v;
      expect(await tidy(3, "SNAP")).toBe(true);
      expect(await tidy(2, "LATE")).toBe(false);
      expect(await read(1)).toEqual({ meta: null, ends: null, n: 4, changes: [[3, "SNAP"], [4, "DD"]] });
      expect(await read(3)).toEqual({ meta: null, ends: null, n: 4, changes: [[4, "DD"]] });
      expect(await as("postgres", "select n, bytes from public.edit_links where id = $1", [LINK])).toEqual([{ n: 4, bytes: 6 }]);
    });

    it("have limits, and end when they should", async () => {
      await expect(add(4, Array.from({ length: 12 }, () => "A".repeat(1024 * 1024)))).rejects.toThrow("full");
      await as(BEN, start, ["ended-0000000000", HASH, "2020-01-01T00:00:00Z", "AA"]);
      expect(await read(0, "ended-0000000000")).toBeNull();
      await expect(as(BEN, start, ["big-000000000000", HASH, null, "A".repeat(6 * 1024 * 1024 + 1)])).rejects.toThrow("too big");
      for (let i = 0; i < 50; i++) await as(BEN, start, [`k${i}`.padEnd(16, "-"), HASH, null, "AA"]);
      await expect(as(BEN, start, ["one-too-many----", HASH, null, "AA"])).rejects.toThrow("too many");
    });

    it("last 7 days at most, whatever was asked for", async () => {
      const days = async (asked: string | null) => {
        await as(ASHA, start, ["how-long--------", HASH, asked, "AA"]);
        const [row] = await as<{ days: number }>("postgres", "delete from public.edit_links where id = 'how-long--------' returning (extract(epoch from expires_at - created_at) / 86400)::float as days");
        return Math.round(row!.days);
      };
      expect(await days(null)).toBe(7);
      expect(await days(new Date(Date.now() + 90 * 86_400_000).toISOString())).toBe(7);
      expect(await days(new Date(Date.now() + 86_400_000).toISOString())).toBe(1);
    });

    it("count what they grow by for the person who made them, and for everyone", async () => {
      const mb = "A".repeat(1024 * 1024);
      const tidy = (data: string) => as<{ v: boolean }>("anon", "select public.tidy_edits($1, $2, 4, $3) as v", [LINK, CODE, data]);
      await fails("anon", "select public.edit_room(null, 1)");
      for (const [owner, others] of [[ASHA, 39], [BEN, 299]] as const) {
        await as("postgres", "insert into public.edit_links (id, owner, edit_hash, meta, bytes) values ('grown-----------', $1, $2, 'm', $3)", [owner, HASH, others * 1024 * 1024]);
        await expect(add(4, [mb, mb])).rejects.toThrow("full");
        expect((await tidy(mb + mb))[0]!.v).toBe(false);
        await as("postgres", "delete from public.edit_links where id = 'grown-----------'");
      }
      expect((await read(-1))?.n).toBe(4);
    });

    it("are stopped only by the person who made them", async () => {
      expect(await as(BEN, "delete from public.edit_links where id = $1 returning id", [LINK])).toEqual([]);
      expect(await as(ASHA, "delete from public.edit_links where id = $1 returning id", [LINK])).toEqual([{ id: LINK }]);
      expect(await read(-1)).toBeNull();
      expect(await as("postgres", "select n from public.edit_changes where link = $1", [LINK])).toEqual([]);
      await as(ASHA, start, [LINK, HASH, null, "AA"]);
    });
  });

  it("deletes an account with its profile, feedback and Edit links, and only your own", async () => {
    await fails("anon", "select public.delete_my_account()");
    await as(ASHA, "select public.delete_my_account()");
    expect(await as(ADMIN, "select id from public.profiles where id = $1", [ASHA])).toEqual([]);
    expect(await as("anon", "select id from public.feedback where user_id = $1", [ASHA])).toEqual([]);
    expect(await as(ADMIN, "select id from public.profiles where id = $1", [BEN])).toHaveLength(1);
    expect(await as("postgres", "select id from public.edit_links where owner = $1", [ASHA])).toEqual([]);
    expect(await as("postgres", "select id from public.edit_links where owner = $1", [BEN])).toHaveLength(50);
  });
});
