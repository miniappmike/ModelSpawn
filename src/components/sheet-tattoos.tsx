"use client";

import { useRef, useState } from "react";
import { uploadImage } from "@/components/image-slot";
import { MenuSelect } from "@/components/menu-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { segItem, segTrack } from "@/components/ui/segmented";
import {
  CENTRE_PLACES,
  MAX_SHEET_TATTOOS,
  TATTOO_INKS,
  TATTOO_PLACES,
  TATTOO_SIDES,
  TATTOO_SIZES,
  tattooPlaceLabel,
  type SheetTattoo,
} from "@/lib/sheet-options";

/** One tattoo in the list, with its close-up photo (uploaded straight away; `path` once stored). */
export type TattooEntry = Required<Omit<SheetTattoo, "photo">> & { key: string; photo: { preview: string; path?: string; busy?: boolean; error?: string } | null };

const blank = (): TattooEntry => ({ key: Math.random().toString(36).slice(2), place: "neck-side", side: "left", design: "", size: "small", ink: "black", photo: null });
const labelOf = <T extends { id: string; label: string }>(list: readonly T[], id: string) => list.find((o) => o.id === id)?.label ?? id;

/** The one-line summary under a tattoo's design. */
export function tattooWhere(t: TattooEntry): string {
  const side = CENTRE_PLACES.includes(t.place) || t.side === "middle" ? "" : `, ${t.side}`;
  return `${tattooPlaceLabel(t.place)}${side} · ${labelOf(TATTOO_SIZES, t.size)} · ${labelOf(TATTOO_INKS, t.ink)}${t.photo?.path ? " · photo" : ""}`;
}

function Seg<T extends string>({ label, items, value, onChange }: { label: string; items: readonly { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">{label}</span>
      <div role="radiogroup" aria-label={label} className={segTrack}>
        {items.map((i) => (
          <button key={i.id} type="button" role="radio" aria-checked={value === i.id} onClick={() => onChange(i.id)} className={segItem(value === i.id)}>
            {i.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The close-up photo: a small dashed row (click, or drop a file on it); a thumbnail once added. */
function CloseUp({ photo, onPick, onClear }: { photo: TattooEntry["photo"]; onPick: (f: File) => void; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border border-dashed p-2.5 transition-colors ${over ? "border-brand-500/70 bg-brand-500/10" : "border-neutral-700"}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f) onPick(f);
      }}
    >
      <button type="button" onClick={() => input.current?.click()} aria-label={photo ? "Replace the close-up photo" : "Add a close-up photo"} className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-neutral-900 text-neutral-400 hover:text-neutral-100">
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo.preview} alt="" className="size-full object-cover" />
        ) : (
          <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden><rect x="3" y="3" width="18" height="18" rx="4" /><path d="M12 8v8M8 12h8" /></svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-neutral-100">
          Close-up photo <span className="font-normal text-neutral-500">(optional)</span>
        </p>
        {photo?.error ? (
          <p role="alert" className="text-xs text-red-400">{photo.error}</p>
        ) : (
          <p className="text-xs text-neutral-500">{photo?.busy ? "Uploading..." : photo ? "The design is copied from this photo." : "Makes the design exact. Drag & drop or click."}</p>
        )}
      </div>
      {photo ? (
        <Button type="button" variant="ghost" size="sm" onClick={onClear}>Remove</Button>
      ) : (
        <Button type="button" variant="secondary" size="sm" onClick={() => input.current?.click()}>Upload</Button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </div>
  );
}

function Editor({ start, isNew, onSave, onCancel }: { start: TattooEntry; isNew: boolean; onSave: (t: TattooEntry) => void; onCancel: () => void }) {
  const [t, setT] = useState(start);
  const set = (p: Partial<TattooEntry>) => setT((o) => ({ ...o, ...p }));
  const centre = CENTRE_PLACES.includes(t.place);

  async function pick(file: File) {
    const preview = URL.createObjectURL(file);
    set({ photo: { preview, busy: true } });
    try {
      const path = await uploadImage(file, "target");
      setT((o) => (o.photo?.preview === preview ? { ...o, photo: { preview, path } } : o));
    } catch (e) {
      setT((o) => (o.photo?.preview === preview ? { ...o, photo: { preview, error: e instanceof Error ? e.message : "Upload failed" } } : o));
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-brand-500/40 bg-neutral-950/60 p-3 shadow-[0_0_0_1px_rgb(232_38_94/0.15)] sm:p-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] [&>*]:min-w-0">
        <div className="flex flex-col gap-1.5 text-sm">
          <Label htmlFor={`tt-place-${t.key}`}>Where on her body</Label>
          <MenuSelect id={`tt-place-${t.key}`} value={t.place} onChange={(place) => set({ place })} groups={TATTOO_PLACES.map((g) => ({ label: g.label, options: [...g.options] }))} />
        </div>
        {!centre && <Seg label="Side" items={TATTOO_SIDES} value={t.side} onChange={(side) => set({ side })} />}
      </div>
      <div className="flex flex-col gap-1.5 text-sm">
        <Label htmlFor={`tt-design-${t.key}`}>What it looks like</Label>
        <Input id={`tt-design-${t.key}`} value={t.design} maxLength={160} placeholder="e.g. a small black rose with a thin stem" onChange={(e) => set({ design: e.target.value })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <Seg label="Size" items={TATTOO_SIZES} value={t.size} onChange={(size) => set({ size })} />
        <Seg label="Ink" items={TATTOO_INKS} value={t.ink} onChange={(ink) => set({ ink })} />
      </div>
      <CloseUp photo={t.photo} onPick={(f) => void pick(f)} onClear={() => set({ photo: null })} />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="button" size="sm" disabled={!t.design.trim() || !!t.photo?.busy} onClick={() => onSave({ ...t, design: t.design.trim(), photo: t.photo?.path ? t.photo : null })}>
          {isNew ? "Add tattoo" : "Save tattoo"}
        </Button>
      </div>
    </div>
  );
}

/**
 * "Tattoos her photos don't show", under Keep her tattoos on the body sheet step: each one is placed by a menu, a side,
 * a short description, size and ink, with an optional close-up photo. Added ones fold into a line (Edit, remove).
 */
export function SheetTattoos({ value, onChange }: { value: TattooEntry[]; onChange: (list: TattooEntry[]) => void }) {
  // The key of the tattoo being edited, or "new" for one being added.
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<TattooEntry>(blank);
  const full = value.length >= MAX_SHEET_TATTOOS;

  const save = (t: TattooEntry) => {
    onChange(editing === "new" ? [...value, t] : value.map((o) => (o.key === t.key ? t : o)));
    setEditing(null);
  };

  return (
    <div className="ml-6 flex flex-col gap-2.5 border-l border-neutral-800 pl-4 max-sm:ml-0 max-sm:border-l-0 max-sm:pl-0">
      <div>
        <p className="text-sm font-medium text-neutral-200">Tattoos her photos don&apos;t show</p>
        <p className="text-xs text-neutral-500">Add any tattoo that&apos;s hidden or out of frame in her photos, and it goes onto the same spot in every view.</p>
      </div>
      {value.map((t) =>
        editing === t.key ? (
          <Editor key={t.key} start={t} isNew={false} onSave={save} onCancel={() => setEditing(null)} />
        ) : (
          <div key={t.key} className="flex items-center gap-3 rounded-xl border border-neutral-800 bg-neutral-900/70 px-3 py-2.5">
            {t.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={t.photo.preview} alt="" className="size-6 shrink-0 rounded-full object-cover ring-1 ring-brand-500/60" />
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-full border border-brand-500/60 bg-brand-500/15 text-brand-300">
                <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 13l4 4L19 7" /></svg>
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="line-clamp-2 break-words text-sm font-medium text-neutral-100">{t.design}</p>
              <p className="text-xs text-neutral-500">{tattooWhere(t)}</p>
            </div>
            <Button type="button" variant="ghost" size="sm" disabled={!!editing} onClick={() => setEditing(t.key)}>Edit</Button>
            <button
              type="button"
              aria-label={`Remove ${t.design}`}
              onClick={() => onChange(value.filter((o) => o.key !== t.key))}
              className="grid size-8 place-items-center rounded-lg text-neutral-500 hover:bg-neutral-800 hover:text-neutral-100"
            >
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        ),
      )}
      {editing === "new" && <Editor key={draft.key} start={draft} isNew onSave={save} onCancel={() => setEditing(null)} />}
      {!editing && !full && (
        <button
          type="button"
          onClick={() => {
            setDraft(blank());
            setEditing("new");
          }}
          className="flex w-fit items-center gap-1.5 rounded-full border border-dashed border-neutral-700 px-3.5 py-1.5 text-sm font-medium text-neutral-300 transition-colors hover:border-brand-500/60 hover:text-neutral-50"
        >
          <span className="text-base leading-none text-brand-400">+</span> {value.length ? "Add another tattoo" : "Add a tattoo"}
        </button>
      )}
      {full && !editing && <p className="text-xs text-neutral-500">That&apos;s the most for one sheet ({MAX_SHEET_TATTOOS}).</p>}
    </div>
  );
}
