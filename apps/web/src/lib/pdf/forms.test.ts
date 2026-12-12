import { PDFDocument } from "@cantoo/pdf-lib";
import { describe, expect, it } from "vitest";
import { fillForm, formatBytes, readForm, tidy } from "./forms";

async function sampleForm(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([400, 400]);
  const form = doc.getForm();
  form.createTextField("name").addToPage(page, { x: 20, y: 340, width: 200, height: 20 });
  const agree = form.createCheckBox("agree");
  agree.addToPage(page, { x: 20, y: 300, width: 14, height: 14 });
  const city = form.createDropdown("city");
  city.addOptions(["Delhi", "Mumbai"]);
  city.addToPage(page, { x: 20, y: 260, width: 120, height: 20 });
  const size = form.createRadioGroup("size");
  size.addOptionToPage("S", page, { x: 20, y: 220, width: 14, height: 14 });
  size.addOptionToPage("L", page, { x: 50, y: 220, width: 14, height: 14 });
  const locked = form.createTextField("ref");
  locked.setText("A-1");
  locked.enableReadOnly();
  locked.addToPage(page, { x: 20, y: 180, width: 100, height: 20 });
  return doc.save();
}

describe("PDF forms", () => {
  it("lists every kind of field", async () => {
    const { fields, xfa } = await readForm(await sampleForm());
    expect(xfa).toBe(false);
    expect(fields.map((f) => [f.name, f.kind, f.readOnly])).toEqual([
      ["name", "text", false],
      ["agree", "checkbox", false],
      ["city", "choice", false],
      ["size", "radio", false],
      ["ref", "text", true],
    ]);
    expect(fields.find((f) => f.name === "city")).toMatchObject({ options: ["Delhi", "Mumbai"] });
  });

  it("fills fields and leaves read-only ones alone", async () => {
    const filled = await fillForm(await sampleForm(), { name: "Asha Rao", agree: true, city: "Mumbai", size: "L", ref: "changed", nope: "x" });
    const { fields } = await readForm(filled);
    const v = Object.fromEntries(fields.map((f) => [f.name, f.value]));
    expect(v).toEqual({ name: "Asha Rao", agree: true, city: "Mumbai", size: "L", ref: "A-1" });
  });

  it("flattens answers into the page", async () => {
    const flat = await fillForm(await sampleForm(), { name: "Asha Rao" }, true);
    expect((await readForm(flat)).fields).toHaveLength(0);
  });

  it("tidies a PDF without losing its fields", async () => {
    const out = await tidy(await sampleForm());
    expect((await readForm(out)).fields).toHaveLength(5);
  });

  it("formats sizes", () => {
    expect([formatBytes(900), formatBytes(2048), formatBytes(50 * 1024), formatBytes(3.5 * 1024 * 1024)]).toEqual(["900 B", "2.0 KB", "50 KB", "3.5 MB"]);
  });
});
