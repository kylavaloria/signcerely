import type { Metadata } from "next";
import { NewDocShell } from "@/components/NewDocShell";
import { requireUser } from "@/lib/profile";
import { noIndex } from "@/lib/site";
import { BulkUpload } from "./BulkUpload";

export const metadata: Metadata = { title: "Bulk send · Signcerely", robots: noIndex };

export default async function BulkPage() {
  await requireUser();
  return (
    <NewDocShell step={1}>
      <BulkUpload />
    </NewDocShell>
  );
}
