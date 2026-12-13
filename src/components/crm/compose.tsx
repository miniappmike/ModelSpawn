"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FIELDS, fillFields } from "@/lib/crm/merge";
import { followupEmail, type Signature } from "@/lib/crm/email-html";
import { mergeDataFor, type CrmPerson } from "@/lib/crm/people";
import type { CrmTemplate } from "@/lib/crm/data";
import { sendCrmEmail, sendTestEmail } from "@/app/(app)/admin/crm-actions";
import { EmailPreview } from "./email-preview";
import { Modal, fieldLabel, fileSize, selectClass, textareaClass } from "./ui";

const FIELD_LABEL: Record<string, string> = { first_name: "First name", email: "Email", tokens: "Tokens", plan: "Plan", character: "Character", renew_date: "Renew date" };

/** Inserts {{field}} at the cursor of a textarea or input. */
export function insertAtCursor(el: HTMLTextAreaElement | HTMLInputElement | null, value: string, text: string, set: (v: string) => void) {
  if (!el) return set(value + text);
  const start = el.selectionStart ?? value.length;
  const end = el.selectionEnd ?? value.length;
  set(value.slice(0, start) + text + value.slice(end));
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + text.length, start + text.length);
  });
}

export function FieldButtons({ onInsert }: { onInsert: (f: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-neutral-500">Insert:</span>
      {FIELDS.map((f) => (
        <button key={f} type="button" onClick={() => onInsert(`{{${f}}}`)} className="rounded-md border border-neutral-700 px-2 py-0.5 text-xs font-semibold text-neutral-300 hover:border-brand-500/60 hover:text-brand-100">
          {FIELD_LABEL[f]}
        </button>
      ))}
      <button type="button" onClick={() => onInsert("\n[[Button text|/tokens]]\n")} className="rounded-md border border-neutral-700 px-2 py-0.5 text-xs font-semibold text-neutral-300 hover:border-brand-500/60 hover:text-brand-100">
        Button
      </button>
    </div>
  );
}

export function Compose({
  open,
  onClose,
  people,
  templates,
  signature,
  appUrl,
  from,
  person: preset,
  followupId,
  templateId: presetTemplate,
}: {
  open: boolean;
  onClose: () => void;
  people: CrmPerson[];
  templates: CrmTemplate[];
  signature: Signature;
  appUrl: string;
  from: string;
  person?: CrmPerson | null;
  followupId?: string | null;
  templateId?: string | null;
}) {
  const router = useRouter();
  const first = templates.find((t) => t.id === presetTemplate) ?? null;
  const [to, setTo] = useState<CrmPerson | null>(preset ?? null);
  const [search, setSearch] = useState("");
  const [templateId, setTemplateId] = useState<string>(first?.id ?? "");
  const [subject, setSubject] = useState(first?.subject ?? "");
  const [body, setBody] = useState(first?.body ?? "");
  const [keep, setKeep] = useState<string[]>(first?.attachments.map((a) => a.path) ?? []);
  const [files, setFiles] = useState<File[]>([]);
  const [again, setAgain] = useState("0");
  const [busy, setBusy] = useState<"" | "send" | "test">("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const template = templates.find((t) => t.id === templateId) ?? null;

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return people.filter((p) => p.email?.toLowerCase().includes(q)).slice(0, 6);
  }, [people, search]);

  function pickTemplate(id: string) {
    setTemplateId(id);
    const t = templates.find((x) => x.id === id);
    if (t) {
      setSubject(t.subject);
      setBody(t.body);
      setKeep(t.attachments.map((a) => a.path));
    }
  }

  function form() {
    const f = new FormData();
    if (to) f.set("userId", to.id);
    if (templateId) f.set("templateId", templateId);
    if (followupId) f.set("followupId", followupId);
    f.set("subject", subject);
    f.set("body", body);
    f.set("againDays", again);
    keep.forEach((k) => f.append("keepFile", k));
    files.forEach((x) => f.append("files", x));
    return f;
  }

  async function send() {
    setBusy("send");
    setMsg(null);
    const r = await sendCrmEmail(form());
    setBusy("");
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    router.refresh();
    onClose();
  }

  async function test() {
    setBusy("test");
    setMsg(null);
    const r = await sendTestEmail(form());
    setBusy("");
    setMsg(r.ok ? { ok: true, text: `Test sent to ${r.to}.` } : { ok: false, text: r.error });
  }

  const data = to ? mergeDataFor(to) : {};
  const filled = useMemo(
    () => followupEmail({ body: fillFields(body, data), appUrl, signature: signature.onFollowups ? signature : null, unsubscribeUrl: `${appUrl}/unsubscribe` }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [body, to, appUrl, signature],
  );
  const totalBytes = files.reduce((n, f) => n + f.size, 0) + (template?.attachments.filter((a) => keep.includes(a.path)).reduce((n, a) => n + a.size, 0) ?? 0);
  const blocked = to?.unsubscribed ? "They unsubscribed, so they can't be emailed." : to?.tipsOff ? "They turned off tips and check-ins." : "";

  return (
    <>
      <Modal
        open={open && !preview}
        onClose={onClose}
        title="New email"
        footer={
          <>
            {msg && <p className={`mr-auto text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`}>{msg.text}</p>}
            <Button variant="ghost" size="sm" onClick={() => setPreview(true)} disabled={!body.trim()}>
              Preview
            </Button>
            <Button variant="secondary" size="sm" onClick={test} disabled={!!busy || !body.trim()}>
              {busy === "test" ? "Sending…" : "Send test to me"}
            </Button>
            <Button size="sm" onClick={send} disabled={!!busy || !to || !!blocked || !subject.trim() || !body.trim()}>
              {busy === "send" ? "Sending…" : "Send"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="text-xs text-neutral-500">From ModelSpawn &lt;{from}&gt;</div>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>To</span>
            {to ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-3 py-2 text-sm">
                <span className="truncate text-neutral-100">{to.email}</span>
                {!preset && (
                  <button type="button" onClick={() => setTo(null)} className="text-xs font-semibold text-neutral-400 hover:text-neutral-100">
                    Change
                  </button>
                )}
              </div>
            ) : (
              <div className="relative">
                <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by email" autoComplete="off" />
                {matches.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-neutral-700 bg-neutral-900 shadow-xl">
                    {matches.map((p) => (
                      <li key={p.id}>
                        <button type="button" onClick={() => { setTo(p); setSearch(""); }} className="block w-full truncate px-3 py-2 text-left text-sm text-neutral-200 hover:bg-neutral-800">
                          {p.email}
                          {p.unsubscribed && <span className="ml-2 text-xs text-neutral-500">unsubscribed</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {blocked && <span className="text-xs text-amber-400">{blocked}</span>}
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Template</span>
            <select className={selectClass} value={templateId} onChange={(e) => pickTemplate(e.target.value)}>
              <option value="">No template</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Subject</span>
            <Input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Message</span>
            <textarea ref={bodyRef} className={`${textareaClass} min-h-[220px]`} value={body} onChange={(e) => setBody(e.target.value)} />
            <FieldButtons onInsert={(f) => insertAtCursor(bodyRef.current, body, f, setBody)} />
            <p className="text-xs text-neutral-500">
              Fields fill in for each person. A line like <code className="text-neutral-300">[[Get tokens|/tokens]]</code> becomes a pink button.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <span className={fieldLabel}>Attachments</span>
            {template?.attachments.map((a) => (
              <label key={a.path} className="flex items-center gap-2 text-sm text-neutral-300">
                <input type="checkbox" checked={keep.includes(a.path)} onChange={(e) => setKeep((k) => (e.target.checked ? [...k, a.path] : k.filter((x) => x !== a.path)))} />
                <span className="truncate">{a.name}</span>
                <span className="text-xs text-neutral-500">{fileSize(a.size)} · from template</span>
              </label>
            ))}
            {files.map((f, i) => (
              <div key={i} className="flex items-center gap-2 text-sm text-neutral-300">
                <span className="truncate">{f.name}</span>
                <span className="text-xs text-neutral-500">{fileSize(f.size)}</span>
                <button type="button" onClick={() => setFiles((x) => x.filter((_, j) => j !== i))} className="text-xs font-semibold text-neutral-400 hover:text-red-300">
                  Remove
                </button>
              </div>
            ))}
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
                Attach files or images
              </Button>
              <span className={`text-xs ${totalBytes > 15 * 1024 * 1024 ? "text-red-400" : "text-neutral-500"}`}>{fileSize(totalBytes)} of 15 MB</span>
            </div>
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => { setFiles((x) => [...x, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
          </div>
          <label className="flex flex-wrap items-center gap-2 text-sm text-neutral-300">
            Follow up again in
            <select className="h-8 rounded-lg border border-neutral-700/80 bg-neutral-950/60 px-2 text-sm text-neutral-100" value={again} onChange={(e) => setAgain(e.target.value)}>
              <option value="0">don&apos;t</option>
              {[2, 3, 5, 7, 14].map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
            if no reply
          </label>
        </div>
      </Modal>
      <EmailPreview
        open={open && preview}
        onClose={() => setPreview(false)}
        html={filled.html}
        subject={fillFields(subject, data)}
        from={from}
        to={to?.email ?? "them"}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setPreview(false)}>
              Back to editing
            </Button>
            <Button variant="secondary" size="sm" onClick={test} disabled={!!busy}>
              {busy === "test" ? "Sending…" : "Send test to me"}
            </Button>
          </>
        }
      />
    </>
  );
}
