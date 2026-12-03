// A storage round trip, for checking a preview deployment before going live.
//   GET /api/selftest
// Only answers on Vercel preview deployments (which sit behind Vercel's own sign-in). On the live site it is a 404.
// It writes one tiny file under selftest/, lists it, reads it back (whole and a byte range), asks for a signed
// upload token, and deletes the file again.
export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).json({ error: "Not found" });
  const out = { storeConfigured: Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN), webhookKey: Boolean(process.env.BLOB_WEBHOOK_PUBLIC_KEY) };
  const name = "selftest/" + Date.now().toString(36) + ".txt";
  try {
    const { put, list, get, del, issueSignedToken } = await import("@vercel/blob");
    const step = async (label, work) => { try { out[label] = await work(); } catch (e) { out[label] = "FAILED: " + (e && e.message); } };
    await step("put", async () => (await put(name, "hello from the self test", { access: "private", addRandomSuffix: false, contentType: "text/plain" })).pathname);
    await step("list", async () => (await list({ prefix: "selftest/" })).blobs.map((b) => b.pathname));
    await step("get", async () => { const g = await get(name, { access: "private" }); return { status: g && g.statusCode, type: g && g.headers.get("content-type"), body: g && (await new Response(g.stream).text()) }; });
    await step("range", async () => { const g = await get(name, { access: "private", headers: { Range: "bytes=0-4" } }); return { status: g && g.statusCode, contentRange: g && g.headers.get("content-range"), body: g && (await new Response(g.stream).text()) }; });
    await step("signedToken", async () => { const t = await issueSignedToken({ pathname: "media/selftest.bin", operations: ["put"], maximumSizeInBytes: 1024 }); return { has: Boolean(t && t.delegationToken && t.clientSigningToken) }; });
    await step("presignedUpload", async () => {
      const { handleUploadPresigned } = await import("@vercel/blob/client");
      const r = await handleUploadPresigned({
        body: { type: "blob.generate-presigned-url", payload: { pathname: "selftest/presigned.txt", clientPayload: null, multipart: false } },
        request: req,
        getSignedToken: async (pathname) => ({ token: await issueSignedToken({ pathname, operations: ["put"], maximumSizeInBytes: 1024 }) }),
      });
      return { type: r.type, keys: Object.keys(r.presignedUrlPayload || {}) };
    });
    // the large-file path the admin's browser takes: ask for a one-time address, then send the file to it with a plain request
    let ticket = null;
    await step("ticketUpload", async () => {
      const { mediaUploadTicket } = await import("../lib/store.mjs");
      ticket = await mediaUploadTicket("selftest.mp4", "video/mp4", 1024 * 1024);
      const sent = await fetch(ticket.url, { method: "PUT", headers: ticket.headers, body: new Uint8Array(2048).fill(7) });
      const g = sent.ok ? await get(ticket.ref.slice(5), { access: "private" }) : null;
      return { status: sent.status, reply: sent.ok ? Object.keys(await sent.json()) : (await sent.text()).slice(0, 300), storedType: g && g.headers.get("content-type"), storedBytes: g && (await new Response(g.stream).arrayBuffer()).byteLength };
    });
    await step("ticketWrongType", async () => {
      const { mediaUploadTicket } = await import("../lib/store.mjs");
      const t = await mediaUploadTicket("selftest-bad.mp4", "video/mp4", 1024 * 1024);
      const sent = await fetch(t.url, { method: "PUT", headers: { ...t.headers, "x-content-type": "text/html" }, body: "<p>no</p>" });
      if (sent.ok) await del([t.ref.slice(5)]);
      return { status: sent.status };
    });
    await step("browserAllowed", async () => {
      if (!ticket) return "no ticket";
      const origin = "https://" + req.headers.host;
      const pre = await fetch(ticket.url, { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "PUT", "Access-Control-Request-Headers": Object.keys(ticket.headers).join(",") } });
      return { status: pre.status, origin: pre.headers.get("access-control-allow-origin"), methods: pre.headers.get("access-control-allow-methods"), headers: pre.headers.get("access-control-allow-headers") };
    });
    await step("del", async () => { await del([name, "selftest/presigned.txt", ...(ticket ? [ticket.ref.slice(5)] : [])]); return (await list({ prefix: "selftest/" })).blobs.length + " left"; });
  } catch (e) {
    out.fatal = String(e && e.message);
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json(out);
}
