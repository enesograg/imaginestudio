// Where the admin keeps things: saved versions of the content, uploaded photos and videos, and enquiries.
//
// Two backends:
//   blob   Vercel Blob, when the project has a store connected (BLOB_STORE_ID, or the older BLOB_READ_WRITE_TOKEN).
//          This is the online admin at /admin. The store is PRIVATE: nothing in it has a public address.
//          Published photos and videos are copied into the site itself when it is built (scripts/build.mjs).
//   local  a folder on disk, when LOCAL_STORE is set (npm run admin / npm run dev, on your own computer).
// With neither, the site is built from content/site.json and there is no admin.
//
// Saved content: every save is a new, never-overwritten file  content/versions/<id>.<pub|draft>.json
//   <id>   a sortable UTC timestamp plus a short random tail
//   pub    this version was published (the live site is built from the newest "pub")
//   draft  saved for preview only
// Nothing is overwritten, so there is nothing stale to wait for, and the list doubles as the history.
//
// Media: content refers to an uploaded file as  blob:media/<file>  (blob backend) or  /_media/<file>  (local).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SEED_FILE = path.join(ROOT, "content", "site.json");
const VERSIONS = "content/versions/";
const ENQUIRIES = "enquiries/";
const NAME = /^(\d{8}T\d{9}Z-[0-9a-f]{6})\.(pub|draft)\.json$/;
const PRIVATE = { access: "private" };

export function storageMode() {
  if (process.env.LOCAL_STORE) return "local";
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "none";
}
const blob = () => import("@vercel/blob");
const localPath = (...parts) => path.resolve(process.env.LOCAL_STORE, ...parts);

/* ---------- low-level: text files and binary files by name ---------- */
async function writeFile(name, body, contentType) {
  if (storageMode() === "local") {
    fs.mkdirSync(path.dirname(localPath(name)), { recursive: true });
    fs.writeFileSync(localPath(name), body);
    return;
  }
  const { put } = await blob();
  await put(name, body, { ...PRIVATE, addRandomSuffix: false, contentType });
}
async function readText(name) {
  if (storageMode() === "local") return fs.existsSync(localPath(name)) ? fs.readFileSync(localPath(name), "utf8") : null;
  const { get } = await blob();
  const found = await get(name, PRIVATE);
  if (!found || found.statusCode !== 200) return null;
  return new Response(found.stream).text();
}
async function listNames(prefix) {
  if (storageMode() === "local") {
    const dir = localPath(prefix);
    return fs.existsSync(dir) ? fs.readdirSync(dir).map((n) => prefix + n) : [];
  }
  const { list } = await blob();
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix, limit: 1000, cursor });
    out.push(...page.blobs.map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out;
}
async function removeFiles(names) {
  if (!names.length) return;
  if (storageMode() === "local") names.forEach((n) => fs.rmSync(localPath(n), { force: true }));
  else { const { del } = await blob(); await del(names); }
}

/* ---------- the content in the repo ---------- */
/** What the site is built from unless the online admin has published something. */
export function seedContent() {
  return JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
}
export const seedModifiedAt = () => fs.statSync(SEED_FILE).mtimeMs;

/** A short fingerprint of a content object. The build stamps it into version.json. */
export function contentVersion(content) {
  return "c-" + crypto.createHash("sha256").update(JSON.stringify(content)).digest("hex").slice(0, 12);
}
/** When a saved version was made, from its id (20261203T101530123Z-ab12cd). */
export function versionTime(id) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(\d{3})Z/.exec(id);
  return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6], +m[7]) : 0;
}
function newId() {
  return new Date().toISOString().replace(/[-:.]/g, "") + "-" + crypto.randomBytes(3).toString("hex");
}

/* ---------- saved versions ---------- */
/** Every saved version, oldest first: [{ id, published, name }] */
export async function listVersions() {
  if (storageMode() === "none") return [];
  const out = [];
  for (const name of await listNames(VERSIONS)) {
    const m = NAME.exec(name.slice(VERSIONS.length));
    if (m) out.push({ id: m[1], published: m[2] === "pub", name });
  }
  return out.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}
async function readVersion(v) {
  const text = await readText(v.name);
  if (text === null) throw new Error("Could not read saved content");
  return { id: v.id, published: v.published, content: JSON.parse(text) };
}
/** The newest version (optionally the newest published one), or null when nothing has been saved yet. */
export async function latestVersion({ publishedOnly = false } = {}) {
  const all = await listVersions();
  const pick = (publishedOnly ? all.filter((v) => v.published) : all).pop();
  return pick ? readVersion(pick) : null;
}
export async function loadVersion(id) {
  const found = (await listVersions()).find((v) => v.id === id);
  return found ? readVersion(found) : null;
}
/** Save a new version. Returns its id. */
export async function saveVersion(content, { publish }) {
  if (storageMode() === "none") throw new Error("Storage is not set up");
  const id = newId();
  await writeFile(`${VERSIONS}${id}.${publish ? "pub" : "draft"}.json`, JSON.stringify(content), "application/json");
  return id;
}
/** Keep the store tidy: beyond `keep` versions, the oldest go (the newest published one is never removed). */
export async function pruneVersions(keep = 60) {
  const all = await listVersions();
  if (all.length <= keep) return 0;
  const lastPublished = all.filter((v) => v.published).pop();
  const doomed = all.slice(0, all.length - keep).filter((v) => !lastPublished || v.id !== lastPublished.id);
  await removeFiles(doomed.map((v) => v.name));
  return doomed.length;
}
/** What the public site should be built from. */
export async function publishedContent() {
  const seed = () => { const content = seedContent(); return { id: contentVersion(content), content }; };
  if (storageMode() !== "blob") return seed(); // on your own computer, and with no online admin, the repo file is the published content
  const latest = await latestVersion({ publishedOnly: true }); // throws if storage is unreachable: better a failed build than a site rolled back
  return latest ? { id: latest.id, content: latest.content } : seed();
}

/* ---------- uploaded media ---------- */
const safeFileName = (name) => String(name || "file").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-60) || "file";
/** A name no other upload will have. */
export const uniqueMediaName = (name) => Date.now().toString(36) + crypto.randomBytes(2).toString("hex") + "-" + safeFileName(name);

/** Store an uploaded file. Returns the reference to put in the content. */
export async function saveMedia(name, body, contentType) {
  const file = uniqueMediaName(name);
  if (storageMode() === "local") {
    fs.mkdirSync(localPath("media"), { recursive: true });
    fs.writeFileSync(localPath("media", file), body);
    return "/_media/" + file;
  }
  await writeFile("media/" + file, body, contentType);
  return "blob:media/" + file;
}
/**
 * A one-time address the browser can send one file straight to. The admin's own server cannot carry files over
 * about 4 MB, so videos go this way. Returns { url, headers, ref }: PUT the file to `url` with `headers`, then
 * keep `ref` in the content. The address only accepts this file name, this type, and up to `maxBytes`.
 */
export async function mediaUploadTicket(name, contentType, maxBytes) {
  const { issueSignedToken, presignUrl } = await blob();
  const pathname = "media/" + uniqueMediaName(name);
  const token = await issueSignedToken({ pathname, operations: ["put"], allowedContentTypes: [contentType], maximumSizeInBytes: maxBytes });
  const { presignedUrl } = await presignUrl(token, { operation: "put", pathname });
  const scope = JSON.parse(Buffer.from(token.delegationToken.split(".")[0], "base64url").toString("utf8"));
  return {
    url: presignedUrl,
    ref: "blob:" + pathname,
    headers: {
      "x-api-version": "13",
      "x-vercel-blob-store-id": String(scope.storeId || "").replace(/^store_/, ""),
      "x-vercel-blob-access": "private",
      "x-content-type": contentType,
    },
  };
}
/** Open a stored file for reading: { stream, contentType, size, status, range } or null. Used by the admin and the build. */
export async function openMedia(pathname, rangeHeader) {
  if (!/^media\/[a-z0-9][a-z0-9._-]*$/i.test(pathname)) return null;
  const { get } = await blob();
  const found = await get(pathname, { ...PRIVATE, headers: rangeHeader ? { Range: rangeHeader } : undefined });
  if (!found || !found.stream) return null;
  return {
    stream: found.stream,
    status: found.statusCode,
    contentType: found.headers.get("content-type") || (found.blob && found.blob.contentType) || "application/octet-stream",
    size: found.headers.get("content-length"),
    range: found.headers.get("content-range"),
  };
}
/** Every blob:media/... reference inside a content object. */
export function mediaRefs(content) {
  const found = new Set();
  const walk = (v) => {
    if (typeof v === "string") { if (v.startsWith("blob:media/")) found.add(v.slice(5)); }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(content);
  return [...found];
}

/* ---------- sign-in attempts ---------- */
// One small file per attempt, so wrong passwords can be counted across every copy of the server.
const ATTEMPTS = "auth/attempts/";
/** Note a sign-in attempt. Returns { id, count }: its id, and how many attempts are on record from the last `windowMs`, this one included. */
export async function noteSignInAttempt(windowMs) {
  const id = newId();
  await writeFile(`${ATTEMPTS}${id}.txt`, "1", "text/plain");
  const cutoff = Date.now() - windowMs;
  const recent = [];
  const old = [];
  for (const name of await listNames(ATTEMPTS)) (versionTime(name.slice(ATTEMPTS.length)) >= cutoff ? recent : old).push(name);
  if (old.length) removeFiles(old).catch(() => {});
  return { id, count: recent.length };
}
/** Take an attempt off the record (it was the right password, or it was turned away without being checked). */
export async function forgetSignInAttempt(id) {
  if (/^\d{8}T\d{9}Z-[0-9a-f]{6}$/.test(id)) await removeFiles([`${ATTEMPTS}${id}.txt`]);
}

/* ---------- enquiries from the contact form ---------- */
// Each enquiry is one small file. They hold names and contact details, so on top of the store being private they
// are scrambled before they are written. The key comes from the store id, so it survives a change of password.
function enquiryKey() {
  const secret = process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN || "local";
  return crypto.createHash("sha256").update("lees-photography-enquiries:" + secret).digest();
}
function seal(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", enquiryKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}
function unseal(text) {
  try {
    const raw = Buffer.from(text, "base64");
    const decipher = crypto.createDecipheriv("aes-256-gcm", enquiryKey(), raw.subarray(0, 12));
    decipher.setAuthTag(raw.subarray(12, 28));
    return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8"));
  } catch { return null; }
}
export async function saveEnquiry(enquiry) {
  if (storageMode() === "none") throw new Error("Storage is not set up");
  const id = newId();
  await writeFile(`${ENQUIRIES}${id}.txt`, seal({ ...enquiry, id, at: new Date().toISOString() }), "text/plain");
  return id;
}
/** Newest first. */
export async function listEnquiries(limit = 100) {
  if (storageMode() === "none") return [];
  const names = (await listNames(ENQUIRIES)).sort().reverse().slice(0, limit);
  const out = [];
  for (const name of names) {
    const text = await readText(name);
    const enquiry = text && unseal(text);
    out.push(enquiry || { id: name.slice(ENQUIRIES.length).replace(/\.txt$/, ""), unreadable: true });
  }
  return out;
}
export async function deleteEnquiry(id) {
  if (!/^\d{8}T\d{9}Z-[0-9a-f]{6}$/.test(id)) return;
  await removeFiles([`${ENQUIRIES}${id}.txt`]);
}
