"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cleanSignatureHtml, followupEmail, type Signature } from "@/lib/crm/email-html";
import { saveSignature, uploadSignatureImage } from "@/app/(app)/admin/crm-actions";
import { Chip, Modal, Switch, fieldLabel, textareaClass } from "./ui";

/** Signature: fill in the fields, or import one (paste from Gmail, an .html file, or a picture). */
export function SignatureDialog({ open, onClose, signature, appUrl }: { open: boolean; onClose: () => void; signature: Signature; appUrl: string }) {
  const router = useRouter();
  const [sig, setSig] = useState<Signature>(signature);
  const [mode, setMode] = useState<"fields" | "import">(signature.html ? "import" : "fields");
  const [paste, setPaste] = useState(signature.html);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const htmlRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLDivElement>(null);

  const current: Signature = mode === "import" ? { ...sig, html: cleanSignatureHtml(paste) } : { ...sig, html: "" };
  const preview = useMemo(
    () => followupEmail({ body: "Hey Jordan,\n\nThis is how your signature looks under an email.", appUrl, signature: current, unsubscribeUrl: `${appUrl}/unsubscribe` }).html,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [JSON.stringify(current), appUrl],
  );

  async function save() {
    setBusy("save");
    setError("");
    const r = await saveSignature(current);
    setBusy("");
    if (!r.ok) return setError(r.error);
    router.refresh();
    onClose();
  }

  async function uploadImage(f: File | undefined) {
    if (!f) return;
    const form = new FormData();
    form.set("file", f);
    setBusy("img");
    const r = await uploadSignatureImage(form);
    setBusy("");
    if (!r.ok) return setError(r.error);
    setMode("import");
    setPaste((p) => `${p}${p ? "<br>" : ""}<img src="${r.url}" alt="${sig.name || "Signature"}" width="240" style="max-width:240px;height:auto">`);
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Signature"
      wide
      footer={
        <>
          {error && <p className="mr-auto text-sm text-red-400">{error}</p>}
          <Button size="sm" onClick={save} disabled={!!busy}>
            {busy === "save" ? "Saving…" : "Save signature"}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          <div className="flex gap-2">
            <Chip active={mode === "fields"} onClick={() => setMode("fields")}>
              Fill in
            </Chip>
            <Chip active={mode === "import"} onClick={() => setMode("import")}>
              Import
            </Chip>
          </div>
          {mode === "fields" ? (
            <>
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Name</span>
                <Input value={sig.name} onChange={(e) => setSig({ ...sig, name: e.target.value })} maxLength={80} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Title</span>
                <Input value={sig.title} onChange={(e) => setSig({ ...sig, title: e.target.value })} maxLength={120} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Links (one per line: a site, or @handle for X)</span>
                <textarea className={`${textareaClass} min-h-20`} value={sig.links.join("\n")} onChange={(e) => setSig({ ...sig, links: e.target.value.split("\n").slice(0, 4) })} />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-neutral-300">
                Show the ModelSpawn logo
                <Switch label="Show the logo" on={sig.logo === "brand"} onChange={(on) => setSig({ ...sig, logo: on ? "brand" : "none" })} />
              </label>
            </>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <span className={fieldLabel}>Paste your signature from Gmail</span>
                <div
                  ref={pasteRef}
                  contentEditable
                  suppressContentEditableWarning
                  onPaste={(e) => {
                    const html = e.clipboardData.getData("text/html");
                    const text = e.clipboardData.getData("text/plain");
                    e.preventDefault();
                    setPaste(html || text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>"));
                  }}
                  className="min-h-20 rounded-lg border border-dashed border-neutral-600 bg-neutral-950/60 px-3 py-3 text-sm text-neutral-500 focus:border-brand-500 focus:outline-none"
                >
                  Click here and paste (Ctrl+V). In Gmail: Settings → See all settings → Signature, select it all and copy.
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" onClick={() => htmlRef.current?.click()}>
                  Upload .html
                </Button>
                <Button size="sm" variant="outline" onClick={() => imgRef.current?.click()} disabled={busy === "img"}>
                  {busy === "img" ? "Uploading…" : "Add a picture"}
                </Button>
                {paste && (
                  <Button size="sm" variant="ghost" onClick={() => setPaste("")}>
                    Clear
                  </Button>
                )}
              </div>
              <details className="text-sm text-neutral-400">
                <summary className="cursor-pointer font-semibold">Edit the HTML</summary>
                <textarea className={`${textareaClass} mt-2 min-h-32 font-mono text-xs`} value={paste} onChange={(e) => setPaste(e.target.value)} />
              </details>
              <p className="text-xs text-neutral-500">Scripts and anything unsafe are removed. Pictures need to be online (https) or added with Add a picture.</p>
              <input ref={htmlRef} type="file" accept=".html,.htm,text/html" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setPaste(await f.text()); }} />
              <input ref={imgRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { uploadImage(e.target.files?.[0]); e.target.value = ""; }} />
            </>
          )}
          <div className="flex flex-col gap-3 border-t border-neutral-800 pt-4">
            <label className="flex items-center justify-between gap-3 text-sm text-neutral-300">
              Add it to follow-up emails
              <Switch label="Add to follow-ups" on={sig.onFollowups} onChange={(on) => setSig({ ...sig, onFollowups: on })} />
            </label>
            <label className="flex items-center justify-between gap-3 text-sm text-neutral-300">
              Add it to New Drop blasts
              <Switch label="Add to blasts" on={sig.onBlasts} onChange={(on) => setSig({ ...sig, onBlasts: on })} />
            </label>
          </div>
        </div>
        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-neutral-500">Preview</div>
          <iframe title="Signature preview" sandbox="" srcDoc={preview} className="h-[420px] w-full rounded-xl border border-neutral-800 bg-[#0e0e11]" />
        </div>
      </div>
    </Modal>
  );
}
