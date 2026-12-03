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
    await step("del", async () => { await del([name, "selftest/presigned.txt"]); return (await list({ prefix: "selftest/" })).blobs.length + " left"; });
  } catch (e) {
    out.fatal = String(e && e.message);
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json(out);
}
