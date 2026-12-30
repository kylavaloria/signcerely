"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useState } from "react";
import { AlertIcon, SignatureIcon, Spinner } from "@/components/icons";
import { PageStepper } from "@/components/PageStepper";
import { PdfPage } from "@/components/PdfPage";
import { SIGNER_COLORS, type FieldInput } from "@/lib/doc-rules";
import { loadPdf } from "@/lib/pdf";

type Signer = { id: string; slot: number; name: string };

/**
 * Read-only look at the PDF: with every signature box before sending, so the
 * sender can check placement, or the signed copy once everyone has signed.
 */
export function ReviewPreview({
  pdfUrl,
  pageCount,
  signers,
  fields,
}: {
  pdfUrl: string;
  pageCount: number;
  signers: Signer[];
  fields: FieldInput[];
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [loadError, setLoadError] = useState(false);
  const firstWithBoxes = fields.length ? Math.min(...fields.map((f) => f.page)) : 1;
  const [page, setPage] = useState(firstWithBoxes);

  useEffect(() => {
    let alive = true;
    loadPdf(pdfUrl)
      .then((p) => alive && setPdf(p))
      .catch(() => alive && setLoadError(true));
    return () => {
      alive = false;
    };
  }, [pdfUrl]);

  // The signed copy has summary pages after the original ones, so count the file itself.
  const pages = pdf?.numPages ?? pageCount;
  const signerOf = (id: string) => signers.find((s) => s.id === id);
  const onPage = fields.filter((f) => f.page === page);
  const boxPages = [...new Set(fields.map((f) => f.page))].sort((a, b) => a - b);

  return (
    <div className="card" style={{ boxShadow: "none", padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
      <p style={{ fontSize: 13, fontWeight: 700, letterSpacing: ".04em", textTransform: "uppercase", color: "var(--ink-3)" }}>Preview</p>

      {pages > 1 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <PageStepper page={page} pageCount={pages} onChange={setPage} />
          {boxPages.length > 0 && (
            <p style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, fontSize: 14.5 }}>
              <span style={{ color: "var(--ink-4)", fontWeight: 300, marginRight: 4 }}>Signature boxes on</span>
              {boxPages.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPage(p)}
                  aria-current={p === page ? "page" : undefined}
                  className={p === page ? "btn btn-primary" : "btn btn-secondary"}
                  style={{ minHeight: 36, padding: "0 12px", fontSize: 14 }}
                >
                  Page {p}
                </button>
              ))}
            </p>
          )}
        </div>
      )}

      <div style={{ background: "#E3E8F2", borderRadius: 12, padding: "clamp(10px, 3vw, 20px)" }}>
        <div style={{ maxWidth: 760, margin: "0 auto" }}>
          {loadError ? (
            <p className="note note-red">
              <AlertIcon />
              <span>We couldn’t load the preview. Refresh to try again.</span>
            </p>
          ) : !pdf ? (
            <div style={{ aspectRatio: "1 / 1.294", background: "#fff", display: "grid", placeItems: "center", color: "var(--ink-3)" }}>
              <Spinner size={28} />
            </div>
          ) : (
            <div style={{ position: "relative", boxShadow: "0 1px 3px rgba(15,27,61,.08),0 16px 40px rgba(15,27,61,.10)" }}>
              <PdfPage pdf={pdf} pageNumber={page} />
              <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                {onPage.map((f, i) => {
                  const s = signerOf(f.signerId);
                  const c = SIGNER_COLORS[(s?.slot ?? 0) % SIGNER_COLORS.length];
                  return (
                    <div
                      key={i}
                      style={{
                        position: "absolute",
                        left: `${f.x * 100}%`,
                        top: `${f.y * 100}%`,
                        width: `${f.width * 100}%`,
                        height: `${f.height * 100}%`,
                        background: c.tint,
                        border: `1.5px dashed ${c.solid}`,
                        borderRadius: 6,
                        display: "flex",
                        flexDirection: "column",
                        justifyContent: "space-between",
                        padding: "4px 8px",
                        containerType: "size",
                      }}
                    >
                      <span style={{ display: "flex", alignItems: "center", gap: 5, color: c.solid, fontWeight: 700, fontSize: "clamp(9px, 14cqh, 13px)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <SignatureIcon size={13} /> {s?.name ?? "Signer"}
                      </span>
                      <span style={{ fontSize: "clamp(8px, 12cqh, 11.5px)", color: "var(--ink-2)", borderTop: `1px dashed ${c.solid}`, paddingTop: 2, whiteSpace: "nowrap", overflow: "hidden" }}>
                        Date signed · added automatically
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
