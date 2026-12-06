const DEFAULTS = { format: "png", paper: "letter", landscape: false, background: true };
const $ = (id) => document.getElementById(id);
const status = $("status");
const read = () => ({ format: $("format").value, paper: $("paper").value, landscape: $("landscape").checked, background: $("background").checked });
const showOpts = () => { $("printOpts").hidden = $("format").value !== "pdf-text"; };

(async () => {
  const o = { ...DEFAULTS, ...(await chrome.storage.local.get(DEFAULTS)) };
  $("format").value = o.format; $("paper").value = o.paper;
  $("landscape").checked = o.landscape; $("background").checked = o.background;
  showOpts();
})();
$("format").addEventListener("change", showOpts);

$("go").addEventListener("click", async () => {
  const options = read();
  await chrome.storage.local.set(options);
  $("go").disabled = true; status.className = ""; status.textContent = "Capturing. Keep this tab open...";
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const res = await chrome.runtime.sendMessage({ type: "capture", tabId: tab.id, options });
  $("go").disabled = false;
  if (res && res.ok) { status.textContent = "Done. Choose where to save."; setTimeout(() => window.close(), 600); }
  else { status.className = "error"; status.textContent = (res && res.error) || "Capture failed."; }
});
