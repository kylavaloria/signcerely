"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AlertIcon, ArrowRight, CheckIcon, Spinner } from "@/components/icons";
import type { QueueState } from "@/lib/batch-rules";
import { friendlyError } from "@/lib/errors";
import { inARow, type Progress } from "@/lib/in-a-row";
import { signTx } from "@/lib/wallet";
import { addTestXlm } from "@/app/documents/[id]/review/send-actions";
import { AdoptSignature, type Adopted } from "@/app/sign/[signerId]/AdoptSignature";
import { prepareSign, submitSign } from "@/app/sign/[signerId]/actions";

export type QueueItem = { signerId: string; title: string; state: QueueState };

type Phase = "idle" | "running" | "funding";

const BADGE: Record<QueueState, { text: string; color: string; bg: string }> = {
  ready: { text: "Ready to sign", color: "#1F6FD6", bg: "var(--blue-tint)" },
  waiting: { text: "Waiting for someone before you", color: "var(--ink-3)", bg: "#F1F4F9" },
  signed: { text: "Signed", color: "#1F9D61", bg: "#E8F6EF" },
  closed: { text: "Stopped", color: "#B42318", bg: "#FDECEC" },
};

export function QueueView(p: {
  items: QueueItem[];
  wallet: string | null;
  myName: string;
  today: string;
  savedSignatureUrl: string | null;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [adopted, setAdopted] = useState<Adopted | null>(null);
  const [checked, setChecked] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsFunds, setNeedsFunds] = useState(false);

  const stateOf = (i: QueueItem): QueueState => (done.has(i.signerId) ? "signed" : i.state);
  const ready = p.items.filter((i) => stateOf(i) === "ready");
  const waiting = p.items.filter((i) => stateOf(i) === "waiting").length;
  const busy = phase !== "idle";

  async function signAll() {
    if (!adopted) return dialog.current?.showModal();
    setError(null);
    setNeedsFunds(false);
    const list = ready;
    const finished = new Set(done);
    setPhase("running");
    const res = await inARow({
      items: list,
      prepare: async (item, offset) => {
        const prep = await prepareSign(
          item.signerId,
          // Save it to the profile once, not on every document.
          { pngBase64: adopted.pngBase64, kind: adopted.kind, saveToProfile: adopted.saveToProfile && offset === 0 },
          offset,
        );
        if (!prep.ok) {
          if (prep.needsFunds) setNeedsFunds(true);
          throw new Error(`${item.title}: ${prep.error}`);
        }
        return prep.xdr;
      },
      approve: async (item, xdr) => {
        const signed = await signTx(xdr, p.wallet!);
        if ("error" in signed) {
          throw new Error(
            signed.error.kind === "declined"
              ? `You declined “${item.title}” in Varial. Nothing was recorded for it. Press the button to continue.`
              : signed.error.message,
          );
        }
        return signed.signedXdr;
      },
      record: async (item, signedXdr) => {
        const r = await submitSign(item.signerId, signedXdr);
        if (!r.ok) throw new Error(`${item.title}: ${r.error}`);
        finished.add(item.signerId);
        setDone(new Set(finished));
      },
      onProgress: setProgress,
    });
    setPhase("idle");
    setProgress(null);
    if (res.error) setError(friendlyError(res.error));
    router.refresh();
  }

  async function fund() {
    setPhase("funding");
    const r = await addTestXlm();
    setPhase("idle");
    if (!r.ok) return setError(r.error);
    setNeedsFunds(false);
    void signAll();
  }

  const label =
    phase === "running" && progress
      ? progress.waitingOn !== null
        ? `Approve ${progress.waitingOn + 1} of ${progress.total} in Varial…`
        : `Recording on Stellar (${progress.recorded} of ${progress.approved})…`
      : phase === "running"
        ? "Preparing…"
        : phase === "funding"
          ? "Adding test XLM…"
          : !adopted
            ? "Add your signature"
            : `Sign ${ready.length} ${ready.length === 1 ? "document" : "documents"}`;

  return (
    <>
      <AdoptSignature ref={dialog} signerName={p.myName} today={p.today} savedSignatureUrl={p.savedSignatureUrl} onAdopt={setAdopted} />

      <div className="card" style={{ boxShadow: "none", padding: 0 }}>
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {p.items.map((item, i) => {
            const s = stateOf(item);
            return (
              <li
                key={item.signerId}
                style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderTop: i ? "1px solid var(--line-2)" : 0, flexWrap: "wrap" }}
              >
                <span style={{ flex: 1, minWidth: 180, fontWeight: 600 }}>{item.title}</span>
                <span style={{ fontSize: 13, fontWeight: 700, color: BADGE[s].color, background: BADGE[s].bg, padding: "4px 10px", borderRadius: 999 }}>
                  {s === "signed" ? <CheckIcon size={13} color="#1F9D61" /> : null} {BADGE[s].text}
                </span>
                <Link href={`/sign/${item.signerId}`} style={{ fontSize: 14.5, fontWeight: 600, minHeight: 44, display: "flex", alignItems: "center" }}>
                  {s === "signed" ? "View" : "Open"}
                </Link>
              </li>
            );
          })}
        </ol>
      </div>

      {waiting > 0 && (
        <p className="help">
          {waiting} {waiting === 1 ? "document is" : "documents are"} waiting for someone who signs before you. We’ll email you when
          they’re ready.
        </p>
      )}

      {p.wallet && ready.length > 0 && (
        <div className="card" style={{ boxShadow: "none", display: "flex", flexDirection: "column", gap: 16 }}>
          {adopted ? (
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={adopted.dataUrl} alt="Your signature" style={{ height: 56, maxWidth: 240, objectFit: "contain" }} />
              <button type="button" className="btn btn-ghost" onClick={() => dialog.current?.showModal()} disabled={busy}>
                Change signature
              </button>
            </div>
          ) : (
            <p className="muted">Your signature goes on every document you sign here, with today’s date.</p>
          )}
          <label style={{ display: "flex", gap: 10, alignItems: "flex-start", cursor: "pointer" }}>
            <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} disabled={busy} style={{ marginTop: 4 }} />
            <span>I’ve looked through these documents and I’m ready to sign all {ready.length}.</span>
          </label>
          <p className="help">
            Varial asks you to approve each one, back to back. They’re recorded on Stellar while you approve, so keep this page open
            until it’s done. It’s free on Test Net.
          </p>
          {phase === "running" && progress && (
            <p className="help" role="status">
              Approved {progress.approved} of {progress.total} · recorded {progress.recorded}
            </p>
          )}
          {error && (
            <p className="note note-red" role="alert">
              <AlertIcon />
              <span>
                {error}{" "}
                {needsFunds && (
                  <button
                    type="button"
                    onClick={fund}
                    disabled={busy}
                    style={{ border: 0, background: "none", padding: 0, font: "inherit", fontWeight: 700, color: "var(--blue)", textDecoration: "underline", cursor: "pointer" }}
                  >
                    Add free test XLM
                  </button>
                )}
              </span>
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={signAll}
            disabled={busy || (Boolean(adopted) && !checked)}
            aria-busy={busy}
            style={{ alignSelf: "flex-start" }}
          >
            {busy ? <Spinner /> : null}
            {label}
            {!busy && <ArrowRight />}
          </button>
        </div>
      )}

      {p.items.length > 0 && ready.length === 0 && waiting === 0 && (
        <p className="note note-green" role="status">
          <CheckIcon color="#1F9D61" />
          <span>Nothing left for you to sign here. We’ll email you when everyone is done.</span>
        </p>
      )}
    </>
  );
}
