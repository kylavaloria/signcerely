"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertIcon, ArrowRight, CheckIcon, Spinner } from "@/components/icons";
import { MAX_BATCH, layoutProblem, titleFromFilename } from "@/lib/batch-rules";
import { MAX_PDF_BYTES, prettyBytes } from "@/lib/doc-rules";
import { friendlyError } from "@/lib/errors";
import { loadPdf, looksLikePdf, sha256Hex } from "@/lib/pdf";
import { browserStorage } from "@/lib/supabase-browser";
import { createDraft, finishUpload, startBatch } from "../new/actions";

type Picked = { file: File; buf: ArrayBuffer; pageCount: number; hash: string; title: string };

export function BulkUpload() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [files, setFiles] = useState<Picked[]>([]);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  async function add(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    setReading(true);
    const next = [...files];
    const problems: string[] = [];
    for (const file of Array.from(list)) {
      if (next.length >= MAX_BATCH) {
        problems.push(`Only the first ${MAX_BATCH} files were added.`);
        break;
      }
      if (file.size > MAX_PDF_BYTES) {
        problems.push(`${file.name} is over 10 MB.`);
        continue;
      }
      try {
        const buf = await file.arrayBuffer();
        if (!looksLikePdf(buf)) throw new Error("not a PDF");
        const [pdf, hash] = await Promise.all([loadPdf(buf.slice(0)), sha256Hex(buf)]);
        if (next.some((f) => f.hash === hash)) {
          problems.push(`${file.name} is the same file as one already added.`);
          continue;
        }
        next.push({ file, buf, pageCount: pdf.numPages, hash, title: titleFromFilename(file.name) });
        void pdf.cleanup?.();
      } catch {
        problems.push(`${file.name} couldn’t be opened as a PDF.`);
      }
    }
    setFiles(next);
    setReading(false);
    if (problems.length) setError(problems.join(" "));
    if (input.current) input.current.value = "";
  }

  async function submit() {
    setError(null);
    if (!name.trim()) return setError("Give this bulk send a name, like “Workshop certificates”.");
    const problem = layoutProblem(files.map((f) => ({ name: f.file.name, pageCount: f.pageCount })));
    if (problem) return setError(problem);
    try {
      setProgress({ done: 0, total: files.length });
      const batch = await startBatch(name);
      if (!batch.ok) throw new Error(batch.error);
      let first: string | null = null;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const draft = await createDraft(
          { title: f.title, summary: "", pageCount: f.pageCount, sha256: f.hash, size: f.file.size },
          batch.id,
        );
        if (!draft.ok) throw new Error(`${f.file.name}: ${draft.error}`);
        const { error: upErr } = await browserStorage()
          .from("documents")
          .uploadToSignedUrl(draft.path, draft.token, new Blob([f.buf], { type: "application/pdf" }), {
            contentType: "application/pdf",
          });
        if (upErr) throw new Error(`${f.file.name}: the upload failed. Check your connection and try again.`);
        const done = await finishUpload(draft.id);
        if (!done.ok) throw new Error(`${f.file.name}: ${done.error}`);
        first ??= draft.id;
        setProgress({ done: i + 1, total: files.length });
      }
      router.push(`/documents/${first}/signers`);
    } catch (e) {
      setError(friendlyError(e));
      setProgress(null);
    }
  }

  const busy = reading || progress !== null;

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 24, width: "100%", maxWidth: 720 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h2 className="h" style={{ fontSize: 32, fontWeight: 700 }}>
            Bulk send
          </h2>
          <p className="muted" style={{ fontSize: 17 }}>
            Send up to {MAX_BATCH} documents with the same signers, like certificates for a workshop. You set up the signers and
            signature spots once. Each signer gets one email and signs them all from one page.
          </p>
        </div>

        <div className="field">
          <label htmlFor="batch-name" className="label">
            Name
          </label>
          <input
            id="batch-name"
            className="input"
            value={name}
            maxLength={200}
            placeholder="Workshop certificates"
            onChange={(e) => setName(e.target.value)}
          />
          <p className="help">Signers see this in their email.</p>
        </div>

        <input
          ref={input}
          id="pdfs"
          type="file"
          multiple
          accept="application/pdf,.pdf"
          className="visually-hidden"
          onChange={(e) => add(e.target.files)}
        />
        <label
          htmlFor="pdfs"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void add(e.dataTransfer.files);
          }}
          style={{
            border: `2px dashed ${dragOver ? "var(--blue)" : "#AEBBE3"}`,
            background: dragOver ? "var(--blue-tint)" : "#fff",
            borderRadius: 16,
            padding: "32px 24px",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 10,
            textAlign: "center",
            cursor: busy ? "default" : "pointer",
          }}
        >
          {reading ? <Spinner size={28} /> : null}
          <span className="btn btn-primary" style={{ pointerEvents: "none" }}>
            {reading ? "Opening…" : files.length ? "Add more PDFs" : "Choose PDFs"}
          </span>
          <span className="help">or drag them here · same layout and page count · up to 10 MB each</span>
        </label>

        {files.length > 0 && (
          <div className="card" style={{ boxShadow: "none", padding: 0 }}>
            <p style={{ padding: "14px 18px", fontWeight: 700, borderBottom: "1px solid var(--line-2)" }}>
              {files.length} {files.length === 1 ? "document" : "documents"}
            </p>
            <ol style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 360, overflowY: "auto" }}>
              {files.map((f, i) => (
                <li
                  key={f.hash}
                  style={{ display: "flex", alignItems: "center", gap: 12, padding: "10px 18px", borderTop: i ? "1px solid var(--line-2)" : 0 }}
                >
                  <CheckIcon size={16} color="#1F9D61" />
                  <input
                    className="input"
                    aria-label={`Title for ${f.file.name}`}
                    value={f.title}
                    maxLength={200}
                    disabled={busy}
                    onChange={(e) => setFiles(files.map((x) => (x.hash === f.hash ? { ...x, title: e.target.value } : x)))}
                    style={{ flex: 1, minWidth: 0, minHeight: 40 }}
                  />
                  <span className="help" style={{ whiteSpace: "nowrap" }}>
                    {f.pageCount} p · {prettyBytes(f.file.size)}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy}
                    onClick={() => setFiles(files.filter((x) => x.hash !== f.hash))}
                    aria-label={`Remove ${f.file.name}`}
                    style={{ minHeight: 40, padding: "0 10px" }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}

        {error && (
          <p className="note note-red" role="alert">
            <AlertIcon />
            <span>{error}</span>
          </p>
        )}
      </div>

      <div className="wizard-footer">
        <div className="wizard-footer-group">
          <Link className="btn btn-ghost" href="/documents/new">
            Single document instead
          </Link>
        </div>
        <div className="wizard-footer-group">
          <button type="button" className="btn btn-primary" onClick={submit} disabled={busy || files.length === 0} aria-busy={busy}>
            {progress ? (
              <>
                <Spinner /> Uploading {progress.done} of {progress.total}…
              </>
            ) : (
              <>
                Continue <ArrowRight />
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
