// Mobile-provider upload regression using native Chromium file inputs.
// Run: node scripts/check-image-upload.mjs [path-to-Chromium]
import { build } from "vite";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import sharp from "sharp";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const browser = process.argv[2] ?? ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium"].find(existsSync);
if (!browser) throw new Error("Pass the path to an installed Chromium browser");
const scratch = mkdtempSync(path.join(tmpdir(), "image-upload-"));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let child, socket;
try {
  const result = await build({ configFile: false, logLevel: "silent", resolve: { alias: [
    { find: "@/features/images/actions", replacement: path.resolve("tests/browser/image-upload-actions.ts") },
    { find: "@", replacement: process.cwd() },
  ] }, define: { "process.env.NODE_ENV": JSON.stringify("production"), "process.env.NEXT_PUBLIC_USER_IMAGE_QUOTA_BYTES": JSON.stringify("20971520") },
  build: { write: false, minify: false, lib: { entry: path.resolve("tests/browser/image-upload.tsx"), name: "UploadTest", formats: ["iife"] } } });
  const output = (Array.isArray(result) ? result[0] : result).output;
  writeFileSync(path.join(scratch, "fixture.js"), output.find((item) => item.type === "chunk").code);
  const css = (await postcss([tailwind()]).process(readFileSync(new URL("../app/globals.css", import.meta.url), "utf8"), { from: path.resolve("app/globals.css") })).css;
  const fixture = path.join(scratch, "fixture.html");
  writeFileSync(fixture, `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style><div id="root"></div><script src="fixture.js"></script>`);
  const png = await sharp({ create: { width: 80, height: 60, channels: 4, background: "#7054e8" } }).png().toBuffer();
  const files = [path.join(scratch, "photo_611413196050854831_front_prompt_diagram_with_a_very_long_filename.png"), path.join(scratch, "25434.png")];
  for (const file of files) writeFileSync(file, png);
  child = spawn(browser, ["--headless", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${path.join(scratch, "profile")}`, pathToFileURL(fixture).href], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const debuggerUrl = await new Promise((resolve, reject) => {
    let stderr = "";
    const timeout = setTimeout(() => reject(new Error("Browser startup timed out")), 10000);
    child.stderr.on("data", (data) => { stderr += data; const match = stderr.match(/DevTools listening on (ws:\/\/\S+)/); if (match) { clearTimeout(timeout); resolve(match[1]); } });
    child.once("error", reject);
  });
  const pages = await (await fetch(`http://127.0.0.1:${new URL(debuggerUrl).port}/json/list`)).json();
  socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener("message", (event) => { const message = JSON.parse(event.data); if (!message.id) return; const request = pending.get(message.id); pending.delete(message.id); if (message.error) request.reject(new Error(message.error.message)); else request.resolve(message.result); });
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++sequence; pending.set(id, { resolve, reject }); socket.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expression) => { const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? "Browser script failed"); return response.result.value; };
  const until = async (expression) => { for (let i = 0; i < 120; i++) { if (await evaluate(expression)) return; await pause(30); } throw new Error(`Timed out: ${expression}`); };
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await send("Page.reload");
  await until("Boolean(window.imageUploadHarness && document.querySelector('input[type=file]'))");
  await until("document.body.textContent.includes('250.00 MB')");
  const select = async (selector, chosen) => { const doc = await send("DOM.getDocument"); const query = await send("DOM.querySelector", { nodeId: doc.root.nodeId, selector }); assert(query.nodeId, `Missing input ${selector}`); await send("DOM.setFileInputFiles", { nodeId: query.nodeId, files: chosen }); };
  const click = (label) => evaluate(`(() => {const button=Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!button)throw new Error('Button missing');button.click()})()`);

  await select('input[type=file][multiple]', files);
  await until("window.imageUploadHarness.clearedFiles===2 && !document.body.textContent.includes('Reading image...')");
  assert.equal(await evaluate("window.imageUploadHarness.fallbackReads"), 2);
  const checkFit = async (state) => {
    for (const width of [320, 375, 768, 1280]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 812, deviceScaleFactor: 1, mobile: false });
      await pause(80);
      const layout = await evaluate(`(()=>{const d=document.querySelector('[role="dialog"]'),r=d.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,viewport:innerWidth,overflow:d.scrollWidth>d.clientWidth+1,clipped:Array.from(d.querySelectorAll('button,input,[role="tab"],[role="tabpanel"],h2,label')).filter(el=>{const b=el.getBoundingClientRect();return b.width>0&&(b.left<r.left-1||b.right>r.right+1)}).map(el=>el.textContent?.trim()||el.getAttribute('aria-label'))}})()`);
      assert(layout.left >= 10 && layout.right <= layout.viewport - 10, JSON.stringify({state,width,...layout}));
      assert.equal(layout.overflow, false, JSON.stringify({state,width,...layout}));
      assert.deepEqual(layout.clipped, [], JSON.stringify({state,width,...layout}));
    }
  };
  await checkFit('queued');
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: false });

  await click("Upload & insert 2 images");
  await until("window.imageUploadHarness.selected.length===2");
  assert.equal(await evaluate("window.imageUploadHarness.requests.length"), 2);
  assert.equal(await evaluate("window.imageUploadHarness.requests.every(r=>r.width===80&&r.height===60&&r.sizeBytes>0)"), true);

  await evaluate("window.imageUploadHarness.denySelection=true;window.imageUploadHarness.open()");
  await until("Boolean(document.querySelector('input[type=file][multiple]'))");
  await select('input[type=file][multiple]', [files[0]]);
  await until("document.body.textContent.includes('Select again')");
  assert.equal(await evaluate("document.body.textContent.includes('This file is no longer available')"), true);
  assert.equal(await evaluate("document.body.textContent.includes('The requested file could not be read')"), false);
  await checkFit("reselect");
  await evaluate("window.imageUploadHarness.denySelection=false");
  await click("Select again");
  await select('input[aria-label="Select the unavailable image again"]', [files[0]]);
  await until("!document.body.textContent.includes('Reading image...') && !document.body.textContent.includes('Select again')");
  await click("Insert image");
  await until("window.imageUploadHarness.selected.length===1");

  await evaluate("window.imageUploadHarness.failUploads=1;window.imageUploadHarness.open()");
  await until("Boolean(document.querySelector('input[type=file][multiple]'))");
  await select('input[type=file][multiple]', [files[1]]);
  await until("!document.body.textContent.includes('Reading image...')");
  await click("Insert image");
  await until("Array.from(document.querySelectorAll('button')).some(b=>b.textContent.trim()==='Retry')");
  await click("Retry");
  await until("window.imageUploadHarness.selected.length===1");
  console.log(JSON.stringify({ responsiveDialog: "passed at 320, 375, 768, 1280px with queued and failed files", mobileFileReaderFallback: "passed", uploadAfterPickerReset: "passed", actualCanvasCompression: "passed", inaccessibleFileReselection: "passed", retryOwnedFile: "passed", legacyQuotaMigration: "passed" }, null, 2));
} finally {
  socket?.close();
  if (child && child.exitCode === null) { child.kill(); await Promise.race([new Promise((resolve) => child.once("exit", resolve)), pause(2000)]); }
  if (path.dirname(path.resolve(scratch)) !== path.resolve(tmpdir()) || !path.basename(scratch).startsWith("image-upload-")) throw new Error("Unexpected temporary directory");
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
