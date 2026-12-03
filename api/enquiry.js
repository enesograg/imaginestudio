// Receives the contact form and files it for the admin's Messages screen.
//   POST /api/enquiry   { name, contact, phone, date, service, message, website, elapsed }
// It is public by nature, so it is deliberately strict: small fields only, a hidden field that people never fill
// in but bots do, a minimum time on the page, and a per-visitor limit.
import { saveEnquiry, storageMode } from "../lib/store.mjs";

const LIMITS = { name: 120, contact: 160, phone: 40, date: 20, service: 80, message: 3000 };
const recent = new Map(); // address -> [times]. Per server instance, which is enough to blunt a burst.

function allowed(req) {
  const who = String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "?").split(",")[0].trim();
  const now = Date.now();
  const times = (recent.get(who) || []).filter((t) => now - t < 10 * 60 * 1000);
  if (times.length >= 4) return false;
  times.push(now);
  recent.set(who, times);
  if (recent.size > 2000) recent.clear();
  return true;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  try {
    if (storageMode() === "none") return res.status(503).json({ error: "Messages are not set up" });
    const origin = req.headers.origin;
    if (origin) { try { if (new URL(origin).host !== req.headers.host) return res.status(403).json({ error: "Not allowed" }); } catch { return res.status(403).json({ error: "Not allowed" }); } }
    const body = req.body && typeof req.body === "object" ? req.body : {};

    // bots fill the hidden field, or submit the instant the page loads: say thanks and file nothing
    if (String(body.website || "").trim() || Number(body.elapsed) < 2500) return res.status(200).json({ ok: true });
    if (!allowed(req)) return res.status(429).json({ error: "Too many messages. Try again in a few minutes." });

    const enquiry = {};
    for (const [key, max] of Object.entries(LIMITS)) enquiry[key] = String(body[key] ?? "").trim().slice(0, max);
    if (!enquiry.name || !enquiry.contact || !enquiry.message) return res.status(400).json({ error: "Name, a way to reach you and a message are needed" });

    await saveEnquiry(enquiry);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error("[enquiry]", err);
    return res.status(500).json({ error: "The message could not be sent" });
  }
}
