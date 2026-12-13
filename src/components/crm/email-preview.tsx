"use client";

import { Modal } from "./ui";

/** The email as it will arrive: in a desktop inbox and on a phone, side by side. */
export function EmailPreview({
  open,
  onClose,
  html,
  subject,
  from,
  to,
  controls,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  html: string;
  subject: string;
  from: string;
  to: string;
  controls?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const doc = html.replace("<head>", '<head><base target="_blank">');
  const sender = from.replace(/^.*<|>$/g, "");
  return (
    <Modal open={open} onClose={onClose} title="Preview email" wide footer={footer}>
      {controls && <div className="mb-4">{controls}</div>}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">Desktop</div>
          <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950">
            <div className="border-b border-neutral-800 px-4 py-3">
              <div className="text-[15px] font-semibold text-neutral-50">{subject}</div>
              <div className="mt-1 flex flex-wrap gap-x-2 text-xs text-neutral-400">
                <span className="font-semibold text-neutral-200">ModelSpawn</span>
                <span>&lt;{sender}&gt;</span>
                <span>to {to}</span>
              </div>
            </div>
            <iframe title="Email on a computer" sandbox="allow-popups" srcDoc={doc} className="h-[560px] w-full bg-[#0e0e11]" />
          </div>
        </div>
        <div className="mx-auto w-[300px] shrink-0">
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">Phone</div>
          <div className="overflow-hidden rounded-[2.2rem] border-[6px] border-neutral-700 bg-neutral-950 shadow-xl">
            <div className="border-b border-neutral-800 px-4 pb-2.5 pt-5">
              <div className="flex items-center gap-2">
                <span className="flex size-7 items-center justify-center rounded-full bg-brand-500 text-xs font-bold text-white">M</span>
                <div className="min-w-0">
                  <div className="truncate text-[13px] font-semibold text-neutral-50">ModelSpawn</div>
                  <div className="truncate text-[11px] text-neutral-400">to {to}</div>
                </div>
              </div>
              <div className="mt-2 text-[14px] font-semibold leading-snug text-neutral-50">{subject}</div>
            </div>
            <iframe title="Email on a phone" sandbox="allow-popups" srcDoc={doc} className="h-[520px] w-full bg-[#0e0e11]" />
          </div>
        </div>
      </div>
    </Modal>
  );
}
