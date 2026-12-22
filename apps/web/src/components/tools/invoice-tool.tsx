"use client";

import { sanitizeName } from "@crate/file-core";
import { Button, cx, IconButton, inputClass, useToast } from "@crate/ui";
import { FileOutput, Plus, X } from "lucide-react";
import { useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { downloadBlob } from "@/lib/download";
import { describeError } from "@/lib/library/import";
import { fileHref } from "@/lib/places";
import { gstinOk, invoiceHtml, money, nextNumber, rupeesInWords, sums, upiLink, upiOk, type Invoice, type Line, type Party } from "@/lib/tools/invoice";
import { localDay } from "@/lib/tools/money";
import { makeQr, qrCanvas } from "@/lib/tools/qr";
import { Field, panel } from "./common";

const KEY = "crate:invoice";
const nobody: Party = { name: "", address: "", gstin: "", phone: "" };
const blank = (gst = "18"): Line => ({ what: "", hsn: "", qty: "1", rate: "", gst });

/** Your own details and the next number are remembered on this device; the customer's aren't. */
function starting(): Invoice {
  let kept: Partial<Pick<Invoice, "from" | "number" | "gst" | "upi" | "notes">> = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as typeof kept;
  } catch {
    // Starts empty.
  }
  return { number: kept.number || "INV-001", date: localDay(), due: "", from: { ...nobody, ...kept.from }, to: nobody, lines: [blank()], gst: kept.gst ?? true, outside: false, discount: "", upi: kept.upi ?? "", notes: kept.notes ?? "" };
}

export default function InvoiceTool() {
  const toast = useToast();
  const { createFile } = useLibrary();
  const { navigate } = useShell();
  const [inv, setInv] = useState(starting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const s = sums(inv);
  const set = (change: Partial<Invoice>) => setInv((i) => ({ ...i, ...change }));
  const line = (i: number, change: Partial<Line>) => set({ lines: inv.lines.map((l, j) => (j === i ? { ...l, ...change } : l)) });

  const make = async () => {
    if ("error" in s) return setError(s.error);
    const lines = inv.lines.filter((l) => l.what.trim() || l.rate.trim());
    const missing = !inv.from.name.trim() ? "Fill in your name or business." : !inv.to.name.trim() ? "Fill in who the bill is for." : !inv.number.trim() ? "Give the invoice a number." : !lines.length || !s.total ? "Add at least one item with a price." : inv.upi.trim() && !upiOk(inv.upi.trim()) ? "The UPI ID doesn't look right. It's like name@bank." : null;
    if (missing) return setError(missing);
    setError(null);
    setBusy(true);
    try {
      const final = { ...inv, lines, upi: inv.upi.trim() };
      const total = sums(final);
      if ("error" in total) throw new Error(total.error);
      const { htmlToPdf, mm } = await import("@/lib/pdf/from-html");
      const qr = final.upi ? qrCanvas(await makeQr(upiLink(final.upi, final.from.name, total.total, final.number)), 480).toDataURL("image/png") : null;
      const { pdf } = await htmlToPdf(invoiceHtml(final, total, qr), `Invoice ${final.number}`, { paper: { width: mm(210), height: mm(297), margin: mm(15) } });
      const blob = new Blob([pdf], { type: "application/pdf" });
      const name = sanitizeName(`Invoice ${final.number.replace(/[/\\]/g, "-")}.pdf`);
      const made = await createFile(name, null, blob);
      localStorage.setItem(KEY, JSON.stringify({ from: inv.from, number: nextNumber(inv.number.trim()), gst: inv.gst, upi: inv.upi, notes: inv.notes }));
      toast.show({ message: `Saved “${made.name}” in your library.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) }, duration: 8000 });
      downloadBlob(made.name, blob);
    } catch (e) {
      setError(describeError(e));
    }
    setBusy(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-2">
        <PartyFields title="From (you)" value={inv.from} gst={inv.gst} onChange={(from) => set({ from })} />
        <PartyFields title="Bill to" value={inv.to} gst={inv.gst} onChange={(to) => set({ to })} />
      </div>
      <section className={cx(panel, "flex flex-col gap-3")}>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Invoice number" value={inv.number} onChange={(e) => set({ number: e.target.value })} />
          <Field label="Date" type="date" value={inv.date} onChange={(e) => set({ date: e.target.value })} />
          <Field label="Due date (optional)" type="date" value={inv.due} onChange={(e) => set({ due: e.target.value })} />
        </div>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={inv.gst} onChange={(e) => set({ gst: e.target.checked })} />
            Charge GST
          </label>
          {inv.gst ? (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={inv.outside} onChange={(e) => set({ outside: e.target.checked })} />
              The customer is in another state (IGST)
            </label>
          ) : null}
        </div>
      </section>
      <section className={cx(panel, "overflow-x-auto")} aria-label="Items">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs text-ink-2">
            <tr>
              {["Item", "HSN/SAC", "Qty", "Rate ₹", ...(inv.gst ? ["GST %"] : []), "Amount ₹", ""].map((h, i) => (
                <th key={i} className={cx("pb-1.5 pr-2 font-medium", h === "Amount ₹" && "text-right")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inv.lines.map((l, i) => (
              <tr key={i}>
                <td className="w-[40%] py-1 pr-2">
                  <input aria-label={`Item ${i + 1}`} value={l.what} onChange={(e) => line(i, { what: e.target.value })} className={inputClass} />
                </td>
                <td className="py-1 pr-2">
                  <input aria-label={`HSN or SAC code ${i + 1}`} value={l.hsn} onChange={(e) => line(i, { hsn: e.target.value })} className={inputClass} />
                </td>
                <td className="w-[72px] py-1 pr-2">
                  <input aria-label={`Quantity ${i + 1}`} inputMode="decimal" value={l.qty} onChange={(e) => line(i, { qty: e.target.value })} className={inputClass} />
                </td>
                <td className="w-[110px] py-1 pr-2">
                  <input aria-label={`Rate ${i + 1}`} inputMode="decimal" value={l.rate} onChange={(e) => line(i, { rate: e.target.value })} className={inputClass} />
                </td>
                {inv.gst ? (
                  <td className="w-[76px] py-1 pr-2">
                    <input aria-label={`GST percent ${i + 1}`} inputMode="decimal" list="gst-rates" value={l.gst} onChange={(e) => line(i, { gst: e.target.value })} className={inputClass} />
                  </td>
                ) : null}
                <td className="whitespace-nowrap py-1 pr-2 text-right font-mono text-xs tabular-nums">{"error" in s ? "–" : money(s.lines[i]?.amount ?? 0)}</td>
                <td className="w-8 py-1">
                  <IconButton label={`Remove item ${i + 1}`} size="sm" disabled={inv.lines.length === 1} onClick={() => set({ lines: inv.lines.filter((_, j) => j !== i) })}>
                    <X size={14} aria-hidden />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <datalist id="gst-rates">
          {["0", "5", "18", "40"].map((r) => (
            <option key={r} value={r} />
          ))}
        </datalist>
        <Button size="sm" variant="ghost" className="mt-2" icon={<Plus size={14} aria-hidden />} onClick={() => set({ lines: [...inv.lines, blank(inv.lines.at(-1)?.gst)] })}>
          Add an item
        </Button>
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <section className={cx(panel, "flex flex-col gap-3")}>
          <Field label="Discount in ₹ (before tax)" inputMode="decimal" value={inv.discount} onChange={(e) => set({ discount: e.target.value })} />
          <Field label="UPI ID (adds a QR code to pay with)" placeholder="name@bank" value={inv.upi} onChange={(e) => set({ upi: e.target.value })} />
          <label className="block text-xs font-medium text-ink-2">
            Notes, such as bank details or terms
            <textarea rows={3} value={inv.notes} onChange={(e) => set({ notes: e.target.value })} className={cx(inputClass, "mt-1 h-auto py-2")} />
          </label>
        </section>
        <section className={cx(panel, "flex flex-col gap-3")} aria-live="polite">
          {"error" in s ? (
            <p className="text-sm text-danger">{s.error}</p>
          ) : (
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-sm">
              <Sum label="Subtotal" value={s.subtotal} />
              {s.discount ? <Sum label="Discount" value={-s.discount} /> : null}
              {s.rates.map((r) =>
                inv.outside ? (
                  <Sum key={r.rate} label={`IGST ${r.rate}%`} value={r.tax} />
                ) : (
                  <Sum key={r.rate} label={`CGST ${r.rate / 2}% + SGST ${r.rate / 2}%`} value={r.tax} />
                ),
              )}
              {s.round ? <Sum label="Rounding" value={s.round} /> : null}
              <Sum label="Total" value={s.total} strong />
              <dd className="col-span-2 text-xs text-ink-3">{rupeesInWords(s.total)}</dd>
            </dl>
          )}
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <Button variant="primary" className="self-start" disabled={busy} icon={<FileOutput size={14} aria-hidden />} onClick={() => void make()}>
            {busy ? "Making the PDF…" : "Make the PDF"}
          </Button>
          <p className="text-xs text-ink-3">Check the tax rates and HSN codes yourself: Crate only does the sums. Your own details are remembered on this device.</p>
        </section>
      </div>
    </div>
  );
}

function Sum({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <>
      <dt className={cx(strong && "border-t border-line-subtle pt-1.5 font-semibold")}>{label}</dt>
      <dd className={cx("text-right font-mono tabular-nums", strong && "border-t border-line-subtle pt-1.5 font-semibold")}>
        {value < 0 ? "−" : ""}₹{money(Math.abs(value))}
      </dd>
    </>
  );
}

function PartyFields({ title, value, gst, onChange }: { title: string; value: Party; gst: boolean; onChange: (p: Party) => void }) {
  const id = value.gstin.trim();
  return (
    <fieldset className={cx(panel, "flex min-w-0 flex-col gap-3")}>
      <legend className="float-left text-sm font-semibold">{title}</legend>
      <Field label="Name" value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      <label className="block text-xs font-medium text-ink-2">
        Address
        <textarea rows={2} value={value.address} onChange={(e) => onChange({ ...value, address: e.target.value })} className={cx(inputClass, "mt-1 h-auto py-1.5")} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        {gst ? <Field label="GSTIN (if any)" maxLength={15} value={value.gstin} onChange={(e) => onChange({ ...value, gstin: e.target.value.toUpperCase().trim() })} {...(id && !gstinOk(id) ? { hint: "This number doesn't pass the GSTIN check. Look for a typing mistake." } : {})} /> : null}
        <Field label="Phone (optional)" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
      </div>
    </fieldset>
  );
}
