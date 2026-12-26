import { Brush, Clapperboard, Layers, Package2, ScanFace, Sparkles, Syringe, Users } from "lucide-react";

/** What a buyer can do with her: the tools that take a character, with the icons How It Works uses. */
const TOOLS = [
  { icon: Syringe, name: "Inject", body: "Put her in any photo" },
  { icon: Clapperboard, name: "Director", body: "Describe any shot you want" },
  { icon: Sparkles, name: "Vibes", body: "One mood photo, 10 new shots" },
  { icon: Layers, name: "Variants", body: "New takes of a photo you love" },
  { icon: ScanFace, name: "Likeness", body: "Check it still looks like her" },
  { icon: Brush, name: "Art to Real", body: "Turn art into a real photo" },
  { icon: Package2, name: "UGC", body: "Show off your product" },
  { icon: Users, name: "Group photo", body: "Up to 4 models in one shot" },
];

/** "Use her in every tool": a full-width band under her picture and details. */
export function ToolList() {
  return (
    <section aria-labelledby="her-tools" className="panel mt-6 p-5 lg:mt-8 lg:px-7 lg:py-6">
      <h2 id="her-tools" className="font-display text-base font-bold text-neutral-50">
        Use her in every tool
      </h2>
      <ul className="mt-4 grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-5">
        {TOOLS.map(({ icon: Icon, name, body }) => (
          <li key={name} className="flex min-w-0 items-start gap-3 lg:items-center">
            <span className="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-[11px] bg-brand-500/[0.12] text-brand-400 ring-1 ring-brand-500/30 ring-inset">
              <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.9} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-neutral-50">{name}</span>
              <span className="block text-xs leading-[1.35] text-neutral-400">{body}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
