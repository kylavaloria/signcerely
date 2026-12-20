"use server";

import { unlockBatchInvite } from "@/lib/invite-access";

export async function unlockQueue(inviteId: string, secretHex: string): Promise<{ ok: boolean }> {
  if (!/^[0-9a-f]{64}$/.test(secretHex)) return { ok: false };
  return { ok: await unlockBatchInvite(inviteId, secretHex) };
}
