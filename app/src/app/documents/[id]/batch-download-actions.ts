"use server";

import { batchDownloadLinks, getOwnedBatch, type DownloadLink } from "@/lib/batches";
import { getSession } from "@/lib/session";

/** Sender: links to every signed copy in their bulk send, for "Download all". */
export async function senderBatchDownloadLinks(batchId: string): Promise<{ ok: true; links: DownloadLink[] } | { ok: false; error: string }> {
  const session = await getSession();
  if (!session) return { ok: false, error: "Your session ended. Please sign in again." };
  const batch = await getOwnedBatch(batchId, session.wallet);
  if (!batch) return { ok: false, error: "Bulk send not found." };
  try {
    return { ok: true, links: await batchDownloadLinks(batch.id, null) };
  } catch (e) {
    console.error("senderBatchDownloadLinks failed", e);
    return { ok: false, error: "Couldn’t prepare the download. Please try again." };
  }
}
