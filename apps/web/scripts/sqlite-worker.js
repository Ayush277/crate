/* global importScripts, initSqlJs */
// A database file, opened as a copy in memory and only ever read. Runs in a worker, so a slow question
// can be stopped by ending it (src/lib/database/database.ts).
importScripts("sql-wasm-browser.js");
let db = null;
const ready = initSqlJs({ locateFile: (f) => f });
const quote = (n) => `"${n.replace(/"/g, '""')}"`;
const plain = (v) => (v instanceof Uint8Array ? `(${v.length.toLocaleString("en")} bytes)` : v);

function rows(sql, params, limit) {
  const s = db.prepare(sql, params);
  try {
    const out = [];
    let more = false;
    while (s.step()) {
      if (out.length >= limit) {
        more = true;
        break;
      }
      out.push(s.get().map(plain));
    }
    return { columns: s.getColumnNames(), rows: out, more };
  } finally {
    s.free();
  }
}

const jobs = {
  open({ bytes }) {
    const b = new Uint8Array(bytes);
    // A file left in "write-ahead" mode expects a second file beside it. Read it as an ordinary one.
    if (b[18] === 2) b[18] = b[19] = 1;
    db = new SQL.Database(b);
    db.exec("PRAGMA query_only = 1; PRAGMA trusted_schema = 0;");
    const list = rows("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite\\_%' ESCAPE '\\' ORDER BY type, name", [], 500).rows;
    return list.map(([name, type, sql]) => {
      try {
        return { name, view: type === "view", sql: sql ?? "", columns: rows(`PRAGMA table_info(${quote(name)})`, [], 2000).rows.map((r) => ({ name: String(r[1]), type: String(r[2] ?? "") })), count: rows(`SELECT count(*) FROM ${quote(name)}`, [], 1).rows[0][0] };
      } catch (e) {
        return { name, view: type === "view", sql: sql ?? "", columns: [], count: 0, problem: String(e.message ?? e) };
      }
    });
  },
  run: ({ sql, params, limit }) => rows(sql, params ?? [], limit),
};
let SQL;
onmessage = async (e) => {
  const { id, job } = e.data;
  try {
    SQL ??= await ready;
    postMessage({ id, ok: jobs[job](e.data) });
  } catch (err) {
    postMessage({ id, error: String((err && err.message) || err) });
  }
};
