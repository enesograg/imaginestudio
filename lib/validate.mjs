// Checks content coming from the admin before it is saved. The page generator escapes everything it prints,
// so this is about keeping the content well-formed and a sane size, not about trusting it less.

const MAX_BYTES = 400_000;
const MAX_STRING = 6_000;
const MAX_ITEMS = 600;
const REQUIRED = ["site", "look", "categories", "photos", "videos", "hero", "home", "photosPage", "videosPage", "servicesPage", "aboutPage", "contactPage"];
const MEDIA_KEYS = new Set(["full", "thumb", "tall", "src", "poster", "preview", "image", "shareImage"]);

/** A media address is a file on this site (a path), an uploaded file (blob:media/...), or an https address. */
const okMedia = (s) => s === "" || /^https:\/\/[^\s"'<>]+$/i.test(s) || /^blob:media\/[a-z0-9][a-z0-9._-]*$/i.test(s) || /^\/?[a-z0-9_][a-z0-9_./-]*$/i.test(s);

/** Returns a message describing the first problem, or null when the content is acceptable. */
export function validateContent(content) {
  if (!content || typeof content !== "object" || Array.isArray(content)) return "Content must be an object";
  let size;
  try { size = JSON.stringify(content).length; } catch { return "Content could not be read"; }
  if (size > MAX_BYTES) return "Content is too large";
  for (const key of REQUIRED) if (!(key in content)) return `Missing section: ${key}`;
  for (const key of ["categories", "photos", "videos"]) if (!Array.isArray(content[key])) return `${key} must be a list`;
  if (!content.hero || !Array.isArray(content.hero.slides)) return "hero.slides must be a list";

  const ids = new Set();
  for (const p of content.photos) {
    if (!p || typeof p.id !== "string" || !/^[a-z0-9_-]{1,40}$/i.test(p.id)) return "Every photo needs a simple id";
    if (ids.has(p.id)) return `Two photos share the id ${p.id}`;
    ids.add(p.id);
    if (!p.full || !p.thumb) return `Photo ${p.id} is missing its image files`;
  }

  const walk = (value, key, depth) => {
    if (depth > 8) return "Content is nested too deeply";
    if (typeof value === "string") {
      if (value.length > MAX_STRING) return `Text is too long in "${key}"`;
      if (MEDIA_KEYS.has(key) && !okMedia(value)) return `"${key}" is not a valid file address`;
      return null;
    }
    if (Array.isArray(value)) {
      if (value.length > MAX_ITEMS) return `Too many items in "${key}"`;
      for (const v of value) { const e = walk(v, key, depth + 1); if (e) return e; }
      return null;
    }
    if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) { const e = walk(v, k, depth + 1); if (e) return e; }
      return null;
    }
    if (value === null || typeof value === "number" || typeof value === "boolean") return null;
    return `Unexpected value in "${key}"`;
  };
  return walk(content, "content", 0);
}
