// Names for what's saved.

const TYPES = {
  "application/pdf": "pdf",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-powerpoint": "ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx",
  "application/epub+zip": "epub",
  "application/zip": "zip",
  "application/json": "json",
  "text/csv": "csv",
  "text/plain": "txt",
  "text/markdown": "md",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "image/heic": "heic",
  "audio/mpeg": "mp3",
  "video/mp4": "mp4",
};
/** Addresses that are a file and not a page. */
export const FILE_URL = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|csv|tsv|txt|md|epub|zip|json|png|jpe?g|webp|gif|svg|heic|mp3|wav|mp4)$/i;

/** Leave to fetch from the file's own site and no other. Has to be asked for during the click itself. */
export const sitesOf = (url) => (/^https?:/.test(url) ? [`${new URL(url).protocol}//${new URL(url).hostname}/*`] : []);

export const clean = (s) =>
  s
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\ufeff]/g, "") // eslint-disable-line no-control-regex
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");

const decode = (s) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The name the server gives it, or the end of its address, always with an ending that fits. */
export function nameFor(url, disposition, type, given) {
  const star = /filename\*\s*=\s*(?:utf-8|iso-8859-1)?'[^']*'([^;]+)/i.exec(disposition ?? "")?.[1];
  const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(disposition ?? "");
  const last = url.startsWith("http") ? decode(new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "") : "";
  const name = clean(given || (star && decode(star.trim())) || plain?.[1]?.replace(/\\(.)/g, "$1") || plain?.[2]?.trim() || last) || "Saved file";
  const ext = TYPES[(type ?? "").split(";")[0].trim().toLowerCase()];
  const short = name.length > 150 ? name.slice(0, 140) + (/\.\w{1,8}$/.exec(name)?.[0] ?? "") : name;
  return ext && !/\.\w{1,8}$/.test(short) ? `${short}.${ext}` : short;
}
