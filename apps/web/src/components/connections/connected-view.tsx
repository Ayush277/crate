"use client";

import { LinkButton } from "@/components/link-button";
import { formatBytes, getFormat, formatForExtension, splitName, type FileRecord } from "@crate/file-core";
import { Button, EmptyState, FormatGlyph, useToast } from "@crate/ui";
import { ChevronRight, Copy, ExternalLink, Folder as FolderIcon, FolderOpen, FolderSync, Loader2, Plug, Unplug } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLibrary } from "@/components/library/library-context";
import { useShell } from "@/components/shell/shell-context";
import { AppPage } from "@/components/shell/page";
import { connectedHref, ConnectionError, type Connection, type Listing, type Status } from "@/lib/connections/connections";
import { fileHref, hrefParam } from "@/lib/places";
import { useConnections } from "./connections-context";

const dates = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

/** Copies files from a connected folder into the library folder "From <name>", made if needed. */
function useCopyIn(conn: Connection | undefined) {
  const lib = useLibrary();
  const { backend } = useConnections();
  return useCallback(
    async (path: string[]): Promise<FileRecord> => {
      if (!conn || !backend) throw new ConnectionError("That connected folder was removed.", "missing");
      const blob = await backend.readFile(conn.id, path);
      const folderName = `From ${conn.name}`;
      let folder = lib.snapshot.folders.find((f) => f.parentId === null && f.trashedAt === null && f.name === folderName);
      if (!folder) {
        const made = await lib.createFolder(folderName, null);
        if ("error" in made) throw new ConnectionError(made.error);
        folder = made;
      }
      return lib.createFile(path.at(-1)!, folder.id, blob);
    },
    [conn, backend, lib],
  );
}

export function ConnectedView() {
  const { href } = useShell();
  const id = hrefParam(href, "c");
  const { connections, ready } = useConnections();
  if (!ready) return null;
  const conn = id ? connections.find((c) => c.id === id) : undefined;
  if (!id) return <Overview />;
  if (!conn) {
    return (
      <AppPage title="Connected folder">
        <EmptyState icon={<Unplug size={28} aria-hidden />} title="This folder isn't connected" actions={<LinkButton href="/app/connected/">See connected folders</LinkButton>}>
          It was disconnected, or it was connected in another browser or on another computer.
        </EmptyState>
      </AppPage>
    );
  }
  const raw = hrefParam(href, "p");
  return <Browse conn={conn} path={raw ? raw.split("/").filter(Boolean) : []} />;
}

function Overview() {
  const { backend, connections, connect } = useConnections();
  const { navigate } = useShell();
  const unsupported = backend?.unsupported ?? null;
  return (
    <AppPage
      title="Connected folders"
      description="Browse a folder elsewhere on this computer, such as your Google Drive, Dropbox or OneDrive folder or an external drive, and copy files into your library. Crate only reads these folders; it never changes them."
      actions={
        unsupported ? null : (
          <Button
            variant="primary"
            size="sm"
            icon={<Plug size={14} aria-hidden />}
            onClick={async () => {
              const c = await connect();
              if (c) navigate(connectedHref(c.id));
            }}
          >
            Connect a folder…
          </Button>
        )
      }
    >
      {unsupported ? <p className="rounded-sm border border-line bg-sunken px-3 py-2 text-sm text-ink-2">{unsupported}</p> : null}
      {connections.length ? (
        <ul className="divide-y divide-line-subtle rounded-md border border-line-subtle">
          {connections.map((c) => (
            <li key={c.id}>
              <Link href={connectedHref(c.id)} className="flex items-center gap-3 px-4 py-3 outline-none hover:bg-hover focus-visible:shadow-focus">
                <FolderSync size={18} aria-hidden className="text-ink-3" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{c.name}</span>
                  <span className="text-xs text-ink-3">{c.source} · read-only</span>
                </span>
                <ChevronRight size={14} aria-hidden className="text-ink-3" />
              </Link>
            </li>
          ))}
        </ul>
      ) : !unsupported ? (
        <EmptyState icon={<FolderSync size={28} aria-hidden />} title="No folders connected">
          Cloud drives that sync to this computer (Google Drive, Dropbox, OneDrive, iCloud Drive) appear as folders you can connect. Signing in to those services from Crate isn&apos;t available.
        </EmptyState>
      ) : null}
    </AppPage>
  );
}

function Browse({ conn, path }: { conn: Connection; path: string[] }) {
  const { backend, disconnect } = useConnections();
  const { navigate } = useShell();
  const toast = useToast();
  const copyIn = useCopyIn(conn);
  const [status, setStatus] = useState<Status | "checking">("checking");
  const [listing, setListing] = useState<{ key: string; data: Listing } | { key: string; error: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const key = `${conn.id}/${path.join("/")}`;

  useEffect(() => {
    if (!backend) return;
    let cancelled = false;
    void backend.status(conn.id).then((s) => !cancelled && setStatus(s));
    return () => {
      cancelled = true;
    };
  }, [backend, conn.id]);

  useEffect(() => {
    if (!backend || status !== "ready") return;
    let cancelled = false;
    backend
      .listDir(conn.id, path)
      .then((data) => !cancelled && setListing({ key, data }))
      .catch((e) => {
        if (cancelled) return;
        if (e instanceof ConnectionError && e.status !== "ready") setStatus(e.status);
        else setListing({ key, error: e instanceof Error ? e.message : "Couldn't read this folder." });
      });
    return () => {
      cancelled = true;
    };
    // `path` is derived from `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backend, status, key]);

  const take = async (name: string, open: boolean) => {
    setBusy(name);
    try {
      const made = await copyIn([...path, name]);
      if (open) navigate(fileHref(made.id));
      else toast.show({ message: `Copied “${made.name}” to “From ${conn.name}” in your library.`, action: { label: "Open", onClick: () => navigate(fileHref(made.id)) } });
    } catch (e) {
      if (e instanceof ConnectionError && e.status !== "ready") setStatus(e.status);
      toast.show({ message: e instanceof Error ? e.message : "Couldn't copy the file.", tone: "danger" });
    } finally {
      setBusy(null);
    }
  };

  const crumbs = [{ label: conn.name, href: connectedHref(conn.id) }, ...path.map((p, i) => ({ label: p, href: connectedHref(conn.id, path.slice(0, i + 1)) }))];
  const current = listing?.key === key ? listing : null;

  return (
    <AppPage
      title={path.at(-1) ?? conn.name}
      description={`${conn.source} · read-only. Crate copies files into your library; it never changes anything here.`}
      actions={
        <>
          {backend?.reveal ? (
            <Button size="sm" variant="ghost" icon={<FolderOpen size={14} aria-hidden />} onClick={() => void backend.reveal!(conn.id).catch((e: Error) => toast.show({ message: e.message, tone: "danger" }))}>
              Show in Finder
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            icon={<Unplug size={14} aria-hidden />}
            onClick={async () => {
              await disconnect(conn.id);
              navigate(connectedHref());
            }}
          >
            Disconnect
          </Button>
        </>
      }
    >
      <nav aria-label="Folder location" className="-mt-3 mb-4">
        <ol className="flex flex-wrap items-center gap-1 text-xs text-ink-3">
          <li className="flex items-center gap-1">
            <Link href={connectedHref()} className="hover:text-ink hover:underline">
              Connected
            </Link>
            <ChevronRight size={12} aria-hidden />
          </li>
          {crumbs.map((c, i) => (
            <li key={c.href} className="flex items-center gap-1">
              {i === crumbs.length - 1 ? <span aria-current="page">{c.label}</span> : <Link href={c.href} className="hover:text-ink hover:underline">{c.label}</Link>}
              {i < crumbs.length - 1 ? <ChevronRight size={12} aria-hidden /> : null}
            </li>
          ))}
        </ol>
      </nav>

      {status === "checking" || (status === "ready" && !current) ? (
        <p className="flex items-center gap-2 text-sm text-ink-2">
          <Loader2 size={14} aria-hidden className="animate-spin" /> Reading the folder…
        </p>
      ) : status === "allow" ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-sunken px-4 py-3 text-sm">
          <span>Your browser asks again before Crate can read “{conn.name}”.</span>
          <Button size="sm" variant="primary" onClick={() => void backend?.allow(conn.id).then(setStatus)}>
            Allow access
          </Button>
        </div>
      ) : status === "missing" ? (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger/40 bg-danger/5 px-4 py-3 text-sm">
          <span>“{conn.name}” can&apos;t be found. It may have been moved or renamed, or its drive is disconnected. Copies already in your library are safe.</span>
          <Button size="sm" variant="ghost" onClick={() => void backend?.status(conn.id).then(setStatus)}>
            Try again
          </Button>
        </div>
      ) : current && "error" in current ? (
        <p role="alert" className="text-sm text-danger">
          {current.error}
        </p>
      ) : current ? (
        current.data.entries.length === 0 ? (
          <EmptyState icon={<FolderIcon size={28} aria-hidden />} title="This folder is empty">
            Hidden files aren&apos;t shown.
          </EmptyState>
        ) : (
          <>
            <table className="w-full table-fixed text-sm">
              <caption className="sr-only">Contents of {path.at(-1) ?? conn.name}</caption>
              <thead>
                <tr className="border-b border-line-subtle text-left text-xs text-ink-3">
                  <th scope="col" className="py-2 font-medium">Name</th>
                  <th scope="col" className="w-24 py-2 font-medium max-sm:hidden">Size</th>
                  <th scope="col" className="w-44 py-2 font-medium max-md:hidden">Modified</th>
                  <th scope="col" className="w-[220px] py-2 font-medium max-sm:w-[120px]"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {current.data.entries.map((e) => {
                  const format = e.kind === "file" ? (formatForExtension(splitName(e.name).ext) ?? getFormat("unknown")) : null;
                  return (
                    <tr key={e.name} className="border-b border-line-subtle">
                      <td className="py-1.5">
                        {e.kind === "folder" ? (
                          <Link href={connectedHref(conn.id, [...path, e.name])} className="flex min-w-0 items-center gap-2 rounded-xs outline-none hover:underline focus-visible:shadow-focus">
                            <FolderIcon size={15} aria-hidden className="shrink-0 text-ink-3" />
                            <span className="truncate">{e.name}</span>
                          </Link>
                        ) : (
                          <span className="flex min-w-0 items-center gap-2">
                            <FormatGlyph family={format!.family} ext={splitName(e.name).ext || "?"} className="w-[64px] shrink-0" />
                            <span className="truncate" title={e.name}>
                              {e.name}
                            </span>
                          </span>
                        )}
                      </td>
                      <td className="py-1.5 text-xs text-ink-2 max-sm:hidden">{e.kind === "file" ? formatBytes(e.size) : "—"}</td>
                      <td className="py-1.5 text-xs text-ink-2 max-md:hidden">{e.modifiedAt ? dates.format(e.modifiedAt) : "—"}</td>
                      <td className="py-1.5">
                        {e.kind === "file" ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="ghost" disabled={busy !== null} icon={busy === e.name ? <Loader2 size={14} aria-hidden className="animate-spin" /> : <ExternalLink size={14} aria-hidden />} aria-label={`Open a copy of ${e.name}`} onClick={() => void take(e.name, true)}>
                              <span className="max-sm:sr-only">Open a copy</span>
                            </Button>
                            <Button size="sm" variant="ghost" disabled={busy !== null} icon={<Copy size={14} aria-hidden />} aria-label={`Copy ${e.name} to the library`} onClick={() => void take(e.name, false)}>
                              <span className="max-sm:sr-only">Copy in</span>
                            </Button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {current.data.truncated ? <p className="mt-3 text-xs text-ink-3">Showing the first 5,000 items.</p> : null}
          </>
        )
      ) : null}
    </AppPage>
  );
}
