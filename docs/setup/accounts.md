# Setting up accounts (Sign in with Google)

Crate works fully without accounts. Accounts add an optional profile (name, what you do, organisation, bio, website and a picture or animated GIF) and public star-and-comment feedback. They need an account service; Crate uses [Supabase](https://supabase.com) on its free plan, with Google as the only way to sign in. Decision 0072 in [the decision log](../decisions/README.md) explains the choices.

Until the two settings in step 6 exist, every copy of Crate says "Accounts aren't set up on this copy of Crate", shows no sign-in button and keeps every feature open. Once they exist, guests can open two files and sign up free for the rest (decision 0073).

## What it costs

Nothing on Supabase's free plan, which is generous for this: profiles and feedback are a few rows each and pictures are capped at 2 MB. Check [Supabase's pricing page](https://supabase.com/pricing) for the current limits. Free projects pause after a week with no activity and can be resumed from the dashboard. Google's sign-in is free.

## 1. Create the Supabase project

1. Sign in at [supabase.com](https://supabase.com) and create a project (any region; a strong database password you keep somewhere safe).
2. In **Project Settings → API**, note the **Project URL** (`https://<project>.supabase.co`) and the **anon public** key. The anon key is meant to be public: it goes into the website, and the database rules decide what it can do. Never put the `service_role` key anywhere in Crate.

## 2. Create the database tables

Open **SQL Editor** and run each file in [`supabase/migrations`](../../supabase/migrations) in name order: first `20261212000000_accounts.sql`, then `20261213000000_short_links.sql`. They create:

- `profiles`: one per person, readable by everyone, editable only by its owner;
- `feedback`: one per person (1–5 stars, liked features, an optional comment up to 500 characters), allowed only for people with a name and a picture;
- `admins`: people who can hide or delete feedback;
- the public `avatars` storage bucket (PNG, JPEG, GIF, WebP; 2 MB), where each person can only write in their own folder;
- `delete_my_account()`, used by **Delete account** in Crate;
- the public `shares` bucket for short links (10 MB each): files are encrypted in the browser before upload and the key stays in the link, so the bucket holds bytes nobody can read without it. Only signed-in people add files, and only the maker can delete one.

The same file runs in Crate's tests (`npx vitest run supabase`) against a local Postgres, so the rules are checked before they reach you.

## 3. Create a Google sign-in client

1. In [Google Cloud Console](https://console.cloud.google.com), create (or pick) a project.
2. **APIs & Services → OAuth consent screen**: choose *External*, give the app name "Crate", a support email and the website address. The scopes Supabase asks for (`openid`, `email`, `profile`) are the basic ones and need no review.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**: type *Web application*.
   - **Authorised redirect URI**: `https://<project>.supabase.co/auth/v1/callback`
4. Copy the **Client ID** and **Client secret**.

## 4. Turn Google on in Supabase

**Authentication → Sign In / Providers → Google**: enable it and paste the client ID and secret. The secret stays in Supabase; it never goes into Crate.

## 5. Tell Supabase where Crate lives

**Authentication → URL Configuration**:

- **Site URL**: `https://crate-eight-phi.vercel.app` (or your own address)
- **Redirect URLs**: add
  - `https://crate-eight-phi.vercel.app/app/account/`
  - `http://localhost:3100/app/account/` for local development

## 6. Give Crate the two public settings

In Vercel (**Project → Settings → Environment Variables**), add for Production and Preview:

| Name | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the anon public key |

Redeploy. The values are built into the website, which is why only the public anon key belongs here. For local development, put the same two lines in `apps/web/.env.local` (git ignores it).

## 7. Make yourself an admin

Sign in to Crate once, then in Supabase's SQL Editor:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'you@example.com';
```

Your Account page then shows **Moderate feedback**, where you can hide, show or delete any feedback. Hidden feedback disappears from the website and from the totals.

## What people's data looks like

- **Stored by Supabase:** the Google account's id and email (email is never shown to others), the profile, pictures and feedback.
- **Public:** the profile (name, what you do, organisation, bio, website, picture) and feedback that isn't hidden.
- **Never sent:** files, file names, search text, annotations, AI keys. Keys for Claude stay in the browser where they were added.
- **Delete account** removes the person's pictures, profile, feedback and sign-in from Supabase.

## The Mac app

The Mac app doesn't offer sign-in yet: Google's sign-in returns to a web address, and the app has no safe way to receive it without extra permissions. Its Settings says to sign in on the website for now.
