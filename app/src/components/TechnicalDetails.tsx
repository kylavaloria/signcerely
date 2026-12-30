import { chainConfigFromEnv } from "@/lib/stellar/contract";
import { explorerUrl } from "@/lib/stellar/explorer";

/** The values recorded on Stellar for a document, folded away until opened. */
export function TechnicalDetails({ originalHash, chainDocId }: { originalHash: string; chainDocId: string }) {
  const { contractId } = chainConfigFromEnv();
  return (
    <details className="card" style={{ padding: "4px 24px", boxShadow: "none" }}>
      <summary className="disclosure">Technical details</summary>
      <div style={{ paddingBottom: 20, display: "flex", flexDirection: "column", gap: 12, fontSize: 13 }}>
        <div>
          <p className="tag">Document fingerprint (SHA-256)</p>
          <p className="mono" style={{ wordBreak: "break-all" }}>{originalHash}</p>
        </div>
        <div>
          <p className="tag">On-chain document id</p>
          <p className="mono" style={{ wordBreak: "break-all" }}>{chainDocId}</p>
        </div>
        <div>
          <p className="tag">Contract</p>
          <a className="mono" style={{ wordBreak: "break-all" }} href={explorerUrl(`contract/${contractId}`)} target="_blank" rel="noopener noreferrer">
            {contractId}
          </a>
        </div>
      </div>
    </details>
  );
}
