import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/SiteHeader";
import { queueState } from "@/lib/batch-rules";
import { formatSignedDate } from "@/lib/final-pdf";
import { getBatchInviteAccess } from "@/lib/invite-access";
import { getProfile } from "@/lib/profile";
import { noIndex } from "@/lib/site";
import { db } from "@/lib/supabase";
import { DownloadAllButton } from "@/components/DownloadAllButton";
import { QueueKeyCatcher } from "./QueueKeyCatcher";
import { QueueView, type QueueItem } from "./QueueView";

export const metadata: Metadata = { title: "Signing queue · Signcerely", robots: noIndex };

export default async function QueuePage({ params }: { params: Promise<{ inviteId: string }> }) {
  const { inviteId } = await params;
  const access = await getBatchInviteAccess(inviteId);
  if (!access) notFound();
  const { invite, unlocked, wallet, profile } = access;
  const header = <SiteHeader user={profile ? { name: profile.full_name, wallet: profile.wallet_address } : null} />;

  if (!unlocked) {
    return (
      <div style={{ minHeight: "100vh" }}>
        {header}
        <main style={{ maxWidth: 720, margin: "0 auto", padding: "48px 24px" }}>
          <QueueKeyCatcher inviteId={invite.id} />
        </main>
      </div>
    );
  }

  const { data: batch } = await db().from("batches").select("title, sender_wallet").eq("id", invite.batch_id).single();
  const [sender, { data: docs }] = await Promise.all([
    batch ? getProfile(batch.sender_wallet) : Promise.resolve(null),
    db()
      .from("documents")
      .select("id, title, status, in_order, document_signers(id, slot, status, invited_email)")
      .eq("batch_id", invite.batch_id)
      .neq("status", "draft")
      .order("created_at")
      .order("title"),
  ]);

  const email = invite.invited_email.toLowerCase();
  const items: QueueItem[] = [];
  for (const d of docs ?? []) {
    const slots = (d.document_signers ?? []) as { id: string; slot: number; status: string; invited_email: string }[];
    const mine = slots.find((s) => s.invited_email.toLowerCase() === email);
    if (!mine) continue;
    items.push({
      signerId: mine.id,
      title: d.title,
      state: queueState({ docStatus: d.status, inOrder: d.in_order, mySlot: mine.slot, slots }),
    });
  }

  const completed = (docs ?? []).filter(
    (d) => d.status === "completed" && (d.document_signers ?? []).some((s: { invited_email: string }) => s.invited_email.toLowerCase() === email),
  ).length;

  let savedSignatureUrl: string | null = null;
  if (profile?.signature_path) {
    const { data } = await db().storage.from("signatures").createSignedUrl(profile.signature_path, 60 * 30);
    savedSignatureUrl = data?.signedUrl ?? null;
  }

  return (
    <div style={{ minHeight: "100vh" }}>
      {header}
      <main style={{ maxWidth: 820, margin: "0 auto", padding: "40px 24px 80px", display: "flex", flexDirection: "column", gap: 24 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <h1 className="h" style={{ fontSize: 34, fontWeight: 700 }}>
            {batch?.title ?? "Your documents"}
          </h1>
          <p className="muted" style={{ fontSize: 17 }}>
            {sender?.full_name ?? "Someone"} asked you to sign {items.length} {items.length === 1 ? "document" : "documents"}. Add your
            signature once, then approve each one in Varial.
          </p>
        </div>

        {!wallet ? (
          <p className="note" role="status" style={{ background: "#fff", border: "1px solid var(--line)" }}>
            <span>
              <strong>Sign in to start.</strong> Use the wallet you’ll sign with.{" "}
              <Link href={`/sign-in?next=/queue/${invite.id}`}>Sign in</Link>
            </span>
          </p>
        ) : null}

        <QueueView
          items={items}
          wallet={wallet}
          myName={profile?.full_name ?? invite.invited_name}
          today={formatSignedDate(new Date())}
          savedSignatureUrl={savedSignatureUrl}
        />

        {completed > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <DownloadAllButton source={{ kind: "queue", id: invite.id }} title={batch?.title ?? "signed-documents"} count={completed} />
            {completed < items.length && (
              <p className="help">The others will be added once everyone has signed them.</p>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
