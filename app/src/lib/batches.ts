import "server-only";
import { firstEmailSlots, uniqueNames } from "./batch-rules";
import { DOCS_BUCKET } from "./documents";
import { signedFileName } from "./file-name";
import type { ToSign } from "./documents";
import { appUrl, escapeHtml, layout, sendEmail } from "./email";
import { decryptSecret, encryptSecret, generateInviteKey } from "./invite-keys";
import { getProfile } from "./profile";
import { db, dbError } from "./supabase";

/**
 * Bulk send. A batch groups documents that share signers and box positions.
 * The sender sets up the first ("lead") draft and the same setup is copied to
 * the rest; each document is still its own on-chain record. Signers get one
 * link per batch that opens their signing queue.
 */

export type Batch = { id: string; title: string; sender_wallet: string; sent_at: string | null };

export async function createBatch(wallet: string, title: string): Promise<string> {
  const { data, error } = await db().from("batches").insert({ sender_wallet: wallet, title }).select("id").single();
  if (error || !data) throw error ?? new Error("Couldn’t create the batch.");
  return data.id;
}

export async function getOwnedBatch(batchId: string, wallet: string): Promise<Batch | null> {
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) return null;
  const { data } = await db()
    .from("batches")
    .select("id, title, sender_wallet, sent_at")
    .eq("id", batchId)
    .eq("sender_wallet", wallet)
    .maybeSingle();
  return data;
}

export async function batchIdOf(documentId: string): Promise<string | null> {
  const { data } = await db().from("documents").select("batch_id").eq("id", documentId).maybeSingle();
  return data?.batch_id ?? null;
}

/** The batch's uploaded drafts, oldest first (the first is the lead). */
export async function batchDrafts(batchId: string, wallet: string): Promise<{ id: string; title: string }[]> {
  const { data, error } = await db()
    .from("documents")
    .select("id, title")
    .eq("batch_id", batchId)
    .eq("sender_wallet", wallet)
    .eq("status", "draft")
    .not("file_path", "is", null)
    .order("created_at")
    .order("title");
  if (error) throw dbError(error);
  return data ?? [];
}

/** For the setup pages: "this applies to all N documents in <batch>". */
export async function batchSummary(documentId: string, wallet: string): Promise<{ id: string; title: string; count: number } | null> {
  const batchId = await batchIdOf(documentId);
  if (!batchId) return null;
  const batch = await getOwnedBatch(batchId, wallet);
  if (!batch) return null;
  return { id: batch.id, title: batch.title, count: (await batchDrafts(batchId, wallet)).length };
}

/** Give every other draft in the batch the lead's signers and signing order. */
export async function copySignersToBatch(leadId: string, batchId: string, wallet: string): Promise<void> {
  const [{ data: lead }, { data: leadSigners }] = await Promise.all([
    db().from("documents").select("in_order").eq("id", leadId).single(),
    db().from("document_signers").select("slot, invited_name, invited_email").eq("document_id", leadId).order("slot"),
  ]);
  if (!lead || !leadSigners) throw new Error("Couldn’t read the signers.");
  for (const d of await batchDrafts(batchId, wallet)) {
    if (d.id === leadId) continue;
    const { data: mine } = await db().from("document_signers").select("id, invited_email").eq("document_id", d.id);
    const byEmail = new Map((mine ?? []).map((s) => [s.invited_email.toLowerCase(), s.id]));
    const payload = leadSigners.map((s) => {
      const id = byEmail.get(s.invited_email.toLowerCase());
      if (id) return { id, slot: s.slot, name: s.invited_name, email: s.invited_email };
      const key = generateInviteKey();
      return {
        slot: s.slot,
        name: s.invited_name,
        email: s.invited_email,
        invite_public_key: key.publicKeyHex,
        invite_secret_enc: encryptSecret(key.secretHex),
      };
    });
    const { error } = await db().rpc("save_draft_signers", { p_document_id: d.id, p_signers: payload });
    if (error) throw dbError(error);
    await db().from("documents").update({ in_order: lead.in_order }).eq("id", d.id);
  }
}

/** Put the lead's signature boxes at the same spots on every other draft. */
export async function copyFieldsToBatch(leadId: string, batchId: string, wallet: string): Promise<void> {
  const [{ data: leadSigners }, { data: fields }] = await Promise.all([
    db().from("document_signers").select("id, slot").eq("document_id", leadId),
    db().from("signature_fields").select("signer_id, page, x, y, width, height").eq("document_id", leadId),
  ]);
  const slotOf = new Map((leadSigners ?? []).map((s) => [s.id, s.slot]));
  for (const d of await batchDrafts(batchId, wallet)) {
    if (d.id === leadId) continue;
    const { data: mine } = await db().from("document_signers").select("id, slot").eq("document_id", d.id);
    const idOf = new Map((mine ?? []).map((s) => [s.slot, s.id]));
    const copy = (fields ?? []).map((f) => ({
      signer_id: idOf.get(slotOf.get(f.signer_id)!)!,
      page: f.page,
      x: f.x,
      y: f.y,
      width: f.width,
      height: f.height,
    }));
    if (copy.some((f) => !f.signer_id)) throw new Error("The signers don’t match across the batch.");
    const { error } = await db().rpc("save_draft_fields", { p_document_id: d.id, p_fields: copy });
    if (error) throw dbError(error);
  }
}

type BatchInvite = { id: string; invited_name: string; invited_email: string; invite_secret_enc: string; emailed_at: string | null };

/** One queue link per signer; created when the batch is sent. */
async function ensureInvites(batchId: string, signers: { invited_name: string; invited_email: string }[]): Promise<BatchInvite[]> {
  const { data: existing } = await db()
    .from("batch_invites")
    .select("id, invited_name, invited_email, invite_secret_enc, emailed_at")
    .eq("batch_id", batchId);
  const have = new Set((existing ?? []).map((i) => i.invited_email.toLowerCase()));
  const add = signers
    .filter((s) => !have.has(s.invited_email.toLowerCase()))
    .map((s) => {
      const key = generateInviteKey();
      return {
        batch_id: batchId,
        invited_name: s.invited_name,
        invited_email: s.invited_email.toLowerCase(),
        invite_public_key: key.publicKeyHex,
        invite_secret_enc: encryptSecret(key.secretHex),
      };
    });
  if (add.length) {
    const { error } = await db().from("batch_invites").insert(add);
    if (error) throw dbError(error);
  }
  const { data } = await db()
    .from("batch_invites")
    .select("id, invited_name, invited_email, invite_secret_enc, emailed_at")
    .eq("batch_id", batchId);
  return data ?? [];
}

async function queueLink(invite: BatchInvite): Promise<string> {
  return `${await appUrl()}/queue/${invite.id}#k=${decryptSecret(invite.invite_secret_enc)}`;
}

/** The signers of any one document in the batch (they're the same in all). */
async function batchSigners(batchId: string) {
  const { data: doc } = await db()
    .from("documents")
    .select("id, in_order")
    .eq("batch_id", batchId)
    .neq("status", "draft")
    .limit(1)
    .maybeSingle();
  if (!doc) return null;
  const { data: signers } = await db()
    .from("document_signers")
    .select("slot, invited_name, invited_email")
    .eq("document_id", doc.id)
    .order("slot");
  return { inOrder: doc.in_order, signers: signers ?? [] };
}

async function emailQueue(
  invite: BatchInvite,
  kind: "invite" | "your-turn",
  ctx: { batchTitle: string; count: number; senderName: string },
): Promise<boolean> {
  const link = await queueLink(invite);
  if (process.env.NODE_ENV !== "production") console.log(`[batch] ${invite.invited_email} → ${link}`);
  const first = invite.invited_name.split(/\s+/)[0];
  const what = `${ctx.count} document${ctx.count === 1 ? "" : "s"} in <strong>${escapeHtml(ctx.batchTitle)}</strong>`;
  const lead =
    kind === "your-turn"
      ? `It’s your turn to sign ${what}.`
      : `${escapeHtml(ctx.senderName)} invited you to sign ${what}.`;
  const res = await sendEmail({
    to: invite.invited_email,
    subject: kind === "your-turn" ? `Your turn to sign: ${ctx.batchTitle}` : `${ctx.senderName} invited you to sign ${ctx.batchTitle}`,
    text: `Hi ${first},\n\n${lead.replace(/<[^>]+>/g, "")}\n\nAdd your signature once, then approve them one after another: ${link}\n\nThis link is just for you — please don't forward it.`,
    html: layout({
      heading: kind === "your-turn" ? "Your turn to sign." : "You’re invited to sign",
      body: `Hi ${escapeHtml(first)}, ${lead}<br><br>Add your signature once, then approve them one after another.`,
      button: { label: "Open my signing queue", url: link },
      footer: "This link is just for you — please don’t forward it. You’ll need a free Varial wallet to sign.",
    }),
  });
  if (res.ok) await db().from("batch_invites").update({ emailed_at: new Date().toISOString() }).eq("id", invite.id);
  return res.ok;
}

async function emailContext(batchId: string) {
  const { data: b } = await db().from("batches").select("title, sender_wallet").eq("id", batchId).single();
  const sender = b ? await getProfile(b.sender_wallet) : null;
  const { count } = await db().from("documents").select("id", { count: "exact", head: true }).eq("batch_id", batchId).neq("status", "draft");
  return { batchTitle: b?.title ?? "your documents", count: count ?? 0, senderName: sender?.full_name ?? "Someone", senderEmail: sender?.email ?? null };
}

/** After every document is on-chain: one email per signer (only the first signer when signing in order). */
export async function emailBatchInvites(batchId: string): Promise<{ failed: string[] }> {
  const s = await batchSigners(batchId);
  if (!s) return { failed: [] };
  await db().from("batches").update({ sent_at: new Date().toISOString() }).eq("id", batchId).is("sent_at", null);
  const invites = await ensureInvites(batchId, s.signers);
  const ctx = await emailContext(batchId);
  const slots = firstEmailSlots(s.inOrder, s.signers.map((x) => x.slot));
  const failed: string[] = [];
  for (const slot of slots) {
    const signer = s.signers.find((x) => x.slot === slot)!;
    if (ctx.senderEmail && signer.invited_email.toLowerCase() === ctx.senderEmail.toLowerCase()) continue;
    const inv = invites.find((i) => i.invited_email === signer.invited_email.toLowerCase());
    if (!inv || inv.emailed_at) continue;
    if (!(await emailQueue(inv, "invite", ctx))) failed.push(signer.invited_name);
  }
  return { failed };
}

/**
 * Signing in order: once a signer has nothing left that's ready for them in
 * the batch, tell the next signer (once) that their queue is ready.
 */
export async function nudgeNextInBatch(batchId: string, mySlot: number): Promise<void> {
  const s = await batchSigners(batchId);
  if (!s?.inOrder) return;
  const next = s.signers.find((x) => x.slot === mySlot + 1);
  if (!next) return;
  const { data: docs } = await db().from("documents").select("id").eq("batch_id", batchId).eq("status", "pending");
  const ids = (docs ?? []).map((d) => d.id);
  if (ids.length) {
    const { count } = await db()
      .from("document_signers")
      .select("id", { count: "exact", head: true })
      .in("document_id", ids)
      .eq("slot", mySlot)
      .not("status", "in", "(signed,declined)");
    if ((count ?? 0) > 0) return;
  }
  const invites = await ensureInvites(batchId, s.signers);
  const inv = invites.find((i) => i.invited_email === next.invited_email.toLowerCase());
  if (!inv || inv.emailed_at) return;
  const ctx = await emailContext(batchId);
  if (ctx.senderEmail && next.invited_email.toLowerCase() === ctx.senderEmail.toLowerCase()) return;
  await emailQueue(inv, "your-turn", ctx);
}

/** When the last document in the batch completes: one "all signed" email each, instead of one per document. */
export async function emailBatchCompletedIfDone(batchId: string): Promise<void> {
  const { count } = await db().from("documents").select("id", { count: "exact", head: true }).eq("batch_id", batchId).eq("status", "pending");
  if ((count ?? 0) > 0) return;
  const s = await batchSigners(batchId);
  if (!s) return;
  const ctx = await emailContext(batchId);
  const invites = await ensureInvites(batchId, s.signers);
  const base = await appUrl();
  const recipients = new Map<string, { name: string; url: string }>();
  for (const inv of invites) recipients.set(inv.invited_email, { name: inv.invited_name, url: await queueLink(inv) });
  if (ctx.senderEmail) recipients.set(ctx.senderEmail.toLowerCase(), { name: ctx.senderName, url: `${base}/dashboard` });
  for (const [email, r] of recipients) {
    const first = r.name.split(/\s+/)[0];
    const res = await sendEmail({
      to: email,
      subject: `Signing finished: ${ctx.batchTitle}`,
      text: `Hi ${first},\n\nSigning is finished for "${ctx.batchTitle}" (${ctx.count} documents).\n\nSee and download the signed copies: ${r.url}\n\nAnyone can check a signed copy at ${base}/verify.`,
      html: layout({
        heading: "Signing is finished",
        body: `Hi ${escapeHtml(first)}, signing is finished for <strong>${escapeHtml(ctx.batchTitle)}</strong> (${ctx.count} documents).`,
        button: { label: "See the signed copies", url: r.url },
        footer: `Anyone can check a signed copy at ${escapeHtml(base)}/verify — no account needed.`,
      }),
    });
    if (!res.ok) console.warn(`[email] batch completed notice to ${email} not sent: ${res.reason}`);
  }
}

/**
 * Dashboard: show the documents from one bulk send that wait on this person as
 * a single "Sign all" card that opens their signing queue.
 */
export async function groupBatchesToSign(list: ToSign[]): Promise<ToSign[]> {
  const ids = [...new Set(list.map((t) => t.batchId).filter(Boolean) as string[])];
  if (!ids.length) return list;
  const [{ data: batches }, { data: invites }] = await Promise.all([
    db().from("batches").select("id, title").in("id", ids),
    db().from("batch_invites").select("id, batch_id, invited_email").in("batch_id", ids),
  ]);
  const out: ToSign[] = [];
  const seen = new Map<string, ToSign>();
  for (const t of list) {
    if (!t.batchId) {
      out.push(t);
      continue;
    }
    const key = `${t.batchId}:${t.invitedEmail.toLowerCase()}`;
    const card = seen.get(key);
    if (card) {
      card.batch!.count++;
      continue;
    }
    const queueId =
      invites?.find((i) => i.batch_id === t.batchId && i.invited_email === t.invitedEmail.toLowerCase())?.id ?? null;
    const grouped: ToSign = {
      ...t,
      title: batches?.find((b) => b.id === t.batchId)?.title ?? t.title,
      summary: null,
      batch: { title: t.title, count: 1, queueId },
    };
    seen.set(key, grouped);
    out.push(grouped);
  }
  // A "batch" of one is just a document.
  return out.map((t) => (t.batch && t.batch.count === 1 ? { ...t, title: t.batch.title, batch: undefined } : t));
}

export type DownloadLink = { name: string; url: string };

/**
 * Short-lived links to the signed copies of the batch's completed documents.
 * The browser fetches them and builds the zip itself, so no file size limit
 * applies on the server. `email` limits it to documents that person signs.
 */
export async function batchDownloadLinks(batchId: string, email: string | null): Promise<DownloadLink[]> {
  const { data: docs } = await db()
    .from("documents")
    .select("title, final_file_path, document_signers(invited_email)")
    .eq("batch_id", batchId)
    .eq("status", "completed")
    .not("final_file_path", "is", null)
    .order("created_at")
    .order("title");
  const mine = (docs ?? []).filter(
    (d) =>
      !email ||
      ((d.document_signers ?? []) as { invited_email: string }[]).some((s) => s.invited_email.toLowerCase() === email.toLowerCase()),
  );
  if (!mine.length) return [];
  const { data: signed, error } = await db()
    .storage.from(DOCS_BUCKET)
    .createSignedUrls(mine.map((d) => d.final_file_path!), 60 * 5);
  if (error || !signed) throw error ?? new Error("Couldn’t create the download links.");
  return uniqueNames(mine.map((d) => signedFileName(d.title))).map((name, i) => ({ name, url: signed[i].signedUrl! }));
}
