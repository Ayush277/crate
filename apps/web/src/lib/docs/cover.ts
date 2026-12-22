import { Extension } from "@tiptap/core";

/**
 * A banner across the top of a document, a page icon, and pinned files shown under them, as in
 * Notion. Stored in the document; Word and Markdown exports leave them out.
 */
export const CoverAttribute = Extension.create({
  name: "docCover",
  addGlobalAttributes() {
    return [{ types: ["doc"], attributes: { cover: { default: null, rendered: false }, pageIcon: { default: null, rendered: false }, pinnedFiles: { default: null, rendered: false } } }];
  },
});

export * from "./cover-data";
