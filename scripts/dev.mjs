// The site and its admin, running on your own computer.
//   npm run admin      starts it and opens the admin in your browser
//   npm run dev        starts it without opening anything: http://localhost:4173 and http://localhost:4173/admin
// Pages are rendered on each request from content/site.json. Drafts and files you upload wait in ./.local-store
// (git-ignored) until you press Publish, which writes them into the project and pushes it (lib/local-publish.mjs).
// It only answers on this computer (127.0.0.1), so there is no sign-in step here: whoever can open it is at the keyboard.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { exec } from "node:child_process";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.LOCAL_STORE ||= path.join(ROOT, ".local-store");
process.env.ADMIN_PASSWORD ||= "local-" + Math.random().toString(36).slice(2) + Date.now().toString(36); // never typed: the session is issued automatically below
delete process.env.BLOB_READ_WRITE_TOKEN; // never write to the live store from here
const PORT = Number(process.env.PORT || 4173);

const { PAGES, renderPage } = await import("../lib/render.mjs");
const { publishedContent, seedContent } = await import("../lib/store.mjs");
const { isSignedIn, newSessionCookie } = await import("../lib/auth.mjs");
const admin = (await import("../api/admin.js")).default;
const preview = (await import("../api/preview.js")).default;

const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
  ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".mp4": "video/mp4", ".webm": "video/webm",
};
const MEDIA = path.join(process.env.LOCAL_STORE, "media");

function sendFile(req, res, file) {
  let stat;
  try { stat = fs.statSync(file); } catch { res.writeHead(404); return res.end("Not found"); }
  if (stat.isDirectory()) return sendFile(req, res, path.join(file, "index.html"));
  const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = Math.min(range[2] ? Number(range[2]) : stat.size - 1, stat.size - 1);
    res.writeHead(206, { "Content-Type": type, "Accept-Ranges": "bytes", "Content-Range": `bytes ${start}-${end}/${stat.size}`, "Content-Length": end - start + 1, "Cache-Control": "no-store" });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": stat.size, "Accept-Ranges": "bytes", "Cache-Control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

/** Give Node's req/res the few helpers Vercel adds, so the same handlers run here. */
async function vercelise(req, res, url, rawBody) {
  req.query = Object.fromEntries(url.searchParams);
  if (!rawBody && req.method !== "GET" && req.method !== "HEAD") {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const text = Buffer.concat(chunks).toString("utf8");
    try { req.body = text ? JSON.parse(text) : {}; } catch { req.body = {}; }
  }
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (obj) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); return res; };
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const p = decodeURIComponent(url.pathname);

    // sign this browser in automatically: the server is only reachable from this computer
    if ((p.startsWith("/api/") || p.startsWith("/admin")) && !isSignedIn(req)) {
      const cookie = newSessionCookie(false);
      res.setHeader("Set-Cookie", cookie);
      req.headers.cookie = [req.headers.cookie, cookie.split(";")[0]].filter(Boolean).join("; ");
    }

    // local uploads (the hosted site uploads straight to Blob storage instead)
    if (p === "/api/admin/upload-local" && req.method === "PUT") {
      if (!isSignedIn(req)) { res.writeHead(401); return res.end(); }
      const name = String(url.searchParams.get("name") || "file").replace(/[^a-z0-9._-]/gi, "-");
      const unique = Date.now().toString(36) + "-" + name;
      fs.mkdirSync(MEDIA, { recursive: true });
      const chunks = [];
      for await (const c of req) chunks.push(c);
      fs.writeFileSync(path.join(MEDIA, unique), Buffer.concat(chunks));
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ url: "/_media/" + unique }));
    }
    if (p.startsWith("/_media/")) return sendFile(req, res, path.join(MEDIA, path.basename(p)));

    if (p.startsWith("/api/admin/")) {
      url.searchParams.set("a", p.slice("/api/admin/".length));
      await vercelise(req, res, url);
      return admin(req, res);
    }
    if (p === "/api/preview") { await vercelise(req, res, url); return preview(req, res); }

    // which version the LIVE site is showing, so the admin can tell when a publish has landed
    if (p === "/version.json") {
      let version = null;
      try {
        const live = String(seedContent().site.url || "").replace(/\/+$/, "");
        if (process.env.LOCAL_PUBLISH_GIT !== "off" && /^https:/.test(live)) version = (await (await fetch(live + "/version.json?t=" + Date.now(), { cache: "no-store" })).json()).version;
        else version = (await publishedContent()).id;
      } catch { /* offline, or the live site is mid-deploy */ }
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ version }));
    }
    const pageKey = p === "/" ? "index" : Object.keys(PAGES).find((k) => p === "/" + PAGES[k]);
    if (pageKey) {
      const { content } = await publishedContent();
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(renderPage(content, pageKey));
    }
    if (p === "/admin") { res.writeHead(302, { Location: "/admin/" }); return res.end(); }

    const file = path.normalize(path.join(ROOT, p));
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    return sendFile(req, res, file);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end("Server error");
  }
}).listen(PORT, "127.0.0.1", () => {
  const adminUrl = `http://localhost:${PORT}/admin/`;
  console.log(`Site:  http://localhost:${PORT}
Admin: ${adminUrl}
Leave this window open while you work. Close it, or press Ctrl+C, to stop.`);
  if (process.argv.includes("--open")) {
    const opener = process.platform === "win32" ? `start "" "${adminUrl}"` : process.platform === "darwin" ? `open "${adminUrl}"` : `xdg-open "${adminUrl}"`;
    exec(opener, () => {});
  }
});
