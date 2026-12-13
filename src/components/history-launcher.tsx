"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { OPEN_HISTORY_EVENT, type HistoryTab } from "@/lib/panel-events";

/**
 * History lives in the Library now (its Prompts tab; the Images tab is every active image). This makes everything that used to open the History panel (openHistory, the phone's
 * History button, "All images") go to the Library instead.
 */
export function HistoryLauncher() {
  const router = useRouter();
  useEffect(() => {
    const onOpen = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: HistoryTab }>).detail?.tab;
      router.push(tab === "images" ? "/library" : "/library?tab=prompts");
    };
    window.addEventListener(OPEN_HISTORY_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_HISTORY_EVENT, onOpen);
  }, [router]);
  // The floating pink History button was removed (owner, December 13): it only opened the Library, which is in the
  // main menu now. This still sends everything that opens History to the Library.
  return null;
}
