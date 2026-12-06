// Admin sign-in: one password (the ADMIN_PASSWORD environment variable) and a signed session cookie.
// There is no user database. Changing the password signs everyone out, because the cookie is signed with a key
// derived from it.
import crypto from "node:crypto";

const COOKIE = "lp_admin";
const WEEK = 7 * 24 * 60 * 60;

const password = () => process.env.ADMIN_PASSWORD || "";
export const PASSWORD_MIN = 6;
export const passwordConfigured = () => password().length >= PASSWORD_MIN;
const sha = (s) => crypto.createHash("sha256").update(s).digest();
const sessionKey = () => sha("lees-photography-admin-session:" + password());
const sign = (payload) => crypto.createHmac("sha256", sessionKey()).update(payload).digest("hex");

export function checkPassword(given) {
  if (!passwordConfigured() || typeof given !== "string") return false;
  // compare digests so the comparison takes the same time whatever was typed
  return crypto.timingSafeEqual(sha(given), sha(password()));
}

export function newSessionCookie(secure) {
  const expires = String(Math.floor(Date.now() / 1000) + WEEK);
  return serialise(expires + "." + sign(expires), WEEK, secure);
}
export const clearSessionCookie = (secure) => serialise("", 0, secure);

function serialise(value, maxAge, secure) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function isSignedIn(req) {
  if (!passwordConfigured()) return false;
  const raw = String(req.headers.cookie || "").split(";").map((c) => c.trim()).find((c) => c.startsWith(COOKIE + "="));
  if (!raw) return false;
  const [expires, mac] = raw.slice(COOKIE.length + 1).split(".");
  if (!expires || !mac || !/^\d+$/.test(expires) || Number(expires) < Date.now() / 1000) return false;
  const good = sign(expires);
  return mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good));
}

/** Requests that change something must come from the admin page on this same site. */
export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return req.headers["x-admin"] === "1"; // same-origin GET-style fetches may omit Origin; the custom header still proves it was script on our page
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}
