"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** The tools that open with a character picked from `?character=<id>`. */
const TOOLS = [
  { label: "Inject", href: "/inject" },
  { label: "Director", href: "/director" },
  { label: "Variants", href: "/variants" },
  { label: "Likeness", href: "/likeness" },
  { label: "Art to Real", href: "/art-to-real" },
  { label: "UGC", href: "/ugc" },
];

/**
 * Admin-only "Prompt with her" on her Edit listing page. A listed or sold character is left out of the admin's tool
 * menus; this opens one tool with her picked, for that visit only (the tool pages keep the character named in the link).
 */
export function PromptWithHer({ characterId }: { characterId: string }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="grid gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div ref={root} className="relative">
          <Button type="button" variant="outline" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            Prompt with her
            <svg aria-hidden="true" viewBox="0 0 20 20" className={`size-4 opacity-70 transition-transform ${open ? "rotate-180" : ""}`} fill="currentColor">
              <path d="M5.3 7.3a1 1 0 0 1 1.4 0L10 10.6l3.3-3.3a1 1 0 1 1 1.4 1.4l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 0 1 0-1.4Z" />
            </svg>
          </Button>
          {open && (
            <div role="menu" className="absolute left-0 top-full z-50 mt-1.5 grid min-w-48 gap-0.5 rounded-xl border border-neutral-800 bg-neutral-950 p-1.5 shadow-2xl shadow-black/60">
              {TOOLS.map((t) => (
                <Link
                  key={t.href}
                  role="menuitem"
                  href={`${t.href}?character=${characterId}`}
                  onClick={() => setOpen(false)}
                  className="rounded-md px-2.5 py-2 text-sm text-neutral-200 hover:bg-white/5 focus-visible:bg-white/5 focus-visible:outline-none"
                >
                  {t.label}
                </Link>
              ))}
            </div>
          )}
        </div>
        <span className="rounded-full bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-neutral-400 ring-1 ring-neutral-700">Admin only</span>
      </div>
      <p className="text-xs text-neutral-400">Opens that tool with her picked. She stays out of your menus the rest of the time.</p>
    </div>
  );
}
