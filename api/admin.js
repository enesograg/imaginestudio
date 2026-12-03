// The admin's server side. One function, several actions:  /api/admin/<action>  (see vercel.json)
//
//   GET  session    is this browser signed in, and what is set up
//   POST login      { password }
//   POST logout
//   GET  content    the newest saved content (or the seed content), for the editor
//   POST save       { content, publish }  save a draft for preview, or publish
//   GET  history    saved versions, newest first
//   GET  version    ?id=...  the content of one saved version
//   POST upload     hands the browser a one-off token so it can upload a photo or video straight to storage
//
// Everything except `session` and `login` needs a signed-in session, and anything that changes state must come
// from this site's own admin page.
import { checkPassword, clearSessionCookie, isSignedIn, newSessionCookie, passwordConfigured, sameOrigin } from "../lib/auth.mjs";
import { contentVersion, latestVersion, listVersions, loadVersion, pruneVersions, saveVersion, seedContent, seedModifiedAt, storageMode, versionTime } from "../lib/store.mjs";
import { validateContent } from "../lib/validate.mjs";

const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/webm", "video/quicktime"];
const UPLOAD_MAX = 120 * 1024 * 1024;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const isSecure = (req) => !String(req.headers.host || "").startsWith("localhost") && !String(req.headers.host || "").startsWith("127.0.0.1");

export default async function handler(req, res) {
  const action = String((req.query && req.query.a) || "");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  try {
    const setup = { password: passwordConfigured(), storage: storageMode(), publish: Boolean(process.env.DEPLOY_HOOK_URL) || storageMode() === "local" };

    if (action === "session" && req.method === "GET") {
      return res.status(200).json({ signedIn: isSignedIn(req), setup });
    }

    if (req.method !== "GET" && !sameOrigin(req)) return res.status(403).json({ error: "Request did not come from the admin page" });

    if (action === "login" && req.method === "POST") {
      if (!setup.password) return res.status(503).json({ error: "No admin password has been set for this site yet" });
      const ok = checkPassword(req.body && req.body.password);
      if (!ok) { await sleep(900); return res.status(401).json({ error: "Wrong password" }); }
      res.setHeader("Set-Cookie", newSessionCookie(isSecure(req)));
      return res.status(200).json({ ok: true });
    }
    if (action === "logout" && req.method === "POST") {
      res.setHeader("Set-Cookie", clearSessionCookie(isSecure(req)));
      return res.status(200).json({ ok: true });
    }

    if (!isSignedIn(req)) return res.status(401).json({ error: "Sign in first" });

    if (action === "content" && req.method === "GET") {
      if (setup.storage === "local") {
        // On your own computer the published content is content/site.json. A locally saved draft is offered only if it is newer than that file.
        const seed = seedContent();
        const live = contentVersion(seed);
        const draft = await latestVersion();
        const useDraft = draft && !draft.published && versionTime(draft.id) > seedModifiedAt();
        return res.status(200).json({ id: useDraft ? draft.id : live, isDraft: Boolean(useDraft), publishedId: live, content: useDraft ? draft.content : seed });
      }
      const latest = setup.storage === "none" ? null : await latestVersion();
      const published = setup.storage === "none" ? null : await latestVersion({ publishedOnly: true });
      return res.status(200).json({
        id: latest ? latest.id : "seed",
        isDraft: Boolean(latest && !latest.published),
        publishedId: published ? published.id : "seed",
        content: latest ? latest.content : seedContent(),
      });
    }

    if (action === "save" && req.method === "POST") {
      if (setup.storage === "none") return res.status(503).json({ error: "Storage is not set up yet, so changes cannot be saved" });
      const { content, publish } = req.body || {};
      const problem = validateContent(content);
      if (problem) return res.status(400).json({ error: problem });
      if (publish && setup.storage === "local") {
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
          try {
            const r = await fetch(process.env.DEPLOY_HOOK_URL, { method: "POST" });
            rebuild = r.ok ? "started" : "failed";
          } catch { rebuild = "failed"; }
        } else {
          rebuild = "not-configured";
        }
        pruneVersions().catch(() => {});
      }
      return res.status(200).json({ id, published: Boolean(publish), rebuild });
    }

    if (action === "history" && req.method === "GET") {
      const all = setup.storage === "none" ? [] : await listVersions();
      return res.status(200).json({ versions: all.reverse().slice(0, 40).map((v) => ({ id: v.id, published: v.published })) });
    }

    if (action === "version" && req.method === "GET") {
      const found = await loadVersion(String(req.query.id || ""));
      if (!found) return res.status(404).json({ error: "That version no longer exists" });
      return res.status(200).json(found);
    }

    if (action === "upload" && req.method === "POST") {
      if (setup.storage !== "blob") return res.status(503).json({ error: "Storage is not set up yet, so files cannot be uploaded" });
      const { handleUpload } = await import("@vercel/blob/client");
      const json = await handleUpload({
        body: req.body,
        request: req,
        onBeforeGenerateToken: async (pathname) => {
          if (!/^media\/[a-z0-9][a-z0-9._/-]*$/i.test(pathname)) throw new Error("Bad file name");
          return { allowedContentTypes: UPLOAD_TYPES, maximumSizeInBytes: UPLOAD_MAX, addRandomSuffix: true };
        },
      });
      return res.status(200).json(json);
    }

    return res.status(404).json({ error: "Unknown action" });
  } catch (err) {
    console.error("[admin]", action, err);
    return res.status(500).json({ error: "Something went wrong on the server. Try again in a moment." });
  }
}
