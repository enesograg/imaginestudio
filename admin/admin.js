// Site admin. Plain JavaScript, no framework.
// The whole site is one content object (the same shape as content/site.json). This page edits that object in
// memory; Preview saves a draft and opens it as real pages, Publish saves it and rebuilds the live site.
// Most screens are drawn from the small field lists in SECTIONS below, so adding an editable field is one line.

/* ------------------------------------------------------------------ helpers */
const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "html") el.innerHTML = v; // only ever used with fixed strings from this file
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
  return el;
}
/** Like el.append, but skips empty values (append would print the word "null"). */
const put = (el, ...kids) => { el.append(...kids.flat().filter((k) => k !== null && k !== undefined && k !== false)); return el; };
const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const src = (path) => (!path ? "" : /^https?:|^\//.test(path) ? path : "/" + path);

async function api(action, { method = "GET", body, query = "" } = {}) {
  const res = await fetch(`/api/admin/${action}${query}`, {
    method,
    headers: { "X-Admin": "1", ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const err = new Error(data.error || "Request failed"); err.status = res.status; throw err; }
  return data;
}

let toastTimer;
function toast(message, bad = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, bad ? 6000 : 3200);
}

/* ------------------------------------------------------------------ state */
const state = { setup: null, content: null, baseline: "", id: "seed", publishedId: "seed", section: "overview", liveVersion: null };
const dirty = () => JSON.stringify(state.content) !== state.baseline;
const canSave = () => state.setup && state.setup.storage !== "none";

function setStatus(text, kind = "") {
  const el = $("#status");
  el.textContent = text;
  el.className = "status" + (kind ? " " + kind : "");
}
function changed() {
  if (dirty()) setStatus("Unsaved changes", "dirty");
  else setStatus(state.id === state.publishedId ? "Everything is published" : "Draft saved, not published yet", state.id === state.publishedId ? "live" : "dirty");
}
window.addEventListener("beforeunload", (e) => { if (state.content && dirty()) { e.preventDefault(); e.returnValue = ""; } });

/* ------------------------------------------------------------------ uploads */
function pickFiles(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = h("input", { type: "file", accept, multiple });
    input.addEventListener("change", () => resolve([...input.files]));
    input.click();
  });
}
async function uploadFile(blob, name) {
  if (state.setup.storage === "blob") {
    const { upload } = await import("https://esm.sh/@vercel/blob@2.9.0/client");
    const result = await upload("media/" + name, blob, {
      access: "public", handleUploadUrl: "/api/admin/upload", contentType: blob.type, multipart: blob.size > 20 * 1024 * 1024,
    });
    return result.url;
  }
  if (state.setup.storage === "local") {
    const res = await fetch("/api/admin/upload-local?name=" + encodeURIComponent(name), { method: "PUT", body: blob });
    if (!res.ok) throw new Error("Upload failed");
    return (await res.json()).url;
  }
  throw new Error("Storage is not set up yet, so files cannot be uploaded");
}

const jpeg = (canvas, quality) => new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
function scaled(source, sw, sh, maxEdge) {
  const k = Math.min(1, maxEdge / Math.max(sw, sh));
  const canvas = h("canvas", { width: Math.round(sw * k), height: Math.round(sh * k) });
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}
/** A 9:16 cut for phone screens. focus is where the cut is centred across the photo, 0 (left) to 1 (right). */
function tallCut(source, sw, sh, focus) {
  const cw = Math.min(sw, (sh * 9) / 16);
  const x = Math.max(0, Math.min(sw - cw, focus * sw - cw / 2));
  const outH = Math.min(sh, 2000);
  const canvas = h("canvas", { width: Math.round((outH * 9) / 16), height: Math.round(outH) });
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, x, 0, cw, sh, 0, 0, canvas.width, canvas.height);
  return canvas;
}
async function bitmapOf(file) {
  try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { return createImageBitmap(file); }
}
const loadImage = (url) => new Promise((resolve, reject) => {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error("Could not load the photo"));
  img.src = url;
});

/** Resize one photo in the browser (so originals straight off a camera are fine) and upload its versions. */
async function addPhoto(file) {
  const bmp = await bitmapOf(file);
  const base = slug(file.name.replace(/\.[^.]+$/, "")) || "photo";
  const full = scaled(bmp, bmp.width, bmp.height, 2560);
  const thumb = scaled(bmp, bmp.width, bmp.height, 1100);
  const photo = {
    id: uid("p"),
    full: await uploadFile(await jpeg(full, 0.86), base + "-full.jpg"),
    thumb: await uploadFile(await jpeg(thumb, 0.8), base + "-thumb.jpg"),
    w: thumb.width, h: thumb.height,
    title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").slice(0, 60), alt: "", tag: "", cats: [], gallery: true,
  };
  if (bmp.width > bmp.height) {
    photo.focus = 0.5;
    photo.tall = await uploadFile(await jpeg(tallCut(bmp, bmp.width, bmp.height, 0.5), 0.84), base + "-tall.jpg");
  }
  if (bmp.close) bmp.close();
  return photo;
}

/** Upload a video as it is, and grab a still from it for the poster. */
async function addVideo(file) {
  const base = slug(file.name.replace(/\.[^.]+$/, "")) || "video";
  const ext = (file.name.match(/\.(mp4|webm|mov)$/i) || [".mp4"])[0].toLowerCase();
  const poster = await videoStill(file);
  const url = await uploadFile(file, base + ext);
  return { url, poster: poster ? await uploadFile(poster, base + "-poster.jpg") : "" };
}
function videoStill(file) {
  return new Promise((resolve) => {
    const video = h("video", { muted: true, playsinline: true, preload: "auto" });
    const url = URL.createObjectURL(file);
    const done = (blob) => { URL.revokeObjectURL(url); resolve(blob); };
    video.addEventListener("loadedmetadata", () => { video.currentTime = Math.min(1, (video.duration || 2) / 2); });
    video.addEventListener("seeked", async () => {
      try { done(await jpeg(scaled(video, video.videoWidth, video.videoHeight, 1280), 0.82)); } catch { done(null); }
    });
    video.addEventListener("error", () => done(null));
    setTimeout(() => done(null), 15000);
    video.src = url;
  });
}

/* ------------------------------------------------------------------ fields */
const photoById = (id) => state.content.photos.find((p) => p.id === id);
const categoryOptions = () => [{ value: "", label: "None" }, ...state.content.categories.map((c) => ({ value: c.key, label: c.label }))];
const serviceOptions = () => [{ value: "", label: "None" }, ...state.content.servicesPage.blocks.map((b) => ({ value: b.id, label: b.title }))];
const ACCENT_HELP = "Put *stars* around a word to show it in the Old English accent style.";

function fieldEl(def, obj) {
  const id = uid("f");
  const wrap = h("div", { class: "field" + (def.wide || ["area", "lines", "items", "group", "photos", "image", "video"].includes(def.t) ? " wide" : "") });
  const label = () => h("label", { for: id }, def.l);
  const hint = () => (def.help ? h("p", { class: "hint" }, def.help) : null);
  const set = (v) => { obj[def.k] = v; changed(); };

  if (def.t === "text" || def.t === "accent") {
    const input = h("input", { id, type: "text", value: obj[def.k] ?? "", oninput: () => set(input.value) });
    put(wrap, label(), input, def.t === "accent" ? h("p", { class: "hint" }, ACCENT_HELP) : hint());
  } else if (def.t === "area") {
    const input = h("textarea", { id, oninput: () => set(input.value) });
    input.value = obj[def.k] ?? "";
    put(wrap, label(), input, hint());
  } else if (def.t === "lines") { // a list of short lines, one per line
    const input = h("textarea", { id, oninput: () => set(input.value.split("\n").map((s) => s.trim()).filter(Boolean)) });
    input.value = (obj[def.k] || []).join("\n");
    put(wrap, label(), input, h("p", { class: "hint" }, def.help || "One per line."));
  } else if (def.t === "toggle") {
    const input = h("input", { id, type: "checkbox", onchange: () => set(input.checked) });
    input.checked = Boolean(obj[def.k]);
    put(wrap, h("label", { class: "check", for: id }, input, def.l), hint());
  } else if (def.t === "select") {
    const input = h("select", { id, onchange: () => set(input.value) },
      def.options().map((o) => h("option", { value: o.value, selected: o.value === (obj[def.k] ?? "") }, o.label)));
    put(wrap, label(), input, hint());
  } else if (def.t === "color") {
    const text = h("input", { id, type: "text", value: obj[def.k] ?? "", oninput: () => { if (/^#[0-9a-f]{6}$/i.test(text.value)) { swatch.value = text.value; set(text.value); } } });
    const swatch = h("input", { type: "color", value: /^#[0-9a-f]{6}$/i.test(obj[def.k]) ? obj[def.k] : "#000000", "aria-label": def.l, oninput: () => { text.value = swatch.value; set(swatch.value); } });
    put(wrap, label(), h("div", { class: "color" }, swatch, text), hint());
  } else if (def.t === "image") {
    const thumb = h("div", { class: "thumb" });
    const paint = () => { thumb.replaceChildren(obj[def.k] ? h("img", { src: src(obj[def.k]), alt: "" }) : ""); };
    paint();
    const replace = h("button", { class: "btn small", type: "button", onclick: async () => {
      const [file] = await pickFiles("image/*");
      if (!file) return;
      await busy(replace, async () => {
        const bmp = await bitmapOf(file);
        set(await uploadFile(await jpeg(scaled(bmp, bmp.width, bmp.height, def.max || 2000), 0.86), (slug(file.name.replace(/\.[^.]+$/, "")) || "image") + ".jpg"));
        paint();
      });
    } }, "Upload a picture");
    const pick = def.library === false ? null : h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: false, done: ([pid]) => { if (pid) { set(photoById(pid).full); paint(); } } }) }, "Choose from Photos");
    put(wrap, h("span", { class: "lbl" }, def.l), h("div", { class: "media" }, thumb, h("div", { class: "row-actions" }, replace, pick)), hint());
  } else if (def.t === "photo") {
    const thumb = h("div", { class: "thumb" });
    const paint = () => { const p = photoById(obj[def.k]); thumb.replaceChildren(p ? h("img", { src: src(p.thumb), alt: "" }) : ""); };
    paint();
    put(wrap, h("span", { class: "lbl" }, def.l), h("div", { class: "media" }, thumb,
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: false, done: ([pid]) => { if (pid) { set(pid); paint(); } } }) }, "Choose a photo")), hint());
    wrap.classList.add("wide");
  } else if (def.t === "photos") {
    const box = h("div", { class: "grid" });
    const paint = () => box.replaceChildren(...(obj[def.k] || []).map((pid, i) => {
      const p = photoById(pid);
      return h("div", { class: "tile" }, p ? h("img", { src: src(p.thumb), alt: "" }) : "", h("div", { class: "cap" }, p ? p.title : "Missing photo"),
        h("button", { class: "icon", type: "button", style: "position:absolute;top:6px;right:6px;background:rgba(9,9,10,.8)", "aria-label": "Remove", onclick: () => { obj[def.k].splice(i, 1); changed(); paint(); } }, "✕"));
    }));
    paint();
    put(wrap, h("span", { class: "lbl" }, def.l), box, h("div", { class: "row-actions" },
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: true, done: (ids) => { obj[def.k] = [...(obj[def.k] || []), ...ids]; changed(); paint(); } }) }, "Add photos")), hint());
  } else if (def.t === "group") {
    obj[def.k] = obj[def.k] || {};
    return h("div", { class: "card", style: "grid-column:1/-1;margin:0" }, h("h2", {}, def.l), def.help ? h("p", { class: "hint" }, def.help) : null, fieldsEl(def.fields, obj[def.k]));
  } else if (def.t === "items") {
    obj[def.k] = obj[def.k] || [];
    const box = h("div", { class: "items" });
    let openIndex = -1;
    const paint = () => box.replaceChildren(...obj[def.k].map((item, i) => {
      const move = (d) => { const a = obj[def.k]; [a[i], a[i + d]] = [a[i + d], a[i]]; openIndex = -1; changed(); paint(); };
      const thumb = def.thumb ? def.thumb(item) : "";
      const title = h("span", { class: "t" }, def.title(item, i) || "Untitled");
      const body = h("div", { class: "body" }, fieldsEl(def.item, item));
      body.addEventListener("input", () => { title.textContent = def.title(item, i) || "Untitled"; });
      return h("details", { class: "item", open: i === openIndex },
        h("summary", {}, thumb ? h("img", { src: src(thumb), alt: "" }) : null, title, h("span", { class: "tools" },
          h("button", { class: "icon", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: (e) => { e.preventDefault(); move(-1); } }, "↑"),
          h("button", { class: "icon", type: "button", "aria-label": "Move down", disabled: i === obj[def.k].length - 1, onclick: (e) => { e.preventDefault(); move(1); } }, "↓"),
          h("button", { class: "icon", type: "button", "aria-label": "Remove", onclick: (e) => { e.preventDefault(); if (confirm("Remove this?")) { obj[def.k].splice(i, 1); openIndex = -1; changed(); paint(); } } }, "✕"))),
        body);
    }));
    paint();
    const add = h("button", { class: "btn small", type: "button", onclick: async () => {
      const item = await busy(add, () => def.make());
      if (item) { obj[def.k].push(item); openIndex = obj[def.k].length - 1; changed(); paint(); }
    } }, def.addLabel || "Add");
    put(wrap, h("span", { class: "lbl" }, def.l), hint(), box, h("div", { class: "row-actions" }, add));
  }
  return wrap;
}
const fieldsEl = (defs, obj) => h("div", { class: "fields" }, defs.map((d) => fieldEl(d, obj)));
const card = (title, hint, ...kids) => h("div", { class: "card" }, title ? h("h2", {}, title) : null, hint ? h("p", { class: "hint" }, hint) : null, ...kids);

async function busy(button, work) {
  const label = button.textContent;
  button.disabled = true; button.textContent = "Working…";
  try { return await work(); }
  catch (err) { toast(err.message || "That did not work", true); return null; }
  finally { button.disabled = false; button.textContent = label; }
}

/* ------------------------------------------------------------------ photo picker */
function photoPicker({ multiple, done }) {
  const modal = $("#modal");
  const chosen = new Set();
  const grid = h("div", { class: "grid" }, state.content.photos.map((p) => {
    const tile = h("button", { class: "tile", type: "button", onclick: () => {
      if (!multiple) { modal.close(); done([p.id]); return; }
      chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id);
      tile.classList.toggle("on", chosen.has(p.id));
    } }, h("img", { src: src(p.thumb), alt: "", loading: "lazy" }), h("div", { class: "cap" }, p.title || "Untitled"));
    return tile;
  }));
  modal.replaceChildren(h("h2", {}, multiple ? "Choose photos" : "Choose a photo"),
    state.content.photos.length ? grid : h("p", { class: "hint" }, "There are no photos yet. Add some under Photos first."),
    h("div", { class: "foot" }, h("button", { class: "btn", type: "button", onclick: () => modal.close() }, "Cancel"),
      multiple ? h("button", { class: "btn solid", type: "button", onclick: () => { modal.close(); done([...chosen]); } }, "Add") : null));
  modal.showModal();
}

/* ------------------------------------------------------------------ custom screens */
const cta = { k: "cta", t: "group", l: "Closing banner", fields: [{ k: "heading", t: "accent", l: "Heading" }, { k: "button", t: "text", l: "Button" }] };
const seo = [
  { k: "seoTitle", t: "text", l: "Browser tab and search title" },
  { k: "seoDescription", t: "area", l: "Search description", help: "One or two plain sentences. Shown under the title in search results and link previews." },
];
const head3 = [{ k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, { k: "lead", t: "area", l: "Intro" }];

function overviewScreen(panel) {
  const s = state.setup;
  const versionText = (id) => { if (!id) return "unknown (could not reach the live site)"; if (id === "seed" || id.startsWith("c-")) return id === state.publishedId ? "what you last published" : "an earlier publish"; const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(id); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])).toLocaleString() : id; };
  const table = h("table", { class: "history" });
  const history = card("Earlier versions", "Every save is kept. Load one to bring its content back into the editor, then publish it if you want it live.", table);
  panel.append(
    h("h1", {}, "Overview"),
    h("p", { class: "intro" }, "Edit anything from the sections on the left. Preview shows your changes as real pages without touching the live site. Publish puts them live, which takes about a minute."),
    card("Status", null, h("div", { class: "fields" },
      h("div", { class: "field" }, h("span", { class: "lbl" }, "Live site is showing"), h("p", {}, versionText(state.liveVersion || state.publishedId))),
      h("div", { class: "field" }, h("span", { class: "lbl" }, "Editor has"), h("p", {}, dirty() ? "unsaved changes" : state.id === state.publishedId ? "the published content" : "a saved draft that is not published")),
      h("div", { class: "field" }, h("span", { class: "lbl" }, "Saving and uploads"), h("p", {}, s.storage === "none" ? "Not set up yet" : "Ready")),
      h("div", { class: "field" }, h("span", { class: "lbl" }, "Publishing to the live site"), h("p", {}, s.publish ? "Ready" : "Not set up yet")))),
    history);
  if (s.storage === "none") { table.append(h("tr", {}, h("td", {}, "Nothing has been saved yet."))); return; }
  api("history").then(({ versions }) => {
    if (!versions.length) table.append(h("tr", {}, h("td", {}, "Nothing has been saved yet.")));
    versions.forEach((v) => table.append(h("tr", {},
      h("td", {}, versionText(v.id)),
      h("td", {}, h("span", { class: "pill" + (v.id === state.liveVersion ? " live" : "") }, v.id === state.liveVersion ? "Live now" : v.published ? "Published" : "Draft")),
      h("td", { style: "text-align:right" }, h("button", { class: "btn small", type: "button", onclick: async (e) => {
        if (dirty() && !confirm("Loading this version replaces the unsaved changes in the editor. Continue?")) return;
        await busy(e.currentTarget, async () => { const found = await api("version", { query: "?id=" + encodeURIComponent(v.id) }); state.content = found.content; changed(); toast("Loaded. Publish to make it live."); });
      } }, "Load")))));
  }).catch((err) => table.append(h("tr", {}, h("td", {}, err.message))));
}

function photosScreen(panel) {
  const c = state.content;
  const grid = h("div", { class: "grid" });
  let dragFrom = -1;
  const paint = () => grid.replaceChildren(...c.photos.map((p, i) => {
    const tile = h("button", { class: "tile" + (p.gallery === false ? " off" : ""), type: "button", draggable: "true", onclick: () => editPhoto(p, paint),
      ondragstart: () => { dragFrom = i; tile.classList.add("dragging"); },
      ondragend: () => tile.classList.remove("dragging"),
      ondragover: (e) => { e.preventDefault(); tile.classList.add("over"); },
      ondragleave: () => tile.classList.remove("over"),
      ondrop: (e) => { e.preventDefault(); if (dragFrom < 0 || dragFrom === i) return; const [moved] = c.photos.splice(dragFrom, 1); c.photos.splice(i, 0, moved); dragFrom = -1; changed(); paint(); },
    }, h("img", { src: src(p.thumb), alt: "", loading: "lazy" }), p.gallery === false ? h("span", { class: "flag" }, "Hidden") : null, h("div", { class: "cap" }, p.title || "Untitled"));
    return tile;
  }));
  paint();

  const drop = h("div", { class: "drop" });
  const addFiles = async (files) => {
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (!images.length) return;
    let n = 0;
    for (const file of images) {
      setStatus(`Uploading photo ${++n} of ${images.length}…`, "busy");
      try { c.photos.unshift(await addPhoto(file)); paint(); } catch (err) { toast(`${file.name}: ${err.message}`, true); }
    }
    changed();
    toast(`${n} photo${n === 1 ? "" : "s"} added. Open each one to give it a title and categories.`);
  };
  drop.append("Drop photos here, or ", h("button", { class: "btn small", type: "button", onclick: async () => addFiles(await pickFiles("image/*", true)) }, "choose files"),
    h("p", { class: "hint", style: "margin-top:8px" }, "Straight off the camera is fine. They are resized in your browser before they upload."));
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("over"));
  drop.addEventListener("drop", (e) => { e.preventDefault(); drop.classList.remove("over"); addFiles([...e.dataTransfer.files]); });

  panel.append(h("h1", {}, "Photos"),
    h("p", { class: "intro" }, "Every photo on the site lives here. The order here is the order on the Photos page: drag a photo to move it. Click one to edit its title, categories and phone crop."),
    card("Add photos", null, drop),
    card("All photos", null, grid),
    card("Categories", "The filter buttons on the Photos page. Tick a photo's categories when you edit it.", fieldsEl([{
      k: "categories", t: "items", l: "Categories", title: (it) => it.label, addLabel: "Add a category",
      make: () => { const label = prompt("Name of the new category"); return label ? { key: slug(label) || uid("c"), label } : null; },
      item: [{ k: "label", t: "text", l: "Name" }],
    }], c)));
}

function editPhoto(p, repaint) {
  const c = state.content;
  const modal = $("#modal");
  const land = Number(p.w) > Number(p.h);
  const cats = h("div", { class: "chips" }, c.categories.map((cat) => {
    const box = h("input", { type: "checkbox", onchange: () => { p.cats = box.checked ? [...new Set([...(p.cats || []), cat.key])] : (p.cats || []).filter((k) => k !== cat.key); changed(); } });
    box.checked = (p.cats || []).includes(cat.key);
    return h("label", {}, box, cat.label);
  }));
  let crop = null;
  if (land) {
    const preview = h("img", { src: src(p.tall || p.full), alt: "" });
    const range = h("input", { type: "range", min: "0", max: "100", value: String(Math.round((p.focus ?? 0.5) * 100)), "aria-label": "Where the phone crop is centred" });
    const apply = h("button", { class: "btn small", type: "button", onclick: () => busy(apply, async () => {
      const img = await loadImage(src(p.full));
      const focus = Number(range.value) / 100;
      p.tall = await uploadFile(await jpeg(tallCut(img, img.naturalWidth, img.naturalHeight, focus), 0.84), (slug(p.title) || p.id) + "-tall.jpg");
      p.focus = focus; preview.src = src(p.tall); changed(); toast("Phone crop updated");
    }) }, "Re-cut for phones");
    crop = h("div", { class: "field wide" }, h("span", { class: "lbl" }, "Phone crop"),
      h("div", { class: "crop" }, h("div", { class: "phone" }, preview), h("div", {}, h("p", { class: "hint" }, "On phones the hero shows a tall slice of a wide photo. Slide to choose which part, then re-cut."), range, h("div", { class: "row-actions" }, apply))));
  }
  const remove = h("button", { class: "btn danger", type: "button", onclick: () => {
    if (!confirm("Remove this photo from the site? It will also leave the hero and any sections that use it.")) return;
    c.photos.splice(c.photos.indexOf(p), 1);
    c.hero.slides = c.hero.slides.filter((s) => s !== p.id);
    c.home.work.features = c.home.work.features.filter((f) => f.photo !== p.id);
    c.aboutPage.trio = (c.aboutPage.trio || []).filter((id) => id !== p.id);
    changed(); modal.close(); repaint();
  } }, "Remove photo");
  modal.replaceChildren(h("h2", {}, "Edit photo"),
    h("div", { class: "media", style: "margin-bottom:16px" }, h("div", { class: "thumb", style: "width:220px;height:150px" }, h("img", { src: src(p.thumb), alt: "" }))),
    fieldsEl([
      { k: "title", t: "text", l: "Title", help: "Shown under the photo and in the viewer." },
      { k: "tag", t: "text", l: "Small label", help: "The short word beside the title, such as Lowriders." },
      { k: "alt", t: "area", l: "Description", help: "Say what is in the photo, for people using screen readers and for search engines." },
      { k: "gallery", t: "toggle", l: "Show on the Photos page" },
      { k: "shadeCorner", t: "toggle", l: "Darken the bottom left in the hero", help: "Tick this when the photo's own watermark sits bottom left, so it does not clash with the headline." },
    ], p),
    h("div", { class: "fields", style: "margin-top:16px" }, h("div", { class: "field wide" }, h("span", { class: "lbl" }, "Categories"), cats), crop),
    h("div", { class: "foot" }, remove, h("button", { class: "btn solid", type: "button", onclick: () => { modal.close(); repaint(); } }, "Done")));
  if (p.gallery === undefined) p.gallery = true;
  modal.showModal();
}

function heroScreen(panel) {
  const c = state.content;
  const hero = c.hero;
  hero.clip = hero.clip || { src: "", poster: "" };
  const list = h("div", { class: "slides" });
  const paint = () => {
    list.replaceChildren(...hero.slides.map((entry, i) => {
      const isClip = entry === "clip";
      const p = isClip ? null : photoById(entry);
      const move = (d) => { [hero.slides[i], hero.slides[i + d]] = [hero.slides[i + d], hero.slides[i]]; changed(); paint(); };
      return h("div", { class: "slide" }, h("span", { class: "n" }, String(i + 1)),
        h("img", { src: src(isClip ? hero.clip.poster : p ? p.thumb : ""), alt: "" }),
        h("span", { class: "t" }, isClip ? "The video clip" : p ? p.title || "Untitled" : "Missing photo"),
        i === 0 ? h("span", { class: "first" }, "Opens the show") : null,
        h("button", { class: "icon", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: () => move(-1) }, "↑"),
        h("button", { class: "icon", type: "button", "aria-label": "Move down", disabled: i === hero.slides.length - 1, onclick: () => move(1) }, "↓"),
        h("button", { class: "icon", type: "button", "aria-label": "Remove from the hero", onclick: () => { hero.slides.splice(i, 1); changed(); paint(); } }, "✕"));
    }));
  };
  paint();
  const clipThumb = h("div", { class: "thumb tall" });
  const paintClip = () => clipThumb.replaceChildren(hero.clip.poster ? h("img", { src: src(hero.clip.poster), alt: "" }) : "");
  paintClip();
  const clipBtn = h("button", { class: "btn small", type: "button", onclick: async () => {
    const [file] = await pickFiles("video/mp4,video/webm,video/quicktime");
    if (!file) return;
    await busy(clipBtn, async () => { const v = await addVideo(file); hero.clip = { src: v.url, poster: v.poster }; if (!hero.slides.includes("clip")) hero.slides.splice(1, 0, "clip"); changed(); paintClip(); paint(); });
  } }, "Upload a new clip");

  panel.append(h("h1", {}, "Hero"),
    h("p", { class: "intro" }, "The big opening screen of the home page: the headline, the buttons, and the show of photos and video behind them."),
    card("Words", null, fieldsEl([
      { k: "plate", t: "text", l: "Small tag above the headline", help: "Leave empty to hide it." },
      { k: "line1", t: "accent", l: "Headline, first line" },
      { k: "line2", t: "accent", l: "Headline, second line" },
      { k: "buttons", t: "items", l: "Buttons", title: (b) => b.label, addLabel: "Add a button", make: () => ({ label: "New button", href: "contact.html", solid: false }), item: [
        { k: "label", t: "text", l: "Label" },
        { k: "href", t: "select", l: "Goes to", options: () => [["index.html", "Home"], ["photos.html", "Photos"], ["videos.html", "Videos"], ["packages.html", "Services"], ["about.html", "About"], ["contact.html", "Contact"]].map(([value, label]) => ({ value, label })) },
        { k: "solid", t: "toggle", l: "Filled red button" },
      ] },
    ], hero)),
    card("Video clip", "A short silent clip that plays as one of the slides. Keep it under about ten seconds and steady: shaky footage looks bad at this size.", h("div", { class: "media" }, clipThumb, h("div", { class: "row-actions" }, clipBtn))),
    card("Slides", "They play top to bottom, then start again. The first one is what visitors see when the page opens.", list, h("div", { class: "row-actions" },
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: true, done: (ids) => { hero.slides.push(...ids.filter((id) => !hero.slides.includes(id))); changed(); paint(); } }) }, "Add photos"),
      h("button", { class: "btn small", type: "button", onclick: () => { hero.slides.push(...c.photos.map((p) => p.id).filter((id) => !hero.slides.includes(id))); changed(); paint(); } }, "Add every photo not in the show"),
      h("button", { class: "btn small", type: "button", onclick: () => { if (!hero.clip.src) return toast("Upload a clip first", true); if (!hero.slides.includes("clip")) { hero.slides.splice(Math.min(1, hero.slides.length), 0, "clip"); changed(); paint(); } } }, "Add the clip"))));
}

/* ------------------------------------------------------------------ sections drawn from field lists */
const SECTIONS = [
  { id: "overview", label: "Overview", draw: overviewScreen },
  { id: "site", label: "Site details", intro: "The name, contact details and the bits that appear on every page.", cards: [
    { title: "Name and logo", at: (c) => c.site, fields: [
      { k: "name", t: "text", l: "Business name", help: "Used in the footer and in search results." },
      { k: "logoMain", t: "text", l: "Logo word", help: "The Old English word at the top left." },
      { k: "logoTag", t: "text", l: "Logo small tag" },
      { k: "navCta", t: "text", l: "Menu button", help: "The boxed link at the end of the menu. It goes to the contact page." },
      { k: "footerText", t: "area", l: "Line under the logo in the footer" },
    ] },
    { title: "Contact details", hint: "Leave email or phone empty and it simply is not shown.", at: (c) => c.site, fields: [
      { k: "instagram", t: "text", l: "Instagram handle", help: "Without the @." },
      { k: "location", t: "text", l: "Short location", help: "Shown in the phone menu." },
      { k: "email", t: "text", l: "Email address" },
      { k: "phone", t: "text", l: "Phone number" },
      { k: "formspreeId", t: "text", l: "Formspree form id", help: "Optional. With an id from formspree.io the enquiry form emails you. Without one it opens the visitor's email app if an email is set above, or else copies the message for Instagram." },
    ] },
    { title: "Sharing", at: (c) => c.site, fields: [
      { k: "url", t: "text", l: "Site address", help: "The full address, such as https://www.example.com.au" },
      { k: "shareImage", t: "image", l: "Picture shown when a link is shared" },
    ] },
  ] },
  { id: "look", label: "Colours", intro: "The site's colours. Change these with care: the red is used for buttons and accents, and text must stay readable on the background.", cards: [
    { title: "Colours", at: (c) => c.look, fields: [
      { k: "accent", t: "color", l: "Accent (buttons, rules)" },
      { k: "accentHover", t: "color", l: "Accent when hovered" },
      { k: "accentBright", t: "color", l: "Accent for small text", help: "A lighter version of the accent, so small words read on black." },
      { k: "background", t: "color", l: "Background" },
      { k: "text", t: "color", l: "Text" },
    ] },
  ] },
  { id: "photos", label: "Photos", draw: photosScreen },
  { id: "hero", label: "Hero", draw: heroScreen },
  { id: "videos", label: "Videos", intro: "The vertical videos on the home page and the Videos page. The first frame-grab becomes the still; replace it if it is a poor frame.", cards: [
    { title: "Videos", at: (c) => c, fields: [
      { k: "videos", t: "items", l: "Videos", title: (v) => v.title, thumb: (v) => v.poster, addLabel: "Upload a video",
        make: async () => { const [file] = await pickFiles("video/mp4,video/webm,video/quicktime"); if (!file) return null; const v = await addVideo(file); return { id: uid("v"), src: v.url, preview: v.url, poster: v.poster, title: file.name.replace(/\.[^.]+$/, "").slice(0, 60), tag: "", tags: [], alt: "" }; },
        item: [
          { k: "title", t: "text", l: "Title" },
          { k: "tag", t: "text", l: "Small label on the home page tile" },
          { k: "tags", t: "lines", l: "Labels on the Videos page" },
          { k: "alt", t: "area", l: "Description", help: "Say what happens in the video." },
          { k: "poster", t: "image", l: "Still shown before it plays", library: false, max: 1280 },
        ] },
    ] },
    { title: "Videos page wording", at: (c) => c.videosPage, fields: [...head3, ...seo, cta] },
  ] },
  { id: "home", label: "Home page", intro: "Everything on the home page below the hero.", cards: [
    { title: "Search and sharing", at: (c) => c.home, fields: seo },
    { title: "Introduction", at: (c) => c.home.statement, fields: [
      { k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading", wide: true }, { k: "lead", t: "area", l: "Paragraph" }, { k: "linkLabel", t: "text", l: "Link to the About page" },
    ] },
    { title: "Recent shoots", at: (c) => c.home.work, fields: [
      { k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, { k: "linkLabel", t: "text", l: "Link to the Photos page" },
      { k: "features", t: "items", l: "Featured photos", title: (f) => f.title, thumb: (f) => (photoById(f.photo) || {}).thumb, addLabel: "Add a featured photo",
        make: () => ({ photo: (state.content.photos[0] || {}).id || "", tag: "", title: "New feature", text: "", linkLabel: "See more", category: "" }),
        item: [
          { k: "photo", t: "photo", l: "Photo" }, { k: "title", t: "text", l: "Title" }, { k: "tag", t: "text", l: "Tag on the photo" },
          { k: "text", t: "area", l: "One line about it" }, { k: "linkLabel", t: "text", l: "Link wording" },
          { k: "category", t: "select", l: "Link opens Photos filtered to", options: categoryOptions },
        ] },
    ] },
    { title: "Moving banner", at: (c) => c.home, fields: [{ k: "marquee", t: "lines", l: "Words" }] },
    { title: "Videos strip", at: (c) => c.home.videos, fields: [{ k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, { k: "linkLabel", t: "text", l: "Link to the Videos page" }] },
    { title: "What I shoot", hint: "Five cards fill the grid neatly: three tall on top, two wide below.", at: (c) => c.home.services, fields: [
      { k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" },
      { k: "cards", t: "items", l: "Cards", title: (it) => it.title, thumb: (it) => it.image, addLabel: "Add a card",
        make: () => ({ image: "", alt: "", title: "New card", text: "", service: "", category: "" }),
        item: [
          { k: "image", t: "image", l: "Picture" }, { k: "title", t: "text", l: "Title" }, { k: "text", t: "area", l: "One line about it" },
          { k: "alt", t: "text", l: "Picture description", wide: true },
          { k: "service", t: "select", l: "Services link goes to", options: serviceOptions }, { k: "category", t: "select", l: "Photos link filtered to", options: categoryOptions },
        ] },
    ] },
    { title: "Reviews", hint: "Only add real ones, in the client's own words. The section stays hidden while this list is empty.", at: (c) => c.home.reviews, fields: [
      { k: "label", t: "text", l: "Small label" },
      { k: "items", t: "items", l: "Reviews", title: (r) => r.name || r.quote, addLabel: "Add a review", make: () => ({ quote: "", name: "", detail: "" }),
        item: [{ k: "quote", t: "area", l: "What they said" }, { k: "name", t: "text", l: "Who" }, { k: "detail", t: "text", l: "What the job was", help: "For example: Bike shoot." }] },
    ] },
    { title: "Closing banner", at: (c) => c.home.cta, fields: cta.fields },
  ] },
  { id: "photosPage", label: "Photos page", intro: "The wording on the Photos page. The photos themselves are under Photos.", cards: [
    { title: "Wording", at: (c) => c.photosPage, fields: [...head3, ...seo, cta] },
  ] },
  { id: "services", label: "Services page", intro: "What is offered, how it works and common questions. No prices: every block ends in a quote button.", cards: [
    { title: "Top of the page", at: (c) => c.servicesPage, fields: [...head3, { k: "quoteButton", t: "text", l: "Button under each service" }, ...seo] },
    { title: "Services", at: (c) => c.servicesPage, fields: [
      { k: "blocks", t: "items", l: "Services", title: (b) => b.title, addLabel: "Add a service", make: () => ({ id: uid("s"), title: "New service", text: "", items: [] }),
        item: [{ k: "title", t: "text", l: "Name" }, { k: "text", t: "text", l: "One line about it" }, { k: "items", t: "lines", l: "What is included" }] },
    ] },
    { title: "How it works", at: (c) => c.servicesPage, fields: [
      { k: "stepsLabel", t: "text", l: "Small label" }, { k: "stepsHeading", t: "text", l: "Heading" },
      { k: "steps", t: "items", l: "Steps", title: (s) => s.title, addLabel: "Add a step", make: () => ({ title: "New step", text: "" }), item: [{ k: "title", t: "text", l: "Step" }, { k: "text", t: "area", l: "What happens" }] },
    ] },
    { title: "Questions", at: (c) => c.servicesPage, fields: [
      { k: "faqLabel", t: "text", l: "Small label" }, { k: "faqHeading", t: "text", l: "Heading" },
      { k: "faq", t: "items", l: "Questions", title: (f) => f.q, addLabel: "Add a question", make: () => ({ q: "New question", a: "" }), item: [{ k: "q", t: "text", l: "Question", wide: true }, { k: "a", t: "area", l: "Answer" }] },
    ] },
    { title: "Closing banner", at: (c) => c.servicesPage.cta, fields: cta.fields },
  ] },
  { id: "about", label: "About page", intro: "Who is behind the camera.", cards: [
    { title: "Top of the page", at: (c) => c.aboutPage, fields: [{ k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, ...seo] },
    { title: "Picture", at: (c) => c.aboutPage.portrait, fields: [
      { k: "image", t: "image", l: "Picture" }, { k: "alt", t: "text", l: "Picture description", wide: true },
      { k: "credit", t: "text", l: "Credit line", help: "If someone else took it, credit them here. Leave empty to hide." },
      { k: "shape", t: "select", l: "Frame shape", options: () => [{ value: "", label: "Square" }, { value: "tall", label: "Tall" }] },
    ] },
    { title: "Story", at: (c) => c.aboutPage, fields: [
      { k: "storyHeading", t: "text", l: "Heading", wide: true }, { k: "lead", t: "area", l: "First paragraph" }, { k: "body", t: "area", l: "Second paragraph" }, { k: "linkLabel", t: "text", l: "Link to the contact page" },
    ] },
    { title: "Photos and tags", at: (c) => c.aboutPage, fields: [
      { k: "trio", t: "photos", l: "Row of photos", help: "Three works best." },
      { k: "chipsLabel", t: "text", l: "Small label above the tags" }, { k: "chips", t: "lines", l: "Tags" }, cta,
    ] },
  ] },
  { id: "contact", label: "Contact page", intro: "The wording on the contact page. The Instagram handle, email and phone are under Site details.", cards: [
    { title: "Wording", at: (c) => c.contactPage, fields: [
      ...head3, { k: "options", t: "lines", l: "Choices in the “What is it?” menu" }, { k: "messagePlaceholder", t: "text", l: "Hint inside the message box", wide: true },
      { k: "submitLabel", t: "text", l: "Send button" }, { k: "note", t: "text", l: "Line under the form", help: "The word Instagram becomes a link." },
      { k: "basedLabel", t: "text", l: "Label: where you are based" }, { k: "based", t: "text", l: "Where you are based" },
      { k: "shootLabel", t: "text", l: "Label: what you shoot" }, { k: "shoot", t: "text", l: "What you shoot" }, ...seo,
    ] },
  ] },
];

function draw() {
  const section = SECTIONS.find((s) => s.id === state.section) || SECTIONS[0];
  $("#nav").replaceChildren(...SECTIONS.map((s) => h("button", { type: "button", class: s.id === section.id ? "on" : "", onclick: () => { state.section = s.id; $("#app").classList.remove("menu"); draw(); window.scrollTo(0, 0); } }, s.label)));
  const panel = $("#panel");
  panel.replaceChildren();
  if (section.draw) return section.draw(panel);
  panel.append(h("h1", {}, section.label), h("p", { class: "intro" }, section.intro));
  for (const c of section.cards) panel.append(card(c.title, c.hint, fieldsEl(c.fields, c.at(state.content))));
}

/* ------------------------------------------------------------------ save, preview, publish */
async function save(publish) {
  const saved = await api("save", { method: "POST", body: { content: state.content, publish } });
  if (saved.content) { state.content = saved.content; draw(); } // publishing can move uploads to their permanent place
  state.id = saved.id;
  state.baseline = JSON.stringify(state.content);
  if (publish) state.publishedId = saved.id;
  return saved;
}

$("#preview").addEventListener("click", (e) => busy(e.currentTarget, async () => {
  if (!canSave()) return toast("Saving is not set up yet, so there is nothing to preview", true);
  const tab = window.open("about:blank", "_blank"); // opened now, while the click still counts, so it is not blocked as a pop-up
  try {
    const id = dirty() || state.id === "seed" ? (await save(false)).id : state.id;
    changed();
    if (tab) tab.location = `/api/preview?p=index&v=${encodeURIComponent(id)}`;
  } catch (err) { if (tab) tab.close(); throw err; }
}));

let pollTimer;
$("#publish").addEventListener("click", (e) => busy(e.currentTarget, async () => {
  if (!canSave()) return toast("Saving is not set up yet", true);
  if (!confirm("Publish these changes to the live site?")) return;
  const { id, rebuild, message } = await save(true);
  if (rebuild === "not-pushed") { setStatus("Saved on this computer, not live yet", "dirty"); return toast(message, true); }
  if (rebuild === "not-configured") { setStatus("Saved, but the live site cannot rebuild itself yet", "dirty"); return toast("Saved. The site will show it at its next rebuild: publishing is not fully set up.", true); }
  if (rebuild === "failed") { setStatus("Saved, but the rebuild did not start", "dirty"); return toast("Saved, but the rebuild did not start. Try Publish again.", true); }
  setStatus("Publishing… the live site updates in about a minute", "busy");
  clearInterval(pollTimer);
  const started = Date.now();
  pollTimer = setInterval(async () => {
    try {
      const { version } = await (await fetch("/version.json?t=" + Date.now(), { cache: "no-store" })).json();
      if (version === id) { clearInterval(pollTimer); state.liveVersion = id; setStatus("Live", "live"); toast("Your changes are live"); if (state.section === "overview") draw(); }
      else if (Date.now() - started > 6 * 60 * 1000) { clearInterval(pollTimer); setStatus("Still publishing. Check the site in a few minutes.", "busy"); }
    } catch { /* try again on the next tick */ }
  }, 5000);
}));

/* ------------------------------------------------------------------ start */
const SETUP_STEPS = ` This admin is normally used on your own computer: open the project folder and double-click <code>open-admin.bat</code>. Switching it on online needs storage and a password on the host (see the README).`;

async function start() {
  const session = await api("session");
  state.setup = session.setup;
  if (!session.signedIn) {
    $("#app").hidden = true; $("#login").hidden = false;
    const note = $("#login-setup");
    note.hidden = session.setup.password;
    if (!session.setup.password) note.innerHTML = "The online admin is not switched on." + SETUP_STEPS;
    $("#password").focus();
    return;
  }
  const data = await api("content");
  state.content = data.content; state.id = data.id; state.publishedId = data.publishedId;
  state.baseline = JSON.stringify(state.content);
  try { state.liveVersion = (await (await fetch("/version.json?t=" + Date.now(), { cache: "no-store" })).json()).version; } catch { state.liveVersion = null; }
  $("#login").hidden = true; $("#app").hidden = false;
  $("#side-brand").textContent = state.content.site.logoMain || "Admin";
  const banner = $("#banner");
  if (session.setup.storage === "none") { banner.hidden = false; banner.innerHTML = "<b>Look, but nothing can be saved here.</b>" + SETUP_STEPS; }
  else if (session.setup.storage === "local") { banner.hidden = false; banner.innerHTML = "<b>You are editing on this computer.</b> Preview shows your changes here. Publish saves them into the project and pushes it to GitHub, and the live site updates about a minute later."; }
  else if (!session.setup.publish) { banner.hidden = false; banner.innerHTML = "<b>Saving and preview work, but publishing is not set up.</b> Add a deploy hook on the host (see the README)."; }
  $("#preview").disabled = $("#publish").disabled = !canSave();
  changed();
  draw();
}

$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#login-error").textContent = "";
  try { await api("login", { method: "POST", body: { password: $("#password").value } }); $("#password").value = ""; await start(); }
  catch (err) { $("#login-error").textContent = err.message; }
});
$("#logout").addEventListener("click", async () => {
  if (state.content && dirty() && !confirm("You have unsaved changes. Sign out anyway?")) return;
  await api("logout", { method: "POST" });
  state.content = null;
  location.reload();
});
$("#menu-btn").addEventListener("click", () => $("#app").classList.toggle("menu"));
$("#panel").addEventListener("click", () => $("#app").classList.remove("menu"));

start().catch((err) => { document.body.prepend(h("p", { class: "banner" }, "The admin could not start: " + err.message)); });
