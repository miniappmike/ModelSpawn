"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { reorderReferences } from "@/app/(app)/characters/media-actions";

/** Fired after her reference photos are reordered anywhere, with `{ characterId, paths }`, so other strips follow. */
export const REFERENCES_REORDERED_EVENT = "modelspawn:references-reordered";

/**
 * Drag-to-reorder for a strip of her reference photos (the first one is her cover). Shows the new order at once, saves
 * it, then refreshes the page so the dashboard picture, her page and the Characters cards follow. `key` names a photo
 * by its stored path. Touch screens can't drag: strips show Move earlier / later buttons that call `move` instead.
 */
export function useReferenceOrder<T>(characterId: string, items: T[], key: (item: T) => string, onError?: (message: string) => void) {
  const router = useRouter();
  const [local, setLocal] = useState<T[] | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const saved = items.map(key).join("|");
  // A new saved order (or new photos) replaces the one shown.
  useEffect(() => setLocal(null), [saved]);
  const list = local ?? items;
  // Another strip on the page (the pop-up, her page's Edit box) reordered her photos: show that order straight away.
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ characterId: string; paths: string[] }>).detail;
      if (d.characterId !== characterId) return;
      setLocal((cur) => {
        const base = cur ?? items;
        const byPath = new Map(base.map((x) => [key(x), x]));
        const next = d.paths.flatMap((p) => (byPath.has(p) ? [byPath.get(p) as T] : []));
        return next.length === base.length ? next : cur;
      });
    };
    window.addEventListener(REFERENCES_REORDERED_EVENT, on);
    return () => window.removeEventListener(REFERENCES_REORDERED_EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [characterId, saved]);

  async function move(from: string, to: string) {
    if (from === to) return;
    const next = [...list];
    const a = next.findIndex((x) => key(x) === from);
    const b = next.findIndex((x) => key(x) === to);
    if (a < 0 || b < 0) return;
    const [item] = next.splice(a, 1);
    next.splice(b, 0, item);
    const paths = next.map(key);
    setLocal(next);
    window.dispatchEvent(new CustomEvent(REFERENCES_REORDERED_EVENT, { detail: { characterId, paths } }));
    const res = await reorderReferences(characterId, paths);
    if (res?.error) {
      setLocal(null);
      window.dispatchEvent(new CustomEvent(REFERENCES_REORDERED_EVENT, { detail: { characterId, paths: items.map(key) } }));
      onError?.(res.error);
      return;
    }
    router.refresh();
    window.dispatchEvent(new Event("character-images-changed"));
  }

  /** Props for one photo's tile: drag it onto another photo to put it there. */
  const dragProps = (path: string, enabled = true) =>
    enabled && list.length > 1
      ? {
          draggable: true,
          onDragStart: (e: React.DragEvent) => {
            setDragging(path);
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", path);
          },
          onDragOver: (e: React.DragEvent) => {
            if (!dragging) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "move";
            if (over !== path) setOver(path);
          },
          onDragLeave: () => over === path && setOver(null),
          onDrop: (e: React.DragEvent) => {
            if (!dragging) return;
            e.preventDefault();
            e.stopPropagation();
            const from = dragging;
            setDragging(null);
            setOver(null);
            void move(from, path);
          },
          onDragEnd: () => {
            setDragging(null);
            setOver(null);
          },
        }
      : {};

  return { list, move, dragProps, dragging, over };
}
