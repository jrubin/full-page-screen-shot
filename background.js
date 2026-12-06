const DEFAULTS = { format: "png", paper: "letter", landscape: false, background: true };
const PAPER = { letter: [8.5, 11], legal: [8.5, 14], a4: [8.27, 11.69], a3: [11.69, 16.54] };
const MAX_TEXTURE = 16000;   // max pixel width or chunk height
const CHUNK_PX = 8000;       // pixel height of each captured slice
const MAX_CHUNKS = 60;

const dbg = (t, m, p) => chrome.debugger.sendCommand(t, m, p);

function safeName(title, ext) {
  const base = (title || "page").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return (base || "page") + "." + ext;
}

async function ensureOffscreen() {
  const ctx = await chrome.runtime.getContexts({ contextTypes: ["OFFSCREEN_DOCUMENT"] });
  if (ctx.length) return;
  await chrome.offscreen.createDocument({
    url: "offscreen.html",
    reasons: ["BLOBS"],
    justification: "Stitch screenshot slices and build PNG or PDF files"
  });
}

async function attach(tabId) {
  const target = { tabId };
  try {
    await chrome.debugger.attach(target, "1.3");
  } catch (e) {
    if (/another debugger/i.test(e.message)) throw new Error("DevTools is open on this tab. Close DevTools and try again.");
    throw e;
  }
  return target;
}

async function checkTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!tab.url || !/^(https?|file|ftp):/i.test(tab.url)) {
    throw new Error("This page type cannot be captured (browser pages and the Web Store are blocked).");
  }
  return tab;
}

async function deliver(url, filename) {
  const id = await chrome.downloads.download({ url, filename, saveAs: true });
  const done = (d) => {
    if (d.id === id && d.state && (d.state.current === "complete" || d.state.current === "interrupted")) {
      chrome.downloads.onChanged.removeListener(done);
      chrome.offscreen.closeDocument().catch(() => {});
    }
  };
  chrome.downloads.onChanged.addListener(done);
}

async function captureImage(tab, opts) {
  const target = await attach(tab.id);
  const chunks = [];
  let scale = 1;
  try {
    // Scroll through the page so lazy-loaded content renders, then return to top.
    const { result } = await dbg(target, "Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async()=>{
        const H=()=>Math.max(document.documentElement.scrollHeight,document.body?document.body.scrollHeight:0);
        const step=Math.max(400,innerHeight*0.8), t0=Date.now();
        for(let y=0;y<H()&&Date.now()-t0<15000;y+=step){scrollTo(0,y);await new Promise(r=>setTimeout(r,150));}
        await new Promise(r=>setTimeout(r,300));scrollTo(0,0);await new Promise(r=>setTimeout(r,200));
        return {dpr:window.devicePixelRatio||1};
      })()`
    });
    const dpr = (result.value && result.value.dpr) || 1;
    const m = await dbg(target, "Page.getLayoutMetrics");
    const size = m.cssContentSize || m.contentSize;
    const width = Math.ceil(size.width), height = Math.ceil(size.height);
    scale = Math.min(dpr, MAX_TEXTURE / width);
    const chunkCss = Math.max(1, Math.floor(CHUNK_PX / scale));
    if (Math.ceil(height / chunkCss) > MAX_CHUNKS) throw new Error("This page is too tall to capture.");
    for (let y = 0; y < height; y += chunkCss) {
      const h = Math.min(chunkCss, height - y);
      const shot = await dbg(target, "Page.captureScreenshot", {
        format: "png",
        fromSurface: true,
        captureBeyondViewport: true,
        clip: { x: 0, y, width, height: h, scale }
      });
      chunks.push(shot.data);
    }
  } finally {
    try { await chrome.debugger.detach(target); } catch (_) {}
  }
  await ensureOffscreen();
  const res = await chrome.runtime.sendMessage({ target: "offscreen", type: "build", format: opts.format, scale, chunks });
  if (!res || !res.ok) throw new Error((res && res.error) || "Could not build the file.");
  await deliver(res.url, safeName(tab.title, res.ext));
}

async function capturePrintPdf(tab, opts) {
  const [w, h] = PAPER[opts.paper] || PAPER.letter;
  const target = await attach(tab.id);
  let data;
  try {
    ({ data } = await dbg(target, "Page.printToPDF", {
      landscape: !!opts.landscape,
      printBackground: !!opts.background,
      paperWidth: w, paperHeight: h,
      marginTop: 0.4, marginBottom: 0.4, marginLeft: 0.4, marginRight: 0.4,
      transferMode: "ReturnAsBase64"
    }));
  } finally {
    try { await chrome.debugger.detach(target); } catch (_) {}
  }
  await chrome.downloads.download({ url: "data:application/pdf;base64," + data, filename: safeName(tab.title, "pdf"), saveAs: true });
}

async function run(tabId, opts) {
  const tab = await checkTab(tabId);
  await chrome.action.setBadgeBackgroundColor({ color: "#c82828", tabId });
  await chrome.action.setBadgeText({ text: "...", tabId });
  try {
    if (opts.format === "pdf-text") await capturePrintPdf(tab, opts);
    else await captureImage(tab, opts);
  } finally {
    chrome.action.setBadgeText({ text: "", tabId }).catch(() => {});
  }
}

chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
  if (msg && msg.type === "capture") {
    run(msg.tabId, msg.options)
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
    return true;
  }
});

chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== "capture") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) return;
  const opts = { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
  try { await run(tab.id, opts); } catch (e) {
    await chrome.action.setBadgeText({ text: "!", tabId: tab.id });
    setTimeout(() => chrome.action.setBadgeText({ text: "", tabId: tab.id }), 4000);
  }
});
