/**
 * Google Drive for sync: sign-in for Drive access, and the few Drive calls sync needs.
 *
 * Access uses Google's browser sign-in (OAuth, token in the address fragment) with the `drive.file`
 * permission, so Crate can only see files it created itself: the "Crate" folder in the person's Drive.
 * The token lasts about an hour and is kept in this tab's memory only. It's renewed quietly when Google
 * allows it, otherwise the person clicks Reconnect.
 *
 * Uses the same web client ID as Crate's Google sign-in (public, not a secret) unless
 * NEXT_PUBLIC_GOOGLE_CLIENT_ID names another. Its Google Cloud project needs the Drive API on and `<site>/drive-auth/` as an authorised redirect address.
 */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "1037182807660-s975pj9oeak9l2h4cisq6em45o1lsdcl.apps.googleusercontent.com";
export const driveSyncSetUp = GOOGLE_CLIENT_ID.length > 0;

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

let token: DriveToken | null = null;

export function currentToken(): DriveToken | null {
  return token && token.expiresAt > Date.now() + 60_000 ? token : null;
}

export function forgetToken() {
  token = null;
}

function authUrl(state: string, hint: string | null, silent: boolean) {
  const q = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `${location.origin}/drive-auth/`,
    response_type: "token",
    scope: SCOPE,
    include_granted_scopes: "true",
    state,
  });
  if (hint) q.set("login_hint", hint);
  if (silent) q.set("prompt", "none");
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

interface AuthReply {
  type: typeof AUTH_MESSAGE;
  state: string;
  access?: string;
  expiresIn?: number;
  error?: string;
}

/**
 * Google's sign-in window cuts the link back to the window that opened it, so the reply comes over a
 * BroadcastChannel, which reaches every Crate window on this computer.
 */
function waitForReply(state: string, ms: number, cleanup: () => void): Promise<DriveToken> {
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
      if (d.access && d.expiresIn) {
        const t = { access: d.access, expiresAt: Date.now() + d.expiresIn * 1000 };
        token = t;
        done(() => resolve(t));
      } else done(() => reject(new DriveAuthError(d.error === "access_denied" ? "Google Drive access wasn't allowed." : "Couldn't connect to Google Drive.")));
    };
    const timer = setTimeout(() => done(() => reject(new DriveAuthError("Google didn't answer in time."))), ms);
  });
}

/**
 * Asks Google for Drive access. `interactive` opens Google's window (call it from a click so it isn't
 * blocked); otherwise it tries quietly in a hidden frame, which works when access was given before.
 */
export async function connectDrive({ interactive, hint }: { interactive: boolean; hint: string | null }): Promise<DriveToken> {
  if (!driveSyncSetUp) throw new DriveAuthError("Google Drive sync isn't set up on this copy of Crate.");
  const state = crypto.randomUUID();
  if (interactive) {
    const w = 520;
    const h = 640;
    const popup = window.open(authUrl(state, hint, false), "crate-drive", `popup,width=${w},height=${h},left=${Math.round(screenX + (outerWidth - w) / 2)},top=${Math.round(screenY + (outerHeight - h) / 2)}`);
    if (!popup) throw new DriveAuthError("Your browser blocked Google's window. Allow pop-ups for Crate and try again.");
    return waitForReply(state, 5 * 60_000, () => {});
  }
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.src = authUrl(state, hint, true);
  document.body.appendChild(frame);
  return waitForReply(state, 12_000, () => frame.remove());
}

async function call(path: string, init: RequestInit = {}, base = API): Promise<Response> {
  const t = currentToken();
  if (!t) throw new DriveAuthError("Google Drive needs reconnecting.");
  const res = await fetch(`${base}${path}`, { ...init, headers: { ...(init.headers ?? {}), Authorization: `Bearer ${t.access}` } });
  if (res.status === 401) {
    forgetToken();
    throw new DriveAuthError("Google Drive needs reconnecting.");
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
    const params = new URLSearchParams({ q, fields: "nextPageToken,files(id,name,appProperties)", pageSize: "1000", spaces: "drive" });
    if (page) params.set("pageToken", page);
    const res = (await (await call(`/files?${params}`)).json()) as { files: DriveFile[]; nextPageToken?: string };
    out.push(...res.files);
    page = res.nextPageToken;
  } while (page);
  return out;
}

/** The "Crate" folder in My Drive, made on first use. */
export async function ensureFolder(): Promise<string> {
  const found = await list(`name='${esc(FOLDER_NAME)}' and mimeType='${FOLDER_MIME}' and trashed=false and 'root' in parents`);
  if (found[0]) return found[0].id;
  const res = await call("/files?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_MIME, parents: ["root"] }) });
  return ((await res.json()) as { id: string }).id;
}

export async function findByName(folderId: string, name: string): Promise<DriveFile | null> {
  return (await list(`name='${esc(name)}' and '${folderId}' in parents and trashed=false`))[0] ?? null;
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
  const t = currentToken();
  if (!t) throw new DriveAuthError("Google Drive needs reconnecting.");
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
