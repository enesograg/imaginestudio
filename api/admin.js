// The admin's server side. One function, several actions:  /api/admin/<action>  (see vercel.json)
//
//   GET  session     is this browser signed in, and what is set up
//   POST login       { password }
//   POST logout
//   GET  content     the newest saved content, for the editor
//   POST save        { content, publish }  save a draft for preview, or publish
//   GET  history     saved versions, newest first
//   GET  version     ?id=...  the content of one saved version
//   POST put         ?name=...&type=...  body: the file (up to 4 MB). Stores a photo or small video.
//   POST upload      { name, type, size }  a one-time address for sending a larger file straight from the browser to storage
//   GET  media       ?p=media/<file>  an uploaded file, for the editor and previews (storage is private)
//   GET  enquiries   messages sent through the contact form, newest first
//   POST enquiry-delete  { id }
//
// Everything except `session` and `login` needs a signed-in session, and anything that changes state must come
// from this site's own admin page.
import { Readable } from "node:stream";
import { PASSWORD_MIN, checkPassword, clearSessionCookie, isSignedIn, newSessionCookie, passwordConfigured, sameOrigin } from "../lib/auth.mjs";
import {
  contentVersion, deleteEnquiry, forgetSignInAttempt, latestVersion, listEnquiries, listVersions, loadVersion, mediaUploadTicket, noteSignInAttempt, openMedia, pruneVersions,
  saveMedia, saveVersion, seedContent, seedModifiedAt, storageMode, versionTime,
} from "../lib/store.mjs";
import { validateContent } from "../lib/validate.mjs";

const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"];
const UPLOAD_MAX = 200 * 1024 * 1024;
// wrong passwords: this many tries in this long, then sign-in is refused until the oldest one ages out
const TRIES = 8;
const TRIES_WINDOW = 15 * 60 * 1000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** Content saved before a home page section existed is given that section from the starting content, so it is not lost on the next publish. */
function withNewSections(content, seed) {
  if (content && content.home && seed.home) for (const key of ["weddings"]) if (!(key in content.home) && seed.home[key]) content.home[key] = seed.home[key];
  return content;
}
const isSecure = (req) => !/^(localhost|127\.0\.0\.1)(:|$)/.test(String(req.headers.host || ""));

export default async function handler(req, res) {
  const action = String((req.query && req.query.a) || "");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  try {
    const storage = storageMode();
    const setup = { password: passwordConfigured(), passwordTooShort: Boolean(process.env.ADMIN_PASSWORD) && !passwordConfigured(), passwordMin: PASSWORD_MIN, storage, publish: storage === "local" || Boolean(process.env.DEPLOY_HOOK_URL) };

    if (action === "session" && req.method === "GET") {
      return res.status(200).json({ signedIn: isSignedIn(req), setup });
    }

    if (req.method !== "GET" && !sameOrigin(req)) return res.status(403).json({ error: "Request did not come from the admin page" });

    if (action === "login" && req.method === "POST") {
      if (!setup.password) return res.status(503).json({ error: setup.passwordTooShort ? `The admin password set on the host is too short. It must be at least ${PASSWORD_MIN} characters.` : "No admin password has been set for this site yet" });
      // every try is put on record before it is checked, so a burst of guesses cannot slip past the count
      const attempt = storage === "none" ? null : await noteSignInAttempt(TRIES_WINDOW).catch(() => null);
      if (attempt && attempt.count > TRIES) {
        await forgetSignInAttempt(attempt.id).catch(() => {});
        return res.status(429).json({ error: "Too many wrong passwords. Wait 15 minutes, then try again." });
      }
      if (!checkPassword(req.body && req.body.password)) { await sleep(900); return res.status(401).json({ error: "Wrong password" }); }
      if (attempt) await forgetSignInAttempt(attempt.id).catch(() => {});
      res.setHeader("Set-Cookie", newSessionCookie(isSecure(req)));
      return res.status(200).json({ ok: true });
    }
    if (action === "logout" && req.method === "POST") {
      res.setHeader("Set-Cookie", clearSessionCookie(isSecure(req)));
      return res.status(200).json({ ok: true });
    }

    if (!isSignedIn(req)) return res.status(401).json({ error: "Sign in first" });

    /* ---------- content ---------- */
    if (action === "content" && req.method === "GET") {
      if (storage === "local") {
        // On your own computer the published content is content/site.json. A locally saved draft is offered only if it is newer than that file.
        const seed = seedContent();
        const live = contentVersion(seed);
        const draft = await latestVersion();
        const useDraft = draft && !draft.published && versionTime(draft.id) > seedModifiedAt();
        return res.status(200).json({ id: useDraft ? draft.id : live, isDraft: Boolean(useDraft), publishedId: live, content: useDraft ? withNewSections(draft.content, seed) : seed });
      }
      const seed = seedContent();
      const latest = storage === "none" ? null : await latestVersion();
      const published = storage === "none" ? null : latest && latest.published ? latest : await latestVersion({ publishedOnly: true });
      return res.status(200).json({
        id: latest ? latest.id : contentVersion(seed),
        isDraft: Boolean(latest && !latest.published),
        publishedId: published ? published.id : contentVersion(seed),
        content: latest ? withNewSections(latest.content, seed) : seed,
      });
    }

    if (action === "save" && req.method === "POST") {
      if (storage === "none") return res.status(503).json({ error: "Storage is not set up, so changes cannot be saved" });
      const { content, publish } = req.body || {};
      const problem = validateContent(content);
      if (problem) return res.status(400).json({ error: problem });
      if (publish && storage === "local") {
        // running on your own computer: publish by writing the repo and pushing it
        const { publishToRepo } = await import("../lib/local-publish.mjs");
        const out = await publishToRepo(content);
        await saveVersion(out.content, { publish: true });
        pruneVersions().catch(() => {});
        return res.status(200).json({ id: out.version, published: true, rebuild: out.pushed ? "pushed" : "not-pushed", message: out.message, content: out.content });
      }
      const id = await saveVersion(content, { publish: Boolean(publish) });
      let rebuild = "not-needed";
      if (publish) {
        if (process.env.DEPLOY_HOOK_URL) {
          try { rebuild = (await fetch(process.env.DEPLOY_HOOK_URL, { method: "POST" })).ok ? "started" : "failed"; } catch { rebuild = "failed"; }
        } else {
          rebuild = "not-configured";
        }
        await pruneVersions().catch(() => {});
      }
      return res.status(200).json({ id, published: Boolean(publish), rebuild });
    }

    if (action === "history" && req.method === "GET") {
      const all = await listVersions();
      return res.status(200).json({ versions: all.reverse().slice(0, 40).map((v) => ({ id: v.id, published: v.published })) });
    }
    if (action === "version" && req.method === "GET") {
      const found = await loadVersion(String(req.query.id || ""));
      if (!found) return res.status(404).json({ error: "That version no longer exists" });
      return res.status(200).json(found);
    }

    /* ---------- files ---------- */
    if (action === "put" && req.method === "POST") {
      if (storage === "none") return res.status(503).json({ error: "Storage is not set up, so files cannot be uploaded" });
      const type = String(req.query.type || "");
      if (!UPLOAD_TYPES.includes(type)) return res.status(400).json({ error: "That kind of file cannot be uploaded" });
      const body = Buffer.isBuffer(req.body) ? req.body : null;
      if (!body || !body.length) return res.status(400).json({ error: "The file did not arrive" });
      return res.status(200).json({ ref: await saveMedia(String(req.query.name || "file"), body, type) });
    }

    if (action === "upload" && req.method === "POST") {
      if (storage !== "blob") return res.status(503).json({ error: "Storage is not set up, so files cannot be uploaded" });
      const { name, type, size } = req.body || {};
      if (!UPLOAD_TYPES.includes(type)) return res.status(400).json({ error: "That kind of file cannot be uploaded" });
      if (!(Number(size) > 0) || Number(size) > UPLOAD_MAX) return res.status(400).json({ error: "That file is too large. Videos can be up to 200 MB." });
      return res.status(200).json(await mediaUploadTicket(String(name || "file"), type, UPLOAD_MAX));
    }

    if (action === "media" && req.method === "GET") {
      if (storage !== "blob") return res.status(404).json({ error: "Not found" });
      const file = await openMedia(String(req.query.p || ""), req.headers.range);
      if (!file) return res.status(404).json({ error: "Not found" });
      res.statusCode = file.range ? 206 : 200;
      res.setHeader("Content-Type", file.contentType);
      res.setHeader("Cache-Control", "private, max-age=3600");
      res.setHeader("Accept-Ranges", "bytes");
      if (file.size) res.setHeader("Content-Length", file.size);
      if (file.range) res.setHeader("Content-Range", file.range);
      Readable.fromWeb(file.stream).pipe(res);
      return;
    }

    /* ---------- enquiries ---------- */
    if (action === "enquiries" && req.method === "GET") {
      return res.status(200).json({ enquiries: storage === "none" ? [] : await listEnquiries() });
    }
    if (action === "enquiry-delete" && req.method === "POST") {
      await deleteEnquiry(String((req.body && req.body.id) || ""));
      return res.status(200).json({ ok: true });
    }

    return res.status(404).json({ error: "Unknown action" });
  } catch (err) {
    console.error("[admin]", action, err);
    return res.status(500).json({ error: "Something went wrong on the server. Try again in a moment." });
  }
}
