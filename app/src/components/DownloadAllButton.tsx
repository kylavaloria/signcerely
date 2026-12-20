"use client";

import { useState } from "react";
import { senderBatchDownloadLinks } from "@/app/documents/[id]/batch-download-actions";
import { queueDownloadLinks } from "@/app/queue/[inviteId]/actions";
import { signedFileName } from "@/lib/file-name";
import { downloadZip } from "@/lib/zip-download";
import { Spinner } from "./icons";

/** "Download all signed copies" for a bulk send, as one zip. */
export function DownloadAllButton({
  source,
  title,
  count,
  className = "btn btn-secondary",
}: {
  source: { kind: "queue" | "sender"; id: string };
  title: string;
  count: number;
  className?: string;
}) {
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setProgress("Preparing…");
    try {
      const res = source.kind === "queue" ? await queueDownloadLinks(source.id) : await senderBatchDownloadLinks(source.id);
      if (!res.ok) throw new Error(res.error);
      if (!res.links.length) throw new Error("No signed copies are ready yet.");
      await downloadZip(signedFileName(title).replace(/\.pdf$/, ".zip"), res.links, (d, t) => setProgress(`Downloading ${d} of ${t}…`));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t download. Please try again.");
    } finally {
      setProgress(null);
    }
  }

  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 6 }}>
      <button type="button" className={className} onClick={run} disabled={Boolean(progress)} aria-busy={Boolean(progress)}>
        {progress ? (
          <>
            <Spinner /> {progress}
          </>
        ) : (
          `Download all ${count} signed (zip)`
        )}
      </button>
      {error && (
        <span role="alert" className="help" style={{ color: "#B42318" }}>
          {error}
        </span>
      )}
    </span>
  );
}
