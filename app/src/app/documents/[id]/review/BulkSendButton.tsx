"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertIcon, ArrowRight, Spinner } from "@/components/icons";
import { friendlyError } from "@/lib/errors";
import { signTx } from "@/lib/wallet";
import { addTestXlm, finishBatchSend, prepareSend, submitSend } from "./send-actions";

type Phase = "idle" | "preparing" | "wallet" | "recording" | "emailing" | "funding";

/**
 * Bulk send: each document is its own on-chain record, so the wallet approves
 * them one after another. If something fails, pressing the button again picks
 * up where it stopped.
 */
export function BulkSendButton({
  batchId,
  documentIds,
  wallet,
  blocked,
}: {
  batchId: string;
  documentIds: string[];
  wallet: string;
  blocked?: string;
}) {
  const router = useRouter();
  const sent = useRef(new Set<string>());
  const [phase, setPhase] = useState<Phase>("idle");
  const [current, setCurrent] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [needsFunds, setNeedsFunds] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const total = documentIds.length;

  async function sendAll() {
    setError(null);
    setNeedsFunds(false);
    try {
      for (let i = 0; i < total; i++) {
        const id = documentIds[i];
        if (sent.current.has(id)) continue;
        setCurrent(i + 1);
        setPhase("preparing");
        const prep = await prepareSend(id);
        if (!prep.ok) {
          setNeedsFunds(Boolean(prep.needsFunds));
          throw new Error(prep.error);
        }
        setPhase("wallet");
        const signed = await signTx(prep.xdr, wallet);
        if ("error" in signed) {
          throw new Error(
            signed.error.kind === "declined"
              ? `You declined document ${i + 1} in Varial. ${sent.current.size} of ${total} are sent; press the button to continue.`
              : signed.error.message,
          );
        }
        setPhase("recording");
        const done = await submitSend(id, signed.signedXdr);
        if (!done.ok) throw new Error(done.error);
        sent.current.add(id);
        setSentCount(sent.current.size);
      }
      setPhase("emailing");
      const fin = await finishBatchSend(batchId);
      if (!fin.ok) throw new Error(fin.error);
      router.push(
        fin.emailFailed.length
          ? `/dashboard?bulk=sent&emailFailed=${encodeURIComponent(fin.emailFailed.join(", "))}`
          : "/dashboard?bulk=sent",
      );
    } catch (e) {
      setError(friendlyError(e));
      setPhase("idle");
    }
  }

  async function fund() {
    setError(null);
    setPhase("funding");
    const r = await addTestXlm();
    setPhase("idle");
    if (!r.ok) return setError(r.error);
    setNeedsFunds(false);
    void sendAll();
  }

  const slot = error ? document.getElementById("send-error-slot") : null;
  useEffect(() => {
    if (error) document.getElementById("send-error-slot")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [error]);

  const busy = phase !== "idle";
  const label =
    phase === "preparing"
      ? `Preparing ${current} of ${total}…`
      : phase === "wallet"
        ? `Approve ${current} of ${total} in Varial…`
        : phase === "recording"
          ? `Recording ${current} of ${total}…`
          : phase === "emailing"
            ? "Emailing signers…"
            : phase === "funding"
              ? "Adding test XLM…"
              : sentCount
                ? `Continue sending (${sentCount} of ${total} sent)`
                : `Send all ${total}`;

  const errorNote = error && (
    <p className="note note-red" role="alert">
      <AlertIcon />
      <span>
        {error}
        {needsFunds && (
          <>
            {" "}
            <button
              type="button"
              onClick={fund}
              disabled={busy}
              style={{ border: 0, background: "none", padding: 0, font: "inherit", fontWeight: 700, color: "var(--blue)", textDecoration: "underline", cursor: "pointer" }}
            >
              Add free test XLM
            </button>
          </>
        )}
      </span>
    </p>
  );

  return (
    <>
      {errorNote && (slot ? createPortal(errorNote, slot) : errorNote)}
      <button
        type="button"
        className="btn btn-primary"
        onClick={sendAll}
        disabled={busy || Boolean(blocked)}
        aria-busy={busy}
        title={blocked}
      >
        {busy ? <Spinner /> : null}
        {label}
        {!busy && <ArrowRight />}
      </button>
    </>
  );
}
