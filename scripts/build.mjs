// Builds the site into dist/.
//   npm run build
// On Vercel this runs on every deploy (see vercel.json). It reads the newest content published from the admin;
// if nothing has been published yet, or storage is not set up, it uses content/site.json.
// dist/ gets the six pages, a copy of the assets, styles and scripts, and version.json, which the admin reads
// to tell when a publish has gone live.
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
// The admin normally runs on your own computer (npm run admin), so the public site does not carry its screens
// unless an online admin has been switched on (storage and a password set on the host).
const onlineAdmin = Boolean(process.env.BLOB_READ_WRITE_TOKEN && process.env.ADMIN_PASSWORD);
for (const dir of ["assets", "css", "js", ...(onlineAdmin ? ["admin"] : [])]) fs.cpSync(path.join(ROOT, dir), path.join(OUT, dir), { recursive: true });
for (const [key, file] of Object.entries(PAGES)) fs.writeFileSync(path.join(OUT, file), renderPage(content, key));
fs.writeFileSync(path.join(OUT, "version.json"), JSON.stringify({ version: id, builtAt: new Date().toISOString() }) + "\n");
fs.writeFileSync(path.join(OUT, "robots.txt"), "User-agent: *\nDisallow: /admin\nDisallow: /api/\n");

console.log(`Built ${Object.keys(PAGES).length} pages into dist/ from ${id.startsWith("c-") ? "content/site.json (" + id + ")" : "published version " + id} (storage: ${storageMode()})`);
