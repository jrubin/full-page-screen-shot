const b64ToBlob = (b64, type) => {
  const bin = atob(b64), u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new Blob([u8], { type });
};

const canvasBlob = (canvas, type, q) => new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Encoding failed."))), type, q));

async function buildPng(bitmaps) {
  if (bitmaps.length === 1) {
    const c = document.createElement("canvas");
    c.width = bitmaps[0].width; c.height = bitmaps[0].height;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(bitmaps[0], 0, 0);
    return canvasBlob(c, "image/png");
  }
  const w = Math.max(...bitmaps.map((b) => b.width));
  const h = bitmaps.reduce((s, b) => s + b.height, 0);
  if (h > 32000 || w * h > 250e6) throw new Error("Page is too large for one PNG. Use the PDF (image) format instead.");
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h);
  let y = 0;
  for (const b of bitmaps) { x.drawImage(b, 0, y); y += b.height; }
  return canvasBlob(c, "image/png");
}

async function buildPdf(bitmaps, scale) {
  const pages = [];
  for (const b of bitmaps) {
    const c = document.createElement("canvas");
    c.width = b.width; c.height = b.height;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0);
    const jpeg = new Uint8Array(await (await canvasBlob(c, "image/jpeg", 0.92)).arrayBuffer());
    pages.push({ jpeg, w: b.width, h: b.height, wpt: +(b.width / scale * 0.75).toFixed(2), hpt: +(b.height / scale * 0.75).toFixed(2) });
  }
  const enc = new TextEncoder(), parts = [], off = [];
  let len = 0;
  const push = (v) => { const u = typeof v === "string" ? enc.encode(v) : v; parts.push(u); len += u.length; };
  const obj = (id, fn) => { off[id] = len; push(`${id} 0 obj\n`); fn(); push("\nendobj\n"); };
  push("%PDF-1.4\n");
  obj(1, () => push("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + 3 * i} 0 R`).join(" ")}] /Count ${pages.length} >>`));
  pages.forEach((p, i) => {
    const pg = 3 + 3 * i, im = pg + 1, ct = pg + 2;
    obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.wpt} ${p.hpt}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    obj(im, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`);
      push(p.jpeg); push("\nendstream");
    });
    const c = `q ${p.wpt} 0 0 ${p.hpt} 0 0 cm /Im0 Do Q`;
    obj(ct, () => push(`<< /Length ${c.length} >>\nstream\n${c}\nendstream`));
  });
  const total = 3 + 3 * pages.length, xref = len;
  push(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let id = 1; id < total; id++) push(String(off[id]).padStart(10, "0") + " 00000 n \n");
  push(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: "application/pdf" });
}

chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (!msg || msg.target !== "offscreen" || msg.type !== "build") return;
  (async () => {
    const bitmaps = await Promise.all(msg.chunks.map((c) => createImageBitmap(b64ToBlob(c, "image/png"))));
    const isPdf = msg.format === "pdf-image";
    const blob = isPdf ? await buildPdf(bitmaps, msg.scale) : await buildPng(bitmaps);
    sendResponse({ ok: true, url: URL.createObjectURL(blob), ext: isPdf ? "pdf" : "png" });
  })().catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
  return true;
});
