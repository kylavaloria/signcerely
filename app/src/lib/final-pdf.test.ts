import { PDFDocument, StandardFonts } from "pdf-lib";
import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { buildFinalPdf, formatSignedDate } from "./final-pdf";

// 1x1 transparent PNG
const PNG = Uint8Array.from(
  Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"),
);

async function samplePdf(pages: number) {
  const d = await PDFDocument.create();
  const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pages; i++) d.addPage([612, 792]).drawText(`Page ${i + 1}`, { x: 50, y: 700, font: f, size: 12 });
  return d.save();
}

const signers = [
  { id: "a", name: "Ana Reyes", email: "ana@x.ph", wallet: "G".padEnd(56, "A"), signedAt: new Date("2026-11-10T03:00:00Z"), imagePng: PNG },
  { id: "j", name: "Jomar Villañueva", email: "jomar@x.ph", wallet: "G".padEnd(56, "B"), signedAt: new Date("2026-11-12T03:00:00Z"), imagePng: PNG },
];

describe("buildFinalPdf", () => {
  it("adds one summary page and keeps the original pages", async () => {
    const out = await buildFinalPdf({
      original: await samplePdf(3),
      title: "Event Catering Agreement – Tech Summit 2026",
      originalHash: "ab".repeat(32),
      documentRef: "cd".repeat(32),
      verifyUrl: "https://signcerely.com/verify",
      signers,
      fields: [
        { signerId: "a", page: 3, x: 0.1, y: 0.8, width: 0.3, height: 0.085 },
        { signerId: "j", page: 3, x: 0.6, y: 0.8, width: 0.3, height: 0.085 },
      ],
    });
    const back = await PDFDocument.load(out);
    expect(back.getPageCount()).toBe(4);
    expect(back.getTitle()).toContain("(signed)");
  });

  it("works with no signature boxes (summary page only) and odd characters", async () => {
    const out = await buildFinalPdf({
      original: await samplePdf(1),
      title: "Kasunduan ✍️ sa Pag-upa",
      originalHash: "ab".repeat(32),
      documentRef: "cd".repeat(32),
      verifyUrl: "https://signcerely.com/verify",
      signers,
      fields: [],
    });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
  });

  it("ignores boxes on pages that don't exist", async () => {
    const out = await buildFinalPdf({
      original: await samplePdf(1),
      title: "T",
      originalHash: "ab".repeat(32),
      documentRef: "cd".repeat(32),
      verifyUrl: "x",
      signers,
      fields: [{ signerId: "a", page: 9, x: 0.1, y: 0.1, width: 0.3, height: 0.08 }],
    });
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2);
  });

  it("continues the signature summary on more pages when there are many signers", async () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ ...signers[0], id: `s${i}`, name: `Signer ${i + 1}` }));
    const out = await buildFinalPdf({
      original: await samplePdf(1),
      title: "Big agreement",
      originalHash: "ab".repeat(32),
      documentRef: "cd".repeat(32),
      verifyUrl: "x",
      signers: many,
      fields: [],
    });
    // 1 original page + at least 3 summary pages for 20 signers (about 6 fit per page)
    expect((await PDFDocument.load(out)).getPageCount()).toBeGreaterThanOrEqual(4);
  });

  it("masks signer emails and fits a long verify link on the summary page", async () => {
    const out = await buildFinalPdf({
      original: await samplePdf(1),
      title: "Certificate",
      originalHash: "ab".repeat(32),
      documentRef: "cd".repeat(32),
      verifyUrl: `https://signcerely.site/v/${"d2".repeat(32)}`,
      signers,
      fields: [],
    });
    // Standard-font text is drawn as hex strings inside (compressed) content streams: unpack them to see what was drawn.
    const file = Buffer.from(out);
    let raw = "";
    for (let at = file.indexOf("stream"); at !== -1; at = file.indexOf("stream", at + 6)) {
      const start = file[at + 6] === 0x0d ? at + 8 : at + 7;
      const end = file.indexOf("endstream", start);
      if (end === -1) break;
      try {
        raw += inflateSync(file.subarray(start, end)).toString("latin1");
      } catch {
        raw += file.subarray(start, end).toString("latin1");
      }
      at = end;
    }
    raw = raw.toUpperCase();
    const hex = (t: string) => Buffer.from(t, "latin1").toString("hex").toUpperCase();
    expect(raw).not.toContain(hex("ana@x.ph"));
    expect(raw).toContain(hex("@x.ph"));
    expect(raw).toContain(hex(`https://signcerely.site/v/${"d2".repeat(32)}`));
  });

  it("formats dates in Philippine time", () => {
    expect(formatSignedDate(new Date("2026-11-07T20:30:00Z"))).toBe("Nov 8, 2026");
  });
});
