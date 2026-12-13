"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/app-context";
import { pageKey, parseTextCookie, TEXT_MODEL_COOKIE, type QuickKind } from "@/lib/quick-models";

export { MODEL_ID_RE } from "@/lib/quick-models";

/**
 * The model a page uses instead of the default, picked with its Image model or Text model button. Each page keeps its
 * own for this browser tab (a refresh keeps it, other pages are unaffected). Empty means the default.
 * The text model is also written to a cookie (page → model) so the server's prompt writers can see it.
 */
const EVENT = "ms:page-model";
const key = (kind: QuickKind, path: string) => (kind === "image" ? `ms.pageModel:${path}` : `ms.pageTextModel:${path}`);

function read(kind: QuickKind, path: string): string {
  try {
    return sessionStorage.getItem(key(kind, path)) ?? "";
  } catch {
    return "";
  }
}

function writeTextCookie(path: string, model: string) {
  const all = parseTextCookie(document.cookie.split("; ").find((c) => c.startsWith(`${TEXT_MODEL_COOKIE}=`))?.slice(TEXT_MODEL_COOKIE.length + 1));
  if (model) all[path] = model;
  else delete all[path];
  const v = encodeURIComponent(JSON.stringify(all));
  document.cookie = Object.keys(all).length ? `${TEXT_MODEL_COOKIE}=${v}; path=/; max-age=2592000; samesite=lax` : `${TEXT_MODEL_COOKIE}=; path=/; max-age=0`;
}

export function usePageModel(kind: QuickKind = "image"): [string, (v: string) => void] {
  const path = pageKey(usePathname());
  const [value, setValue] = useState("");
  useEffect(() => {
    const v = read(kind, path);
    setValue(v);
    // The cookie lasts across tabs; this tab's choice is the one in effect when the page opens.
    if (kind === "text") writeTextCookie(path, v);
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ kind: QuickKind; path: string; value: string }>).detail;
      if (d.kind === kind && d.path === path) setValue(d.value);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [kind, path]);
  const set = useCallback(
    (v: string) => {
      try {
        if (v) sessionStorage.setItem(key(kind, path), v);
        else sessionStorage.removeItem(key(kind, path));
      } catch {
        // Private window: it lasts until the page changes.
      }
      if (kind === "text") writeTextCookie(path, v);
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { kind, path, value: v } }));
    },
    [kind, path],
  );
  return [value, set];
}

/** The page's pick when it is still one of the button's options and not the default; otherwise "" (the default). */
export function usePageModelChoice(kind: QuickKind): { options: string[]; value: string; chosen: string; set: (v: string) => void } {
  const options = useApp().models?.[kind] ?? [];
  const [value, set] = usePageModel(kind);
  const valid = !!value && options.includes(value) && value !== options[0];
  return { options, value: valid ? value : "", chosen: valid ? value : options[0] ?? "", set };
}

/** The image model a Generate button should send: the page's pick, when it made one. */
export function usePageModelForRequest(): string | undefined {
  return usePageModelChoice("image").value || undefined;
}

/** A generation was refused because of its model. The toast in the layout shows it. */
export const MODEL_REFUSED_EVENT = "ms:model-refused";
export type ModelRefused = { reason: "model_not_allowed" | "model_not_found"; model: string | null };
export const reportModelRefused = (detail: ModelRefused) => window.dispatchEvent(new CustomEvent(MODEL_REFUSED_EVENT, { detail }));
