// Builds the site into dist/.
//   npm run build
// On Vercel this runs on every deploy (see vercel.json). It uses the newest content published from the online
// admin; if nothing has been published there (or there is no online admin) it uses content/site.json.
// dist/ gets the six pages, a copy of the assets, styles and scripts, the photos and videos uploaded through the
// online admin (storage is private, so they are copied into the site here), and version.json, which the admin
// reads to tell when a publish has gone live.
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { PAGES, renderPage } from "../lib/render.mjs";
import { mediaRefs, openMedia, publishedContent, storageMode } from "../lib/store.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist");
const CACHE = path.join(ROOT, "node_modules", ".cache", "site-media"); // Vercel keeps node_modules between builds, so each file is fetched once

const storage = storageMode();
const { id, content } = await publishedContent();

// The admin screens go out with the site only when an online admin is set up (storage and a password on the host).
const onlineAdmin = storage === "blob" && Boolean(process.env.ADMIN_PASSWORD);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const dir of ["assets", "css", "js", ...(onlineAdmin ? ["admin"] : [])]) fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true });

// uploaded media: storage -> cache -> dist/media/
const refs = storage === "blob" ? mediaRefs(content) : [];
let fetched = 0;
for (const pathname of refs) {
  const cached = path.join(CACHE, path.basename(pathname));
  if (!fs.existsSync(cached)) {
    const file = await openMedia(pathname);
    if (!file) throw new Error(`Uploaded file is missing from storage: ${pathname}`);
    fs.mkdirSync(CACHE, { recursive: true });
    await pipeline(Readable.fromWeb(file.stream), fs.createWriteStream(cached + ".part"));
    fs.renameSync(cached + ".part", cached);
    fetched++;
  }
  fs.mkdirSync(path.join(OUT, "media"), { recursive: true });
  fs.copyFileSync(cached, path.join(OUT, pathname));
}

const options = { inbox: storage === "blob" ? "/api/enquiry" : "" }; // blob:media/x is written as media/x, the copy made above
for (const [key, file] of Object.entries(PAGES)) fs.writeFileSync(path.join(OUT, file), renderPage(content, key, options));
fs.writeFileSync(path.join(OUT, "version.json"), JSON.stringify({ version: id, builtAt: new Date().toISOString() }) + "\n");
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /admin\nDisallow: /api/\n");

console.log(`Built ${Object.keys(PAGES).length} pages into dist/ from ${id.startsWith("c-") ? "content/site.json (" + id + ")" : "published version " + id}. Storage: ${storage}. Uploaded media: ${refs.length} (${fetched} fetched). Admin screens: ${onlineAdmin ? "included" : "not included"}.`);
