// Publishing from the admin when it runs on your own computer (npm run admin).
//
// The site deploys from GitHub: a push to `main` makes Vercel rebuild it. So publishing here means:
//   1. move files uploaded in this session out of the local store into assets/uploads/, and point the content at them
//   2. write the content to content/site.json
//   3. commit those two paths (nothing else in the working tree is touched) and push to `main`
// Set LOCAL_PUBLISH_GIT=off to stop after step 2 and commit by hand.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { contentVersion } from "./store.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UPLOADS = "assets/uploads";
const GITHUB_LIMIT = 95 * 1024 * 1024; // GitHub refuses files of 100 MB and over

const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** Returns { content, version, pushed, message }. `content` has its upload addresses rewritten to repo paths. */
export async function publishToRepo(content) {
  const media = path.join(process.env.LOCAL_STORE, "media");
  let moved = 0;

  // 1. uploads: /_media/<file>  ->  assets/uploads/<file>
  const relocate = (value) => {
    if (typeof value === "string") {
      if (!value.startsWith("/_media/")) return value;
      const name = path.basename(value);
      const from = path.join(media, name);
      if (!fs.existsSync(from)) throw new Error(`An uploaded file is missing: ${name}. Upload it again.`);
      if (fs.statSync(from).size > GITHUB_LIMIT) throw new Error(`${name} is too large to publish (over 95 MB). Use a shorter or more compressed video.`);
      const to = path.join(ROOT, UPLOADS, name);
      if (!fs.existsSync(to)) { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); moved++; }
      return `${UPLOADS}/${name}`;
    }
    if (Array.isArray(value)) return value.map(relocate);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, relocate(v)]));
    return value;
  };
  const out = relocate(content);

  // 2. the content file
  fs.writeFileSync(path.join(ROOT, "content", "site.json"), JSON.stringify(out, null, 2) + "\n");
  const version = contentVersion(out);

  // 3. commit and push
  if (process.env.LOCAL_PUBLISH_GIT === "off") {
    return { content: out, version, pushed: false, message: "Saved to content/site.json. Commit and push it to put it live." };
  }
  try {
    const paths = ["content/site.json"];
    if (fs.existsSync(path.join(ROOT, UPLOADS))) paths.push(UPLOADS);
    git("add", "--", ...paths);
    const staged = git("diff", "--cached", "--name-only", "--", ...paths);
    if (staged) git("commit", "-m", `Content update from the admin${moved ? ` (${moved} new file${moved === 1 ? "" : "s"})` : ""}`, "--", ...paths);
    const branch = git("rev-parse", "--abbrev-ref", "HEAD");
    git("push", "origin", "HEAD:main");
    if (branch !== "main" && branch !== "HEAD") { try { git("push", "origin", "HEAD"); } catch { /* the live branch is what matters */ } }
    return { content: out, version, pushed: true, message: staged ? "Pushed. The live site updates in about a minute." : "Nothing had changed since the last publish." };
  } catch (err) {
    const detail = String((err.stderr || err.message || "")).split("\n").filter(Boolean).pop() || "unknown error";
    return { content: out, version, pushed: false, message: `Saved, but it could not be pushed to GitHub (${detail}). Run "git push origin HEAD:main" in the project folder.` };
  }
}
