"use client";

/**
 * Fetch each signed copy straight from storage and save them as one zip,
 * built in the browser (PDFs are already compressed, so files are stored as is).
 */
export async function downloadZip(
  zipName: string,
  links: { name: string; url: string }[],
  onProgress?: (done: number, total: number) => void,
): Promise<void> {
  const { zipSync } = await import("fflate");
  const files: Record<string, [Uint8Array, { level: 0 }]> = {};
  let done = 0;
  // A few at a time keeps it quick without opening dozens of connections.
  const queue = [...links];
  async function worker() {
    for (let l = queue.shift(); l; l = queue.shift()) {
      const res = await fetch(l.url);
      if (!res.ok) throw new Error(`Couldn’t download ${l.name}.`);
      files[l.name] = [new Uint8Array(await res.arrayBuffer()), { level: 0 }];
      onProgress?.(++done, links.length);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, links.length) }, worker));
  const zip = zipSync(files);
  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
