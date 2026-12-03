// Builds the site into dist/.
//   npm run build
// On Vercel this runs on every deploy (see vercel.json). It reads the newest content published from the admin;
// if nothing has been published yet, or storage is not set up, it uses content/site.json.
// dist/ gets the six pages, a copy of the assets, styles, scripts and the admin, and version.json, which the
// admin reads to tell when a publish has gone live.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAGES, renderPage } from "../lib/render.mjs";
import { publishedContent, storageMode } from "../lib/store.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "dist");

const { id, content } = await publishedContent();

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const dir of ["assets", "css", "js", "admin"]) fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true });
for (const [key, file] of Object.entries(PAGES)) fs.writeFileSync(path.join(OUT, file), renderPage(content, key));
fs.writeFileSync(path.join(OUT, "version.json"), JSON.stringify({ version: id, builtAt: new Date().toISOString() }) + "\n");
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /admin\nDisallow: /api/\n");

console.log(`Built ${Object.keys(PAGES).length} pages into dist/ from ${id === "seed" ? "content/site.json" : "published version " + id} (storage: ${storageMode()})`);
