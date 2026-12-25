"use client";

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

export interface ToastInput {
  message: string;
  /** Optional single action, e.g. Undo. */
  action?: { label: string; onClick: () => void };
  tone?: "neutral" | "danger";
  /** Milliseconds before auto-dismiss. Default 5000; actions get 8000. */
  duration?: number;
}

interface ToastItem extends ToastInput {
  id: number;
}

interface ToastApi {
  show: (t: ToastInput) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx;
}

/** Bottom-centre stack of transient messages, announced politely to screen readers. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);

  const show = useCallback(
    (t: ToastInput) => {
      const id = nextId.current++;
      setItems((xs) => [...xs.slice(-2), { ...t, id }]);
      window.setTimeout(() => dismiss(id), t.duration ?? (t.action ? 8000 : 5000));
    },
    [dismiss],
  );

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        data-messages=""
        className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+var(--phone-bar,0px))] z-[var(--z-toast)] flex flex-col items-center gap-2 px-4"
      >
        {items.map((t) => (
          <div
            key={t.id}
            data-ui="toast"
            className="pointer-events-auto flex max-w-[480px] items-center gap-3 rounded-md bg-ink px-3.5 py-2.5 text-sm text-paper shadow-3 animate-[crate-pop_var(--motion-base)_var(--ease-out)]"
          >
            <span className={t.tone === "danger" ? "text-[color:var(--danger)]" : undefined}>{t.message}</span>
            {t.action ? (
              <button
                type="button"
                className="rounded-xs px-1 font-medium underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none"
                onClick={() => {
                  t.action?.onClick();
                  dismiss(t.id);
                }}
              >
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
