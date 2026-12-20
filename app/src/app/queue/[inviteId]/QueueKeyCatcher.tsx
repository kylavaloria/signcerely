"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { unlockQueue } from "./actions";

/** Queue links end in #k=<secret>: check it once, then tidy the address bar. */
export function QueueKeyCatcher({ inviteId }: { inviteId: string }) {
  const router = useRouter();
  const [state, setState] = useState<"checking" | "bad" | "none">("checking");

  useEffect(() => {
    const m = window.location.hash.match(/^#k=([0-9a-f]{64})$/);
    if (m) history.replaceState(null, "", window.location.pathname + window.location.search);
    if (!m) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("none");
      return;
    }
    void unlockQueue(inviteId, m[1]).then((r) => {
      if (r.ok) router.refresh();
      else setState("bad");
    });
  }, [inviteId, router]);

  return (
    <p className="note" role="status" style={{ background: "#fff", border: "1px solid var(--line)" }}>
      <span>
        {state === "checking"
          ? "Opening your signing queue…"
          : state === "bad"
            ? "This link doesn’t look right. Open it again from your email."
            : "To see this queue, open it from your email, or sign in with the email address it was sent to."}
      </span>
    </p>
  );
}
