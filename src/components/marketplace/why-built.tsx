import Link from "next/link";
import { CircleDollarSign, Hourglass, ScanFace, Zap } from "lucide-react";

/** The four frustrations from the About page, each with what the tools do about it. */
const REASONS = [
  { icon: Hourglass, title: "Prompting is 90% of the work", body: "The image takes seconds. The prompt takes the evening. So the tools write it." },
  { icon: ScanFace, title: "Faces still drift", body: "Her face and body sheets go into every prompt, so she stays herself." },
  { icon: CircleDollarSign, title: "The pricing was ridiculous", body: "Trying out an AI model shouldn't cost hundreds of dollars." },
  { icon: Zap, title: "No fluff", body: "If it doesn't get you to a finished picture faster, it isn't here." },
];

/** Why ModelSpawn was built: the last band on every listing page. `inert` keeps the link quiet in the editor's preview. */
export function WhyBuilt({ inert = false }: { inert?: boolean }) {
  return (
    <section
      aria-labelledby="why-built"
      className="relative mt-10 overflow-hidden rounded-3xl bg-[#15131a] bg-[radial-gradient(130%_40%_at_100%_0,rgb(232_38_94/0.6),rgb(163_21_63/0.24)_48%,transparent_76%)] px-4 pb-4 pt-[30px] ring-1 ring-[rgb(247_72_122/0.32)] ring-inset lg:mt-14 lg:rounded-[2rem] lg:bg-[radial-gradient(60%_120%_at_100%_0,rgb(232_38_94/0.6),rgb(163_21_63/0.24)_48%,transparent_76%)] lg:p-[46px]"
    >
      <h2 id="why-built" className="px-1.5 font-poster text-[44px] uppercase leading-[0.94] tracking-[0.02em] text-white lg:px-0 lg:text-[74px]">
        Built by people who got{" "}
        <span className="bg-[linear-gradient(95deg,#ff7aa8,#f7306d)] bg-clip-text text-transparent lg:whitespace-nowrap">tired of prompting</span>
      </h2>
      <div className="mt-[22px] grid gap-3 lg:mt-[30px] lg:grid-cols-[1fr_1.5fr] lg:gap-5">
        <div className="flex flex-col justify-between gap-[22px] rounded-[22px] bg-[rgb(12_10_15/0.66)] p-5 ring-1 ring-white/10 ring-inset lg:px-8 lg:py-[30px]">
          <p className="text-[15.5px] leading-[1.65] text-[#ececf0] lg:text-lg lg:leading-[1.65]">
            We ran AI influencers ourselves, for the fun of it, until writing every prompt by hand burned us out. So we built the tool we wanted: create the model once, lock her identity, and let the tools write the prompts.
          </p>
          <div inert={inert}>
            <Link href="/about" className="inline-block whitespace-nowrap py-1 text-sm font-semibold text-[#fb7299] transition-colors hover:text-white">
              Read our full story <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
        <ul className="grid gap-5 rounded-[22px] bg-[radial-gradient(120%_140%_at_100%_100%,rgb(110_14_46/0.95),transparent_70%),linear-gradient(130deg,#d92459,#9c143c)] px-5 py-[22px] shadow-[0_26px_60px_-30px_rgb(232_38_94/0.8)] ring-1 ring-white/[0.14] ring-inset sm:grid-cols-2 sm:gap-x-8 sm:gap-y-7 lg:px-8 lg:py-[30px]">
          {REASONS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex min-w-0 gap-3.5">
              <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-white/[0.16] text-white ring-1 ring-white/[0.24] ring-inset">
                <Icon aria-hidden="true" className="h-5 w-5" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-white lg:text-base">{title}</span>
                <span className="mt-1 block text-sm leading-normal text-white/[0.88]">{body}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
