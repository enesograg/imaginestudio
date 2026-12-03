// Shows a saved version of the content as a real page, for the admin's Preview button.
//   /api/preview?p=<page>&v=<version id>
// Only for a signed-in admin. Links between pages stay inside the preview.
import { isSignedIn } from "../lib/auth.mjs";
import { PAGES, renderPage } from "../lib/render.mjs";
import { latestVersion, loadVersion, seedContent, storageMode } from "../lib/store.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  if (!isSignedIn(req)) { res.statusCode = 401; return res.end("Sign in to the admin first."); }
  try {
    const key = String((req.query && req.query.p) || "index");
    if (!PAGES[key]) { res.statusCode = 404; return res.end("No such page."); }
    const id = String((req.query && req.query.v) || "");
    let found = null;
    if (storageMode() !== "none") found = id ? await loadVersion(id) : await latestVersion();
    const content = found ? found.content : seedContent();
    const v = found ? found.id : "";
    const html = renderPage(content, key, {
      baseHref: "/",
      link: (k, hash = "") => `/api/preview?p=${k}${v ? "&v=" + encodeURIComponent(v) : ""}${hash}`,
      media: (pathname) => "/api/admin/media?p=" + encodeURIComponent(pathname), // uploads not yet built into the site
    });
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(html);
  } catch (err) {
    console.error("[preview]", err);
    res.statusCode = 500;
    return res.end("The preview could not be built.");
  }
}
