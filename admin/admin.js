// Site admin. Plain JavaScript, no framework.
//
// The whole site is one content object (the same shape as content/site.json). This page edits that object in
// memory. Preview saves a draft and opens it as real pages; Publish saves it and rebuilds the live site.
//
// Layout follows the device: on a phone, a tab bar along the bottom (Home, Photos, Add, Messages, More) and one
// screen at a time; on a computer, a sidebar with every section. The same screens serve both.
// Text-only screens are drawn from the short field lists in SECTIONS, so a new editable field is one line there.

/* ================================================================== helpers */
const $ = (sel, root = document) => root.querySelector(sel);
function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else el.setAttribute(k, v);
  }
  return put(el, ...kids);
}
/** Like el.append, but skips empty values (append would print the word "null"). */
function put(el, ...kids) { el.append(...kids.flat(3).filter((k) => k !== null && k !== undefined && k !== false)); return el; }
const slug = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
const uid = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** Where the admin can load a picture or video from, whatever kind of address the content holds. */
const src = (ref) => (!ref ? "" : ref.startsWith("blob:") ? "/api/admin/media?p=" + encodeURIComponent(ref.slice(5)) : /^https?:|^\//.test(ref) ? ref : "/" + ref);

const ICONS = {
  home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  photos: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  messages: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  videos: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M10 9l5 3-5 3z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  hidden: '<path d="M3 3l18 18M10.6 5.2A9.8 9.8 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.2 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4-.9"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  go: '<path d="M9 6l6 6-6 6"/>',
  back: '<path d="M15 6l-6 6 6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  out: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  history: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  page: '<path d="M5 4h14v16H5zM8 8h8M8 12h8M8 16h5"/>',
  look: '<circle cx="12" cy="12" r="9"/><circle cx="8.5" cy="10" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="15.5" cy="10" r="1"/>',
  notice: '<path d="M4 10v4h3l7 4V6l-7 4zM18 9a4 4 0 0 1 0 6"/>',
  upcoming: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  reviews: '<path d="M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6"/>',
  weddings: '<circle cx="9" cy="14" r="5"/><circle cx="15" cy="14" r="5"/><path d="M9 5l1.5-2h3L15 5"/>',
  site: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  hero: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M7 20h10"/>',
  signout: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
};
function icon(name, cls) {
  const el = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  el.setAttribute("viewBox", "0 0 24 24");
  el.setAttribute("aria-hidden", "true");
  if (cls) el.setAttribute("class", cls);
  el.innerHTML = ICONS[name] || ""; // fixed strings from the table above
  return el;
}

async function api(action, { method = "GET", body, query = "", raw } = {}) {
  const headers = { "X-Admin": "1" };
  if (raw) headers["Content-Type"] = "application/octet-stream";
  else if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(`/api/admin/${action}${query}`, { method, headers, body: raw || (body ? JSON.stringify(body) : undefined) });
  let data = {};
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const err = new Error(data.error || "That did not work. Try again."); err.status = res.status; throw err; }
  return data;
}

let toastTimer;
function toast(message, bad = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = "toast show" + (bad ? " bad" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, bad ? 6000 : 3000);
}
async function busy(button, work) {
  const kids = [...button.childNodes];
  button.disabled = true; button.textContent = "Working…";
  try { return await work(); }
  catch (err) { toast(err.message || "That did not work", true); return null; }
  finally { button.disabled = false; button.replaceChildren(...kids); }
}

/* ================================================================== state */
const state = { setup: null, content: null, baseline: "", id: "", publishedId: "", liveVersion: null, phase: "idle", messages: [], select: null, filter: "all" };
const DRAFT_KEY = "lp-admin-unsaved";
const SEEN_KEY = "lp-admin-seen-message";
const dirty = () => JSON.stringify(state.content) !== state.baseline;
const canSave = () => state.setup && state.setup.storage !== "none";
const isLive = () => !dirty() && state.id === state.publishedId;
const unread = () => { const seen = localStorage.getItem(SEEN_KEY) || ""; return state.messages.filter((m) => m.id > seen).length; };

function setStatus(text, kind = "") { const el = $("#status"); el.textContent = text; el.className = "status" + (kind ? " " + kind : ""); }
let keepTimer;
function changed() {
  if (state.phase === "publishing") setStatus("Publishing…", "busy");
  else if (dirty()) setStatus("Changes not saved yet", "dirty");
  else if (state.id !== state.publishedId) setStatus("Draft saved, not live yet", "dirty");
  else setStatus("Live and up to date", "live");
  $("#publish").disabled = !canSave() || isLive() || state.phase === "publishing";
  // keep unsaved work on this device, so a closed tab or a dropped connection does not lose it
  clearTimeout(keepTimer);
  keepTimer = setTimeout(() => {
    try { dirty() ? localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: state.id, content: state.content })) : localStorage.removeItem(DRAFT_KEY); } catch { /* storage full or blocked */ }
  }, 500);
}
window.addEventListener("beforeunload", (e) => { if (state.content && dirty() && !localStorage.getItem(DRAFT_KEY)) { e.preventDefault(); e.returnValue = ""; } });

/* ================================================================== uploads */
function pickFiles(accept, multiple = false) {
  return new Promise((resolve) => {
    const input = h("input", { type: "file", accept, multiple });
    input.addEventListener("change", () => resolve([...input.files]));
    input.addEventListener("cancel", () => resolve([]));
    input.click();
  });
}
/** Store a file and get back the reference to keep in the content. */
async function uploadFile(blob, name, onProgress) {
  if (!canSave()) throw new Error("Storage is not set up, so files cannot be uploaded");
  const type = blob.type || "video/mp4";
  const small = blob.size <= 4 * 1024 * 1024;
  if (small || state.setup.storage === "local") {
    return (await api("put", { method: "POST", raw: blob, query: `?name=${encodeURIComponent(name)}&type=${encodeURIComponent(type)}` })).ref;
  }
  // larger files go straight from this browser to storage, to a one-time address the server hands out
  const ticket = await api("upload", { method: "POST", body: { name, type, size: blob.size } });
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", ticket.url);
    for (const [k, v] of Object.entries(ticket.headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("The upload was refused. Try again.")));
    xhr.onerror = () => reject(new Error("The upload did not go through. Check your connection and try again."));
    xhr.send(blob);
  });
  return ticket.ref;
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
async function bitmapOf(file) { try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { return createImageBitmap(file); } }
const loadImage = (url) => new Promise((resolve, reject) => { const img = new Image(); img.crossOrigin = "anonymous"; img.onload = () => resolve(img); img.onerror = () => reject(new Error("Could not load the photo")); img.src = url; });

/** Resize one photo in the browser (originals straight off a camera or phone are fine) and store its versions. */
async function addPhoto(file) {
  const bmp = await bitmapOf(file);
  const base = slug(file.name.replace(/\.[^.]+$/, "")) || "photo";
  const thumb = scaled(bmp, bmp.width, bmp.height, 1100);
  const photo = {
    id: uid("p"),
    full: await uploadFile(await jpeg(scaled(bmp, bmp.width, bmp.height, 2560), 0.86), base + "-full.jpg"),
    thumb: await uploadFile(await jpeg(thumb, 0.8), base + "-thumb.jpg"),
    w: thumb.width, h: thumb.height, title: "", alt: "", tag: "", cats: [], gallery: true,
  };
  if (bmp.width > bmp.height) { photo.focus = 0.5; photo.tall = await uploadFile(await jpeg(tallCut(bmp, bmp.width, bmp.height, 0.5), 0.84), base + "-tall.jpg"); }
  if (bmp.close) bmp.close();
  return photo;
}
/** Store a video as it is, and grab a still from it. */
async function addVideo(file, onProgress) {
  const base = slug(file.name.replace(/\.[^.]+$/, "")) || "video";
  const ext = (file.name.match(/\.(mp4|webm|mov)$/i) || [".mp4"])[0].toLowerCase();
  const still = await videoStill(file);
  const ref = await uploadFile(file, base + ext, onProgress);
  return { ref, poster: still ? await uploadFile(still, base + "-still.jpg") : "" };
}
function videoStill(file) {
  return new Promise((resolve) => {
    const video = h("video", { muted: true, playsinline: true, preload: "auto" });
    const url = URL.createObjectURL(file);
    const done = (blob) => { URL.revokeObjectURL(url); resolve(blob); };
    video.addEventListener("loadedmetadata", () => { video.currentTime = Math.min(1, (video.duration || 2) / 2); });
    video.addEventListener("seeked", async () => { try { done(await jpeg(scaled(video, video.videoWidth, video.videoHeight, 1280), 0.82)); } catch { done(null); } });
    video.addEventListener("error", () => done(null));
    setTimeout(() => done(null), 15000);
    video.src = url;
  });
}

/* ================================================================== sheets */
function openSheet(title, ...body) {
  const sheet = $("#sheet");
  sheet.replaceChildren(h("div", { class: "bar" }, h("h2", {}, title), h("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: () => sheet.close() }, icon("x"))), ...body.flat().filter(Boolean));
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  sheet.focus(); // not the first button, which would pop the keyboard or a focus ring on a phone
  return sheet;
}
const closeSheet = () => { const s = $("#sheet"); if (s.open) s.close(); };

/** A picture of the part of the site a screen or card edits, so it is clear what is being changed. Tap it to see it larger. */
let keepScreen = false; // closing a sheet normally redraws the screen behind it; looking at a picture changes nothing, so it does not
function where(name) {
  if (!name) return null;
  const address = `/admin/shots/${name}.jpg`;
  const picture = h("img", { src: address, alt: "", loading: "lazy" });
  const button = h("button", { class: "where", type: "button", "aria-label": "Where this is on your site. Open the picture larger.", onclick: () => {
    keepScreen = true;
    openSheet("On your site", h("img", { class: "where-big", src: address, alt: "" }), h("p", { class: "hint" }, "This picture was taken when the site was set up, so it may not show your latest changes. Press Preview to see those."));
  } }, picture, h("span", {}, icon("eye"), "Where this is on your site"));
  picture.addEventListener("error", () => button.remove());
  return button;
}
$("#sheet").addEventListener("click", (e) => { if (e.target === e.currentTarget) closeSheet(); }); // tap outside
$("#sheet").addEventListener("close", () => { if (keepScreen) { keepScreen = false; return; } draw(); });

function confirmSheet(question, yesLabel, danger) {
  return new Promise((resolve) => {
    let answered = false;
    const answer = (v) => { answered = true; closeSheet(); resolve(v); };
    openSheet(question, h("div", { class: "foot" },
      h("button", { class: "btn", type: "button", onclick: () => answer(false) }, "Cancel"),
      h("button", { class: "btn solid" + (danger ? " danger-solid" : ""), type: "button", onclick: () => answer(true) }, yesLabel)));
    $("#sheet").addEventListener("close", () => { if (!answered) resolve(false); }, { once: true });
  });
}

/* ================================================================== fields */
const photoById = (id) => state.content.photos.find((p) => p.id === id);
const categoryOptions = () => [{ value: "", label: "None" }, ...state.content.categories.map((c) => ({ value: c.key, label: c.label }))];
const serviceOptions = () => [{ value: "", label: "None" }, ...state.content.servicesPage.blocks.map((b) => ({ value: b.id, label: b.title }))];
const pageOptions = () => [["index.html", "Home"], ["photos.html", "Photos"], ["videos.html", "Videos"], ["packages.html", "Services"], ["about.html", "About"], ["contact.html", "Contact"]].map(([value, label]) => ({ value, label }));
const ACCENT_HELP = "Put *stars* around a word to show it in the Old English style.";
const WIDE = ["area", "lines", "items", "group", "photos", "image", "photo", "toggle"];

function switchEl(label, help, value, onChange) {
  const input = h("input", { type: "checkbox", role: "switch", "aria-label": label, onchange: () => onChange(input.checked) });
  input.checked = Boolean(value);
  return h("label", { class: "switch" }, h("span", { class: "t" }, h("b", {}, label), help ? h("small", {}, help) : null), input);
}

function fieldEl(def, obj) {
  const id = uid("f");
  const wrap = h("div", { class: "field" + (def.wide || WIDE.includes(def.t) ? " wide" : "") });
  const label = () => h("label", { for: id }, def.l);
  const hint = (text = def.help) => (text ? h("p", { class: "hint" }, text) : null);
  const set = (v) => { obj[def.k] = v; changed(); };

  if (def.t === "text" || def.t === "accent") {
    const input = h("input", { id, type: "text", value: obj[def.k] ?? "", placeholder: def.ph, oninput: () => set(input.value) });
    put(wrap, label(), input, def.t === "accent" ? hint(ACCENT_HELP) : hint());
  } else if (def.t === "area") {
    const input = h("textarea", { id, placeholder: def.ph, oninput: () => set(input.value) });
    input.value = obj[def.k] ?? "";
    put(wrap, label(), input, hint());
  } else if (def.t === "lines") {
    const input = h("textarea", { id, oninput: () => set(input.value.split("\n").map((s) => s.trim()).filter(Boolean)) });
    input.value = (obj[def.k] || []).join("\n");
    put(wrap, label(), input, hint(def.help || "One per line."));
  } else if (def.t === "toggle") {
    put(wrap, switchEl(def.l, def.help, obj[def.k], set));
  } else if (def.t === "select") {
    const input = h("select", { id, onchange: () => set(input.value) }, def.options().map((o) => h("option", { value: o.value, selected: o.value === (obj[def.k] ?? "") }, o.label)));
    put(wrap, label(), input, hint());
  } else if (def.t === "color") {
    const ok = (v) => /^#[0-9a-f]{6}$/i.test(v);
    const text = h("input", { id, type: "text", value: obj[def.k] ?? "", oninput: () => { if (ok(text.value)) { swatch.value = text.value; set(text.value); } } });
    const swatch = h("input", { type: "color", value: ok(obj[def.k]) ? obj[def.k] : "#000000", "aria-label": def.l, oninput: () => { text.value = swatch.value; set(swatch.value); } });
    put(wrap, label(), h("div", { class: "color" }, swatch, text), hint());
  } else if (def.t === "image") {
    const thumb = h("div", { class: "thumb" + (def.tall ? " tall" : "") });
    const paint = () => thumb.replaceChildren(...(obj[def.k] ? [h("img", { src: src(obj[def.k]), alt: "" })] : []));
    paint();
    const upload = h("button", { class: "btn small", type: "button", onclick: async () => {
      const [file] = await pickFiles("image/*");
      if (!file) return;
      await busy(upload, async () => { const bmp = await bitmapOf(file); set(await uploadFile(await jpeg(scaled(bmp, bmp.width, bmp.height, def.max || 2000), 0.86), (slug(file.name.replace(/\.[^.]+$/, "")) || "image") + ".jpg")); paint(); });
    } }, "Upload");
    const pick = def.library === false ? null : h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: false, done: ([pid]) => { if (pid) { set(photoById(pid).full); paint(); } } }) }, "From my photos");
    put(wrap, h("span", { class: "lbl" }, def.l), h("div", { class: "media" }, thumb, h("div", { class: "row-actions" }, upload, pick)), hint());
  } else if (def.t === "photo") {
    const thumb = h("div", { class: "thumb" });
    const paint = () => { const p = photoById(obj[def.k]); thumb.replaceChildren(...(p ? [h("img", { src: src(p.thumb), alt: "" })] : [])); };
    paint();
    put(wrap, h("span", { class: "lbl" }, def.l), h("div", { class: "media" }, thumb,
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: false, done: ([pid]) => { if (pid) { set(pid); paint(); } } }) }, "Choose")), hint());
  } else if (def.t === "photos") {
    const box = h("div", { class: "minis" });
    const paint = () => box.replaceChildren(...(obj[def.k] || []).map((pid, i) => {
      const p = photoById(pid);
      return h("div", { class: "tile" }, p ? h("img", { src: src(p.thumb), alt: "" }) : null,
        h("button", { class: "x", type: "button", "aria-label": "Remove", onclick: () => { obj[def.k].splice(i, 1); changed(); paint(); } }, icon("x")));
    }));
    paint();
    put(wrap, h("span", { class: "lbl" }, def.l), box, h("div", { class: "row-actions" },
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: true, done: (ids) => { obj[def.k] = [...(obj[def.k] || []), ...ids]; changed(); paint(); } }) }, "Add photos")), hint());
  } else if (def.t === "group") {
    obj[def.k] = obj[def.k] || {};
    put(wrap, h("span", { class: "lbl" }, def.l), hint(), fieldsEl(def.fields, obj[def.k]));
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
          h("button", { class: "icon-btn", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: (e) => { e.preventDefault(); move(-1); } }, icon("up")),
          h("button", { class: "icon-btn", type: "button", "aria-label": "Move down", disabled: i === obj[def.k].length - 1, onclick: (e) => { e.preventDefault(); move(1); } }, icon("down")),
          h("button", { class: "icon-btn", type: "button", "aria-label": "Remove", onclick: (e) => { e.preventDefault(); obj[def.k].splice(i, 1); openIndex = -1; changed(); paint(); } }, icon("trash")))),
        body);
    }));
    paint();
    const add = h("button", { class: "btn small", type: "button", onclick: async () => {
      const item = await busy(add, () => def.make());
      if (item) { obj[def.k].push(item); openIndex = obj[def.k].length - 1; changed(); paint(); }
    } }, icon("plus"), def.addLabel || "Add");
    put(wrap, h("span", { class: "lbl" }, def.l), hint(), box, h("div", { class: "row-actions" }, add));
  }
  return wrap;
}
const fieldsEl = (defs, obj) => h("div", { class: "fields" }, defs.map((d) => fieldEl(d, obj)));
const card = (title, hint, ...kids) => h("div", { class: "card" }, title ? h("h2", {}, title) : null, hint ? h("p", { class: "hint" }, hint) : null, ...kids);

function photoPicker({ multiple, done }) {
  const chosen = new Set();
  const grid = h("div", { class: "grid", style: "margin:0" }, state.content.photos.map((p) => {
    const tile = h("button", { class: "tile", type: "button", onclick: () => {
      if (!multiple) { done([p.id]); closeSheet(); return; }
      chosen.has(p.id) ? chosen.delete(p.id) : chosen.add(p.id);
      tile.classList.toggle("picked", chosen.has(p.id));
    } }, h("img", { src: src(p.thumb), alt: p.title || "", loading: "lazy" }), multiple ? h("span", { class: "pick" }, icon("check")) : null);
    return tile;
  }));
  openSheet(multiple ? "Choose photos" : "Choose a photo",
    state.content.photos.length ? grid : h("p", { class: "empty" }, "No photos yet. Add some first."),
    multiple ? h("div", { class: "foot" }, h("button", { class: "btn solid", type: "button", onclick: () => { done([...chosen]); closeSheet(); } }, "Add")) : null);
}

/* ================================================================== photos */
const inHero = (p) => state.content.hero.slides.includes(p.id);
const featured = (p) => state.content.home.work.features.some((f) => f.photo === p.id);
function setHero(p, on) {
  const s = state.content.hero.slides;
  if (on && !s.includes(p.id)) s.push(p.id);
  if (!on) state.content.hero.slides = s.filter((x) => x !== p.id);
}
function setFeatured(p, on) {
  const w = state.content.home.work;
  if (on && !featured(p)) w.features.push({ photo: p.id, tag: p.tag || "", title: p.title || "", text: "", linkLabel: "See more", category: (p.cats || [])[0] || "" });
  if (!on) w.features = w.features.filter((f) => f.photo !== p.id);
}
function removePhoto(p) {
  const c = state.content;
  c.photos = c.photos.filter((x) => x !== p);
  setHero(p, false); setFeatured(p, false);
  c.aboutPage.trio = (c.aboutPage.trio || []).filter((id) => id !== p.id);
  if (c.home.weddings) c.home.weddings.photos = (c.home.weddings.photos || []).filter((id) => id !== p.id);
}
function categoryPills(p) {
  return h("div", { class: "pills" }, state.content.categories.map((cat) => {
    const on = () => (p.cats || []).includes(cat.key);
    const b = h("button", { type: "button", class: on() ? "on" : "", "aria-pressed": String(on()), onclick: () => {
      p.cats = on() ? p.cats.filter((k) => k !== cat.key) : [...(p.cats || []), cat.key];
      b.className = on() ? "on" : ""; b.setAttribute("aria-pressed", String(on())); changed();
    } }, cat.label);
    return b;
  }));
}

function photosScreen(view) {
  const c = state.content;
  const selecting = state.select !== null;
  const filters = [["all", "All"], ...c.categories.map((x) => [x.key, x.label]), ["@hero", "In the hero"], ["@hidden", "Hidden"]];
  const shown = c.photos.filter((p) => state.filter === "all" ? true : state.filter === "@hero" ? inHero(p) : state.filter === "@hidden" ? p.gallery === false : (p.cats || []).includes(state.filter));
  let dragFrom = null;
  const grid = h("div", { class: "grid" }, shown.map((p) => {
    const tile = h("button", { class: "tile" + (p.gallery === false ? " off" : "") + (selecting && state.select.has(p.id) ? " picked" : ""), type: "button", "aria-label": p.title || "Photo", draggable: selecting ? null : "true",
      onclick: () => { if (!selecting) return editPhoto(p); state.select.has(p.id) ? state.select.delete(p.id) : state.select.add(p.id); draw(); },
      ondragstart: () => { dragFrom = p; tile.classList.add("dragging"); },
      ondragend: () => tile.classList.remove("dragging"),
      ondragover: (e) => { if (dragFrom) { e.preventDefault(); tile.classList.add("over"); } },
      ondragleave: () => tile.classList.remove("over"),
      ondrop: (e) => { e.preventDefault(); if (!dragFrom || dragFrom === p) return; c.photos.splice(c.photos.indexOf(dragFrom), 1); c.photos.splice(c.photos.indexOf(p), 0, dragFrom); changed(); draw(); },
    }, h("img", { src: src(p.thumb), alt: "", loading: "lazy" }),
      selecting ? h("span", { class: "pick" }, icon("check")) : h("span", { class: "marks" }, inHero(p) ? h("span", { title: "In the hero" }, icon("star")) : null, p.gallery === false ? h("span", { title: "Hidden" }, icon("hidden")) : null));
    return tile;
  }));
  put(view,
    h("div", { class: "gridbar" }, h("h1", { class: "title" }, "Photos"),
      h("button", { class: "btn small", type: "button", onclick: () => { state.select = selecting ? null : new Set(); draw(); } }, selecting ? "Done" : "Select")),
    h("div", { class: "chipbar" }, filters.map(([key, label]) => h("button", { class: "chip" + (state.filter === key ? " on" : ""), type: "button", onclick: () => { state.filter = key; draw(); } }, label))),
    shown.length ? grid : h("div", { class: "empty" }, icon("photos"), c.photos.length ? "Nothing here." : "No photos yet. Tap + to add your first."),
    !selecting && shown.length ? h("p", { class: "hint", style: "margin-top:12px" }, "Tap a photo to edit it. The order here is the order on your Photos page.") : null);

  if (selecting) {
    const picked = () => c.photos.filter((p) => state.select.has(p.id));
    const act = (label, work) => h("button", { class: "btn small", type: "button", disabled: state.select.size === 0, onclick: async () => { await work(picked()); changed(); state.select = null; draw(); } }, label);
    put(view, h("div", { class: "bulk" },
      h("span", { class: "hint", style: "align-self:center;white-space:nowrap" }, state.select.size + " selected"),
      act("Add to hero", (ps) => ps.forEach((p) => setHero(p, true))),
      act("Take out of hero", (ps) => ps.forEach((p) => setHero(p, false))),
      act("Hide", (ps) => ps.forEach((p) => { p.gallery = false; })),
      act("Show", (ps) => ps.forEach((p) => { p.gallery = true; })),
      act("Delete", async (ps) => { if (await confirmSheet(`Delete ${ps.length} photo${ps.length === 1 ? "" : "s"}?`, "Delete", true)) ps.forEach(removePhoto); })));
  }
}

function editPhoto(p) {
  const c = state.content;
  if (p.gallery === undefined) p.gallery = true;
  const land = Number(p.w) > Number(p.h);
  const move = (to) => { const i = c.photos.indexOf(p); c.photos.splice(i, 1); c.photos.splice(to === "first" ? 0 : to === "last" ? c.photos.length : Math.max(0, i + to), 0, p); changed(); toast("Moved"); };
  let crop = null;
  if (land) {
    const preview = h("img", { src: src(p.tall || p.full), alt: "" });
    const range = h("input", { type: "range", min: "0", max: "100", value: String(Math.round((p.focus ?? 0.5) * 100)), "aria-label": "Which part of the photo shows on phones" });
    const apply = h("button", { class: "btn small", type: "button", onclick: () => busy(apply, async () => {
      const img = await loadImage(src(p.full));
      const focus = Number(range.value) / 100;
      p.tall = await uploadFile(await jpeg(tallCut(img, img.naturalWidth, img.naturalHeight, focus), 0.84), (slug(p.title) || p.id) + "-tall.jpg");
      p.focus = focus; preview.src = src(p.tall); changed(); toast("Phone crop updated");
    }) }, "Update crop");
    crop = card("On phones", "Wide photos are cropped tall for the phone hero. Slide to choose the part to keep.", h("div", { class: "crop" }, h("div", { class: "phone" }, preview), h("div", { style: "flex:1" }, range, h("div", { class: "row-actions", style: "margin-top:10px" }, apply))));
  }
  openSheet("Photo",
    h("img", { class: "hero-img", src: src(p.full), alt: "" }),
    h("div", { class: "fields", style: "grid-template-columns:1fr" },
      fieldEl({ k: "title", t: "text", l: "Title", ph: "Front end up at sunset", wide: true }, p),
      h("div", { class: "field wide" }, h("span", { class: "lbl" }, "Categories"), categoryPills(p)),
      h("div", { class: "field wide" },
        switchEl("On the Photos page", "Turn off to keep it for the hero only.", p.gallery, (v) => { p.gallery = v; changed(); }),
        switchEl("In the hero slideshow", "The big opening screen of the home page.", inHero(p), (v) => { setHero(p, v); changed(); }),
        switchEl("Featured on the home page", "Adds it to Recent shoots.", featured(p), (v) => { setFeatured(p, v); changed(); })),
      fieldEl({ k: "tag", t: "text", l: "Small label", ph: "Lowriders", help: "The short word shown beside the title." }, p),
      fieldEl({ k: "alt", t: "area", l: "Describe the photo", help: "For people who can't see it, and for Google. Say what's in it." }, p)),
    crop,
    card("Order", null, h("div", { class: "row-actions" },
      h("button", { class: "btn small", type: "button", onclick: () => move("first") }, "Make it first"),
      h("button", { class: "btn small", type: "button", onclick: () => move(-1) }, "Earlier"),
      h("button", { class: "btn small", type: "button", onclick: () => move(1) }, "Later"))),
    land ? h("div", { class: "card" }, switchEl("Darken the bottom left in the hero", "Use when the photo's own watermark sits bottom left.", p.shadeCorner, (v) => { p.shadeCorner = v; changed(); })) : null,
    h("div", { class: "foot" },
      h("button", { class: "btn danger", type: "button", onclick: async () => { if (await confirmSheet("Delete this photo?", "Delete", true)) { removePhoto(p); changed(); } } }, icon("trash"), "Delete"),
      h("button", { class: "btn solid", type: "button", onclick: closeSheet }, "Done")));
}

/* ================================================================== add */
function addSheet() {
  openSheet("Add", h("div", { class: "choices" },
    h("button", { type: "button", onclick: addPhotosFlow }, icon("photos"), h("span", {}, h("b", {}, "Photos"), h("small", {}, "Pick one or many from this device"))),
    h("button", { type: "button", onclick: addVideoFlow }, icon("videos"), h("span", {}, h("b", {}, "Video"), h("small", {}, "A short vertical clip works best")))));
}
async function addPhotosFlow() {
  if (!canSave()) return toast("Storage is not set up, so files cannot be uploaded", true);
  const files = (await pickFiles("image/*", true)).filter((f) => f.type.startsWith("image/"));
  if (!files.length) return;
  const bar = h("i", { style: "width:0%" });
  const line = h("p", { class: "hint" }, "Starting…");
  openSheet("Adding photos", h("div", { class: "progress" }, bar), line);
  const added = [];
  for (let i = 0; i < files.length; i++) {
    line.textContent = `Photo ${i + 1} of ${files.length}`;
    try { const p = await addPhoto(files[i]); state.content.photos.unshift(p); added.push(p); } catch (err) { toast(`${files[i].name}: ${err.message}`, true); }
    bar.style.width = Math.round(((i + 1) / files.length) * 100) + "%";
  }
  changed();
  if (!added.length) return closeSheet();
  captionStep(added, 0);
}
/** After an upload: one quick screen per photo, like writing a caption. */
function captionStep(photos, i) {
  const p = photos[i];
  const last = i === photos.length - 1;
  openSheet(photos.length > 1 ? `Photo ${i + 1} of ${photos.length}` : "New photo",
    h("img", { class: "hero-img", src: src(p.thumb), alt: "" }),
    h("div", { class: "fields", style: "grid-template-columns:1fr" },
      fieldEl({ k: "title", t: "text", l: "Title", ph: "What is it?", wide: true }, p),
      h("div", { class: "field wide" }, h("span", { class: "lbl" }, "Categories"), categoryPills(p)),
      h("div", { class: "field wide" }, switchEl("Also show in the hero slideshow", null, inHero(p), (v) => { setHero(p, v); changed(); }))),
    h("div", { class: "foot" },
      photos.length > 1 && !last ? h("button", { class: "btn", type: "button", onclick: closeSheet }, "Skip the rest") : null,
      h("button", { class: "btn solid", type: "button", onclick: () => (last ? (closeSheet(), toast("Added. Publish to put them live.")) : captionStep(photos, i + 1)) }, last ? "Done" : "Next")));
}
async function addVideoFlow() {
  if (!canSave()) return toast("Storage is not set up, so files cannot be uploaded", true);
  const [file] = await pickFiles("video/mp4,video/webm,video/quicktime");
  if (!file) return;
  if (file.size > 200 * 1024 * 1024) return toast("That video is too large. Keep it under 200 MB.", true);
  const bar = h("i", { style: "width:4%" });
  const line = h("p", { class: "hint" }, `Uploading ${(file.size / 1048576).toFixed(1)} MB. Keep this page open.`);
  openSheet("Adding video", h("div", { class: "progress" }, bar), line);
  try {
    const v = await addVideo(file, (done) => { bar.style.width = Math.max(4, Math.round(done * 100)) + "%"; });
    const video = { id: uid("v"), src: v.ref, preview: v.ref, poster: v.poster, title: "", tag: "", tags: [], alt: "" };
    state.content.videos.unshift(video);
    changed();
    editVideo(video, true);
  } catch (err) { closeSheet(); toast(err.message || "The video could not be uploaded", true); }
}

/* ================================================================== videos */
function videosScreen(view) {
  const c = state.content;
  put(view, h("h1", { class: "title" }, "Videos"), h("p", { class: "intro" }, "The vertical videos on the home page and the Videos page."),
    c.videos.length ? h("div", { class: "grid vids" }, c.videos.map((v) => h("button", { class: "tile", type: "button", onclick: () => editVideo(v) },
      v.poster ? h("img", { src: src(v.poster), alt: "", loading: "lazy" }) : null, h("span", { class: "cap" }, v.title || "Untitled"))))
      : h("div", { class: "empty" }, icon("videos"), "No videos yet. Tap + to add one."));
}
function editVideo(v, isNew) {
  const c = state.content;
  const i = () => c.videos.indexOf(v);
  const isHeroClip = () => c.hero.clip && c.hero.clip.src === v.src;
  openSheet(isNew ? "New video" : "Video",
    h("div", { class: "fields", style: "grid-template-columns:1fr" },
      fieldEl({ k: "title", t: "text", l: "Title", ph: "Sunset burnout", wide: true }, v),
      fieldEl({ k: "poster", t: "image", l: "Still shown before it plays", library: false, max: 1280, tall: true }, v),
      fieldEl({ k: "tag", t: "text", l: "Small label", ph: "Harley", help: "Shown on the home page tile." }, v),
      fieldEl({ k: "tags", t: "lines", l: "Labels on the Videos page" }, v),
      fieldEl({ k: "alt", t: "area", l: "Describe the video", help: "Say what happens in it." }, v),
      h("div", { class: "field wide" }, switchEl("Use as the hero clip", "Plays silently as one of the hero slides. Short and steady footage only.", isHeroClip(), (on) => {
        if (on) { c.hero.clip = { src: v.src, poster: v.poster }; if (!c.hero.slides.includes("clip")) c.hero.slides.splice(Math.min(1, c.hero.slides.length), 0, "clip"); }
        else { c.hero.slides = c.hero.slides.filter((s) => s !== "clip"); }
        changed();
      }))),
    card("Order", null, h("div", { class: "row-actions" },
      h("button", { class: "btn small", type: "button", onclick: () => { c.videos.splice(i(), 1); c.videos.unshift(v); changed(); toast("Moved"); } }, "Make it first"),
      h("button", { class: "btn small", type: "button", onclick: () => { const n = i(); if (n > 0) { c.videos.splice(n, 1); c.videos.splice(n - 1, 0, v); changed(); toast("Moved"); } } }, "Earlier"),
      h("button", { class: "btn small", type: "button", onclick: () => { const n = i(); if (n < c.videos.length - 1) { c.videos.splice(n, 1); c.videos.splice(n + 1, 0, v); changed(); toast("Moved"); } } }, "Later"))),
    h("div", { class: "foot" },
      h("button", { class: "btn danger", type: "button", onclick: async () => { if (await confirmSheet("Delete this video?", "Delete", true)) { c.videos = c.videos.filter((x) => x !== v); changed(); } } }, icon("trash"), "Delete"),
      h("button", { class: "btn solid", type: "button", onclick: closeSheet }, "Done")));
}

/* ================================================================== messages */
async function loadMessages() {
  if (!canSave()) return;
  try { state.messages = (await api("enquiries")).enquiries; } catch { /* keep what we have */ }
}
function contactLink(text) {
  const t = String(text || "").trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t)) return "mailto:" + t;
  if (/^@?[a-z0-9._]{2,30}$/i.test(t) && /[a-z]/i.test(t)) return "https://instagram.com/" + t.replace(/^@/, "");
  if (/^\+?[\d\s()-]{8,}$/.test(t)) return "tel:" + t.replace(/[^\d+]/g, "");
  return "";
}
function messagesScreen(view) {
  const seen = state.seenBefore ?? (localStorage.getItem(SEEN_KEY) || ""); // what was already read when this screen was opened
  put(view, h("h1", { class: "title" }, "Messages"), h("p", { class: "intro" }, "What people send through the contact form on your site."));
  if (!canSave()) return put(view, h("div", { class: "empty" }, icon("messages"), "Messages need storage, which is not set up."));
  if (!state.messages.length) put(view, h("div", { class: "empty" }, icon("messages"), "No messages yet. When someone fills in the contact form it shows up here."));
  put(view, h("div", { class: "msg-list" }, state.messages.map((m) => {
    if (m.unreadable) return h("div", { class: "msg" }, h("p", {}, "This message could not be read."), h("footer", {}, h("button", { class: "btn small danger", type: "button", onclick: () => removeMessage(m) }, "Delete")));
    const link = contactLink(m.contact);
    const phone = contactLink(m.phone);
    return h("article", { class: "msg" + (m.id > seen ? " new" : "") },
      h("header", {}, h("b", {}, m.name), h("time", {}, new Date(m.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }))),
      h("div", { class: "meta" },
        link ? h("a", { href: link, target: "_blank", rel: "noopener" }, m.contact) : h("span", {}, m.contact),
        m.phone ? (phone ? h("a", { href: phone }, m.phone) : h("span", {}, m.phone)) : null,
        m.service ? h("span", {}, m.service) : null, m.date ? h("span", {}, "For " + m.date) : null),
      h("p", {}, m.message),
      h("footer", {},
        h("button", { class: "btn small", type: "button", onclick: async () => { try { await navigator.clipboard.writeText(m.contact); toast("Copied"); } catch { toast("Could not copy", true); } } }, "Copy contact"),
        h("button", { class: "btn small danger", type: "button", onclick: () => removeMessage(m) }, "Delete")));
  })));
  if (state.messages.length) { localStorage.setItem(SEEN_KEY, state.messages[0].id); setTimeout(drawNav, 0); }
}
async function removeMessage(m) {
  if (!(await confirmSheet("Delete this message?", "Delete", true))) return;
  try { await api("enquiry-delete", { method: "POST", body: { id: m.id } }); state.messages = state.messages.filter((x) => x !== m); draw(); } catch (err) { toast(err.message, true); }
}

/* ================================================================== home */
function homeScreen(view) {
  const c = state.content;
  const phase = state.phase === "publishing" ? "busy" : isLive() ? "" : "dirty";
  const words = state.phase === "publishing" ? "Publishing. About a minute." : isLive() ? "Your site is live and up to date" : "You have changes that are not live yet";
  put(view,
    h("div", { class: "card state " + phase }, h("p", { class: "big" }, h("span", { class: "dot" }), words),
      isLive() || state.phase === "publishing" ? h("div", { class: "row" }, h("a", { class: "btn", href: "/", target: "_blank", rel: "noopener" }, "View site", icon("out")))
        : h("div", { class: "row" }, h("button", { class: "btn", type: "button", onclick: preview }, "Preview"), h("button", { class: "btn solid", type: "button", onclick: publish }, "Publish"))),
    setupNote(),
    h("div", { class: "quick" },
      h("button", { type: "button", onclick: addPhotosFlow }, icon("photos"), "Add photos", h("small", {}, "From this device")),
      h("button", { type: "button", onclick: addVideoFlow }, icon("videos"), "Add a video", h("small", {}, "Short and vertical")),
      h("button", { type: "button", onclick: () => go("messages") }, icon("messages"), "Messages", h("small", {}, unread() ? unread() + " new" : state.messages.length ? state.messages.length + " in total" : "None yet")),
      h("button", { type: "button", onclick: () => go("hero") }, icon("hero"), "Opening screen", h("small", {}, "Headline and slideshow"))),
    h("div", { class: "card" }, h("div", { class: "counts" },
      h("div", {}, h("b", {}, String(c.photos.length)), h("span", {}, "Photos")),
      h("div", {}, h("b", {}, String(c.videos.length)), h("span", {}, "Videos")),
      h("div", {}, h("b", {}, String(c.hero.slides.length)), h("span", {}, "In hero")),
      h("div", {}, h("b", {}, String(state.messages.length)), h("span", {}, "Messages")))),
    h("div", { class: "list" }, h("h2", {}, "Quick edits"),
      row("notice", "Notice bar", c.site.notice && c.site.notice.show ? "On: " + c.site.notice.text : "Off. A line across the top of the site.", "notice"),
      row("upcoming", "Coming up", (c.home.upcoming.items || []).length ? c.home.upcoming.items.length + " listed" : "Tell people where you'll be next.", "upcoming"),
      row("site", "Contact details", "Instagram, email, phone", "site")));
}
function setupNote() {
  const s = state.setup;
  if (s.storage === "none") return h("div", { class: "notice", style: "margin-bottom:14px" }, "You can look around, but nothing can be saved: storage is not connected.");
  if (s.storage === "local" && state.liveVersion && !String(state.liveVersion).startsWith("c-")) return h("div", { class: "notice", style: "margin-bottom:14px" }, "The live site is now run from the online admin (your site address, then /admin). Changes published from this computer will not show on it. Make them there instead.");
  if (s.storage === "local") return h("div", { class: "notice calm", style: "margin-bottom:14px" }, "You are editing on this computer. Publish saves into the project and pushes it to GitHub.");
  if (!s.publish) return h("div", { class: "notice", style: "margin-bottom:14px" }, "Saving and preview work, but publishing is not set up on the host.");
  return null;
}
const row = (view, title, sub, iconName) => h("button", { type: "button", onclick: () => go(view) }, icon(iconName, "lead"), h("span", { class: "t" }, h("b", {}, title), sub ? h("small", {}, sub) : null), icon("go", "go"));

/* ================================================================== history */
function historyScreen(view) {
  const when = (id) => { const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/.exec(id); return m ? new Date(Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5])).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : id; };
  const table = h("table", { class: "history" });
  put(view, h("h1", { class: "title" }, "History"), h("p", { class: "intro" }, "Every save is kept. Load an old one to bring it back into the editor, then publish it if you want it live."), card(null, null, table));
  if (!canSave()) return put(table, h("tr", {}, h("td", {}, "Nothing has been saved yet.")));
  api("history").then(({ versions }) => {
    if (!versions.length) put(table, h("tr", {}, h("td", {}, "Nothing has been saved yet.")));
    versions.forEach((v) => put(table, h("tr", {},
      h("td", {}, when(v.id)),
      h("td", {}, h("span", { class: "pill" + (v.id === state.liveVersion ? " live" : "") }, v.id === state.liveVersion ? "Live now" : v.published ? "Published" : "Draft")),
      h("td", { style: "text-align:right" }, h("button", { class: "btn small", type: "button", onclick: async (e) => {
        await busy(e.currentTarget, async () => { const found = await api("version", { query: "?id=" + encodeURIComponent(v.id) }); state.content = found.content; changed(); toast("Loaded. Publish to make it live."); });
      } }, "Load")))));
  }).catch((err) => put(table, h("tr", {}, h("td", {}, err.message))));
}

/* ================================================================== hero */
function heroScreen(view) {
  const c = state.content;
  const hero = c.hero;
  hero.clip = hero.clip || { src: "", poster: "" };
  const list = h("div", { class: "items" });
  const paint = () => list.replaceChildren(...hero.slides.map((entry, i) => {
    const isClip = entry === "clip";
    const p = isClip ? null : photoById(entry);
    const move = (d) => { [hero.slides[i], hero.slides[i + d]] = [hero.slides[i + d], hero.slides[i]]; changed(); paint(); };
    const thumb = isClip ? hero.clip.poster : p ? p.thumb : "";
    return h("div", { class: "item" }, h("summary", {}, h("span", { class: "n" }, String(i + 1)), thumb ? h("img", { src: src(thumb), alt: "" }) : null,
      h("span", { class: "t" }, isClip ? "The video clip" : p ? p.title || "Untitled photo" : "Missing photo"),
      h("span", { class: "tools" },
        h("button", { class: "icon-btn", type: "button", "aria-label": "Move up", disabled: i === 0, onclick: () => move(-1) }, icon("up")),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Move down", disabled: i === hero.slides.length - 1, onclick: () => move(1) }, icon("down")),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Take out of the hero", onclick: () => { hero.slides.splice(i, 1); changed(); paint(); } }, icon("x")))));
  }));
  paint();
  put(view, h("h1", { class: "title" }, "Opening screen"),
    h("p", { class: "intro" }, "The first thing people see on your home page: the headline, the buttons, and the slideshow behind them."),
    where("hero"),
    card("Headline", null, fieldsEl([
      { k: "line1", t: "accent", l: "First line" },
      { k: "line2", t: "accent", l: "Second line" },
      { k: "plate", t: "text", l: "Small tag above it", help: "Leave empty to hide it." },
      { k: "buttons", t: "items", l: "Buttons", title: (b) => b.label, addLabel: "Add a button", make: () => ({ label: "New button", href: "contact.html", solid: false }), item: [
        { k: "label", t: "text", l: "Label" }, { k: "href", t: "select", l: "Goes to", options: pageOptions }, { k: "solid", t: "toggle", l: "Red button" },
      ] },
    ], hero)),
    card("Slideshow", "Plays top to bottom, then starts again. The first one is what people see when the page opens. To add a video clip, open a video and turn on \"Use as the hero clip\".", list, h("div", { class: "row-actions", style: "margin-top:12px" },
      h("button", { class: "btn small", type: "button", onclick: () => photoPicker({ multiple: true, done: (ids) => { hero.slides.push(...ids.filter((id) => !hero.slides.includes(id))); changed(); paint(); } }) }, icon("plus"), "Add photos"),
      h("button", { class: "btn small", type: "button", onclick: () => { hero.slides.push(...c.photos.map((p) => p.id).filter((id) => !hero.slides.includes(id))); changed(); paint(); } }, "Add all my photos"))));
}

/* ================================================================== text sections (drawn from field lists) */
const cta = { k: "cta", t: "group", l: "Closing banner", fields: [{ k: "heading", t: "accent", l: "Heading" }, { k: "button", t: "text", l: "Button" }] };
const seo = [
  { k: "seoTitle", t: "text", l: "Title in Google and on the browser tab", wide: true },
  { k: "seoDescription", t: "area", l: "Description in Google", help: "One or two plain sentences." },
];
const head3 = [{ k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, { k: "lead", t: "area", l: "Intro" }];

const SECTIONS = {
  notice: { label: "Notice bar", icon: "notice", shot: "notice", intro: "One line across the very top of every page. Good for news: where you'll be this weekend, or that bookings are open.", cards: [
    { at: (c) => (c.site.notice = c.site.notice || { show: false, text: "", link: "" }), fields: [
      { k: "show", t: "toggle", l: "Show the notice bar" },
      { k: "text", t: "text", l: "What it says", ph: "Shooting the Bright cruise this Saturday", wide: true },
      { k: "link", t: "select", l: "Tapping it goes to", options: () => [{ value: "", label: "Nowhere" }, ...pageOptions()] },
    ] },
  ] },
  upcoming: { label: "Coming up", icon: "upcoming", shot: "upcoming", intro: "A list on your home page of where people can find you next. It only shows when something is listed.", cards: [
    { at: (c) => c.home.upcoming, fields: [
      { k: "items", t: "items", l: "Events", title: (u) => [u.when, u.title].filter(Boolean).join(" · "), addLabel: "Add an event", make: () => ({ when: "", title: "", place: "" }),
        item: [{ k: "when", t: "text", l: "When", ph: "Sat 14 Dec" }, { k: "title", t: "text", l: "What", ph: "Bright cruise" }, { k: "place", t: "text", l: "Where", ph: "Bright, Victoria", wide: true }] },
      { k: "heading", t: "accent", l: "Heading" }, { k: "label", t: "text", l: "Small label" },
    ] },
  ] },
  weddings: { label: "Weddings", icon: "weddings", shot: "weddings", intro: "The weddings and engagements section on your home page. Swap in your own photos and wording, or switch it off.", cards: [
    { at: (c) => c.home.weddings, fields: [
      { k: "show", t: "toggle", l: "Show this section" },
      { k: "heading", t: "accent", l: "Heading" }, { k: "label", t: "text", l: "Small label" },
      { k: "text", t: "area", l: "A line or two about it" },
      { k: "photos", t: "photos", l: "Photos", help: "Three works best." },
      { k: "button", t: "text", l: "Link to Contact", help: "Leave empty to hide it." },
    ] },
  ] },
  reviews: { label: "Reviews", icon: "reviews", shot: "reviews", intro: "Kind words from people you've shot for, shown on your home page. Only add real ones, in their own words. Hidden while the list is empty.", cards: [
    { at: (c) => c.home.reviews, fields: [
      { k: "items", t: "items", l: "Reviews", title: (r) => r.name || r.quote, addLabel: "Add a review", make: () => ({ quote: "", name: "", detail: "" }),
        item: [{ k: "quote", t: "area", l: "What they said" }, { k: "name", t: "text", l: "Who" }, { k: "detail", t: "text", l: "What the job was", ph: "Bike shoot" }] },
      { k: "label", t: "text", l: "Small label" },
    ] },
  ] },
  homePage: { label: "Home page", icon: "page", intro: "The sections of your home page below the opening screen.", cards: [
    { title: "Introduction", shot: "home-intro", at: (c) => c.home.statement, fields: [{ k: "heading", t: "accent", l: "Heading", wide: true }, { k: "lead", t: "area", l: "Paragraph" }, { k: "label", t: "text", l: "Small label" }, { k: "linkLabel", t: "text", l: "Link to About" }] },
    { title: "Recent shoots", shot: "home-work", hint: "Turn on \"Featured on the home page\" on a photo to add it here.", at: (c) => c.home.work, fields: [
      { k: "features", t: "items", l: "Featured photos", title: (f) => f.title, thumb: (f) => (photoById(f.photo) || {}).thumb, addLabel: "Add one",
        make: () => ({ photo: (state.content.photos[0] || {}).id || "", tag: "", title: "", text: "", linkLabel: "See more", category: "" }),
        item: [{ k: "photo", t: "photo", l: "Photo" }, { k: "title", t: "text", l: "Title" }, { k: "tag", t: "text", l: "Tag on the photo" }, { k: "text", t: "area", l: "One line about it" }, { k: "linkLabel", t: "text", l: "Link wording" }, { k: "category", t: "select", l: "Link opens Photos showing", options: categoryOptions }] },
      { k: "heading", t: "accent", l: "Heading" }, { k: "label", t: "text", l: "Small label" }, { k: "linkLabel", t: "text", l: "Link to Photos" },
    ] },
    { title: "Moving banner", shot: "home-marquee", at: (c) => c.home, fields: [{ k: "marquee", t: "lines", l: "Words" }] },
    { title: "Videos strip", shot: "home-videos", at: (c) => c.home.videos, fields: [{ k: "heading", t: "accent", l: "Heading" }, { k: "label", t: "text", l: "Small label" }, { k: "linkLabel", t: "text", l: "Link to Videos" }] },
    { title: "What I shoot", shot: "home-services", hint: "Five cards fill the grid neatly.", at: (c) => c.home.services, fields: [
      { k: "cards", t: "items", l: "Cards", title: (it) => it.title, thumb: (it) => it.image, addLabel: "Add a card", make: () => ({ image: "", alt: "", title: "", text: "", service: "", category: "" }),
        item: [{ k: "image", t: "image", l: "Picture" }, { k: "title", t: "text", l: "Title" }, { k: "text", t: "area", l: "One line about it" }, { k: "alt", t: "text", l: "Describe the picture", wide: true }, { k: "service", t: "select", l: "Services link goes to", options: serviceOptions }, { k: "category", t: "select", l: "Photos link shows", options: categoryOptions }] },
      { k: "heading", t: "accent", l: "Heading" }, { k: "label", t: "text", l: "Small label" },
    ] },
    { title: "Closing banner", shot: "home-cta", at: (c) => c.home.cta, fields: cta.fields },
    { title: "Google", at: (c) => c.home, fields: seo },
  ] },
  photosPage: { label: "Photos page", icon: "page", shot: "photos-page", intro: "The wording on your Photos page, and its filter buttons.", cards: [
    { title: "Filter buttons", hint: "Pick a photo's categories when you edit it.", at: (c) => c, fields: [
      { k: "categories", t: "items", l: "Categories", title: (it) => it.label, addLabel: "Add a category", make: () => { const label = prompt("Name of the new category"); return label ? { key: slug(label) || uid("c"), label } : null; }, item: [{ k: "label", t: "text", l: "Name" }] },
    ] },
    { title: "Wording", at: (c) => c.photosPage, fields: [...head3, cta, ...seo] },
  ] },
  videosPage: { label: "Videos page", icon: "page", shot: "videos-page", intro: "The wording on your Videos page.", cards: [{ title: "Wording", at: (c) => c.videosPage, fields: [...head3, cta, ...seo] }] },
  services: { label: "Services page", icon: "page", intro: "What you offer, how it works and common questions. No prices: every service ends in a quote button.", cards: [
    { title: "Services", shot: "services-list", at: (c) => c.servicesPage, fields: [
      { k: "blocks", t: "items", l: "Services", title: (b) => b.title, addLabel: "Add a service", make: () => ({ id: uid("s"), title: "", text: "", items: [] }), item: [{ k: "title", t: "text", l: "Name" }, { k: "text", t: "text", l: "One line about it" }, { k: "items", t: "lines", l: "What's included" }] },
      { k: "quoteButton", t: "text", l: "Button under each one" },
    ] },
    { title: "How it works", shot: "services-steps", at: (c) => c.servicesPage, fields: [
      { k: "steps", t: "items", l: "Steps", title: (s) => s.title, addLabel: "Add a step", make: () => ({ title: "", text: "" }), item: [{ k: "title", t: "text", l: "Step", wide: true }, { k: "text", t: "area", l: "What happens" }] },
      { k: "stepsHeading", t: "text", l: "Heading" }, { k: "stepsLabel", t: "text", l: "Small label" },
    ] },
    { title: "Questions", shot: "services-faq", at: (c) => c.servicesPage, fields: [
      { k: "faq", t: "items", l: "Questions", title: (f) => f.q, addLabel: "Add a question", make: () => ({ q: "", a: "" }), item: [{ k: "q", t: "text", l: "Question", wide: true }, { k: "a", t: "area", l: "Answer" }] },
      { k: "faqHeading", t: "text", l: "Heading" }, { k: "faqLabel", t: "text", l: "Small label" },
    ] },
    { title: "Top of the page", shot: "services-top", at: (c) => c.servicesPage, fields: [...head3, cta, ...seo] },
  ] },
  about: { label: "About page", icon: "page", shot: "about-top", intro: "Who's behind the camera.", cards: [
    { title: "Your picture", at: (c) => c.aboutPage.portrait, fields: [
      { k: "image", t: "image", l: "Picture" }, { k: "alt", t: "text", l: "Describe the picture", wide: true }, { k: "credit", t: "text", l: "Credit", help: "If someone else took it. Leave empty to hide." },
      { k: "shape", t: "select", l: "Frame", options: () => [{ value: "", label: "Square" }, { value: "tall", label: "Tall" }] },
    ] },
    { title: "Your story", at: (c) => c.aboutPage, fields: [{ k: "storyHeading", t: "text", l: "Heading", wide: true }, { k: "lead", t: "area", l: "First paragraph" }, { k: "body", t: "area", l: "Second paragraph" }, { k: "linkLabel", t: "text", l: "Link to Contact" }] },
    { title: "Photos and tags", shot: "about-photos", at: (c) => c.aboutPage, fields: [{ k: "trio", t: "photos", l: "Row of photos", help: "Three works best." }, { k: "chips", t: "lines", l: "Tags" }, { k: "chipsLabel", t: "text", l: "Label above the tags" }] },
    { title: "Top of the page", at: (c) => c.aboutPage, fields: [{ k: "label", t: "text", l: "Small label" }, { k: "heading", t: "accent", l: "Heading" }, cta, ...seo] },
  ] },
  contact: { label: "Contact page", icon: "page", shot: "contact-page", intro: "The wording around your enquiry form. Messages people send show up under Messages.", cards: [
    { title: "Wording", at: (c) => c.contactPage, fields: [
      ...head3, { k: "options", t: "lines", l: "Choices in the “What is it?” menu" }, { k: "messagePlaceholder", t: "text", l: "Hint inside the message box", wide: true },
      { k: "submitLabel", t: "text", l: "Send button" }, { k: "note", t: "text", l: "Line under the form", help: "The word Instagram becomes a link." },
      { k: "based", t: "text", l: "Where you're based" }, { k: "basedLabel", t: "text", l: "Label for that" },
      { k: "shoot", t: "text", l: "What you shoot" }, { k: "shootLabel", t: "text", l: "Label for that" }, ...seo,
    ] },
  ] },
  site: { label: "Site details", icon: "site", intro: "Your name, how people reach you, and the bits that appear on every page.", cards: [
    { title: "How people reach you", shot: "site-footer", hint: "Leave email or phone empty and it isn't shown.", at: (c) => c.site, fields: [
      { k: "instagram", t: "text", l: "Instagram", help: "Without the @." }, { k: "email", t: "text", l: "Email" }, { k: "phone", t: "text", l: "Phone" }, { k: "location", t: "text", l: "Where you are", help: "One word or two, shown in the phone menu." },
    ] },
    { title: "Name and logo", shot: "site-nav", at: (c) => c.site, fields: [
      { k: "name", t: "text", l: "Business name" }, { k: "logoMain", t: "text", l: "Logo word", help: "The Old English word at the top left." }, { k: "logoTag", t: "text", l: "Small word beside it" },
      { k: "navCta", t: "text", l: "Menu button" }, { k: "footerText", t: "area", l: "Line in the footer" },
    ] },
    { title: "When a link is shared", at: (c) => c.site, fields: [{ k: "shareImage", t: "image", l: "Picture shown" }, { k: "url", t: "text", l: "Site address", wide: true }] },
    { title: "Enquiry form extras", at: (c) => c.site, fields: [{ k: "formspreeId", t: "text", l: "Formspree form id", help: "Optional. With an id here, enquiries are emailed to you through formspree.io instead of showing under Messages.", wide: true }] },
  ] },
  look: { label: "Colours", icon: "look", intro: "Change these with care. Text has to stay readable on the background.", cards: [
    { at: (c) => c.look, fields: [
      { k: "accent", t: "color", l: "Accent (buttons, lines)" }, { k: "accentHover", t: "color", l: "Accent when pressed" },
      { k: "accentBright", t: "color", l: "Accent for small text", help: "A lighter version, so small words read on black." },
      { k: "background", t: "color", l: "Background" }, { k: "text", t: "color", l: "Text" },
    ] },
  ] },
};
const GROUPS = [["Front page", ["hero", "homePage", "weddings", "notice", "upcoming", "reviews"]], ["Pages", ["photosPage", "videosPage", "services", "about", "contact"]], ["Site", ["site", "look", "history"]]];
const CUSTOM = {
  photos: photosScreen, videos: videosScreen, messages: messagesScreen, hero: heroScreen, history: historyScreen,
};
const META = { hero: ["Opening screen", "hero"], history: ["History", "history"] };
const labelOf = (id) => (SECTIONS[id] ? SECTIONS[id].label : (META[id] || [id])[0]);
const iconOf = (id) => (SECTIONS[id] ? SECTIONS[id].icon : (META[id] || ["", "page"])[1]);

function moreScreen(view) {
  put(view, h("h1", { class: "title" }, "More"),
    h("div", { class: "list" }, row("videos", "Videos", state.content.videos.length + " videos", "videos")),
    GROUPS.map(([title, ids]) => h("div", { class: "list" }, h("h2", {}, title), ids.map((id) => row(id, labelOf(id), null, iconOf(id))))),
    h("div", { class: "list" },
      h("a", { href: "/", target: "_blank", rel: "noopener" }, icon("out", "lead"), h("span", { class: "t" }, h("b", {}, "View my site")), icon("go", "go")),
      h("button", { type: "button", onclick: signOut }, icon("signout", "lead"), h("span", { class: "t" }, h("b", {}, "Sign out")))));
}
function sectionScreen(view, id) {
  const s = SECTIONS[id];
  put(view, h("h1", { class: "title" }, s.label), h("p", { class: "intro" }, s.intro), where(s.shot), s.cards.map((c) => card(c.title, c.hint, where(c.shot), fieldsEl(c.fields, c.at(state.content)))));
}

/* ================================================================== navigation */
const TABS = ["home", "photos", "add", "messages", "more"];
const current = () => (location.hash.replace(/^#\/?/, "") || "home");
function go(view) { if (current() === view) draw(); else location.hash = "#/" + view; }
function arrive() { state.seenBefore = current() === "messages" ? localStorage.getItem(SEEN_KEY) || "" : null; }
window.addEventListener("hashchange", () => { state.select = null; arrive(); closeSheet(); draw(); window.scrollTo(0, 0); });

function drawNav() {
  const view = current();
  const count = unread();
  const tab = (id, label, iconName) => h("button", { type: "button", class: (id === "add" ? "add" : "") + (view === id || (id === "more" && !TABS.includes(view)) ? " on" : ""), onclick: () => (id === "add" ? addSheet() : go(id)), "aria-label": label },
    id === "add" ? h("span", { class: "plus" }, icon("plus")) : [icon(iconName), h("span", {}, label)], id === "messages" && count ? h("span", { class: "badge" }, String(count)) : null);
  $("#tabs").replaceChildren(tab("home", "Home", "home"), tab("photos", "Photos", "photos"), tab("add", "Add"), tab("messages", "Messages", "messages"), tab("more", "More", "more"));

  const link = (id, label, iconName) => h("button", { type: "button", class: view === id ? "on" : "", onclick: () => go(id) }, icon(iconName), label, id === "messages" && count ? h("span", { class: "badge" }, String(count)) : null);
  $("#side").replaceChildren();
  put($("#side"),
    h("p", { class: "brand" }, h("b", {}, state.content.site.logoMain || "Admin"), h("span", {}, "Admin")),
    h("button", { type: "button", class: "add", onclick: addSheet }, icon("plus"), "Add"),
    link("home", "Home", "home"), link("photos", "Photos", "photos"), link("videos", "Videos", "videos"), link("messages", "Messages", "messages"),
    GROUPS.map(([title, ids]) => [h("h2", {}, title), ids.map((id) => link(id, labelOf(id), iconOf(id)))]),
    h("div", { class: "end" },
      h("a", { href: "/", target: "_blank", rel: "noopener" }, icon("out"), "View my site"),
      h("button", { type: "button", onclick: signOut }, icon("signout"), "Sign out")));

  const back = $("#back");
  const deep = !TABS.includes(view);
  back.hidden = !deep;
  back.replaceChildren(icon("back"));
  back.onclick = () => go(view === "videos" || SECTIONS[view] || META[view] ? "more" : "home");
}
let drawn = "";
function draw() {
  if (!state.content) return;
  const view = current();
  const el = $("#view");
  const place = view === drawn ? window.scrollY : 0;
  drawn = view;
  el.replaceChildren();
  drawNav();
  if (view === "home") homeScreen(el);
  else if (view === "more") moreScreen(el);
  else if (CUSTOM[view]) CUSTOM[view](el);
  else if (SECTIONS[view]) sectionScreen(el, view);
  else homeScreen(el);
  if (place) window.scrollTo(0, place);
  if (view === "messages") loadMessages().then(() => { if (current() === "messages" && !$("#sheet").open) { el.replaceChildren(); messagesScreen(el); } });
}

/* ================================================================== save, preview, publish */
async function save(publishIt) {
  const saved = await api("save", { method: "POST", body: { content: state.content, publish: publishIt } });
  if (saved.content) state.content = saved.content; // publishing can move uploads to their permanent place
  state.id = saved.id;
  state.baseline = JSON.stringify(state.content);
  if (publishIt) state.publishedId = saved.id;
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* nothing kept */ }
  return saved;
}
async function preview() {
  if (!canSave()) return toast("Storage is not set up, so there is nothing to preview", true);
  const tab = window.open("about:blank", "_blank"); // opened now, while the tap still counts, so it is not blocked as a pop-up
  try {
    const id = dirty() || !/^\d{8}T/.test(state.id) ? (await save(false)).id : state.id;
    changed();
    if (tab) tab.location = `/api/preview?p=index&v=${encodeURIComponent(id)}`;
  } catch (err) { if (tab) tab.close(); toast(err.message, true); }
}
let pollTimer;
async function publish() {
  if (!canSave()) return toast("Storage is not set up", true);
  if (!(await confirmSheet("Put your changes live?", "Publish"))) return;
  try {
    state.phase = "publishing"; changed(); draw();
    const { id, rebuild, message } = await save(true);
    if (rebuild === "not-pushed" || rebuild === "not-configured" || rebuild === "failed") {
      state.phase = "idle"; changed(); draw();
      return toast(message || (rebuild === "failed" ? "Saved, but the site did not start rebuilding. Try Publish again." : "Saved, but the site cannot rebuild itself yet."), true);
    }
    clearInterval(pollTimer);
    const started = Date.now();
    pollTimer = setInterval(async () => {
      let version = null;
      try { version = (await (await fetch("/version.json?t=" + Date.now(), { cache: "no-store" })).json()).version; } catch { /* mid-deploy */ }
      const done = version === id;
      if (done || Date.now() - started > 6 * 60 * 1000) {
        clearInterval(pollTimer);
        state.phase = "idle";
        if (done) { state.liveVersion = id; toast("Your changes are live"); } else toast("Still publishing. Check your site in a few minutes.");
        changed(); if (!$("#sheet").open) draw();
      }
    }, 5000);
  } catch (err) { state.phase = "idle"; changed(); draw(); toast(err.message, true); }
}
$("#preview").addEventListener("click", preview);
$("#publish").addEventListener("click", publish);

/* ================================================================== start */
async function signOut() {
  await api("logout", { method: "POST" }).catch(() => {});
  state.content = null;
  location.hash = "";
  location.reload();
}
async function start() {
  const session = await api("session");
  state.setup = session.setup;
  if (!session.signedIn) {
    $("#app").hidden = true; $("#login").hidden = false;
    const note = $("#login-setup");
    note.hidden = session.setup.password;
    if (!session.setup.password) note.textContent = session.setup.passwordTooShort ? `The admin password set on the host is too short, so nobody can sign in. It must be at least ${session.setup.passwordMin || 6} characters. Change ADMIN_PASSWORD, then redeploy.` : "The online admin is not switched on for this site.";
    $("#password").focus();
    return;
  }
  const data = await api("content");
  state.content = data.content; state.id = data.id; state.publishedId = data.publishedId;
  state.baseline = JSON.stringify(state.content);
  // bring back work that was not saved last time
  try {
    const kept = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    if (kept && kept.base === data.id && kept.content && JSON.stringify(kept.content) !== state.baseline) { state.content = kept.content; setTimeout(() => toast("Picked up where you left off"), 400); }
    else localStorage.removeItem(DRAFT_KEY);
  } catch { /* nothing kept */ }
  // make sure the optional sections exist, so older saved content still opens
  const c = state.content;
  c.site.notice = c.site.notice || { show: false, text: "", link: "" };
  c.home.upcoming = c.home.upcoming || { label: "Where I’ll be", heading: "Coming up", items: [] };
  c.home.reviews = c.home.reviews || { label: "Kind words", items: [] };
  c.home.weddings = c.home.weddings || { show: false, label: "", heading: "Weddings and engagements", text: "", photos: [], button: "Ask about a date" };
  if (JSON.stringify(c) !== state.baseline && !dirty()) state.baseline = JSON.stringify(c);
  try { state.liveVersion = (await (await fetch("/version.json?t=" + Date.now(), { cache: "no-store" })).json()).version; } catch { state.liveVersion = null; }
  await loadMessages();
  $("#login").hidden = true; $("#app").hidden = false;
  $("#brand").textContent = c.site.logoMain || "Admin";
  $("#preview").disabled = !canSave();
  arrive();
  changed();
  draw();
}
$("#login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#login-error").textContent = "";
  try { await api("login", { method: "POST", body: { password: $("#password").value } }); $("#password").value = ""; await start(); }
  catch (err) { $("#login-error").textContent = err.message; }
});
start().catch((err) => { document.body.prepend(h("p", { class: "notice", style: "margin:16px" }, "The admin could not start: " + err.message)); });
