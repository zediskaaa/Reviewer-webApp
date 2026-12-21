// Exercise the real React/Tiptap image hooks with native Chromium pointer input.
// Run: node scripts/check-image-interaction.mjs [path-to-Chromium]
import { build } from "vite";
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
const scratch = mkdtempSync(path.join(tmpdir(), "image-interaction-"));
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let child, socket;
try {
  const result = await build({
    configFile: false, logLevel: "silent", resolve: { alias: { "@": process.cwd(), "next/navigation": path.resolve("tests/browser/navigation.ts") } },
    define: { "process.env.NODE_ENV": JSON.stringify("production") },
    build: { write: false, minify: false, lib: {
      entry: path.resolve("tests/browser/image-interaction.tsx"), name: "ImageInteractionTest", formats: ["iife"],
    } },
  });
  const output = (Array.isArray(result) ? result[0] : result).output;
  writeFileSync(path.join(scratch, "fixture.js"), output.find((item) => item.type === "chunk").code);
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8").replace(/@import[^;]+;/g, "");
  const fixture = path.join(scratch, "fixture.html");
  writeFileSync(fixture, `<!doctype html><meta charset="utf-8"><style>${css}</style>
    <style>body{margin:24px;font:16px/1.5 Arial}*{box-sizing:border-box}figure{margin:0}.reviewer-prose{padding:16px}input[type=range]{display:block;width:100%;height:44px}
    button[aria-label="Image options"]{position:absolute;right:8px;top:8px;width:44px;height:44px;z-index:10;border-radius:50%}
    [data-image-options-panel]{position:relative;z-index:50;display:flex;flex-direction:column;gap:8px;width:280px;padding:12px;background:var(--popover);border:1px solid var(--border);border-radius:14px}
    </style>
    <div id="root"></div><script src="fixture.js"></script>`);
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
    if (message.method === "Log.entryAdded") exceptions.push(message.params.entry.text);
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
    ready = await evaluate("Boolean(window.imageHarness)");
    if (ready) break;
    await pause(50);
  }
  assert(ready, `React image harness should mount: ${exceptions.join("\n")} ${await evaluate("JSON.stringify({url:location.href,body:document.body.innerHTML.slice(0,1000)})")}`);
  const state = () => evaluate("window.imageHarness.state()");
  const reset = () => evaluate("window.imageHarness.reset()");
  const rect = (selector) => evaluate(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`);
  const mouse = (type, x, y, down = false) => send("Input.dispatchMouseEvent", {
    type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: down ? 1 : 0, clickCount: type === "mouseMoved" ? 0 : 1,
  });

  // A long note must not be measured or serialized again on every pointer move.
  let photo = await rect("[data-photo]");
  const x = photo.x + photo.width / 2, y = photo.y + 40;
  await mouse("mousePressed", x, y, true);
  await mouse("mouseMoved", x + 12, y + 2, true);
  await pause(40);
  await reset();
  for (let i = 1; i <= 60; i++) {
    await mouse("mouseMoved", x + 12 + i * 2, y + i * 2, true);
    if (i % 10 === 0) await pause(16);
  }
  await pause(40);
  const moving = await state();
  assert.equal(moving.saves, 0, "Dragging must not save the note");
  assert.equal(moving.transactions, 0, "Dragging must not dispatch editor transactions");
  assert.equal(moving.blockReads, 0, "Dragging should reuse measured block positions");
  assert.equal(moving.imageCount, 1, "Dragging must use the original image");
  assert.match(moving.transform, /translate3d/, "The image should follow the pointer");
  await mouse("mouseReleased", x + 132, y + 120);
  await pause(60);
  const dropped = await state();
  assert.equal(dropped.saves, 0, "Dropping over text must preserve the note");
  assert.equal(dropped.transform, "", "Drop must clean up the transform");

  await evaluate("document.querySelector('input').scrollIntoView({block:'center'})");
  await pause(40);
  const slider = await rect("input");
  await reset();
  const sy = slider.y + slider.height / 2;
  await mouse("mousePressed", slider.x + slider.width * .4, sy, true);
  for (let i = 1; i <= 30; i++) await mouse("mouseMoved", slider.x + slider.width * (.4 + i / 100), sy, true);
  await pause(40);
  const resizing = await state();
  assert.equal(resizing.saves, 0, "Resize preview must not save");
  assert.equal(resizing.attrs.widthPercent, dropped.attrs.widthPercent, "Preview must not change stored width");
  assert.equal(resizing.indicatorHidden, false, "Size indicator must be visible during resize");
  assert.match(resizing.indicator, /\d+% · \d+px/, "Show percentage and actual pixel width");
  const finalWidth = await evaluate("Number(document.querySelector('input').value)");
  await mouse("mouseReleased", slider.x + slider.width * .7, sy);
  await pause(60);
  const resized = await state();
  assert.equal(resized.attrs.widthPercent, finalWidth, "Release must save the final input");
  assert.equal(resized.saves, 1, "Resize should save once");
  assert.equal(resized.indicatorHidden, true, "Resize must clean up the indicator");

  await reset();
  await evaluate("document.querySelector('input').focus()");
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await pause(40);
  assert.equal((await state()).saves, 0, "Keyboard resize should preview until key release");
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 });
  await pause(60);
  const keyboard = await state();
  assert.equal(keyboard.attrs.widthPercent, resized.attrs.widthPercent - 1);
  assert.equal(keyboard.saves, 1, "Keyboard resize should save once");

  await reset();
  const cancelSlider = await rect("input");
  const cy = cancelSlider.y + cancelSlider.height / 2;
  await mouse("mousePressed", cancelSlider.x + cancelSlider.width * .4, cy, true);
  await mouse("mouseMoved", cancelSlider.x + cancelSlider.width * .6, cy, true);
  await pause(40);
  await evaluate("document.querySelector('input').dispatchEvent(new PointerEvent('pointercancel',{bubbles:true,pointerId:1}))");
  await mouse("mouseReleased", cancelSlider.x + cancelSlider.width * .6, cy);
  await pause(40);
  assert.equal((await state()).saves, 0, "Cancelled resize must not save");
  assert.equal((await state()).attrs.widthPercent, keyboard.attrs.widthPercent);
  assert.equal((await state()).indicatorHidden, true, "Cancelled resize must hide its indicator");

  // Touch hold/cancel must leave the original note and scroll behavior intact.
  await evaluate("document.querySelector('[data-photo]').scrollIntoView({block:'center'})");
  await pause(40);
  photo = await rect("[data-photo]");
  const tx = photo.x + photo.width / 2, ty = photo.y + Math.min(40, photo.height / 2);
  await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 1 });
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: tx, y: ty }] });
  await pause(350);
  await reset();
  await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: tx + 30, y: ty + 30 }] });
  await pause(40);
  assert.match((await state()).transform, /translate3d/, "Touch hold should lift the original image");
  await send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await pause(40);
  const cancelled = await state();
  assert.equal(cancelled.saves, 0, "Cancelled touch drag must not save");
  assert.equal(cancelled.transform, "", "Cancelled touch drag must clean up");
  assert.equal(await evaluate("document.querySelectorAll('.folio-image-drop-indicator').length"), 0);

  await send("Emulation.setTouchEmulationEnabled", { enabled: false });
  await evaluate("window.imageHarness.loadPair()");
  await pause(100);
  await reset();
  const smallId = '22222222-2222-4333-8444-555555555555';
  const smallSelector = `[data-photo="${smallId}"]`;
  let small = await rect(smallSelector);
  const beforePair = await state();
  // Grab near the top of a small centred image: pointer position must not
  // accidentally choose the paragraph before it as the drop destination.
  let sx = small.x + small.width / 2, smallY = small.y + 8;
  await mouse("mousePressed", sx, smallY, true);
  await mouse("mouseMoved", sx + 8, smallY + 6, true);
  await pause(40);
  assert(await evaluate("Boolean(document.querySelector('.folio-image-drop-indicator'))"), JSON.stringify({ small, exceptions, hit: await evaluate(`document.elementFromPoint(${sx},${smallY})?.outerHTML.slice(0,300)`) }));
  let outline = await rect('.folio-image-drop-indicator');
  assert(outline.height > 40 && outline.width > 40, "Show an image-sized drop outline");
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.folio-image-drop-indicator')).borderTopStyle"), 'dashed');
  await mouse("mouseReleased", sx, smallY);
  await pause(60);
  const unchanged = await state();
  assert.deepEqual(unchanged.doc, beforePair.doc, "Drop at origin must preserve the entire document");
  assert.deepEqual(unchanged.paragraphs, beforePair.paragraphs, "Drop at origin must not move the text");
  assert.equal(unchanged.saves, 0, "An unchanged drop must not save");

  // Put the small image below the large image, keeping the original text column.
  small = await rect(smallSelector);
  const large = await rect('[data-photo="11111111-2222-4333-8444-555555555555"]');
  sx = small.x + small.width / 2; smallY = small.y + 8;
  await mouse('mousePressed', sx, smallY, true);
  const dropX = large.x + small.width / 2;
  const dropY = large.y + large.height + 16;
  await mouse('mouseMoved', dropX, dropY, true);
  await pause(60);
  outline = await rect('.folio-image-drop-indicator');
  await mouse('mouseReleased', dropX, dropY);
  await pause(100);
  const placed = await rect(smallSelector);
  const afterPair = await state();
  for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(placed[key] - outline[key]) < 1.1, `Drop must match its outline: ${key}`);
  assert.equal(afterPair.attrs.align, 'center');
  assert.equal(afterPair.attrs.wrap, false);
  assert(afterPair.attrs.offsetX < 0, 'Drop should retain the exact horizontal offset');
  assert.deepEqual(afterPair.paragraphs, beforePair.paragraphs, "Text should remain beside the large image");
  assert.equal(afterPair.saves, 1);

  // A real corner handle must resize the photo, not start an image drag.
  const corner = await rect(`figure:has(${smallSelector}) .folio-image-resize-handle`);
  await reset();
  const hx = corner.x + corner.width / 2, hy = corner.y + corner.height / 2;
  await mouse('mousePressed', hx, hy, true);
  await mouse('mouseMoved', hx + 40, hy + 30, true);
  await pause(40);
  const cornerPreview = await state();
  assert.equal(cornerPreview.saves, 0, "Corner resizing should only preview until release");
  assert.equal(cornerPreview.indicatorHidden, false);
  assert.equal(await evaluate("document.querySelectorAll('.folio-image-drop-indicator').length"), 0, "Corner resizing must not start a drag");
  await mouse('mouseReleased', hx + 40, hy + 30);
  await pause(60);
  const cornerResult = await state();
  assert(cornerResult.attrs.widthPercent > 25, "Pulling the corner must enlarge the photo");
  assert.equal(cornerResult.saves, 1);
  assert.equal(cornerResult.indicatorHidden, true);

  await evaluate("window.imageHarness.loadRightPair()");
  await pause(100);
  small = await rect(smallSelector);
  const leftCorner = await rect(`figure:has(${smallSelector}) .folio-image-resize-handle`);
  assert.equal(await evaluate(`document.querySelector('figure:has(${smallSelector}) .folio-image-resize-handle').dataset.corner`), 'left');
  await reset();
  const lx = leftCorner.x + leftCorner.width / 2, ly = leftCorner.y + leftCorner.height / 2;
  await mouse('mousePressed', lx, ly, true);
  const leftDown = await evaluate(`document.querySelector('figure:has(${smallSelector})').hasAttribute('data-image-resizing')`);
  assert.equal(leftDown, true);
  await mouse('mouseMoved', lx - 40, ly + 20, true);
  await pause(40);
  assert.equal((await state()).indicatorHidden, false);
  assert.equal((await state()).saves, 0);
  await mouse('mouseReleased', lx - 40, ly + 20);
  await pause(60);
  const rightResized = await rect(smallSelector);
  assert(rightResized.width > small.width, 'Left corner should enlarge a right-aligned image when pulled left');
  assert(Math.abs(rightResized.x + rightResized.width - small.x - small.width) < 1.1, 'Right edge should stay anchored');
  assert.equal((await state()).saves, 1);

  await reset();
  const beforeInvalid = await state();
  sx = rightResized.x + rightResized.width / 2; smallY = rightResized.y + 20;
  await mouse('mousePressed', sx, smallY, true);
  await mouse('mouseMoved', 1020, smallY + 100, true);
  await pause(40);
  assert.equal(await evaluate("document.querySelector('.folio-image-drop-indicator').hidden"), true);
  await mouse('mouseReleased', 1020, smallY + 100);
  await pause(40);
  const afterInvalid = await state();
  assert.deepEqual(afterInvalid.doc, beforeInvalid.doc, 'A drop outside the note must not change its document');
  assert.deepEqual(afterInvalid.paragraphs, beforeInvalid.paragraphs, 'An invalid drop must preserve text layout');
  assert.equal(afterInvalid.saves, 0);
  assert.equal(await evaluate("document.querySelectorAll('.folio-image-layout-measure,.folio-image-drop-indicator').length"), 0, 'All temporary measurement and preview nodes should be cleaned up');

  // Video regression: the left image follows a right float in document order.
  // The real layout must reflow immediately while the slider remains fixed.
  await evaluate('window.imageHarness.loadPopoverPair()');
  await pause(100);
  small = await rect(smallSelector);
  const optionsTrigger = await rect(`figure:has(${smallSelector}) button[aria-label="Image options"]`);
  const ox = optionsTrigger.x + optionsTrigger.width / 2, oy = optionsTrigger.y + optionsTrigger.height / 2;
  await mouse('mousePressed', ox, oy, true);
  await mouse('mouseReleased', ox, oy);
  await pause(200);
  const panel = await rect('[data-image-options-panel]');
  const realSlider = await rect('[data-image-options-panel] input');
  const beforePopover = await state();
  await reset();
  let lastPreview;
  let sawTextReflow = false;
  const py = realSlider.y + realSlider.height / 2;
  await mouse('mousePressed', realSlider.x + realSlider.width * .15, py, true);
  for (const fraction of [.3, .55, .8, .98, .7, .12, .9]) {
    await mouse('mouseMoved', realSlider.x + realSlider.width * fraction, py, true);
    await pause(30);
    const currentPanel = await rect('[data-image-options-panel]');
    assert(Math.abs(currentPanel.x - panel.x) < 1.1 && Math.abs(currentPanel.y - panel.y) < 1.1, 'Options menu must stay fixed under the pointer');
    const previewPhoto = await rect(smallSelector);
    lastPreview = previewPhoto;
    const liveWidth = await evaluate("Number(document.querySelector('[data-image-options-panel] input').value)");
    if (liveWidth > 50) assert(previewPhoto.y > small.y + 20, 'Image must move to the next row immediately when it no longer fits');
    else assert(Math.abs(previewPhoto.y - small.y) < 1.1, 'Image must return to the shared row immediately when it fits');
    const current = await state();
    assert.equal(current.saves, 0);
    assert.equal(current.imageCount, 2, 'Resizing must not create duplicate photos');
    assert.equal(current.attrs.widthPercent, beforePopover.attrs.widthPercent, 'Live reflow must not save intermediate slider values');
    if (JSON.stringify(current.paragraphs) !== JSON.stringify(beforePopover.paragraphs)) sawTextReflow = true;
  }
  assert(sawTextReflow, 'Surrounding text should adjust live to the image size');
  const popoverWidth = await evaluate("Number(document.querySelector('[data-image-options-panel] input').value)");
  assert(popoverWidth > 50, 'Test must cross the available row width');
  await evaluate("(() => {const input=document.querySelector('[data-image-options-panel] input');if(input.hasPointerCapture(1))input.releasePointerCapture(1)})()");
  await mouse('mouseReleased', realSlider.x + realSlider.width * .9, py);
  await pause(100);
  const popoverCommitted = await state();
  assert.equal(popoverCommitted.attrs.widthPercent, popoverWidth, 'Lost capture must not discard the final size');
  assert.equal(popoverCommitted.saves, 1);
  assert.equal(popoverCommitted.indicatorHidden, true);
  assert.equal(await evaluate("document.querySelectorAll('[data-image-options-pinned]').length"), 0, 'Menu pin must be removed after release');
  const committedPhoto = await rect(smallSelector);
  for (const key of ['x', 'y', 'width', 'height']) assert(Math.abs(committedPhoto[key] - lastPreview[key]) < 1.1, 'Release should preserve the live layout without a second jump');

  // Resize back using touch on the real portalled control.
  const touchPanel = await rect('[data-image-options-panel]');
  const touchSlider = await rect('[data-image-options-panel] input');
  const tpx = touchSlider.x + touchSlider.width * .9, tpy = touchSlider.y + touchSlider.height / 2;
  await reset();
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tpx, y: tpy }] });
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: touchSlider.x + touchSlider.width * .15, y: tpy }] });
  await pause(40);
  const touchingPanel = await rect('[data-image-options-panel]');
  assert(Math.abs(touchingPanel.x - touchPanel.x) < 1.1 && Math.abs(touchingPanel.y - touchPanel.y) < 1.1, 'Touch slider must keep the options menu fixed');
  assert.equal((await state()).saves, 0);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(100);
  const touchResized = await state();
  assert(touchResized.attrs.widthPercent < popoverWidth, 'Touch slider must shrink the photo');
  assert.equal(touchResized.saves, 1);
  assert.equal(touchResized.indicatorHidden, true);
  assert.equal(await evaluate("document.querySelectorAll('[data-image-options-pinned]').length"), 0);

  // A prior deliberate new row should not prevent a resized image from packing
  // beside its neighbor. Cancelling must still restore that original placement.
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await pause(40);
  await evaluate('window.imageHarness.loadForcedRowPair()');
  await pause(100);
  small = await rect(smallSelector);
  const neighborSelector = '[data-photo="11111111-2222-4333-8444-555555555555"]';
  const neighbor = await rect(neighborSelector);
  assert(small.y > neighbor.y + 20, 'Test must begin with a forced new row');
  const forcedTrigger = await rect(`figure:has(${smallSelector}) button[aria-label="Image options"]`);
  await mouse('mousePressed', forcedTrigger.x + 22, forcedTrigger.y + 22, true);
  await mouse('mouseReleased', forcedTrigger.x + 22, forcedTrigger.y + 22);
  await pause(200);
  let forcedSlider = await rect('[data-image-options-panel] input');
  await reset();
  const originalForced = await state();
  let fy = forcedSlider.y + forcedSlider.height / 2;
  await mouse('mousePressed', forcedSlider.x + forcedSlider.width * .3, fy, true);
  await pause(40);
  assert(Math.abs((await rect(smallSelector)).y - neighbor.y) < 1.1, 'A custom resize should remove the forced break in its live preview');
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await mouse('mouseReleased', forcedSlider.x + forcedSlider.width * .3, fy);
  await pause(60);
  const cancelledForced = await state();
  assert.deepEqual(cancelledForced.doc, originalForced.doc, 'Cancel must restore the stored row break and width');
  assert.equal(cancelledForced.saves, 0);
  assert(Math.abs((await rect(smallSelector)).y - small.y) < 1.1, 'Cancel must restore the original row visually');
  forcedSlider = await rect('[data-image-options-panel] input');
  fy = forcedSlider.y + forcedSlider.height / 2;
  await mouse('mousePressed', forcedSlider.x + forcedSlider.width * .3, fy, true);
  await pause(40);
  const packed = await rect(smallSelector);
  const packedNeighbor = await rect(neighborSelector);
  assert(Math.abs(packed.y - packedNeighbor.y) < 1.1);
  const gap = packed.x - packedNeighbor.x - packedNeighbor.width;
  assert(gap >= 7 && gap <= 9, 'Adjacent images should have a compact 8px gutter');
  await mouse('mouseReleased', forcedSlider.x + forcedSlider.width * .3, fy);
  await pause(60);
  const packedSaved = await state();
  assert.equal(packedSaved.attrs.breakBefore, false, 'Save must preserve the new automatic row placement');
  assert.equal(packedSaved.saves, 1);
  assert(Math.abs((await rect(smallSelector)).y - packed.y) < 1.1);
  // Phone-sized free placement: exact coordinates, fixed neighbor, touch and reload.
  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 900, deviceScaleFactor: 1, mobile: false });
  await evaluate("window.imageHarness.closeTools(); window.imageHarness.loadRightPair(); document.body.style.margin='0'; document.head.append(Object.assign(document.createElement('style'),{textContent:'.reviewer-prose{min-height:760px}'})); document.querySelector('#root > div').style.width='375px'; document.querySelector('#root > div').scrollTop=0");
  await pause(80);
  const phoneNeighborSelector = '[data-photo="11111111-2222-4333-8444-555555555555"]';
  const fixedNeighbor = await rect(phoneNeighborSelector);
  for (const destination of [{ x: 31, y: 250 }, { x: 137, y: 281 }, { x: 249, y: 230 }]) {
    small = await rect(smallSelector);
    await reset();
    const gripX = small.x + small.width / 2, gripY = small.y + 12;
    await mouse('mousePressed', gripX, gripY, true);
    await mouse('mouseMoved', destination.x + small.width / 2, destination.y + 12, true);
    await pause(40);
    assert.equal(await evaluate("document.querySelector('.folio-image-drop-indicator').hidden"), false, 'Every empty destination should be available');
    await mouse('mouseReleased', destination.x + small.width / 2, destination.y + 12);
    await pause(60);
    const landed = await rect(smallSelector);
    assert(Math.abs(landed.x - destination.x) < 1 && Math.abs(landed.y - destination.y) < 1, 'Use exact free coordinates without alignment snapping');
    assert.deepEqual(await rect(phoneNeighborSelector), fixedNeighbor, 'A distant neighbor must not move');
    assert.equal((await state()).saves, 1);
    await evaluate('window.imageHarness.reload()');
    await pause(60);
    assert.deepEqual(await rect(smallSelector), landed, 'Saved placement must survive reload');
  }
  const beforeOverlap = await state();
  small = await rect(smallSelector);
  await reset();
  await mouse('mousePressed', small.x + 15, small.y + 15, true);
  await mouse('mouseMoved', fixedNeighbor.x + 15, fixedNeighbor.y + 15, true);
  await pause(40);
  assert.equal(await evaluate("document.querySelector('.folio-image-drop-indicator').hidden"), true, 'Reject an overlapping image');
  await mouse('mouseReleased', fixedNeighbor.x + 15, fixedNeighbor.y + 15);
  await pause(60);
  assert.deepEqual((await state()).doc, beforeOverlap.doc);
  assert.equal((await state()).saves, 0);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  small = await rect(smallSelector);
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: small.x + 15, y: small.y + 15 }] });
  await pause(350);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 100, y: 330 }] });
  await pause(40);
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(60);
  const touchLanding = await rect(smallSelector);
  assert(Math.abs(touchLanding.x - 85) < 1 && Math.abs(touchLanding.y - 315) < 1, 'Touch drop must follow the grip precisely');
  assert.deepEqual(await rect(phoneNeighborSelector), fixedNeighbor);
  assert.equal((await state()).saves, 1);
  await evaluate("Array.from(document.querySelectorAll('style')).find(el=>el.textContent==='.reviewer-prose{min-height:760px}')?.remove(); window.imageHarness.reload()");
  await pause(80);
  const savedNote = await rect('.reviewer-prose');
  const savedPhoto = await rect(smallSelector);
  assert(savedNote.y + savedNote.height >= savedPhoto.y + savedPhoto.height, 'Saved note height must contain displaced images');
  // A moved own-line figure has empty full-width gutters over the other image.
  await send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await evaluate('window.imageHarness.loadOwnLinePair(); document.querySelector("#root > div").scrollTop=0');
  await pause(80);
  const firstBefore = await rect(phoneNeighborSelector);
  small = await rect(smallSelector);
  const secondX = small.x + small.width / 2, secondY = small.y + 15;
  const secondDropY = firstBefore.y + 25;
  await mouse('mousePressed', secondX, secondY, true);
  await mouse('mouseMoved', secondX, secondDropY, true);
  await pause(40);
  await mouse('mouseReleased', secondX, secondDropY);
  await pause(60);
  assert.deepEqual(await rect(phoneNeighborSelector), firstBefore);
  assert(Math.abs((await rect(smallSelector)).y - (firstBefore.y + 10)) < 1, 'Move the second picture into the same visual row');
  const firstX = firstBefore.x + firstBefore.width / 2, firstY = firstBefore.y + 35;
  assert.equal(await evaluate(`document.elementFromPoint(${firstX},${firstY})?.closest('[data-photo]')?.dataset.photo`), '11111111-2222-4333-8444-555555555555', 'Transparent gutters of the moved picture must not intercept the other picture');
  await mouse('mousePressed', firstX, firstY, true);
  await mouse('mouseReleased', firstX, firstY);
  await pause(40);
  assert.equal(await evaluate('window.imageHarness.selectedImage()'), '11111111-2222-4333-8444-555555555555', 'Click should select the other image immediately after a drop');
  const secondBefore = await rect(smallSelector);
  await reset();
  await mouse('mousePressed', firstX, firstY, true);
  await mouse('mouseMoved', firstX + 10, firstY + 20, true);
  await pause(40);
  assert.match((await state()).transform, /translate3d/, 'The other image must start dragging');
  await mouse('mouseReleased', firstX + 10, firstY + 20);
  await pause(60);
  assert.equal((await state()).saves, 1);
  assert.deepEqual(await rect(smallSelector), secondBefore);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true });
  const firstAfter = await rect(phoneNeighborSelector);
  const tapX = firstAfter.x + firstAfter.width / 2, tapY = firstAfter.y + 25;
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapX, y: tapY }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(40);
  assert.equal(await evaluate('window.imageHarness.selectedImage()'), '11111111-2222-4333-8444-555555555555', 'Touch tap must still select the image behind an empty gutter');
  await reset();
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tapX, y: tapY }] });
  await pause(350);
  await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tapX, y: tapY + 15 }] });
  await pause(40);
  assert.match((await state()).transform, /translate3d/, 'Touch hold must lift the other image');
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(60);
  assert.equal((await state()).saves, 1);
  assert.deepEqual(await rect(smallSelector), secondBefore);
  console.log(JSON.stringify({ selectAfterDrop: "passed", dragOtherImageAfterDrop: "passed", touchSelectAfterDrop: "passed", touchDragAfterDrop: "passed", freePhoneDrop: "passed", freeTouchDrop: "passed", overlapRejected: "passed", placementReload: "passed", savedNoteExtent: "passed", drag: "passed", resize: "passed", keyboardResize: "passed", resizeCancel: "passed", touchCancel: "passed",
    unchangedDrop: 'passed', accurateDropOutline: 'passed', textColumnPreserved: 'passed', cornerResize: 'passed',
    leftCornerResize: 'passed', invalidDrop: 'passed',
    pinnedPopover: 'passed', liveResizeReflow: 'passed', compactImageGap: 'passed', automaticRowPacking: 'passed', resizeAfterLostCapture: 'passed', touchPopoverResize: 'passed',
    savesDuringDrag: moving.saves, blockMeasurementsDuringDrag: moving.blockReads,
    savesDuringResize: resizing.saves, sizeIndicator: resizing.indicator }, null, 2));
} finally {
  socket?.close();
  if (child && child.exitCode === null) {
    child.kill();
    await Promise.race([new Promise((resolve) => child.once("exit", resolve)), pause(2000)]);
  }
  if (path.dirname(path.resolve(scratch)) !== path.resolve(tmpdir()) || !path.basename(scratch).startsWith("image-interaction-")) throw new Error("Unexpected temporary directory");
  rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
