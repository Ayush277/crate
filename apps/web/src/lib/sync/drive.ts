/**
 * Google Drive for sync: sign-in for Drive access, and the few Drive calls sync needs.
 *
 * Access uses Google's browser sign-in (OAuth, token in the address fragment) with the `drive.file`
 * permission, so Crate can only see files it created itself: the "Crate" folder in the person's Drive.
 * Access lasts about an hour and is kept in this browser for the Crate account it belongs to, so every
 * tab shares it. Where Crate's Drive function is set up it's renewed from then on without asking
 * (see keep.ts); otherwise quietly when Google allows it, and failing that the person clicks Reconnect.
 *
 * Uses the same web client ID as Crate's Google sign-in (public, not a secret) unless
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID names another. Its Google Cloud project needs the Drive API on and `<site>/drive-auth/` as an authorised redirect address.
 *
 * In the Mac app, Google opens in the person's own browser and the answer comes back sealed (see handover.ts).
 */
import { listenDesktop, onDesktop, takeDrive } from "@/lib/desktop/native";
import { driveSyncSetUp, GOOGLE_CLIENT_ID } from "./client-id";
import { checkLasting, KeepEnded, keptFor, renewKept, setKept, takeVerifier, tradeCode, type Granted } from "./keep";
import { askFromMac, MAC_DRIVE_RETURN, type DriveAnswer } from "./handover";


const SCOPE = "https://www.googleapis.com/auth/drive.file";
const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const FOLDER_NAME = "Crate";
const FOLDER_MIME = "application/vnd.google-apps.folder";
export const AUTH_MESSAGE = "crate:drive-auth";

export class DriveAuthError extends Error {}
export class DriveError extends Error {}

export interface DriveToken {
  access: string;
  expiresAt: number;
}

const TOKEN_KEY = "crate.drive.token";
const RETURN_KEY = "crate.drive.return";

let token: DriveToken | null = null;
/** The Crate account whose Drive this is: one person's access must never be used for another's library. */
let owner: string | null = null;

export function setDriveOwner(userId: string | null) {
  if (owner === userId) return;
  owner = userId;
  token = null;
  if (userId && driveSyncSetUp) void checkLasting();
}

function keepToken(t: DriveToken | null, whose = owner) {
  token = t;
  try {
    if (t && whose) localStorage.setItem(TOKEN_KEY, JSON.stringify({ ...t, owner: whose }));
    else if (!t) localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage blocked: it lasts until the page is refreshed.
  }
}

const fresh = (t: DriveToken | null) => !!t && t.expiresAt > Date.now() + 60_000;

export function currentToken(): DriveToken | null {
  if (!fresh(token)) {
    try {
      const t = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? "null") as (DriveToken & { owner: string }) | null;
      if (t && t.owner === owner && typeof t.access === "string" && typeof t.expiresAt === "number") token = { access: t.access, expiresAt: t.expiresAt };
    } catch {
      // Unreadable: ask Google again.
    }
  }
  return fresh(token) ? token : null;
}

export function forgetToken() {
  keepToken(null);
}

/** Turning sync off here: the lasting access goes too. */
export function forgetDrive() {
  keepToken(null);
  setKept(null, null);
}

/** Whether access can be renewed here without anyone clicking. */
export const staysConnected = () => keptFor(owner) !== null;

function grant(g: Granted, whose = owner): DriveToken {
  const t = { access: g.access, expiresAt: Date.now() + g.expiresIn * 1000 };
  keepToken(t, whose);
  if (g.keep) setKept(whose, g.keep);
  return t;
}

const refused = () => new DriveAuthError("Google Drive access wasn't allowed. Press Reconnect, and tick the Google Drive box if there is one.");

let renewing: Promise<DriveToken> | null = null;
/** Renews lasting access. Several calls at once share one renewal. */
function renew(): Promise<DriveToken> {
  const keep = keptFor(owner);
  if (!keep) return Promise.reject(new DriveAuthError("Google Drive needs reconnecting."));
  renewing ??= renewKept(keep)
    .then((g) => grant(g))
    .catch((e: unknown) => {
      if (!(e instanceof KeepEnded)) throw new DriveError(navigator.onLine ? "Google Drive couldn't be reached. Sync will try again shortly." : "You're offline. Sync carries on when you're back.");
      setKept(null, null);
      throw new DriveAuthError("Google Drive needs reconnecting.");
    })
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

/**
 * On a phone, and in Crate installed as an app, a second window can't always answer the first one, so
 * Google opens in this same window and comes back to the page it left.
 */
const sameWindow = () => matchMedia("(display-mode: standalone), (pointer: coarse) and (max-width: 767px), (pointer: coarse) and (max-height: 500px)").matches;

/** Back from Google in the same window: keeps the access and says which page to return to. */
export async function finishInSameWindow(state: string, answer: DriveAnswer): Promise<string | null> {
  interface Left {
    state: string;
    path: string;
    owner: string | null;
    verifier?: string;
  }
  let back: Left | null;
  try {
    back = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? "null") as Left | null;
  } catch {
    return null;
  }
  if (!back || back.state !== state || !back.path.startsWith("/app/")) return null;
  sessionStorage.removeItem(RETURN_KEY);
  try {
    if (answer.code && back.verifier) grant(await tradeCode(answer.code, back.verifier, `${location.origin}/drive-auth/`), back.owner);
    else if (answer.access) grant({ access: answer.access, expiresIn: answer.expiresIn ?? 3600 }, back.owner);
  } catch {
    // Back in Crate, sync says it needs reconnecting.
  }
  return back.path;
}

function authUrl(state: string, hint: string | null, { silent = false, back = `${location.origin}/drive-auth/`, challenge }: { silent?: boolean; back?: string; challenge?: string | undefined } = {}) {
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: back,
    response_type: challenge ? "code" : "token",
    scope: SCOPE,
    include_granted_scopes: "true",
    state,
  });
  if (hint) q.set("login_hint", hint);
  if (silent) q.set("prompt", "none");
  if (challenge) {
    q.set("code_challenge", challenge);
    q.set("code_challenge_method", "S256");
    // Google only gives lasting access together with its consent page.
    q.set("access_type", "offline");
    q.set("prompt", "consent");
  }
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

interface AuthReply extends DriveAnswer {
  type: typeof AUTH_MESSAGE;
  state: string;
}

/** Keeps the access Google gave, or explains why there is none. */
async function settle(d: DriveAnswer, verifier: string | undefined, redirect: string): Promise<DriveToken> {
  if (d.code && verifier) {
    try {
      return grant(await tradeCode(d.code, verifier, redirect));
    } catch (e) {
      throw e instanceof KeepEnded ? refused() : new DriveAuthError("Couldn't finish connecting Google Drive. Press Reconnect to try again.");
    }
  }
  if (!d.access || !d.expiresIn) throw d.error === "access_denied" ? refused() : new DriveAuthError("Couldn't connect to Google Drive.");
  return grant({ access: d.access, expiresIn: d.expiresIn });
}

/**
 * Google's sign-in window cuts the link back to the window that opened it, so the reply comes over a
 * BroadcastChannel, which reaches every Crate window on this computer.
 */
function waitForReply(state: string, ms: number, cleanup: () => void, verifier?: string): Promise<DriveToken> {
  return new Promise((resolve, reject) => {
    const ch = new BroadcastChannel(AUTH_MESSAGE);
    const done = (fn: () => void) => {
      clearTimeout(timer);
      ch.close();
      cleanup();
      fn();
    };
    ch.onmessage = (e: MessageEvent) => {
      const d = e.data as AuthReply;
      if (d?.type !== AUTH_MESSAGE || d.state !== state) return;
      done(() => void settle(d, verifier, `${location.origin}/drive-auth/`).then(resolve, reject));
    };
    const timer = setTimeout(() => done(() => reject(new DriveAuthError("Google didn't answer in time."))), ms);
  });
}

/** The Mac app's wait for the browser: opening Google again, or giving up. */
let waiting: { url: string; stop: () => void } | null = null;
export function openDriveSignInAgain() {
  if (waiting) location.assign(waiting.url);
}
export function stopWaitingForDrive() {
  waiting?.stop();
}

/** The Mac app: Google opens in the default browser, and its answer comes back through a link only this window can read. */
async function connectFromMac(hint: string | null): Promise<DriveToken> {
  const { state, open } = await askFromMac();
  await takeDrive(); // An answer to an earlier try is no use now.
  const lasting = takeVerifier();
  const url = authUrl(state, hint, { back: MAC_DRIVE_RETURN, challenge: lasting?.challenge });
  return new Promise((resolve, reject) => {
    const finish = (fn: () => void) => {
      clearTimeout(timer);
      off();
      waiting = null;
      fn();
    };
    const look = async () => {
      const data = await takeDrive().catch(() => null);
      const answer = data ? await open(data) : null;
      if (!answer) return;
      finish(() => void settle(answer, lasting?.verifier, MAC_DRIVE_RETURN).then(resolve, reject));
    };
    const off = listenDesktop({ drive: () => void look() });
    const timer = setTimeout(() => finish(() => reject(new DriveAuthError("Google didn't answer in time."))), 5 * 60_000);
    waiting = { url, stop: () => finish(() => reject(new DriveAuthError("Google Drive wasn't connected."))) };
    // The Mac app sends web addresses to the default browser and stays where it is.
    location.assign(url);
  });
}

/**
 * Asks Google for Drive access. `interactive` opens Google's window (call it from a click so it isn't
 * blocked); otherwise it tries quietly in a hidden frame, which works when access was given before.
 */
export async function connectDrive({ interactive, hint }: { interactive: boolean; hint: string | null }): Promise<DriveToken> {
  if (!driveSyncSetUp) throw new DriveAuthError("Google Drive sync isn't set up on this copy of Crate.");
  if (!interactive && staysConnected()) return renew();
  if (onDesktop()) {
    // Google can't be asked quietly from the app, so only a click can renew its access.
    if (!interactive) throw new DriveAuthError("Google Drive needs reconnecting.");
    return connectFromMac(hint);
  }
  const state = crypto.randomUUID();
  const lasting = interactive ? takeVerifier() : null;
  if (interactive && sameWindow()) {
    sessionStorage.setItem(RETURN_KEY, JSON.stringify({ state, path: location.pathname + location.search, owner, verifier: lasting?.verifier }));
    location.assign(authUrl(state, hint, { challenge: lasting?.challenge }));
    return new Promise(() => {}); // This page is going away.
  }
  if (interactive) {
    const w = 520;
    const h = 640;
    const popup = window.open(authUrl(state, hint, { challenge: lasting?.challenge }), "crate-drive", `popup,width=${w},height=${h},left=${Math.round(screenX + (outerWidth - w) / 2)},top=${Math.round(screenY + (outerHeight - h) / 2)}`);
    if (!popup) throw new DriveAuthError("Your browser blocked Google's window. Allow pop-ups for Crate and try again.");
    return waitForReply(state, 5 * 60_000, () => {}, lasting?.verifier);
  }
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = authUrl(state, hint, { silent: true });
  document.body.appendChild(frame);
  return waitForReply(state, 12_000, () => frame.remove());
}

async function call(path: string, init: RequestInit = {}, base = API): Promise<Response> {
  // A long first sync can outlast an hour of access: it's renewed on the way when it can be.
  const send = async (t: DriveToken) => fetch(`${base}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t.access}` } });
  let res = await send(currentToken() ?? (await renew()));
  if (res.status === 401) {
    forgetToken();
    res = await send(await renew());
    if (res.status === 401) throw new DriveAuthError("Google Drive needs reconnecting.");
  }
  if (res.status === 403) {
    const body = await res.text().catch(() => "");
    if (/storageQuotaExceeded/i.test(body)) throw new DriveError("Your Google Drive is full.");
    if (/accessNotConfigured|SERVICE_DISABLED/.test(body)) throw new DriveError("Google Drive isn't switched on for Crate yet. Your files are safe on this device.");
    if (/rateLimit/i.test(body)) throw new DriveError("Google Drive is busy. Sync will try again shortly.");
    throw new DriveError("Google Drive refused the request.");
  }
  if (!res.ok) throw new DriveError(`Google Drive answered ${res.status}.`);
  return res;
}

export interface DriveFile {
  id: string;
  name: string;
  appProperties?: Record<string, string>;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

async function list(q: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let page: string | undefined;
  do {
    const params = new URLSearchParams({ q, fields: "nextPageToken,files(id,name,appProperties)", orderBy: "createdTime", pageSize: "1000", spaces: "drive" });
    if (page) params.set("pageToken", page);
    const res = (await (await call(`/files?${params}`)).json()) as { files: DriveFile[]; nextPageToken?: string };
    out.push(...res.files);
    page = res.nextPageToken;
  } while (page);
  return out;
}

/** The "Crate" folder in Google Drive, made on first use. The oldest, if there are two, so every device picks the same one. */
export async function ensureFolder(): Promise<string> {
  const found = await list(`name='${esc(FOLDER_NAME)}' and mimeType='${FOLDER_MIME}' and trashed=false`);
  if (found[0]) return found[0].id;
  const res = await call("/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, parents: ["root"] }) });
  return ((await res.json()) as { id: string }).id;
}

/** Everything in Crate's folder, oldest first. */
export async function listFolder(folderId: string): Promise<DriveFile[]> {
  return list(`'${esc(folderId)}' in parents and trashed=false`);
}

/** The email of the Google account in use, so two devices on different accounts can be told apart. */
export async function driveAccount(): Promise<string | null> {
  try {
    return ((await (await call("/about?fields=user(emailAddress)")).json()) as { user?: { emailAddress?: string } }).user?.emailAddress ?? null;
  } catch {
    return null;
  }
}

export async function download(id: string): Promise<Blob> {
  return (await call(`/files/${id}?alt=media`)).blob();
}

/** Creates a file (no id) or replaces one's contents and details, with a resumable upload. */
export async function upload(data: Blob, meta: { id?: string; name: string; mime: string; folderId: string; appProperties?: Record<string, string> }): Promise<string> {
  const body: Record<string, unknown> = { name: meta.name, mimeType: meta.mime || "application/octet-stream" };
  if (meta.appProperties) body.appProperties = meta.appProperties;
  if (!meta.id) body.parents = [meta.folderId];
  const start = await call(meta.id ? `/files/${meta.id}?uploadType=resumable&fields=id` : `/files?uploadType=resumable&fields=id`, {
    method: meta.id ? "PATCH" : "POST",
    headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": body.mimeType as string, "X-Upload-Content-Length": String(data.size) },
    body: JSON.stringify(body),
  }, UPLOAD);
  const session = start.headers.get("Location");
  if (!session) throw new DriveError("Google Drive didn't start the upload.");
  const t = currentToken() ?? (await renew());
  const res = await fetch(session, { method: "PUT", headers: { Authorization: `Bearer ${t.access}` }, body: data });
  if (res.status === 401) {
    forgetToken();
    throw new DriveAuthError("Google Drive needs reconnecting.");
  }
  if (!res.ok) throw new DriveError(`Google Drive answered ${res.status} to an upload.`);
  return ((await res.json()) as { id: string }).id;
}

/** Renames a Drive file without sending its contents again. */
export async function rename(id: string, name: string): Promise<void> {
  await call(`/files/${id}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
}

/** Moves a Drive file to Drive's bin (recoverable there for 30 days). */
export async function trash(id: string): Promise<void> {
  try {
    await call(`/files/${id}?fields=id`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  } catch (e) {
    if (e instanceof DriveError && /404/.test(e.message)) return;
    throw e;
  }
}
