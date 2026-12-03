// Local stand-in for the hosted site, for working on the pages and the admin without touching the live one.
//   npm run dev        then open http://localhost:4173  and  http://localhost:4173/admin
// Saved content and uploads go into ./.local-store (git-ignored). Pages are rendered on each request from the
// newest locally published version, so "Publish" shows up at once. The admin password here is "local-dev-password"
// unless ADMIN_PASSWORD is set.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.env.LOCAL_STORE ||= path.join(ROOT, ".local-store");
process.env.ADMIN_PASSWORD ||= "local-dev-password";
delete process.env.BLOB_READ_WRITE_TOKEN; // never write to the live store from here
const PORT = Number(process.env.PORT || 4173);

const { PAGES, renderPage } = await import("../lib/render.mjs");
const { publishedContent } = await import("../lib/store.mjs");
const { isSignedIn } = await import("../lib/auth.mjs");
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

    if (p === "/version.json") {
      const { id } = await publishedContent();
      res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
      return res.end(JSON.stringify({ version: id }));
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
}).listen(PORT, () => console.log(`Site: http://localhost:${PORT}   Admin: http://localhost:${PORT}/admin   (password: ${process.env.ADMIN_PASSWORD})`));
