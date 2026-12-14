"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

const ring = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/60";

function XLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[17px] w-[17px] fill-neutral-50">
      <path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.9 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.6l11.1 14.5Z" />
    </svg>
  );
}
function RedditLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <circle cx="12" cy="12" r="11" fill="#ff4500" />
      <ellipse cx="12" cy="14" rx="6.5" ry="4.2" fill="#fff" />
      <circle cx="9.5" cy="13.5" r="1" fill="#ff4500" />
      <circle cx="14.5" cy="13.5" r="1" fill="#ff4500" />
      <circle cx="17" cy="9" r="1.3" fill="#fff" />
      <circle cx="7" cy="9" r="1.3" fill="#fff" />
    </svg>
  );
}
function TelegramLogo() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <circle cx="12" cy="12" r="11" fill="#29a9eb" />
      <path d="M5.5 11.8 17 7.3c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-3-2.2-1.5 1.4c-.2.2-.3.3-.6.3l.2-3.1 5.6-5c.2-.2 0-.3-.3-.1l-6.9 4.3-3-.9c-.6-.2-.6-.6.2-.9Z" fill="#fff" />
    </svg>
  );
}

/**
 * Desktop share pop-up under the Share button: her link with Copy, and one-tap X, Reddit and Telegram. (Phones open
 * the phone's own share sheet instead.) Escape or a click outside closes it.
 */
export function SharePopover({ name, url, onClose, onCopied }: { name: string; url: string; onClose: () => void; onCopied: (ok: boolean) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && onClose();
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    // Next tick, so the click that opened it doesn't close it.
    const t = setTimeout(() => document.addEventListener("pointerdown", away));
    window.addEventListener("keydown", esc);
    return () => {
      clearTimeout(t);
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", esc);
    };
  }, [onClose]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      onCopied(true);
    } catch {
      onCopied(false);
    }
  }
  const text = `Meet ${name}, a one-of-a-kind AI model on ModelSpawn`;
  const e = encodeURIComponent;
  const targets = [
    { label: "X", href: `https://x.com/intent/post?url=${e(url)}&text=${e(text)}`, logo: <XLogo /> },
    { label: "Reddit", href: `https://www.reddit.com/submit?url=${e(url)}&title=${e(text)}`, logo: <RedditLogo /> },
    { label: "Telegram", href: `https://t.me/share/url?url=${e(url)}&text=${e(text)}`, logo: <TelegramLogo /> },
  ];
  const display = url.replace(/^https?:\/\//, "");

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={`Share ${name}`}
      className="animate-fade-up absolute top-full right-0 z-40 mt-2.5 grid w-[26rem] max-w-[calc(100vw-2rem)] gap-3 rounded-2xl border border-neutral-800 bg-neutral-900 p-4 shadow-2xl shadow-black/60"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-medium text-neutral-100">Share {name}</span>
        <button type="button" aria-label="Close" onClick={onClose} className={cn(ring, "flex h-7 w-7 items-center justify-center rounded-full text-lg leading-none text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100")}>
          ×
        </button>
      </div>
      <div className="flex gap-2">
        <input readOnly value={display} aria-label="Her link" onFocus={(ev) => ev.currentTarget.select()} className="h-10 min-w-0 flex-1 rounded-[10px] border border-neutral-700 bg-neutral-950 px-3 text-[13px] text-neutral-300 outline-none focus:border-brand-500" />
        <button type="button" onClick={copy} className={cn(ring, "inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-500 px-4 text-sm font-semibold text-white hover:bg-brand-600")}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 fill-none stroke-current" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
            <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
          </svg>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {targets.map((t) => (
          <a key={t.label} href={t.href} target="_blank" rel="noopener noreferrer" className={cn(ring, "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-700 bg-neutral-900 text-[13px] text-neutral-200 hover:border-neutral-500")}>
            {t.logo}
            {t.label}
          </a>
        ))}
      </div>
      <span className="text-xs text-neutral-500">Links show her cover photo, name and price.</span>
    </div>
  );
}
