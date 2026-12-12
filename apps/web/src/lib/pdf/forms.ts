import { EncryptedPDFError, PDFCheckBox, PDFDocument, PDFDropdown, PDFOptionList, PDFRadioGroup, PDFTextField, type PDFField } from "@cantoo/pdf-lib";
import { PdfToolError } from "./tools";

/** A fillable field, as the form panel shows it. Buttons and signature fields aren't listed. */
export type FormField =
  | { name: string; kind: "text"; value: string; multiline: boolean; maxLength: number | null; readOnly: boolean }
  | { name: string; kind: "checkbox"; value: boolean; readOnly: boolean }
  | { name: string; kind: "choice"; value: string; options: string[]; editable: boolean; readOnly: boolean }
  | { name: string; kind: "radio"; value: string; options: string[]; readOnly: boolean };

export type FormValues = Record<string, string | boolean>;

async function load(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    if (e instanceof EncryptedPDFError) throw new PdfToolError("This PDF is password-protected. Crate can't change protected PDFs.");
    throw new PdfToolError(`This PDF couldn't be read: ${e instanceof Error ? e.message : "unknown error"}.`);
  }
}

function describe(f: PDFField): FormField | null {
  const name = f.getName();
  const readOnly = f.isReadOnly();
  if (f instanceof PDFTextField) return { name, kind: "text", value: f.getText() ?? "", multiline: f.isMultiline(), maxLength: f.getMaxLength() ?? null, readOnly };
  if (f instanceof PDFCheckBox) return { name, kind: "checkbox", value: f.isChecked(), readOnly };
  if (f instanceof PDFDropdown) return { name, kind: "choice", value: f.getSelected()[0] ?? "", options: f.getOptions(), editable: f.isEditable(), readOnly };
  if (f instanceof PDFOptionList) return { name, kind: "choice", value: f.getSelected()[0] ?? "", options: f.getOptions(), editable: false, readOnly };
  if (f instanceof PDFRadioGroup) return { name, kind: "radio", value: f.getSelected() ?? "", options: f.getOptions(), readOnly };
  return null;
}

/** The PDF's fillable fields (AcroForm). XFA-only forms have none that Crate can fill. */
export async function readForm(bytes: Uint8Array): Promise<{ fields: FormField[]; xfa: boolean }> {
  const doc = await load(bytes);
  const form = doc.getForm();
  const xfa = form.hasXFA();
  const fields = form
    .getFields()
    .map(describe)
    .filter((f): f is FormField => f !== null);
  return { fields, xfa };
}

/**
 * A filled copy. Only fields whose value changed are touched. With `flatten`, the answers
 * become part of the page and can no longer be edited (what many offices ask for).
 */
export async function fillForm(bytes: Uint8Array, values: FormValues, flatten = false): Promise<Uint8Array> {
  const doc = await load(bytes);
  const form = doc.getForm();
  // Dropping XFA makes viewers show the AcroForm fields Crate fills instead of a stale XFA layer.
  if (form.hasXFA()) form.deleteXFA();
  for (const [name, value] of Object.entries(values)) {
    const f = form.getFieldMaybe(name);
    if (!f || f.isReadOnly()) continue;
    try {
      if (f instanceof PDFTextField && typeof value === "string") {
        const max = f.getMaxLength();
        f.setText(max != null && value.length > max ? value.slice(0, max) : value || undefined);
      } else if (f instanceof PDFCheckBox) {
        if (value === true) f.check();
        else f.uncheck();
      } else if ((f instanceof PDFDropdown || f instanceof PDFOptionList) && typeof value === "string") {
        if (!value) f.clear();
        else if (f.getOptions().includes(value) || (f instanceof PDFDropdown && f.isEditable())) f.select(value);
      } else if (f instanceof PDFRadioGroup && typeof value === "string") {
        if (!value) f.clear();
        else if (f.getOptions().includes(value)) f.select(value);
      }
    } catch (e) {
      throw new PdfToolError(`“${name}” couldn't be filled: ${e instanceof Error ? e.message : "unknown error"}. Its font may not have these characters.`);
    }
  }
  try {
    form.updateFieldAppearances();
    if (flatten) form.flatten();
  } catch (e) {
    throw new PdfToolError(`The form couldn't be drawn: ${e instanceof Error ? e.message : "unknown error"}. Letters outside basic Latin may not be supported by this PDF's form font.`);
  }
  return doc.save();
}

/** Re-saves with compressed object streams. Text, links and forms stay; images aren't touched. */
export async function tidy(bytes: Uint8Array): Promise<Uint8Array> {
  const doc = await load(bytes);
  return doc.save({ useObjectStreams: true });
}

/** A PDF of page pictures (JPEG), each at its page's size in points. Text is no longer selectable. */
export async function picturesToPdf(pages: { jpeg: Uint8Array; width: number; height: number }[]): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  out.setProducer("Crate");
  for (const p of pages) {
    const img = await out.embedJpg(p.jpeg);
    const page = out.addPage([p.width, p.height]);
    page.drawImage(img, { x: 0, y: 0, width: p.width, height: p.height });
  }
  return out.save({ useObjectStreams: true });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
