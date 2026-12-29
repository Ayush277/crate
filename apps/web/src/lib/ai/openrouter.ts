"use client";

import { useSyncExternalStore } from "react";
import { getKey, setKey } from "./keys";

/**
 * OpenRouter: signing in without copying a key (OAuth with PKCE), its free models, and how many free
 * requests are left today. The key it makes belongs to the person's own account.
 */

const API = "https://openrouter.ai/api/v1";
const VERIFIER = "crate.ai.openrouterVerifier";
/** Where OpenRouter sends people back to (app/(auth)/connect). */
export const CONNECT_PATH = "/connect/";

const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/** The address to send the person to. With no `back`, the page shows a code to paste instead. */
export async function signInAddress(back: string | null): Promise<string> {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const state = b64url(crypto.getRandomValues(new Uint8Array(12)));
  // Kept where the sign-in window can read it too; it works once, for ten minutes, and is removed after.
  window.localStorage.setItem(VERIFIER, JSON.stringify({ verifier, state, until: Date.now() + 600_000 }));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const q = new URLSearchParams({ code_challenge: challenge, code_challenge_method: "S256", key_label: "Crate" });
  if (back) {
    q.set("callback_url", back);
    q.set("state", state);
  }
  return `https://openrouter.ai/auth?${q}`;
}

/** Swaps the code from the sign-in for the person's key, and keeps it on this device. */
export async function finishSignIn(code: string, state: string | null): Promise<void> {
  const kept = JSON.parse(window.localStorage.getItem(VERIFIER) ?? "null") as { verifier: string; state: string; until: number } | null;
  if (!kept || kept.until < Date.now()) throw new Error("This sign-in wasn't started here. Press Connect again.");
  if (state !== null && state !== kept.state) throw new Error("This sign-in doesn't match the one you started. Press Connect again.");
  const res = await fetch(`${API}/auth/keys`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code: code.trim(), code_verifier: kept.verifier, code_challenge_method: "S256" }) });
  const body = (await res.json().catch(() => null)) as { key?: string } | null;
  if (!res.ok || !body?.key) throw new Error(res.status === 403 ? "That code is wrong or too old. Press Connect again." : `OpenRouter didn't finish the sign-in (${res.status}). Press Connect again.`);
  window.localStorage.removeItem(VERIFIER);
  setKey("openrouter", body.key);
}

export interface ListedModel {
  id: string;
  name: string;
  free: boolean;
  pictures: boolean;
  exact: boolean;
  room: number;
}
interface RawModel {
  id: string;
  name?: string;
  context_length?: number;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  supported_parameters?: string[];
}

let list: Promise<ListedModel[]> | null = null;
export function openRouterModels(): Promise<ListedModel[]> {
  list ??= fetch(`${API}/models`)
    .then(async (r) => {
      if (!r.ok) throw new Error(`OpenRouter's list of models didn't load (${r.status}).`);
      const { data } = (await r.json()) as { data: RawModel[] };
      return data
        .filter((m) => !m.architecture?.output_modalities || m.architecture.output_modalities.includes("text"))
        .map((m) => ({
          id: m.id,
          name: m.name ?? m.id,
          free: m.id.endsWith(":free"),
          pictures: !!m.architecture?.input_modalities?.includes("image"),
          exact: !!m.supported_parameters?.includes("structured_outputs"),
          room: m.context_length ?? 0,
        }));
    })
    .catch((e: unknown) => {
      list = null;
      throw e;
    });
  return list;
}

/** Families known to do each kind of work well, best first. Whichever of them is free today is used. */
const HEAVY = [/glm-\d/, /intellect/, /nemotron.*ultra/, /particle/, /gemma.*31b/, /nemotron.*super/];
const LIGHT = [/nemotron.*lightning/, /gemma.*26b/, /particle/, /gemma/, /glm-\d/];

/** Up to three free models for a job, ending with OpenRouter's own pick, so one being busy doesn't stop it. */
export function pickFree(models: readonly ListedModel[], need: { heavy: boolean; pictures: boolean; exact: boolean }): string[] {
  const ok = models.filter((m) => m.free && !m.id.startsWith("~") && m.room >= 32_000 && (!need.pictures || m.pictures) && (!need.exact || m.exact));
  const rank = (m: ListedModel) => {
    const at = (need.heavy ? HEAVY : LIGHT).findIndex((r) => r.test(m.id));
    return at < 0 ? 99 : at;
  };
  return [...ok.sort((a, b) => rank(a) - rank(b)).slice(0, 2).map((m) => m.id), "openrouter/free"];
}

// ---------- free requests left today ----------

export interface FreeLeft {
  left: number;
  of: number;
}
let left: FreeLeft | null = null;
const hearing = new Set<() => void>();
const say = (v: FreeLeft | null) => {
  if (v?.left === left?.left && v?.of === left?.of) return;
  left = v;
  hearing.forEach((f) => f());
};
export async function countFree(): Promise<void> {
  const key = getKey("openrouter");
  if (!key) return say(null);
  try {
    const res = await fetch(`${API}/key`, { headers: { Authorization: `Bearer ${key}` } });
    if (!res.ok) return;
    const { data } = (await res.json()) as { data?: { free_model_daily_requests?: { limit?: number; remaining?: number } } };
    const f = data?.free_model_daily_requests;
    if (typeof f?.remaining === "number" && typeof f.limit === "number") say({ left: f.remaining, of: f.limit });
  } catch {
    /* offline: the last count stays */
  }
}
export const useFreeLeft = () =>
  useSyncExternalStore(
    (fn) => {
      hearing.add(fn);
      return () => hearing.delete(fn);
    },
    () => left,
    () => null,
  );
