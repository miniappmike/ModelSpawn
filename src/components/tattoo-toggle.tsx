"use client";

import { useState, useTransition } from "react";
import { setCharacterTattoos } from "@/app/(app)/characters/actions";

/**
 * "She has tattoos" under her body sheet (owner picked mockup B, project files mockups/tattoo-setting/). On: her prompts
 * copy her tattoos from her sheets. Off: they never mention tattoos. Saved as soon as it changes.
 */
export function TattooToggle({ characterId, initial }: { characterId: string; initial: boolean }) {
  const [on, setOn] = useState(initial);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="mt-auto flex flex-col gap-1 pt-1">
      <label
        className="flex cursor-pointer items-start gap-2 text-xs text-neutral-300"
        title="On: her prompts copy her tattoos from her sheets. Off: tattoos are never mentioned."
      >
        <input
          type="checkbox"
          className="mt-0.5 accent-brand-500"
          checked={on}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setOn(next);
            setError(undefined);
            start(async () => {
              const r = await setCharacterTattoos(characterId, next);
              if (!r.ok) {
                setOn(!next);
                setError(r.error);
              }
            });
          }}
        />
        <span>She has tattoos</span>
      </label>
      {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
    </div>
  );
}
