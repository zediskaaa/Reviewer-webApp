// Check real flashcard image rendering across source shapes and viewport sizes.
// Run: node scripts/check-flashcard-image-presentation.mjs [path-to-Chromium]
import { build } from "vite";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const browser = process.argv[2] ?? [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/chromium", "/usr/bin/google-chrome",
].find(existsSync);
if (!browser) throw new Error("Pass the path to an installed Chromium browser.");
const scratch = mkdtempSync(path.join(tmpdir(), "flashcard-presentation-"));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let child, socket;
try {
  const result = await build({
    configFile: false, logLevel: "silent", resolve: { alias: { "@/lib/images/storage": path.resolve("tests/browser/flashcard-image-storage.ts"), "@/components/providers/workspace-provider": path.resolve("tests/browser/flashcard-image-storage.ts"), "@": process.cwd(), "next/navigation": path.resolve("tests/browser/navigation.ts") } },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: { write: false, minify: false, lib: {
      entry: path.resolve("tests/browser/flashcard-image-presentation.tsx"), name: "ImageInteractionTest", formats: ["iife"],
    } },
  });
  const output = (Array.isArray(result) ? result[0] : result).output;
  writeFileSync(path.join(scratch, "fixture.js"), output.find((item) => item.type === "chunk").code);
  const css = (await postcss([tailwind()]).process(readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8'), { from: path.resolve('app/globals.css') })).css;
  const fixture = path.join(scratch, 'fixture.html');
  writeFileSync(fixture, '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style><div id="root"></div><script>window.IntersectionObserver=undefined</script><script src="fixture.js"></script>');
  child = spawn(browser, ["--headless", "--remote-debugging-port=0", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${path.join(scratch, "profile")}`, pathToFileURL(fixture).href], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const debuggerUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Browser startup timed out")), 10000);
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    child.on("error", (error) => { clearTimeout(timeout); reject(error); });
  });
  const port = new URL(debuggerUrl).port;
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find((page) => page.type === "page").webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener("open", resolve, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  let sequence = 0;
  const pending = new Map();
  const exceptions = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.method === "Runtime.exceptionThrown") exceptions.push(message.params.exceptionDetails.exception?.description);
    if (message.method === "Log.entryAdded" && message.params.entry.level === "error") exceptions.push(message.params.entry.text);
    if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") exceptions.push(JSON.stringify(message.params.args));
    if (!message.id) return;
    const request = pending.get(message.id);
    pending.delete(message.id);
    if (message.error) request.reject(new Error(message.error.message));
    else request.resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (response.exceptionDetails) throw new Error(response.exceptionDetails.exception?.description ?? "Browser evaluation failed");
    return response.result.value;
  };
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.reload");
  let ready = false;
  for (let i = 0; i < 100; i++) {
    ready = await evaluate("document.querySelectorAll('[data-mode] img').length === 7");
    if (ready) break;
    await pause(50);
  }
  assert(ready, `React image harness should mount: ${exceptions.join("\n")} ${await evaluate("JSON.stringify({url:location.href,body:document.body.innerHTML.slice(0,1000)})")}`);
  await evaluate(`Promise.all(Array.from(document.querySelectorAll('[data-mode] img'), image => {
    image.loading = 'eager';
    return image.decode();
  }))`);
  for (const [width, height] of [[320, 812], [375, 800], [768, 800], [1280, 800], [375, 568], [768, 480]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    await pause(100);
    const metrics = await evaluate(`Array.from(document.querySelectorAll('[data-mode]:not([data-mode="note"]) img')).map(image => {const rect=image.getBoundingClientRect(),figure=image.closest('figure');return {width:rect.width,height:rect.height,fit:getComputedStyle(image).objectFit,align:figure.dataset.imageAlign,wrap:figure.hasAttribute('data-image-wrap'),left:figure.style.left,top:figure.style.top,loaded:image.complete&&image.naturalWidth>0,alt:image.alt}})`);
    assert.equal(metrics.length, 6);
    for (const image of metrics) {
      assert.equal(image.loaded, true);
      assert.equal(image.fit, 'contain', 'Show the entire source without stretching or cropping');
      assert(image.height > 0 && image.height <= (width < 640 ? 256 : 296), 'Fit the entire image inside the standard card body');
      assert(Math.abs(image.width - metrics[0].width) < 1);
      assert.equal(image.wrap, false);
      assert.equal(image.align, 'center');
      assert.equal(image.left, '0%');
      assert.equal(image.top, '0px');
      assert(image.alt);
    }
    assert.equal(await evaluate("document.documentElement.scrollWidth > innerWidth"), false);
    const frames = await evaluate(`Array.from(document.querySelectorAll('[data-card-frame],[data-text-frame]')).map(el=>({height:el.getBoundingClientRect().height,overflow:el.scrollHeight>el.clientHeight+1}))`);
    assert.equal(frames.length, 7);
    for (const frame of frames) {
      assert.equal(frame.height, width < 640 ? 340 : 380, 'Images, text, preview and review share one card height');
      assert.equal(frame.overflow, false, 'Single images must fit without adding a vertical scroll gap');
    }
    const longFace = await evaluate(`(()=>{const frame=document.querySelector('[data-long-frame]').getBoundingClientRect(),face=document.querySelector('[data-long-face]'),short=document.querySelector('[data-short-face]'),answer=short.querySelector('p').getBoundingClientRect(),r=short.getBoundingClientRect();return {scrolls:[face,face.closest('[data-long-frame]')].some(el=>el.scrollHeight>el.clientHeight+1),contained:face.firstElementChild.getBoundingClientRect().top>=frame.top&&face.lastElementChild.getBoundingClientRect().bottom<=frame.bottom,sameHeight:Math.abs(face.offsetHeight-short.offsetHeight)<1,centered:Math.abs(answer.top+answer.height/2-r.top-r.height/2)<1}})()`);
    assert.equal(longFace.scrolls, false, 'Long cards grow instead of scrolling inside');
    assert.equal(longFace.contained, true, 'The card is tall enough to show every line');
    assert.equal(longFace.sameHeight, true, 'Both sides keep one height when the card flips');
    assert.equal(longFace.centered, true, 'Short answers stay centered even opposite a long front');

    const answers = await evaluate(`Array.from(document.querySelectorAll('[data-answer-alignment] :is(p,h2)')).map(el=>({align:getComputedStyle(el).textAlign,indent:getComputedStyle(el).marginLeft}))`);
    assert.equal(answers.length, 4);
    for (const answer of answers) {
      assert.equal(answer.align, 'center', 'Preview and review answers must stay centered on every viewport');
      assert.equal(answer.indent, '0px', 'Saved indentation must not shift an answer to one side');
    }
    assert(['start', 'left'].includes(await evaluate(`getComputedStyle(document.querySelector('[data-original-alignment] p')).textAlign`)), 'Other viewers retain the original formatting');
    assert.equal(await evaluate(`document.querySelector('[data-mode="note"] img').classList.contains('folio-flashcard-image')`), false, 'Notes must retain their saved image layout');
    console.log(JSON.stringify({ viewport: { width, height }, frame: metrics[0], previewMatchesReview: true }));
  }
  await evaluate(`document.querySelector('[data-mode="review"] button').scrollIntoView({block:'center',behavior:'instant'})`);
  await pause(50);
  const point = await evaluate(`(()=>{const r=document.querySelector('[data-mode="review"] button').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await send('Input.dispatchMouseEvent', { type:'mousePressed', ...point, button:'left', buttons:1, clickCount:1 });
  await send('Input.dispatchMouseEvent', { type:'mouseReleased', ...point, button:'left', buttons:0, clickCount:1 });
  await pause(60);
  assert.equal(await evaluate('window.flipCount'), 0, 'Zooming a picture must not flip the flashcard');
  assert.equal(await evaluate(`Boolean(document.querySelector('[role="dialog"]'))`), true, JSON.stringify({point,hit:await evaluate(`document.elementFromPoint(${point.x},${point.y})?.outerHTML.slice(0,400)`), exceptions}));
  await evaluate(`document.querySelector('[role="dialog"] [aria-label="Zoom in"]').click()`);
  assert.equal(await evaluate('window.flipCount'), 0, 'Lightbox zoom controls must not flip the card either');
  assert.deepEqual(exceptions, []);
  console.log('Image zoom opens without flipping the card.');
} finally {
  socket?.close();
  if (child && child.exitCode === null) {
    child.kill();
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), pause(2000)]);
  }
  if (path.dirname(path.resolve(scratch)) !== path.resolve(tmpdir()) || !path.basename(scratch).startsWith("flashcard-presentation-")) throw new Error("Unexpected temporary directory");
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
