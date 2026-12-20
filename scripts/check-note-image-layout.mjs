// Browser regression check using an installed Chromium browser; no extra packages.
// Run: node scripts/check-note-image-layout.mjs [path-to-browser]
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const browser = process.argv[2] ?? [
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
].find(existsSync);
if (!browser) throw new Error("Pass the path to an installed Chromium browser.");

const scratch = mkdtempSync(path.join(tmpdir(), "note-image-layout-"));
try {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const html = `<!doctype html><meta charset="utf-8"><style>${css}</style>
    <style>body{margin:0;font:16px/1.5 Arial}*{box-sizing:border-box}
    figure{margin:0} .reviewer-prose{margin:24px}
    [data-image-box]{height:120px;background:lightblue}</style><body><script>
    const failures = [];
    let cases = 0;
    const rect = el => el.getBoundingClientRect();
    const overlaps = (a,b) => a.left < b.right - .5 && a.right > b.left + .5 &&
      a.top < b.bottom - .5 && a.bottom > b.top + .5;
    function image(side, share) {
      const el = document.createElement('figure');
      el.dataset.imageWrap = '';
      el.dataset.imageAlign = side;
      el.style.width = 'calc(' + share + '% - var(--note-image-gap, 0.5rem))';
      el.innerHTML = '<div data-image-box></div><figcaption>Caption</figcaption>';
      return el;
    }
    for (const width of [279, 327, 720, 1232]) {
      for (const config of [
        ['right'], ['left','right'], ['left','left'], ['right','right'],
        ['left','right','drag'], ['left','right','text-first'],
        ['left','right','quarter'], ['left','right','nested']
      ]) {
        cases++;
        const host = document.createElement('div');
        host.className = 'reviewer-prose'; host.style.width = width + 'px';
        document.body.append(host);
        const scope = config[2] === 'nested' ? host.appendChild(document.createElement('blockquote')) : host;
        const images = [image(config[0], config[2] === 'quarter' ? 25 : 50)];
        scope.append(images[0]);
        const p = document.createElement('p');
        p.textContent = 'Text must stay readable beside images. ' + 'LongUnbrokenText'.repeat(10);
        if (config[2] === 'text-first') scope.append(p);
        if (config[1]) {
          images.push(image(config[1], config[2] === 'quarter' ? 25 : 50));
          scope.append(images[1]);
        }
        if (!p.parentElement) scope.append(p);
        const label = width + 'px ' + config.join('/');
        const range = document.createRange(); range.selectNodeContents(p);
        for (const line of range.getClientRects()) {
          if (images.some(img => overlaps(line, rect(img)))) failures.push(label + ': text overlaps image');
          if (line.left < rect(host).left - 1 || line.right > rect(host).right + 1) failures.push(label + ': text overflow');
        }
        if (images.length === 2 && overlaps(rect(images[0]),rect(images[1]))) failures.push(label + ': images overlap');
        if (images.length === 2 && !['text-first'].includes(config[2]) && Math.abs(rect(images[0]).top - rect(images[1]).top) > 1)
          failures.push(label + ': adjacent images should fit on the same row');
        if (config.length === 1 && width >= 327 && rect(p).top >= rect(images[0]).bottom) failures.push(label + ': single image should allow text beside it');
        if (config.length === 1 && width === 279 && rect(p).top < rect(images[0]).bottom) failures.push(label + ': narrow text should move below image');
        if (rect(host).bottom < Math.max(...images.map(img => rect(img).bottom)) - 1) failures.push(label + ': parent does not contain floats');
        if (config[2] === 'drag') {
          const before = rect(p);
          const frame = rect(images[1]);
          images[1].dataset.imageDragging = '';
          images[1].querySelector('[data-image-box]').style.transform = 'translate3d(-24px,24px,0)';
          if (rect(p).top !== before.top || rect(p).width !== before.width || rect(images[1]).top !== frame.top)
            failures.push(label + ': dragging should keep surrounding text in place');
        }
        host.remove();
      }
    }
    document.body.innerHTML = '<pre id="result">' + JSON.stringify({cases, failures}) + '</pre>';
    </script>`;
  const fixture = path.join(scratch, "layout.html");
  writeFileSync(fixture, html);
  const run = spawnSync(browser, [
    "--headless", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
    `--user-data-dir=${path.join(scratch, "profile")}`, "--dump-dom", pathToFileURL(fixture).href,
  ], { encoding: "utf8", windowsHide: true, timeout: 30000, maxBuffer: 4 * 1024 * 1024 });
  if (run.error) throw run.error;
  const match = run.stdout.match(/<pre id="result">(.*?)<\/pre>/s);
  if (!match) throw new Error(`Browser returned no results: ${run.stderr}`);
  const result = JSON.parse(match[1]);
  console.log(JSON.stringify(result, null, 2));
  if (result.failures.length) process.exitCode = 1;
} finally {
  if (path.dirname(path.resolve(scratch)) !== path.resolve(tmpdir()) || !path.basename(scratch).startsWith("note-image-layout-")) {
    throw new Error("Unexpected temporary directory.");
  }
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
}
