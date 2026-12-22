import { z } from "zod";

/** Where a file's bytes live: OPFS or IndexedDB in a browser, the library folder on disk in the Mac app. */
export const storageKind = z.enum(["opfs", "idb", "disk"]);
export type StorageKind = z.infer<typeof storageKind>;

export const fileRecordSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  formatId: z.string(),
  /** Browser-reported MIME type at import time; informational only. */
  mime: z.string(),
  size: z.number().int().nonnegative(),
  /** SHA-256 hex of the contents; null when the file was too large to hash. */
  sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  /** Shown when the name and contents disagree. */
  detectionWarning: z.string().optional(),
  folderId: z.string().nullable(),
  createdAt: z.number(),
  modifiedAt: z.number(),
  /** File's own lastModified at import, when the browser reported one. */
  originalModifiedAt: z.number().nullable(),
  openedAt: z.number().nullable(),
  starred: z.boolean(),
  /** Labels the person gave it, without "#". */
  tags: z.array(z.string().min(1).max(40)).max(20).optional(),
  /** Shown under Your templates in the Template Studio; using it makes a copy. */
  template: z.boolean().optional(),
  /** A spreadsheet's dashboard (widgets and filter). Checked by the web app's dashboard module, not here. */
  dashboard: z.unknown().optional(),
  trashedAt: z.number().nullable(),
  /** Archived: kept, but hidden from Home, Library, Recent, Starred and search until restored. */
  archivedAt: z.number().nullable().optional(),
  storage: storageKind,
  /** "crate" when Crate created the file (new document, edited copy); such files are saved in place. */
  origin: z.enum(["import", "crate"]).optional(),
});

export type FileRecord = z.infer<typeof fileRecordSchema>;

export const folderSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  parentId: z.string().nullable(),
  createdAt: z.number(),
  trashedAt: z.number().nullable(),
  /** Archived folders, and everything in them, are hidden from the usual views until restored. */
  archivedAt: z.number().nullable().optional(),
});

export type Folder = z.infer<typeof folderSchema>;

/** Limits applied during import. */
export const HASH_LIMIT_BYTES = 256 * 1024 * 1024;
export const MAX_FILES_PER_IMPORT = 500;
