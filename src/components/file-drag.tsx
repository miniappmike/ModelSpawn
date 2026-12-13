"use client";

import { useRef, useState, useSyncExternalStore } from "react";

// Drag & drop feedback for image boxes (beta tester, Dec 2026: "add the drag & drop option, besides the upload button").
// Boxes always accepted drops, but nothing showed it. `useFileDrag` is true while files from the computer are being
// dragged anywhere over the page, so every box can light up; `useDropTarget` says which box is under the pointer.

/** Files from the computer, not a thumbnail being moved inside the page. */
const hasFiles = (e: DragEvent | React.DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");

let active = false;
let depth = 0;
const subs = new Set<() => void>();

function set(next: boolean) {
  if (next === active) return;
  active = next;
  subs.forEach((f) => f());
}
function onEnter(e: DragEvent) {
  if (!hasFiles(e)) return;
  depth += 1;
  set(true);
}
function onLeave(e: DragEvent) {
  if (!hasFiles(e)) return;
  depth = Math.max(0, depth - 1);
  if (depth === 0) set(false);
}
function onOver(e: DragEvent) {
  // A file dropped beside a box would otherwise open in the tab and lose the page.
  if (hasFiles(e)) e.preventDefault();
}
function onEnd(e: DragEvent) {
  if (e.type === "drop" && hasFiles(e)) e.preventDefault();
  depth = 0;
  set(false);
}

function subscribe(f: () => void) {
  if (subs.size === 0) {
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onEnd);
    window.addEventListener("dragend", onEnd);
  }
  subs.add(f);
  return () => {
    subs.delete(f);
    if (subs.size === 0) {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onEnd);
      window.removeEventListener("dragend", onEnd);
      depth = 0;
      active = false;
    }
  };
}

/** True while files are dragged over the page. */
export function useFileDrag() {
  return useSyncExternalStore(subscribe, () => active, () => false);
}

/** Whether files are over this box. Spread `handlers` on it, beside its own onDrop. */
export function useDropTarget() {
  const [over, setOver] = useState(false);
  const inside = useRef(0);
  const handlers = {
    onDragEnter: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      inside.current += 1;
      setOver(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!hasFiles(e)) return;
      inside.current = Math.max(0, inside.current - 1);
      if (inside.current === 0) setOver(false);
    },
  };
  const reset = () => {
    inside.current = 0;
    setOver(false);
  };
  return { over, handlers, reset };
}
