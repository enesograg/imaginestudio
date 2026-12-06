// Turns the site content (content/site.json, or whatever the admin last published) into the six pages.
// Pure functions, no I/O: the build script and the admin preview both call renderPage().
// Every piece of text from the content is escaped here, so nothing typed into the admin can inject markup.

export const PAGES = {
  index: "index.html",
  photos: "photos.html",
  videos: "videos.html",
  packages: "packages.html",
  about: "about.html",
  contact: "contact.html",
};

const LOOK_DEFAULTS = { accent: "#d3162a", accentHover: "#e8283c", accentBright: "#ff4b55", background: "#09090a", text: "#eef0f1" };
const FONTS_URL = "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600;700&family=Barlow+Condensed:wght@600;700;800&family=UnifrakturCook:wght@700&display=swap";
const PLAY_ICON = `<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`;

/* ---------- small helpers ---------- */
const str = (v) => (v === null || v === undefined ? "" : String(v));
export const esc = (v) => str(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const list = (v) => (Array.isArray(v) ? v : []);

/** Text with one or more *accent words*: escaped, then the starred parts become <em>. */
const accent = (v) => esc(v).replace(/\*([^*]+)\*/g, "<em>$1</em>");
/** The same, for the big statement line, where the accent word should not wrap away from the word before it. */
const accentKeep = (v) => accent(v).replace(/ (<em>)/, "&nbsp;$1");

/** Only relative paths and http(s), mailto and tel links are allowed through. */
export function safeUrl(v) {
  const s = str(v).trim();
  if (!s) return "";
  if (/^(https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith("//")) return "";
  return s;
}
const url = (v) => esc(safeUrl(v));
const color = (v, fallback) => (/^#[0-9a-f]{3,8}$/i.test(str(v).trim()) ? str(v).trim() : fallback);
const delay = (n) => (n ? ` data-delay="${Number(n.toFixed(2))}"` : "");
const instagramUrl = (c) => "https://instagram.com/" + encodeURIComponent(str(c.site.instagram).replace(/^@/, ""));

/* ---------- shared page chrome ---------- */
function head(c, key, o, extra = "") {
  const pageKey = { index: "home", photos: "photosPage", videos: "videosPage", packages: "servicesPage", about: "aboutPage", contact: "contactPage" }[key];
  const p = c[pageKey] || {};
  const base = str(c.site.url).replace(/\/+$/, "");
  const canonical = base + "/" + (key === "index" ? "" : PAGES[key]);
  const share = safeUrl(c.site.shareImage);
  const shareAbs = /^https?:/i.test(share) ? share : base + "/" + share.replace(/^\/+/, "");
  const look = { ...LOOK_DEFAULTS, ...(c.look || {}) };
  const changed = Object.keys(LOOK_DEFAULTS).some((k) => color(look[k], LOOK_DEFAULTS[k]).toLowerCase() !== LOOK_DEFAULTS[k]);
  const lookStyle = changed
    ? `\n  <style>:root{--accent:${color(look.accent, LOOK_DEFAULTS.accent)};--accent-hover:${color(look.accentHover, LOOK_DEFAULTS.accentHover)};--accent-bright:${color(look.accentBright, LOOK_DEFAULTS.accentBright)};--bg0:${color(look.background, LOOK_DEFAULTS.background)};--ink:${color(look.text, LOOK_DEFAULTS.text)}}</style>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">${o.baseHref ? `\n  <base href="${esc(o.baseHref)}">\n  <meta name="robots" content="noindex">` : ""}
  <title>${esc(p.seoTitle)}</title>
  <meta name="description" content="${esc(p.seoDescription)}">
  <link rel="canonical" href="${esc(canonical)}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="${esc(c.site.name)}">
  <meta property="og:title" content="${esc(p.seoTitle)}">
  <meta property="og:description" content="${esc(p.seoDescription)}">
  <meta property="og:url" content="${esc(canonical)}">
  <meta property="og:image" content="${esc(shareAbs)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="assets/img/favicon.svg" type="image/svg+xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="${FONTS_URL}" rel="stylesheet">${extra}
  <link rel="stylesheet" href="css/style.css">${lookStyle}
  <script>document.documentElement.classList.add("js");</script>
</head>
<body${noticeOf(c) ? ` class="has-notice"` : ""}>
`;
}

/** The optional one-line notice across the top of every page: { text, href } or null. */
function noticeOf(c) {
  const n = c.site && c.site.notice;
  if (!n || !n.show || !str(n.text).trim()) return null;
  return { text: str(n.text).trim(), href: safeUrl(n.link) };
}

function chrome(c, key, o) {
  const L = o.link;
  const on = (k, cls = "") => (k === key ? ` class="${cls ? cls + " " : ""}is-active"` : cls ? ` class="${cls}"` : "");
  const logo = `<a href="${L("index")}" class="logo"><b>${esc(c.site.logoMain)}</b><span>${esc(c.site.logoTag)}</span></a>`;
  const notice = noticeOf(c);
  const noticeBar = !notice ? "" : notice.href
    ? `\n  <a class="notice-bar" href="${esc(notice.href)}">${esc(notice.text)} <span class="arr">→</span></a>`
    : `\n  <div class="notice-bar">${esc(notice.text)}</div>`;
  const top = `${noticeBar}
  <div class="grain" aria-hidden="true"></div>
  <div class="cursor" aria-hidden="true"><span class="cursor-label"></span></div>

  <header class="nav">
    <div class="nav-inner">
      ${logo}
      <nav class="nav-links" aria-label="Main">
        <a href="${L("photos")}"${on("photos")}>Photos</a>
        <a href="${L("videos")}"${on("videos")}>Videos</a>
        <a href="${L("packages")}"${on("packages")}>Services</a>
        <a href="${L("about")}"${on("about")}>About</a>
        <a href="${L("contact")}"${on("contact", "nav-cta")}>${esc(c.site.navCta)}</a>
      </nav>
      <button class="burger" aria-label="Menu" aria-expanded="false"><span></span><span></span><span></span></button>
    </div>
  </header>

  <div class="mobile-menu">
    <a href="${L("index")}"${on("index")}>Home</a>
    <a href="${L("photos")}"${on("photos")}>Photos</a>
    <a href="${L("videos")}"${on("videos")}>Videos</a>
    <a href="${L("packages")}"${on("packages")}>Services</a>
    <a href="${L("about")}"${on("about")}>About</a>
    <a href="${L("contact")}"${on("contact")}>Contact</a>
    <div class="mobile-meta"><span>@${esc(str(c.site.instagram).replace(/^@/, ""))}</span><span>${esc(c.site.location)}</span></div>
  </div>
`;
  const email = str(c.site.email).trim();
  const phone = str(c.site.phone).trim();
  const bottom = `
  <footer class="footer">
    <div class="container">
      <div class="footer-main">
        <div class="footer-brand">
          ${logo}
          <p>${esc(c.site.footerText)}</p>
        </div>
        <div class="footer-col">
          <h5>Menu</h5>
          <a href="${L("photos")}">Photos</a>
          <a href="${L("videos")}">Videos</a>
          <a href="${L("packages")}">Services</a>
          <a href="${L("about")}">About</a>
          <a href="${L("contact")}">Contact</a>
        </div>
        <div class="footer-col">
          <h5>Contact</h5>
          <a href="${esc(instagramUrl(c))}" target="_blank" rel="noopener">Instagram</a>${email ? `\n          <a href="mailto:${esc(email)}">${esc(email)}</a>` : ""}${phone ? `\n          <a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a>` : ""}
          <a href="${L("contact")}">Enquiry form</a>
        </div>
      </div>
      <div class="footer-bottom">
        <span>© <span data-year>2026</span> ${esc(c.site.name)}</span>
        <span class="f-time">Local time <b data-time>--:--</b></span>
        <button class="up" data-scroll-top>Back to top ↑</button>
      </div>
      <div class="footer-mark" aria-hidden="true">${esc(c.site.logoMain)}</div>
    </div>
  </footer>

  <div class="lightbox" aria-hidden="true">
    <button class="lb-btn lb-close" aria-label="Close">✕</button>
    <button class="lb-btn lb-prev" aria-label="Previous">←</button>
    <button class="lb-btn lb-next" aria-label="Next">→</button>
    <div class="lightbox-stage">
      <div class="lb-media"></div>
      <div class="lightbox-cap"><span class="lb-title"></span><span class="lb-count"></span></div>
    </div>
  </div>

  <script src="js/vendor/gsap.min.js"></script>
  <script src="js/vendor/ScrollTrigger.min.js"></script>
  <script src="js/vendor/lenis.min.js"></script>
  <script src="js/vendor/split-type.min.js"></script>
  <script src="js/main.js"></script>
</body>
</html>
`;
  return { top, bottom };
}

function ctaBand(cta, o) {
  return `
    <section class="cta-band container">
      <div class="pinstripe" aria-hidden="true"><i></i></div>
      <h2 class="h-display" data-split>${accent(cta && cta.heading)}</h2>
      <a href="${o.link("contact")}" class="btn btn-solid" data-reveal>${esc(cta && cta.button)} <span class="arr">→</span></a>
    </section>`;
}

/** One vertical video tile. `card` adds the title and tags underneath (videos page); otherwise they sit on the tile. */
function reel(v, i, card) {
  const attrs = `data-lightbox data-video="${url(v.src)}" data-full="${url(v.poster)}" data-preview="${url(v.preview || v.src)}" data-title="${esc(v.title)}"`;
  const img = `<img src="${url(v.poster)}" alt="${esc(v.alt)}" loading="lazy" width="720" height="1280">`;
  const play = `<span class="reel-play" aria-hidden="true">${PLAY_ICON}</span>`;
  if (!card) {
    return `          <div class="reel" data-reveal${delay(i * 0.06)} ${attrs}>
            ${img}
            ${play}
            <span class="reel-cap"><b>${esc(v.title)}</b><span>${esc(v.tag)}</span></span>
          </div>`;
  }
  return `        <article class="reel-card" data-reveal${delay((i % 3) * 0.08)}>
          <div class="reel" ${attrs}>
            ${img}
            ${play}
          </div>
          <div class="film-info">
            <h3>${esc(v.title)}</h3>
            <div class="film-tags">${list(v.tags).map((t) => `<span>${esc(t)}</span>`).join("")}</div>
          </div>
        </article>`;
}

/* ---------- pages ---------- */
function indexPage(c, o) {
  const h = c.hero || {};
  const home = c.home || {};
  const photoById = new Map(list(c.photos).map((p) => [str(p.id), p]));
  const L = o.link;

  // hero slides, in the order they play: the first one is on screen at load
  const slides = [];
  for (const entry of list(h.slides)) {
    if (entry === "clip") {
      if (h.clip && safeUrl(h.clip.src)) slides.push({ clip: true });
    } else if (photoById.has(str(entry))) {
      slides.push({ photo: photoById.get(str(entry)) });
    }
  }
  const slideHtml = slides.map((s, i) => {
    const active = i === 0 ? " is-active" : "";
    if (s.clip) {
      return `        <div class="hero-slide is-video is-port${active}">
          <img class="hs-bg" src="${url(h.clip.poster)}" alt="">
          <video class="hs-fg" muted playsinline preload="metadata" poster="${url(h.clip.poster)}" src="${url(h.clip.src)}"></video>
        </div>`;
    }
    const p = s.photo;
    const land = Number(p.w) > Number(p.h);
    return `        <div class="hero-slide is-${land ? "land" : "port"}${p.shadeCorner ? " wm-bl" : ""}${active}" data-img="${url(p.full)}"${land && p.tall ? ` data-img-tall="${url(p.tall)}"` : ""} data-thumb="${url(p.thumb)}"></div>`;
  }).join("\n");

  // the show starts on a photo: fetch it early, the full frame on wide screens and the vertical cut on phones
  let preload = "";
  if (slides[0] && slides[0].photo) {
    const p = slides[0].photo;
    preload = `\n  <link rel="preload" as="image" href="${url(p.full)}" media="(min-aspect-ratio: 4/5)">\n  <link rel="preload" as="image" href="${url(Number(p.w) > Number(p.h) && p.tall ? p.tall : p.full)}" media="not all and (min-aspect-ratio: 4/5)">`;
  }

  const title = `<span class="hl">${accent(h.line1)}</span>${str(h.line2).trim() ? ` <span class="hl">${accent(h.line2)}</span>` : ""}`;
  const buttons = list(h.buttons).filter((b) => str(b.label).trim()).map((b) =>
    `            <a href="${url(b.href)}" class="btn${b.solid ? " btn-solid" : ""}">${esc(b.label)} <span class="arr">→</span></a>`).join("\n");

  const st = home.statement || {};
  const work = home.work || {};
  const features = list(work.features).filter((f) => photoById.has(str(f.photo))).map((f, i) => {
    const p = photoById.get(str(f.photo));
    const href = L("photos", f.category ? "#" + encodeURIComponent(f.category) : "");
    return `          <article class="feature" data-reveal>
            <a href="${href}" class="feature-media" style="--ar: ${Number(p.w) || 16} / ${Number(p.h) || 10}">
              <img src="${url(p.full)}" alt="${esc(p.alt)}" loading="lazy" width="${Number(p.w) || ""}" height="${Number(p.h) || ""}">
              <span class="feature-tag">${esc(f.tag)}</span>
            </a>
            <div class="feature-info">
              <span class="idx">/ ${String(i + 1).padStart(2, "0")}</span>
              <h3>${esc(f.title)}</h3>
              <p>${esc(f.text)}</p>
              <a class="link-line" href="${href}">${esc(f.linkLabel)} <span class="arr">→</span></a>
            </div>
          </article>`;
  }).join("\n\n");

  const marqueeRun = list(home.marquee).map((m, i) => `<span>${i % 2 === 0 ? `<b>${esc(m)}</b>` : esc(m)}</span><i>◆</i>`).join("");
  const vids = home.videos || {};
  const reels = list(c.videos).map((v, i) => reel(v, i, false)).join("\n");

  const sv = home.services || {};
  const cardDelays = [0, 0.1, 0.15, 0.2, 0.3];
  const cards = list(sv.cards).map((card, i) => `          <article class="service-card" data-reveal${delay(cardDelays[i] ?? 0.3)}>
            <img src="${url(card.image)}" alt="${esc(card.alt)}" loading="lazy">
            <div class="service-body">
              <span class="num">/ ${String(i + 1).padStart(2, "0")}</span>
              <h3>${esc(card.title)}</h3>
              <p>${esc(card.text)}</p>
              <div class="service-links">
                <a href="${L("packages", card.service ? "#" + encodeURIComponent(card.service) : "")}">Services</a>
                <a href="${L("photos", card.category ? "#" + encodeURIComponent(card.category) : "")}">Photos</a>
              </div>
            </div>
          </article>`).join("\n");

  const rv = home.reviews || {};
  const reviewItems = list(rv.items).filter((r) => str(r.quote).trim());
  const reviews = reviewItems.length ? `
    <!-- REVIEWS: only shown when there are real ones to quote -->
    <section class="section">
      <div class="container">
        <p class="label">${esc(rv.label)}</p>
        <div class="grid-2 mt-1">
${reviewItems.map((r, i) => `          <div class="quote-card" data-reveal${delay(i % 2 ? 0.12 : 0)}>
            <blockquote>“${esc(str(r.quote).replace(/^[“"]|[”"]$/g, ""))}”</blockquote>
            <cite><b>${esc(r.name)}</b>${str(r.detail).trim() ? ` · ${esc(r.detail)}` : ""}</cite>
          </div>`).join("\n")}
        </div>
      </div>
    </section>
` : "";

  const wd = home.weddings || {};
  const wdPhotos = list(wd.photos).filter((id) => photoById.has(str(id))).map((id, i) => {
    const p = photoById.get(str(id));
    return `          <figure data-reveal${delay(i * 0.1)} data-lightbox data-full="${url(p.full)}" data-title="${esc(p.title)}"><img src="${url(p.thumb)}" alt="${esc(p.alt)}" loading="lazy"></figure>`;
  }).join("\n");
  const weddings = wd.show && str(wd.heading).trim() ? `
    <!-- WEDDINGS AND ENGAGEMENTS: switched on and off in the admin -->
    <section class="section" id="weddings">
      <div class="container">
        <div class="head-row">
          <div>
            <p class="label">${esc(wd.label)}</p>
            <h2 class="h-xl" data-split>${accent(wd.heading)}</h2>
            ${str(wd.text).trim() ? `<p class="lead mt-1" data-reveal>${esc(wd.text)}</p>` : ""}
          </div>
          ${str(wd.button).trim() ? `<a href="${L("contact")}" class="link-line" data-reveal>${esc(wd.button)} <span class="arr">→</span></a>` : ""}
        </div>
${wdPhotos ? `        <div class="trio trio-row" data-gallery>
${wdPhotos}
        </div>` : ""}
      </div>
    </section>
` : "";

  const up = home.upcoming || {};
  const upItems = list(up.items).filter((u) => str(u.title).trim());
  const upcoming = upItems.length ? `
    <!-- UPCOMING: only shown when something is listed -->
    <section class="section">
      <div class="container">
        <p class="label">${esc(up.label)}</p>
        <h2 class="h-xl mb-2" data-split>${accent(up.heading)}</h2>
        <ul class="upcoming">
${upItems.map((u, i) => `          <li data-reveal${delay(Math.min(i, 4) * 0.06)}><span class="when">${esc(u.when)}</span><span class="what">${esc(u.title)}</span><span class="where">${esc(u.place)}</span></li>`).join("\n")}
        </ul>
      </div>
    </section>
` : "";

  const { top, bottom } = chrome(c, "index", o);
  return head(c, "index", o, preload) + `
  <div class="preloader" aria-hidden="true">
    <div class="preloader-word">${[...str(c.site.logoMain)].slice(0, 7).map((ch) => `<span>${esc(ch)}</span>`).join("")}</div>
  </div>
` + top + `
  <main>

    <!-- HERO: the slides play in the order they are listed. Phones use vertical cuts of the wide photos.
         Photo slides are filled in by js/main.js. -->
    <section class="hero">
      <div class="hero-media" aria-hidden="true">
${slideHtml}
      </div>
      <div class="hero-content">
        ${str(h.plate).trim() ? `<p class="hero-kicker plate" data-reveal data-delay="0.6">${esc(h.plate)}</p>` : ""}
        <h1 class="h-display hero-title" data-split data-split-delay="0.75">${title}</h1>
        <div class="hero-row">
          <div class="hero-actions" data-reveal data-delay="1.2">
${buttons}
          </div>
        </div>
      </div>
      <span class="scroll-cue" aria-hidden="true"></span>
    </section>

    <!-- STATEMENT -->
    <section class="section-lg">
      <div class="container statement">
        <p class="label">${esc(st.label)}</p>
        <h2 class="h-xl" data-split>${accentKeep(st.heading)}</h2>
        <p class="lead mt-1" data-reveal>${esc(st.lead)}</p>
        <p class="mt-1" data-reveal><a class="link-line" href="${L("about")}">${esc(st.linkLabel)} <span class="arr">→</span></a></p>
      </div>
    </section>

    <!-- SELECTED WORK -->
    <section class="section">
      <div class="container">
        <div class="head-row">
          <div>
            <p class="label">${esc(work.label)}</p>
            <h2 class="h-xl" data-split>${accent(work.heading)}</h2>
          </div>
          <a href="${L("photos")}" class="link-line" data-reveal>${esc(work.linkLabel)} <span class="arr">→</span></a>
        </div>

        <div class="feature-list">
${features}
        </div>
      </div>
    </section>

    <!-- MARQUEE -->
    <div class="marquee" aria-hidden="true">
      <div class="marquee-track">
        ${marqueeRun}
        ${marqueeRun}
      </div>
    </div>

    <!-- VIDEOS: vertical reels. A short muted loop plays in place, a click opens the full video with sound. -->
    <section class="section-lg">
      <div class="container">
        <div class="head-row">
          <div>
            <p class="label">${esc(vids.label)}</p>
            <h2 class="h-xl" data-split>${accent(vids.heading)}</h2>
          </div>
          <a href="${L("videos")}" class="link-line" data-reveal>${esc(vids.linkLabel)} <span class="arr">→</span></a>
        </div>

        <div class="reel-row" data-gallery>
${reels}
        </div>
      </div>
    </section>

    <!-- SERVICES -->
    <section class="section">
      <div class="container">
        <p class="label">${esc(sv.label)}</p>
        <h2 class="h-xl mb-2" data-split>${accent(sv.heading)}</h2>
        <div class="grid-services">
${cards}
        </div>
      </div>
    </section>
${weddings}${upcoming}${reviews}
    <!-- CTA -->${ctaBand(home.cta, o)}
  </main>
` + bottom;
}

function photosPage(c, o) {
  const pg = c.photosPage || {};
  const shown = list(c.photos).filter((p) => p.gallery !== false);
  const chips = [`        <button class="chip is-active" data-filter="all">All <sup>${shown.length}</sup></button>`]
    .concat(list(c.categories).map((cat) => {
      const n = shown.filter((p) => list(p.cats).includes(cat.key)).length;
      return `        <button class="chip" data-filter="${esc(cat.key)}">${esc(cat.label)} <sup>${n}</sup></button>`;
    })).join("\n");
  const items = shown.map((p) => `        <article class="work-item" data-cat="${esc(list(p.cats).join(" "))}" data-lightbox data-full="${url(p.full)}" data-title="${esc(p.title)}">
          <div class="work-media"><img src="${url(p.thumb)}" alt="${esc(p.alt)}" loading="lazy" width="${Number(p.w) || ""}" height="${Number(p.h) || ""}"></div>
          <div class="work-meta"><h3>${esc(p.title)}</h3><span>${esc(p.tag)}</span></div>
        </article>`).join("\n\n");
  const { top, bottom } = chrome(c, "photos", o);
  return head(c, "photos", o) + top + `
  <main>
    <section class="page-head container">
      <p class="label">${esc(pg.label)}</p>
      <h1 class="h-display" data-split>${accent(pg.heading)}</h1>
      <p class="lead" data-reveal>${esc(pg.lead)}</p>

      <div class="filters" data-reveal>
${chips}
      </div>
    </section>

    <section class="section container" data-gallery>
      <div class="work-grid">

${items}

      </div>
    </section>
${ctaBand(pg.cta, o)}
  </main>
` + bottom;
}

function videosPage(c, o) {
  const pg = c.videosPage || {};
  const { top, bottom } = chrome(c, "videos", o);
  return head(c, "videos", o) + top + `
  <main>
    <section class="page-head container">
      <p class="label">${esc(pg.label)}</p>
      <h1 class="h-display" data-split>${accent(pg.heading)}</h1>
      <p class="lead mb-2" data-reveal>${esc(pg.lead)}</p>
    </section>

    <!-- Each tile plays a short muted loop in place. A click opens the full video in the viewer. -->
    <section class="section container">
      <div class="reel-grid" data-gallery>

${list(c.videos).map((v, i) => reel(v, i, true)).join("\n\n")}

      </div>
    </section>
${ctaBand(pg.cta, o)}
  </main>
` + bottom;
}

function packagesPage(c, o) {
  const pg = c.servicesPage || {};
  const contact = o.link("contact");
  const blocks = list(pg.blocks).map((b) => `      <div class="svc-block" id="${esc(str(b.id).replace(/[^a-z0-9_-]/gi, ""))}">
        <div class="svc-head" data-reveal>
          <h2 class="h-lg">${esc(b.title)}</h2>
          <p class="dim">${esc(b.text)}</p>
          <a href="${contact}" class="btn">${esc(pg.quoteButton)} <span class="arr">→</span></a>
        </div>
        <ul class="pkg-list svc-list" data-reveal data-delay="0.08">
${list(b.items).map((it) => `          <li>${esc(it)}</li>`).join("\n")}
        </ul>
      </div>`).join("\n\n");
  const steps = list(pg.steps).map((s, i) => `        <div class="step" data-reveal${delay(i * 0.08)}>
          <span class="n">/ ${String(i + 1).padStart(2, "0")}</span>
          <h4>${esc(s.title)}</h4>
          <p>${esc(s.text)}</p>
        </div>`).join("\n");
  const faq = list(pg.faq).map((f) => `        <details>
          <summary>${esc(f.q)}</summary>
          <p>${esc(f.a)}</p>
        </details>`).join("\n");
  const { top, bottom } = chrome(c, "packages", o);
  return head(c, "packages", o) + top + `
  <main>
    <section class="page-head container">
      <p class="label">${esc(pg.label)}</p>
      <h1 class="h-display" data-split>${accent(pg.heading)}</h1>
      <p class="lead" data-reveal>${esc(pg.lead)}</p>
    </section>

    <section class="section container">

${blocks}
    </section>
${steps ? `
    <!-- HOW IT WORKS -->
    <section class="section container">
      <p class="label">${esc(pg.stepsLabel)}</p>
      <h2 class="h-lg mb-2" data-split>${esc(pg.stepsHeading)}</h2>
      <div class="steps">
${steps}
      </div>
    </section>
` : ""}${faq ? `
    <!-- FAQ -->
    <section class="section container">
      <p class="label">${esc(pg.faqLabel)}</p>
      <h2 class="h-lg mb-1" data-split>${esc(pg.faqHeading)}</h2>
      <div class="faq mt-1" data-reveal>
${faq}
      </div>
    </section>
` : ""}${ctaBand(pg.cta, o)}
  </main>
` + bottom;
}

function aboutPage(c, o) {
  const pg = c.aboutPage || {};
  const pt = pg.portrait || {};
  const photoById = new Map(list(c.photos).map((p) => [str(p.id), p]));
  const trio = list(pg.trio).filter((id) => photoById.has(str(id))).map((id, i) => {
    const p = photoById.get(str(id));
    return `        <figure data-reveal${delay(i * 0.1)} data-lightbox data-full="${url(p.full)}" data-title="${esc(p.title)}"><img src="${url(p.thumb)}" alt="${esc(p.alt)}" loading="lazy"></figure>`;
  }).join("\n");
  const { top, bottom } = chrome(c, "about", o);
  return head(c, "about", o) + top + `
  <main>
    <section class="page-head container">
      <p class="label">${esc(pg.label)}</p>
      <h1 class="h-display mb-2" data-split>${accent(pg.heading)}</h1>

      <div class="about-hero">
        <div>
          <div class="portrait-frame${pt.shape === "tall" ? "" : " square"}" data-reveal>
            <img src="${url(pt.image)}" alt="${esc(pt.alt)}">
          </div>${str(pt.credit).trim() ? `\n          <p class="credit">${esc(pt.credit)}</p>` : ""}
        </div>
        <div>
          <h2 class="h-lg mb-1" data-split>${esc(pg.storyHeading)}</h2>
          <p class="lead mb-1" data-reveal>${esc(pg.lead)}</p>
          <p data-reveal>${esc(pg.body)}</p>
          <p class="mt-1" data-reveal><a class="link-line" href="${o.link("contact")}">${esc(pg.linkLabel)} <span class="arr">→</span></a></p>
        </div>
      </div>
    </section>
${trio ? `
    <section class="section container">
      <div class="trio" data-gallery>
${trio}
      </div>
    </section>
` : ""}${list(pg.chips).length ? `
    <section class="section container">
      <p class="label">${esc(pg.chipsLabel)}</p>
      <div class="chips-row mt-1" data-reveal>
        ${list(pg.chips).map((ch) => `<span>${esc(ch)}</span>`).join("")}
      </div>
    </section>
` : ""}${ctaBand(pg.cta, o)}
  </main>
` + bottom;
}

function contactPage(c, o) {
  const pg = c.contactPage || {};
  const ig = esc(instagramUrl(c));
  const handle = esc(str(c.site.instagram).replace(/^@/, ""));
  const email = str(c.site.email).trim();
  const phone = str(c.site.phone).trim();
  const formId = str(c.site.formspreeId).trim().replace(/[^a-z0-9]/gi, "") || "YOUR_FORM_ID";
  // the note links its first mention of Instagram
  const note = esc(pg.note).replace("Instagram", `<a href="${ig}" target="_blank" rel="noopener">Instagram</a>`);
  const aside = [
    phone ? `          <div class="contact-item" data-reveal data-delay="0.04">
            <h4>Phone</h4>
            <a href="tel:${esc(phone.replace(/[^\d+]/g, ""))}">${esc(phone)}</a>
          </div>` : "",
    email ? `          <div class="contact-item" data-reveal data-delay="0.06">
            <h4>Email</h4>
            <a href="mailto:${esc(email)}">${esc(email)}</a>
          </div>` : "",
    `          <div class="contact-item" data-reveal data-delay="0.08">
            <h4>${esc(pg.basedLabel)}</h4>
            <p>${esc(pg.based)}</p>
          </div>`,
    `          <div class="contact-item" data-reveal data-delay="0.16">
            <h4>${esc(pg.shootLabel)}</h4>
            <p>${esc(pg.shoot)}</p>
          </div>`,
  ].filter(Boolean).join("\n");
  const { top, bottom } = chrome(c, "contact", o);
  return head(c, "contact", o) + top + `
  <main>
    <section class="page-head container">
      <p class="label">${esc(pg.label)}</p>
      <h1 class="h-display" data-split>${accent(pg.heading)}</h1>
      <p class="lead mb-2" data-reveal>${esc(pg.lead)}</p>
    </section>

    <section class="section container">
      <div class="contact-grid">
        <!-- The form works in three modes (see js/main.js). With no Formspree id and no data-mailto,
             it copies the enquiry so the visitor can paste it into an Instagram message. -->
        <form class="contact-form" action="https://formspree.io/f/${formId}" method="POST" data-mailto="${esc(email)}" data-instagram="${ig}"${o.inbox ? ` data-inbox="${esc(o.inbox)}"` : ""} data-reveal>
          <div class="field hp" aria-hidden="true"><label for="f-website">Leave this empty</label><input id="f-website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
          <div class="field-row">
            <div class="field">
              <label for="f-name">Your name</label>
              <input id="f-name" name="name" type="text" required autocomplete="name">
            </div>
            <div class="field">
              <label for="f-email">Email or Instagram</label>
              <input id="f-email" name="contact" type="text" required autocomplete="email">
            </div>
          </div>
          <div class="field-row">
            <div class="field">
              <label for="f-phone">Phone (optional)</label>
              <input id="f-phone" name="phone" type="tel" autocomplete="tel">
            </div>
            <div class="field">
              <label for="f-date">Date (if you have one)</label>
              <input id="f-date" name="date" type="date">
            </div>
          </div>
          <div class="field">
            <label for="f-service">What is it?</label>
            <select id="f-service" name="service" required>
              <option value="" selected disabled>Choose one</option>
${list(pg.options).map((op) => `              <option>${esc(op)}</option>`).join("\n")}
            </select>
          </div>
          <div class="field">
            <label for="f-message">The details</label>
            <textarea id="f-message" name="message" required placeholder="${esc(pg.messagePlaceholder)}"></textarea>
          </div>
          <button type="submit" class="btn btn-solid">${esc(pg.submitLabel)} <span class="arr">→</span></button>
          <p class="form-status" role="status" aria-live="polite"></p>
          <p class="form-note">${note}</p>
        </form>

        <aside class="contact-aside">
          <a class="ig-card big" href="${ig}" target="_blank" rel="noopener" data-reveal>
            <span class="h4">Instagram</span>
            <span class="handle">@${handle}</span>
            <span class="follow">Message me there →</span>
          </a>
${aside}
        </aside>
      </div>
    </section>
  </main>
` + bottom;
}

const RENDERERS = { index: indexPage, photos: photosPage, videos: videosPage, packages: packagesPage, about: aboutPage, contact: contactPage };

/**
 * Render one page.
 *   key      one of the keys of PAGES
 *   options  link(key, hash)  how to link to another page (defaults to the page's file name)
 *            baseHref         set for previews served from another path, so assets still resolve
 */
export function renderPage(content, key, options = {}) {
  if (!RENDERERS[key]) throw new Error("Unknown page: " + key);
  const o = { link: (k, hash = "") => PAGES[k] + hash, ...options };
  // Uploaded files are stored as blob:media/<file>. Where they are served from depends on who is rendering:
  // the build copies them into the site (media/<file>), the admin preview reads them through the admin.
  const media = o.media || ((pathname) => pathname);
  const resolve = (v) => {
    if (typeof v === "string") return v.startsWith("blob:media/") ? media(v.slice(5)) : v;
    if (Array.isArray(v)) return v.map(resolve);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolve(x)]));
    return v;
  };
  return RENDERERS[key](resolve(content), o);
}
