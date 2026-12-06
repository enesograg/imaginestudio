// Takes the pictures the admin shows above its fields ("Where this is on your site") and writes them to admin/shots/.
//   npm run shots
// Run it again after a change to the site's design or starting content, then commit the pictures.
// It starts its own copy of the local server with a throwaway store, opens each page in headless Chrome (set CHROME
// to its path if it is not in the usual place) and photographs one part of the page per picture.
// The notice bar, "Coming up" and reviews are empty on the real site to begin with, so they are photographed from a
// throwaway draft holding placeholder wording.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "admin", "shots");
const PORT = 4179;
const BASE = `http://localhost:${PORT}`;
const WIDTH = 1100;
const MAX_HEIGHT = 640;
const CHROME = process.env.CHROME || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => fs.existsSync(p));
if (!CHROME) throw new Error("Chrome was not found. Set CHROME to its path.");

// name: [page, the element to photograph (a JavaScript expression), options]
//   nav: photograph the top of the page with the site's menu bar in the picture
//   height: how tall the picture may be (the default is MAX_HEIGHT)
//   draft: photograph the throwaway draft instead of the site's own content
const SHOTS = {
  "hero": ["index", "document.querySelector('.hero')", { nav: true }],
  "site-nav": ["index", "document.querySelector('.hero')", { nav: true, height: 220 }],
  "home-intro": ["index", "document.querySelector('.statement').closest('section')"],
  "home-work": ["index", "document.querySelector('.feature-list').closest('section')", { height: 900 }],
  "home-marquee": ["index", "document.querySelector('.marquee')"],
  "home-videos": ["index", "document.querySelector('.reel-row').closest('section')", { height: 860 }],
  "home-services": ["index", "document.querySelector('.grid-services').closest('section')", { height: 960 }],
  "weddings": ["index", "document.querySelector('#weddings')", { height: 860 }],
  "home-cta": ["index", "document.querySelector('.cta-band')"],
  "site-footer": ["index", "document.querySelector('footer')"],
  "notice": ["index", "document.querySelector('.hero')", { nav: true, height: 260, draft: true }],
  "upcoming": ["index", "document.querySelector('.upcoming').closest('section')", { draft: true }],
  "reviews": ["index", "document.querySelector('.quote-card').closest('section')", { draft: true }],
  "photos-page": ["photos", "document.querySelector('main')", { nav: true }],
  "videos-page": ["videos", "document.querySelector('main')", { nav: true }],
  "services-top": ["packages", "document.querySelector('main')", { nav: true, height: 420 }],
  "services-list": ["packages", "document.querySelector('.svc-block').parentElement", { height: 860 }],
  "services-steps": ["packages", "document.querySelector('.steps').closest('section')"],
  "services-faq": ["packages", "document.querySelector('.faq').closest('section')"],
  "about-top": ["about", "document.querySelector('main')", { nav: true }],
  "about-photos": ["about", "document.querySelector('.trio').closest('section')"],
  "contact-page": ["contact", "document.querySelector('main')", { nav: true }],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const store = fs.mkdtempSync(path.join(os.tmpdir(), "site-shots-"));
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "site-shots-chrome-"));
const server = spawn(process.execPath, [path.join(ROOT, "scripts", "dev.mjs")], { env: { ...process.env, PORT: String(PORT), LOCAL_STORE: store, LOCAL_PUBLISH_GIT: "off" }, stdio: "ignore" });
const debugPort = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CHROME, ["--headless=new", "--no-first-run", "--mute-audio", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required", `--window-size=${WIDTH},800`, `--user-data-dir=${profile}`, `--remote-debugging-port=${debugPort}`, "about:blank"], { stdio: "ignore" });

let failed = 0;
try {
  // the local server, then a draft with something in the sections that start out empty
  for (let i = 0; ; i++) { try { await fetch(BASE + "/version.json"); break; } catch { if (i > 40) throw new Error("the local server did not start"); await sleep(250); } }
  const { content } = await (await fetch(BASE + "/api/admin/content")).json();
  content.site.notice = { show: true, text: "Your notice shows here", link: "" };
  content.home.upcoming = { ...content.home.upcoming, items: [1, 2].map(() => ({ when: "When", title: "What’s on", place: "Where" })) };
  content.home.reviews = { ...content.home.reviews, items: [1, 2].map(() => ({ quote: "What they said goes here.", name: "Their name", detail: "What the job was" })) };
  const saved = await (await fetch(BASE + "/api/admin/save", { method: "POST", headers: { "Content-Type": "application/json", "X-Admin": "1" }, body: JSON.stringify({ content, publish: false }) })).json();
  if (!saved.id) throw new Error("the draft could not be saved: " + JSON.stringify(saved));

  // Chrome, driven over its DevTools connection
  let info;
  for (let i = 0; i < 60 && !info; i++) { try { info = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json(); } catch { await sleep(200); } }
  if (!info) throw new Error("Chrome did not start");
  const ws = new WebSocket(info.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); } };
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = nextId++; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const S = (method, params) => send(method, params, sessionId);
  await S("Page.enable");
  await S("Runtime.enable");
  const run = async (expression) => { const r = await S("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  const size = (height) => S("Emulation.setDeviceMetricsOverride", { width: WIDTH, height, deviceScaleFactor: 1, mobile: false });

  fs.mkdirSync(OUT, { recursive: true });
  let at = "";
  for (const [name, [page, element, opt = {}]] of Object.entries(SHOTS)) {
    try {
      const address = opt.draft ? `${BASE}/api/preview?p=${page}&v=${encodeURIComponent(saved.id)}` : `${BASE}/${page === "index" ? "" : page + ".html"}`;
      await size(800);
      if (address !== at) { await S("Page.navigate", { url: address }); at = address; await sleep(page === "index" ? 5500 : 3500); }
      await run(`(function () { var s = document.getElementById("shot-style") || document.head.appendChild(Object.assign(document.createElement("style"), { id: "shot-style" })); s.textContent = ".scroll-cue{display:none!important}" + (${opt.nav ? "false" : "true"} ? ".nav,.notice-bar{visibility:hidden!important}" : ""); })()`);
      const natural = await run(`Math.round((${element}).getBoundingClientRect().height)`);
      // a picture of the top of a page keeps the normal window height (the opening screen is sized to the window) and is cut to size afterwards
      const height = Math.max(90, Math.min(opt.height || MAX_HEIGHT, opt.nav ? opt.height || MAX_HEIGHT : natural));
      await size(opt.nav ? MAX_HEIGHT : height);
      await sleep(700);
      const top = opt.nav ? 0 : await run(`Math.round((${element}).getBoundingClientRect().top + scrollY)`);
      await run(`window.scrollTo(0, ${Math.max(0, top - 2)})`);
      await sleep(400);
      await run(`window.scrollTo(0, ${top})`);
      await sleep(2400); // long enough for the scroll-in animations and lazy pictures
      const { data } = await S("Page.captureScreenshot", { format: "jpeg", quality: 70, ...(opt.nav ? { clip: { x: 0, y: 0, width: WIDTH, height, scale: 1 } } : {}) });
      fs.writeFileSync(path.join(OUT, name + ".jpg"), Buffer.from(data, "base64"));
      console.log(`${name}.jpg  ${WIDTH}x${height}`);
    } catch (err) { failed++; console.log(`${name}: FAILED ${err.message}`); }
  }
  ws.close();
} finally {
  chrome.kill();
  server.kill();
  await sleep(800);
  for (const dir of [store, profile]) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* still in use: the system clears temp files */ } }
}
process.exit(failed ? 1 : 0);
