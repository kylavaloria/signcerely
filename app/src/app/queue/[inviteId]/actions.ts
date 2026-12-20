"use server";

import { batchDownloadLinks, type DownloadLink } from "@/lib/batches";
import { getBatchInviteAccess, unlockBatchInvite } from "@/lib/invite-access";

export async function unlockQueue(inviteId: string, secretHex: string): Promise<{ ok: boolean }> {
  if (!/^[0-9a-f]{64}$/.test(secretHex)) return { ok: false };
  return { ok: await unlockBatchInvite(inviteId, secretHex) };
}

/** Links to this person's signed copies in the batch, for "Download all". */
export async function queueDownloadLinks(inviteId: string): Promise<{ ok: true; links: DownloadLink[] } | { ok: false; error: string }> {
  const access = await getBatchInviteAccess(inviteId);
  if (!access?.unlocked) return { ok: false, error: "Open this page from your email to download." };
  try {
    return { ok: true, links: await batchDownloadLinks(access.invite.batch_id, access.invite.invited_email) };
  } catch (e) {
    console.error("queueDownloadLinks failed", e);
    return { ok: false, error: "Couldn’t prepare the download. Please try again." };
  }
}
