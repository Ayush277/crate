"use client";

import { Button, cx, inputClass, Segmented, useToast } from "@crate/ui";
import { Bookmark, Camera, CircleStop, Copy, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useShell } from "@/components/shell/shell-context";
import { useOnDesktop } from "@/lib/desktop/native";
import { describeError } from "@/lib/library/import";
import { toPaise } from "@/lib/tools/money";
import { upiLink, upiOk } from "@/lib/tools/invoice";
import { toUrl } from "@/lib/tools/links";
import { drawAt, openPicture, toBlob } from "@/lib/tools/picture";
import { makeQr, qrCanvas, qrSvg, readQr, wifiText } from "@/lib/tools/qr";
import { Field, panel, PickPicture, SaveResult, useBlobUrl, useCamera } from "./common";

type Kind = "text" | "wifi" | "upi";

export default function QrTool() {
  const [tab, setTab] = useState<"make" | "read">("make");
  return (
    <div className="flex flex-col gap-4">
      <Segmented label="What to do" className="self-start" value={tab} onValueChange={setTab} options={[{ value: "make", label: "Make" }, { value: "read", label: "Read" }]} />
      {tab === "make" ? <Make /> : <Read />}
    </div>
  );
}

function Make() {
  const [kind, setKind] = useState<Kind>("text");
  const [text, setText] = useState("");
  const [wifi, setWifi] = useState({ name: "", password: "", hidden: false });
  const [upi, setUpi] = useState({ id: "", name: "", amount: "", note: "" });
  const [form, setForm] = useState<"png" | "svg">("png");
  const [out, setOut] = useState<{ png: Blob; svg: Blob } | { error: string } | null>(null);
  const amount = upi.amount.trim() ? toPaise(upi.amount) : undefined;
  const content = kind === "text" ? text.trim() : kind === "wifi" ? (wifi.name ? wifiText(wifi.name, wifi.password, wifi.hidden) : "") : upiOk(upi.id.trim()) && amount !== null ? upiLink(upi.id.trim(), upi.name.trim(), amount, upi.note.trim()) : "";

  useEffect(() => {
    let gone = false;
    const timer = setTimeout(async () => {
      if (!content) return setOut(null);
      try {
        const q = await makeQr(content);
        const png = await toBlob(qrCanvas(q), "image/png");
        if (!gone) setOut({ png, svg: new Blob([qrSvg(q)], { type: "image/svg+xml" }) });
      } catch (e) {
        if (!gone) setOut({ error: describeError(e) });
      }
    }, 150);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [content]);
  const good = out && "png" in out ? out : null;
  const url = useBlobUrl(good?.png ?? null);
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_300px]">
      <div className={cx(panel, "flex flex-col gap-3 self-start")}>
        <Segmented label="Kind of code" className="self-start" value={kind} onValueChange={setKind} options={[{ value: "text", label: "Text or link" }, { value: "wifi", label: "Wi-Fi" }, { value: "upi", label: "UPI payment" }]} />
        {kind === "text" ? (
          <label className="block text-xs font-medium text-ink-2">
            Text or link
            <textarea value={text} rows={4} onChange={(e) => setText(e.target.value)} className={cx(inputClass, "mt-1 h-auto py-2")} placeholder="https://…" />
          </label>
        ) : kind === "wifi" ? (
          <>
            <Field label="Network name" value={wifi.name} onChange={(e) => setWifi({ ...wifi, name: e.target.value })} />
            <Field label="Password (leave empty for an open network)" autoComplete="off" value={wifi.password} onChange={(e) => setWifi({ ...wifi, password: e.target.value })} hint="Anyone who scans the code can read the password. It isn't stored by Crate." />
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={wifi.hidden} onChange={(e) => setWifi({ ...wifi, hidden: e.target.checked })} />
              The network is hidden
            </label>
          </>
        ) : (
          <>
            <Field label="UPI ID" placeholder="name@bank" value={upi.id} onChange={(e) => setUpi({ ...upi, id: e.target.value })} hint={upi.id && !upiOk(upi.id.trim()) ? "This doesn't look like a UPI ID yet." : "Check it letter by letter: money goes to whoever owns this ID."} />
            <Field label="Name" value={upi.name} onChange={(e) => setUpi({ ...upi, name: e.target.value })} />
            <Field label="Amount in ₹ (optional)" inputMode="decimal" value={upi.amount} onChange={(e) => setUpi({ ...upi, amount: e.target.value })} {...(amount === null ? { hint: "Type an amount such as 250 or 99.50." } : {})} />
            <Field label="Note (optional)" value={upi.note} maxLength={50} onChange={(e) => setUpi({ ...upi, note: e.target.value })} />
          </>
        )}
      </div>
      <div className={cx(panel, "flex flex-col items-center gap-3")}>
        {good && url ? (
          <>
            <img src={url} alt="QR code" className="w-full max-w-[260px] rounded-sm" />
            <Segmented label="File type" value={form} onValueChange={setForm} options={[{ value: "png", label: "PNG" }, { value: "svg", label: "SVG" }]} />
            <SaveResult name={`QR code.${form}`} blob={good[form]} note="" />
          </>
        ) : (
          <p className="py-16 text-center text-sm text-ink-3">{out && "error" in out ? out.error : "Your code appears here."}</p>
        )}
      </div>
    </div>
  );
}

function Read() {
  const toast = useToast();
  const { navigate } = useShell();
  const desktop = useOnDesktop();
  const [live, setLive] = useState(false);
  const [found, setFound] = useState<string | null>(null);
  const pick = async ([f]: { name: string; blob: Blob }[]) => {
    if (!f) return;
    try {
      const p = await openPicture(f.blob);
      // A small code in a large photo and a large one both turn up at one of these sizes.
      for (const most of [1000, 2000, 500]) {
        const k = Math.min(1, most / Math.max(p.width, p.height));
        const c = drawAt(p, p.width * k, p.height * k);
        const text = await readQr(c.getContext("2d")!.getImageData(0, 0, c.width, c.height));
        if (text) return setFound(text);
      }
      setFound(null);
      toast.show({ message: "No QR code was found in that picture. Try a closer, sharper one.", tone: "danger" });
    } catch (e) {
      toast.show({ message: describeError(e), tone: "danger" });
    }
  };
  const link = found ? toUrl(found) : null;
  const web = link && /^https?:/i.test(found!) ? link : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {desktop ? null : (
          <Button
            variant="primary"
            icon={live ? <CircleStop size={14} aria-hidden /> : <Camera size={14} aria-hidden />}
            onClick={() => {
              setFound(null);
              setLive(!live);
            }}
          >
            {live ? "Stop" : "Scan with the camera"}
          </Button>
        )}
        <PickPicture camera={false} main={desktop} label="Choose a picture" onPick={(f) => void pick(f)} />
      </div>
      {live ? (
        <Live
          onFound={(t) => {
            setFound(t);
            setLive(false);
          }}
        />
      ) : null}
      {found !== null ? (
        <section className={cx(panel, "flex flex-col gap-3")} aria-live="polite">
          <h3 className="text-sm font-semibold">What the code says</h3>
          <p className="max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-sm bg-sunken p-3 font-mono text-xs">{found}</p>
          {/^upi:/i.test(found) ? <p className="text-xs text-ink-2">This is a UPI payment code. Scan it with your payment app to pay, and check the name it shows first.</p> : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              icon={<Copy size={14} aria-hidden />}
              onClick={() =>
                void navigator.clipboard.writeText(found).then(
                  () => toast.show({ message: "Copied." }),
                  () => toast.show({ message: "This browser didn't allow copying.", tone: "danger" }),
                )
              }
            >
              Copy
            </Button>
            {web ? (
              <>
                <Button icon={<ExternalLink size={14} aria-hidden />} onClick={() => window.open(web, "_blank", "noopener,noreferrer")}>
                  Open {new URL(web).hostname}
                </Button>
                <Button variant="ghost" icon={<Bookmark size={14} aria-hidden />} onClick={() => navigate(`/app/tools/?t=links&add=${encodeURIComponent(web)}`)}>
                  Read later
                </Button>
              </>
            ) : null}
          </div>
        </section>
      ) : live ? null : (
        <p className="text-sm text-ink-3">Codes are read on this device. Crate shows what&apos;s in a code and opens nothing by itself.</p>
      )}
    </div>
  );
}

function Live({ onFound }: { onFound: (text: string) => void }) {
  const { video, problem } = useCamera();
  const done = useRef(onFound);
  useEffect(() => {
    done.current = onFound;
  });
  useEffect(() => {
    let gone = false;
    const canvas = document.createElement("canvas");
    const look = async () => {
      const v = video.current;
      if (gone) return;
      if (v?.videoWidth) {
        const k = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
        canvas.width = Math.round(v.videoWidth * k);
        canvas.height = Math.round(v.videoHeight * k);
        const c = canvas.getContext("2d", { willReadFrequently: true })!;
        c.drawImage(v, 0, 0, canvas.width, canvas.height);
        const text = await readQr(c.getImageData(0, 0, canvas.width, canvas.height)).catch(() => null);
        if (gone) return;
        if (text) return done.current(text);
      }
      setTimeout(() => void look(), 180);
    };
    void look();
    return () => {
      gone = true;
    };
  }, [video]);
  return problem ? (
    <p role="alert" className="text-sm text-danger">
      {problem}
    </p>
  ) : (
    <video ref={video} playsInline muted className="max-h-[56dvh] w-full max-w-[560px] rounded-md bg-black object-contain" />
  );
}
