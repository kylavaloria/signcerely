import type { Metadata } from "next";
import { NewDocShell } from "@/components/NewDocShell";
import { getDraftSigners, getOwnedDraft } from "@/lib/documents";
import { requireUser } from "@/lib/profile";
import { BatchNote } from "@/components/BatchNote";
import { batchSummary } from "@/lib/batches";
import { SignersStep } from "./SignersStep";
import { noIndex } from "@/lib/site";

export const metadata: Metadata = { title: "Signers · New document · Signcerely", robots: noIndex };

export default async function SignersPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUser();
  const doc = await getOwnedDraft(id, user.wallet_address);
  const [signers, batch] = await Promise.all([getDraftSigners(doc.id), batchSummary(doc.id, user.wallet_address)]);

  return (
    <NewDocShell step={2}>
      {batch && <BatchNote title={batch.title} count={batch.count} what="These signers and this signing order go on" />}
      <SignersStep
        documentId={doc.id}
        title={doc.title}
        summary={doc.summary}
        me={{ name: user.full_name, email: user.email }}
        initial={signers.map((s) => ({ name: s.invited_name, email: s.invited_email }))}
        initialInOrder={doc.in_order}
      />
    </NewDocShell>
  );
}
