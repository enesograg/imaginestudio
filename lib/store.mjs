// Where the admin's saved content lives.
//
// Every save is a new, never-overwritten file named  content/versions/<id>.<pub|draft>.json
//   <id>   a sortable UTC timestamp plus a short random tail
//   pub    this version was published (the site is built from the newest "pub")
//   draft  saved for preview only
// Because files are never overwritten there is nothing stale to wait for, and the list doubles as the history.
//
// Two backends:
//   local  a folder on disk, when LOCAL_STORE is set. This is how the admin normally runs: on your own computer
//          (npm run admin). Drafts live in that folder; publishing writes content/site.json and pushes it
//          (lib/local-publish.mjs), so the published content is always the file in the repo.
//   blob   Vercel Blob, when BLOB_READ_WRITE_TOKEN is set. Only used if the admin is ever switched on online.
// With neither, the site is built from content/site.json and the online admin is read-only.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PREFIX = "content/versions/";
const NAME = /^(\d{8}T\d{9}Z-[0-9a-f]{6})\.(pub|draft)\.json$/;

export function storageMode() {
  if (process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  if (process.env.LOCAL_STORE) return "local";
  return "none";
}

const SEED_FILE = path.join(ROOT, "content", "site.json");

/** The content in the repo: what the site is built from unless an online admin has published something newer. */
export function seedContent() {
  return JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
}
export const seedModifiedAt = () => fs.statSync(SEED_FILE).mtimeMs;

/** A short fingerprint of a content object. The build stamps it into version.json, so the admin can tell when a publish is live. */
export function contentVersion(content) {
  return "c-" + crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 12);
}

/** When a saved version was made, from its id (20261203T101530123Z-ab12cd). */
export function versionTime(id) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z/.exec(id);
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) : 0;
}

function newId() {
  const stamp = new Date().toISOString().replace(/[-:.]/g, ""); // 20261203T101530123Z
  return stamp + "-" + crypto.randomBytes(3).toString("hex");
}

const localDir = () => path.resolve(process.env.LOCAL_STORE, "content", "versions");
const blob = () => import("@vercel/blob");

/** Every saved version, oldest first: [{ id, published, url }] */
export async function listVersions() {
  const mode = storageMode();
  const out = [];
  if (mode === "local") {
    if (fs.existsSync(localDir())) {
      for (const name of fs.readdirSync(localDir())) {
        const m = NAME.exec(name);
        if (m) out.push({ id: m[1], published: m[2] === "pub", url: path.join(localDir(), name) });
      }
    }
  } else if (mode === "blob") {
    const { list } = await blob();
    let cursor;
    do {
      const page = await list({ prefix: PREFIX, limit: 1000, cursor });
      for (const b of page.blobs) {
        const m = NAME.exec(b.pathname.slice(PREFIX.length));
        if (m) out.push({ id: m[1], published: m[2] === "pub", url: b.url });
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

async function read(version) {
  if (storageMode() === "local") return JSON.parse(fs.readFileSync(version.url, "utf8"));
  const res = await fetch(version.url, { cache: "no-store" });
  if (!res.ok) throw new Error("Could not read saved content (" + res.status + ")");
  return res.json();
}

/** The newest version (optionally the newest published one), or null when nothing has been saved yet. */
export async function latestVersion({ publishedOnly = false } = {}) {
  const all = await listVersions();
  const pick = (publishedOnly ? all.filter((v) => v.published) : all).pop();
  if (!pick) return null;
  return { id: pick.id, published: pick.published, content: await read(pick) };
}

export async function loadVersion(id) {
  const found = (await listVersions()).find((v) => v.id === id);
  if (!found) return null;
  return { id: found.id, published: found.published, content: await read(found) };
}

/** Save a new version. Returns its id. */
export async function saveVersion(content, { publish }) {
  const mode = storageMode();
  if (mode === "none") throw new Error("Storage is not set up");
  const id = newId();
  const name = `${id}.${publish ? "pub" : "draft"}.json`;
  const body = JSON.stringify(content);
  if (mode === "local") {
    fs.mkdirSync(localDir(), { recursive: true });
    fs.writeFileSync(path.join(localDir(), name), body);
  } else {
    const { put } = await blob();
    await put(PREFIX + name, body, { access: "public", addRandomSuffix: false, contentType: "application/json" });
  }
  return id;
}

/** Keep the store tidy: beyond `keep` versions, the oldest go (the newest published one is never removed). */
export async function pruneVersions(keep = 60) {
  const all = await listVersions();
  if (all.length <= keep) return 0;
  const lastPublished = all.filter((v) => v.published).pop();
  const doomed = all.slice(0, all.length - keep).filter((v) => !lastPublished || v.id !== lastPublished.id);
  if (!doomed.length) return 0;
  if (storageMode() === "local") doomed.forEach((v) => fs.rmSync(v.url, { force: true }));
  else {
    const { del } = await blob();
    await del(doomed.map((v) => v.url));
  }
  return doomed.length;
}

/** What the public site should be built from: the newest published version, or the seed content. */
export async function publishedContent() {
  const seed = () => { const content = seedContent(); return { id: contentVersion(content), content }; };
  if (storageMode() !== "blob") return seed(); // locally, and on a host with no online admin, the repo file is the published content
  const latest = await latestVersion({ publishedOnly: true }); // throws if storage is unreachable: better a failed build than a site rolled back
  return latest ? { id: latest.id, content: latest.content } : seed();
}
