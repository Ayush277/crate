import { describe, expect, it } from "vitest";
import { justAsks, pageSql } from "./database";

const table = { name: 'odd "name"', columns: [{ name: "Shop", type: "TEXT" }, { name: "Paid", type: "REAL" }], view: false, sql: "", count: 2 };
describe("questions to a database", () => {
  it("lets one question through", () => {
    expect(justAsks("SELECT * FROM a;")).toBe("SELECT * FROM a");
    expect(justAsks("with x as (select 1) select * from x")).not.toBeNull();
    expect(justAsks("select 'delete from a; drop b' as words")).not.toBeNull();
  });
  it("stops anything that isn't one", () => {
    for (const q of ["DELETE FROM a", "select 1; drop table a", "PRAGMA table_info(a)", "with x as (select 1) insert into a select * from x", "attach 'b.db' as b"]) expect(justAsks(q), q).toBeNull();
  });
  it("quotes names and searches for signs as they are", () => {
    const { sql, params } = pageSql(table, { find: "50%", by: "Paid", down: true, from: 100, size: 50 });
    expect(sql).toContain('FROM "odd ""name"""');
    expect(sql).toMatch(/ORDER BY "Paid" DESC LIMIT 50 OFFSET 100$/);
    expect(params).toEqual(["%50\\%%", "%50\\%%"]);
  });
});
