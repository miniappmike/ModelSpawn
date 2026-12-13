"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fillFields } from "@/lib/crm/merge";
import { followupEmail, type Signature } from "@/lib/crm/email-html";
import type { CrmTemplate, TemplateAttachment } from "@/lib/crm/data";
import { addTemplateFiles, deleteTemplate, duplicateTemplate, removeTemplateFile, saveTemplate, sendTestEmail } from "@/app/(app)/admin/crm-actions";
import { cn } from "@/lib/utils";
import { EmailPreview } from "./email-preview";
import { FieldButtons, insertAtCursor } from "./compose";
import { Modal, ago, fieldLabel, fileSize, textareaClass } from "./ui";

const ICONS: Record<string, { path: string; tone: string }> = {
  user: { path: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0", tone: "bg-brand-500/15 text-brand-300" },
  bolt: { path: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z", tone: "bg-amber-400/15 text-amber-300" },
  cart: { path: "M3 4h2l2.4 11h10.2L20 7H6.2M9 20h.01M17 20h.01", tone: "bg-emerald-400/15 text-emerald-300" },
  note: { path: "M5 4h14v16H5zM8 9h8M8 13h8M8 17h5", tone: "bg-iris-500/15 text-iris-300" },
  clock: { path: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", tone: "bg-sky-400/15 text-sky-300" },
  check: { path: "m5 12 4 4 10-10", tone: "bg-neutral-700/60 text-neutral-200" },
};

export function TemplateIcon({ icon, className }: { icon: string; className?: string }) {
  const i = ICONS[icon] ?? ICONS.note;
  return (
    <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", i.tone, className)} aria-hidden="true">
      <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={i.path} />
      </svg>
    </span>
  );
}

const SAMPLE = { first_name: "Jordan", email: "jordan@example.com", tokens: "0", plan: "Free", character: "Nova", renew_date: "January 4" };

export function Templates({ templates, signature, appUrl, from }: { templates: CrmTemplate[]; signature: Signature; appUrl: string; from: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState<CrmTemplate | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState("");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-400">Pick one when you email someone. Fields like {"{{first_name}}"} fill in for each person.</p>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => setImporting(true)}>
            Import
          </Button>
          <Button size="sm" onClick={() => setEditing("new")}>
            New template
          </Button>
        </div>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {templates.map((t) => (
          <li key={t.id} className="group flex flex-col gap-3 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 transition-colors hover:border-neutral-700">
            <button type="button" onClick={() => setEditing(t)} className="flex items-start gap-3 text-left">
              <TemplateIcon icon={t.icon} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold text-neutral-50">{t.name}</div>
                <div className="truncate text-[13px] text-neutral-400">{t.subject}</div>
              </div>
            </button>
            <p className="line-clamp-3 text-[13px] leading-relaxed text-neutral-500">{t.body.replace(/\[\[([^|\]]+)\|[^\]]+\]\]/g, "[$1]")}</p>
            <div className="mt-auto flex items-center justify-between text-xs text-neutral-500">
              <span>
                Used {t.uses} {t.uses === 1 ? "time" : "times"}
                {t.attachments.length ? ` · ${t.attachments.length} file${t.attachments.length > 1 ? "s" : ""}` : ""}
              </span>
              <span className="flex gap-3 font-semibold">
                <button
                  type="button"
                  className="hover:text-neutral-100"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy(t.id);
                    await duplicateTemplate(t.id);
                    setBusy("");
                    router.refresh();
                  }}
                >
                  Duplicate
                </button>
                <button type="button" className="hover:text-neutral-100" onClick={() => setEditing(t)}>
                  Edit
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {editing && <TemplateEditor key={editing === "new" ? "new" : editing.id} template={editing === "new" ? null : editing} onClose={() => setEditing(null)} signature={signature} appUrl={appUrl} from={from} />}
      <ImportDialog open={importing} onClose={() => setImporting(false)} />
    </div>
  );
}

function TemplateEditor({ template, onClose, signature, appUrl, from }: { template: CrmTemplate | null; onClose: () => void; signature: Signature; appUrl: string; from: string }) {
  const router = useRouter();
  const [id, setId] = useState(template?.id ?? "");
  const [name, setName] = useState(template?.name ?? "");
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [body, setBody] = useState(template?.body ?? "Hey {{first_name}},\n\n");
  const [icon, setIcon] = useState(template?.icon ?? "note");
  const [files, setFiles] = useState<TemplateAttachment[]>(template?.attachments ?? []);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const [lastFocus, setLastFocus] = useState<"subject" | "body">("body");
  const fileRef = useRef<HTMLInputElement>(null);

  async function save(close = true) {
    setBusy("save");
    setMsg(null);
    const r = await saveTemplate({ id: id || undefined, name, subject, body, icon });
    setBusy("");
    if (!r.ok) {
      setMsg({ ok: false, text: r.error });
      return null;
    }
    setId(r.id);
    router.refresh();
    if (close) onClose();
    return r.id;
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    const tid = id || (await save(false));
    if (!tid) return;
    const f = new FormData();
    f.set("templateId", tid);
    Array.from(list).forEach((x) => f.append("files", x));
    setBusy("files");
    const r = await addTemplateFiles(f);
    setBusy("");
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setFiles(r.attachments);
    router.refresh();
  }

  async function test() {
    setBusy("test");
    setMsg(null);
    const f = new FormData();
    if (id) f.set("templateId", id);
    f.set("subject", subject);
    f.set("body", body);
    files.forEach((a) => f.append("keepFile", a.path));
    const r = await sendTestEmail(f);
    setBusy("");
    setMsg(r.ok ? { ok: true, text: `Test sent to ${r.to}.` } : { ok: false, text: r.error });
  }

  const filled = followupEmail({ body: fillFields(body, SAMPLE), appUrl, signature: signature.onFollowups ? signature : null, unsubscribeUrl: `${appUrl}/unsubscribe` });

  return (
    <>
      <Modal
        open={!preview}
        onClose={onClose}
        title={template ? "Edit template" : "New template"}
        footer={
          <>
            {msg && <p className={`mr-auto text-sm ${msg.ok ? "text-emerald-300" : "text-red-400"}`}>{msg.text}</p>}
            {template &&
              (confirmDelete ? (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={!!busy}
                  onClick={async () => {
                    setBusy("delete");
                    const r = await deleteTemplate(template.id);
                    setBusy("");
                    if (!r.ok) return setMsg({ ok: false, text: r.error });
                    router.refresh();
                    onClose();
                  }}
                >
                  Remove for good
                </Button>
              ) : (
                <Button size="sm" variant="ghost" className="text-red-300" onClick={() => setConfirmDelete(true)}>
                  Remove
                </Button>
              ))}
            <Button size="sm" variant="ghost" onClick={() => setPreview(true)}>
              Preview
            </Button>
            <Button size="sm" variant="secondary" onClick={test} disabled={!!busy}>
              {busy === "test" ? "Sending…" : "Test to me"}
            </Button>
            <Button size="sm" onClick={() => save()} disabled={!!busy || !name.trim() || !subject.trim()}>
              {busy === "save" ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <label className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Name</span>
              <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Welcome" />
            </label>
            <div className="flex flex-col gap-1.5">
              <span className={fieldLabel}>Icon</span>
              <div className="flex gap-1">
                {Object.keys(ICONS).map((k) => (
                  <button key={k} type="button" aria-label={k} aria-pressed={icon === k} onClick={() => setIcon(k)} className={cn("rounded-lg p-0.5 ring-2", icon === k ? "ring-brand-500" : "ring-transparent")}>
                    <TemplateIcon icon={k} className="size-8" />
                  </button>
                ))}
              </div>
            </div>
          </div>
          <label className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Subject</span>
            <Input ref={subjectRef} value={subject} onFocus={() => setLastFocus("subject")} onChange={(e) => setSubject(e.target.value)} maxLength={200} />
          </label>
          <div className="flex flex-col gap-1.5">
            <span className={fieldLabel}>Message</span>
            <textarea ref={bodyRef} onFocus={() => setLastFocus("body")} className={`${textareaClass} min-h-[240px]`} value={body} onChange={(e) => setBody(e.target.value)} />
            <FieldButtons
              onInsert={(f) => (lastFocus === "subject" ? insertAtCursor(subjectRef.current, subject, f, setSubject) : insertAtCursor(bodyRef.current, body, f, setBody))}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className={fieldLabel}>Attachments (sent with every email that uses this template)</span>
            {files.map((a) => (
              <div key={a.path} className="flex items-center gap-2 text-sm text-neutral-300">
                <span className="truncate">{a.name}</span>
                <span className="text-xs text-neutral-500">{fileSize(a.size)}</span>
                <button
                  type="button"
                  className="text-xs font-semibold text-neutral-400 hover:text-red-300"
                  onClick={async () => {
                    const r = await removeTemplateFile({ templateId: id, path: a.path });
                    if (r.ok) setFiles(r.attachments);
                    else setMsg({ ok: false, text: r.error });
                  }}
                >
                  Remove
                </button>
              </div>
            ))}
            <div>
              <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={busy === "files"}>
                {busy === "files" ? "Uploading…" : "Attach files or images"}
              </Button>
            </div>
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          </div>
          {template && <p className="text-xs text-neutral-500">Last edited {ago(template.updated_at)}.</p>}
        </div>
      </Modal>
      <EmailPreview
        open={preview}
        onClose={() => setPreview(false)}
        html={filled.html}
        subject={fillFields(subject, SAMPLE)}
        from={from}
        to={SAMPLE.email}
        controls={<p className="text-sm text-neutral-400">Shown with sample details (Jordan, Free plan, character Nova).</p>}
        footer={
          <Button size="sm" variant="ghost" onClick={() => setPreview(false)}>
            Back to editing
          </Button>
        }
      />
    </>
  );
}

/** Paste a template (or open a .txt / .html file). A first line "Subject: …" becomes the subject. */
function ImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function importIt() {
    let subject = "";
    let body = text.replace(/\r\n/g, "\n");
    const m = body.match(/^\s*subject:\s*(.+)\n/i);
    if (m) {
      subject = m[1].trim();
      body = body.slice(m[0].length).replace(/^\n+/, "");
    }
    setBusy(true);
    const r = await saveTemplate({ name: name || subject || "Imported template", subject: subject || name || "Hello from ModelSpawn", body, icon: "note" });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    setName("");
    setText("");
    router.refresh();
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import a template"
      footer={
        <>
          {error && <p className="mr-auto text-sm text-red-400">{error}</p>}
          <Button size="sm" onClick={importIt} disabled={busy || !text.trim()}>
            {busy ? "Importing…" : "Import"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5">
          <span className={fieldLabel}>Name</span>
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Optional" />
        </label>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className={fieldLabel}>Paste the email</span>
            <button type="button" className="text-xs font-semibold text-brand-300 hover:text-brand-200" onClick={() => fileRef.current?.click()}>
              Open a .txt or .html file
            </button>
          </div>
          <textarea className={`${textareaClass} min-h-[240px]`} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Subject: Welcome to ModelSpawn\n\nHey {{first_name}},\n…"} />
          <p className="text-xs text-neutral-500">Start with a line &quot;Subject: …&quot; to set the subject. HTML is turned into plain text.</p>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.html,.htm,.md,text/plain,text/html"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            let t = await f.text();
            if (/\.html?$/i.test(f.name) || /<\w+[^>]*>/.test(t)) {
              const doc = new DOMParser().parseFromString(t, "text/html");
              doc.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
              doc.querySelectorAll("p,div,tr,h1,h2,h3,li").forEach((b) => b.append("\n\n"));
              t = (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
            }
            setText(t);
            if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
          }}
        />
      </div>
    </Modal>
  );
}
