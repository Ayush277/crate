// Files on their way to Crate, kept in this browser until Crate has them.

/** @type {Promise<IDBDatabase> | null} */
let db = null;
const open = () =>
  (db ??= new Promise((resolve, reject) => {
    const r = indexedDB.open("crate-waiting", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("files", { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => {
      db = null;
      reject(r.error);
    };
  }));

const run = async (mode, work) => {
  const tx = (await open()).transaction("files", mode);
  const request = work(tx.objectStore("files"));
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("This browser wouldn't keep the file."));
  });
};

export const add = (item) => run("readwrite", (s) => s.put(item));
export const get = (id) => run("readonly", (s) => s.get(id));
export const remove = (id) => run("readwrite", (s) => s.delete(id));
export const clear = () => run("readwrite", (s) => s.clear());
export const all = () => run("readonly", (s) => s.getAll());
export const count = () => run("readonly", (s) => s.count());
