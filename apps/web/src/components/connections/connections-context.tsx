"use client";

import { useToast } from "@crate/ui";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { connectionsBackend, type Connection, type ConnectionsBackend } from "@/lib/connections/connections";

interface Value {
  backend: ConnectionsBackend | null;
  connections: Connection[];
  ready: boolean;
  connect: () => Promise<Connection | null>;
  disconnect: (id: string) => Promise<void>;
}

const Ctx = createContext<Value | null>(null);

export function useConnections(): Value {
  const v = useContext(Ctx);
  if (!v) throw new Error("useConnections must be used inside <ConnectionsProvider>");
  return v;
}

export function ConnectionsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [backend, setBackend] = useState<ConnectionsBackend | null>(null);
  const [connections, setConnections] = useState<Connection[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const b = connectionsBackend();
    let cancelled = false;
    (b.unsupported ? Promise.resolve([]) : b.list().catch(() => []))
      .then((list) => {
        if (cancelled) return;
        setBackend(b);
        setConnections(list);
      })
      .finally(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, []);

  const connect = useCallback(async () => {
    if (!backend || backend.unsupported) return null;
    try {
      const c = await backend.add();
      if (c) setConnections(await backend.list());
      return c;
    } catch (e) {
      toast.show({ message: e instanceof Error ? e.message : "Couldn't connect the folder.", tone: "danger" });
      return null;
    }
  }, [backend, toast]);

  const disconnect = useCallback(
    async (id: string) => {
      if (!backend) return;
      const name = connections.find((c) => c.id === id)?.name ?? "the folder";
      await backend.remove(id);
      setConnections(await backend.list());
      toast.show({ message: `Disconnected “${name}”. Nothing in the folder was changed, and copies in your library stay.` });
    },
    [backend, connections, toast],
  );

  const value = useMemo(() => ({ backend, connections, ready, connect, disconnect }), [backend, connections, ready, connect, disconnect]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
