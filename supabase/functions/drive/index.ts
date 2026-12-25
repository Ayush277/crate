/**
 * Keeps Google Drive sync connected, so nobody has to press Reconnect.
 *
 * Google only gives lasting access to something that can hold the client secret, which a web page can't.
 * This function holds it and does two things for someone signed in to Crate: trades Google's sign-in code
 * for access, and renews that access when it runs out. It never sees a file and stores nothing: the
 * lasting key goes back to the person's own device, locked so only this function can use it, and only for
 * the same Crate account.
 *
 * Set up once: deploy it as "drive", then add the secret GOOGLE_CLIENT_SECRET (from the "Crate web"
 * client in Google Cloud). Without the secret it answers "not ready" and Crate connects the older way.
 */
const CLIENT_ID = Deno.env.get("GOOGLE_CLIENT_ID") ?? "1037182807660-s975pj9oeak9l2h4cisq6em45o1lsdcl.apps.googleusercontent.com";
const SECRET = (Deno.env.get("GOOGLE_CLIENT_SECRET") ?? "").trim();
const SCOPE = "https://www.googleapis.com/auth/drive.file";
const IV = 12;

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store",
  "Content-Type": "application/json",
};
const say = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });

const utf8 = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function lockKey(): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", utf8.encode(SECRET), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(0), info: utf8.encode("crate drive keep 1") }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
async function lock(text: string, user: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8.encode(user) }, await lockKey(), utf8.encode(text)));
  const all = new Uint8Array(IV + sealed.length);
  all.set(iv);
  all.set(sealed, IV);
  return b64(all);
}
async function unlock(data: string, user: string): Promise<string | null> {
  try {
    const all = unb64(data);
    const open = await crypto.subtle.decrypt({ name: "AES-GCM", iv: all.slice(0, IV), additionalData: utf8.encode(user) }, await lockKey(), all.slice(IV));
    return new TextDecoder().decode(open);
  } catch {
    return null;
  }
}

/** The Crate account asking, checked with Supabase itself. */
async function whoAsks(req: Request): Promise<string | null> {
  const auth = req.headers.get("authorization");
  const apikey = req.headers.get("apikey") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!auth) return null;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, { headers: { Authorization: auth, apikey } });
  if (!res.ok) return null;
  const user = (await res.json()) as { id?: string };
  return user.id ?? null;
}

interface GoogleAnswer {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  error?: string;
}
async function askGoogle(fields: Record<string, string>): Promise<GoogleAnswer> {
  const res = await fetch("https://oauth2.googleapis.com/token", { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: SECRET, ...fields }) });
  return (await res.json().catch(() => ({ error: `google ${res.status}` }))) as GoogleAnswer;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method === "GET") return say(200, { ready: SECRET.length > 0 });
  if (req.method !== "POST") return say(405, { error: "method" });
  if (!SECRET) return say(503, { error: "not ready" });
  try {
    const user = await whoAsks(req);
    if (!user) return say(401, { error: "sign in" });
    const ask = (await req.json().catch(() => ({}))) as { code?: unknown; verifier?: unknown; redirect?: unknown; keep?: unknown };

    if (typeof ask.keep === "string") {
      const refresh = await unlock(ask.keep, user);
      if (!refresh) return say(410, { error: "ended" });
      const g = await askGoogle({ grant_type: "refresh_token", refresh_token: refresh });
      // Google says this when the person removed Crate's access, or it wasn't used for months.
      if (g.error === "invalid_grant") return say(410, { error: "ended" });
      if (!g.access_token) return say(502, { error: "google" });
      return say(200, { access: g.access_token, expiresIn: g.expires_in ?? 3600 });
    }

    if (typeof ask.code !== "string" || typeof ask.verifier !== "string" || typeof ask.redirect !== "string") return say(400, { error: "bad request" });
    const g = await askGoogle({ grant_type: "authorization_code", code: ask.code, code_verifier: ask.verifier, redirect_uri: ask.redirect });
    if (!g.access_token) return say(502, { error: "google" });
    // Google still answers when the Drive box wasn't ticked, with access that can't be used.
    if (!(g.scope ?? "").split(" ").includes(SCOPE)) return say(403, { error: "access_denied" });
    return say(200, { access: g.access_token, expiresIn: g.expires_in ?? 3600, keep: g.refresh_token ? await lock(g.refresh_token, user) : null });
  } catch {
    return say(500, { error: "failed" });
  }
});
