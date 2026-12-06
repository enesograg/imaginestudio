# Lee's Photography

Portfolio site for Lee, a one-person photographer who shoots lowriders, Harleys, street cars and the cruises, meets, shows and burnouts around them.

Live at **www.leesphotography.com.au**, hosted on Vercel, which rebuilds the site whenever `main` is pushed.

The site has an admin at **www.leesphotography.com.au/admin** for changing the words, photos, videos, order and colours, reading enquiries, and posting a notice or upcoming dates, all without touching code. It is laid out for a phone first (tabs along the bottom, a big add button) and becomes a sidebar layout on a computer. See [ADMIN-GUIDE.md](ADMIN-GUIDE.md) for how to use it.

The earlier site this one was converted from (a different person and brand) is kept on the `eddie` branch.

## How it fits together

The whole site is one content object. Six pages are generated from it.

| Piece | Where | What it does |
|---|---|---|
| Starting content | `content/site.json` | Every word, photo, video and setting the site launched with. Used until something is published from the admin. |
| Page generator | `lib/render.mjs` | Turns content into the six pages. Escapes everything it prints. |
| Build | `scripts/build.mjs` | Runs on every Vercel deploy: takes the newest published content, copies its uploaded media into the site, writes the pages into `dist/`. |
| Admin screens | `admin/` | Plain HTML, CSS and JavaScript. Edits the content in the browser. |
| Admin server | `api/admin.js`, `api/preview.js` | Sign-in, save drafts, preview, publish, history, uploads, messages. |
| Enquiries | `api/enquiry.js` | Receives the contact form and files it for the admin's Messages screen. |
| Storage | `lib/store.mjs` | Saved versions, uploaded media and enquiries, in a private Vercel Blob store. |
| Styles and behaviour | `css/style.css`, `js/main.js` | Unchanged by the admin, apart from the colours it can override. |

Pressing **Publish** saves a new version of the content and calls a Vercel deploy hook. The rebuild takes about a minute, and the admin shows the site as live when `/version.json` reports the new version. Visitors only ever get static files.

Once anything has been published from the admin, **storage is the source of truth** and `content/site.json` is no longer what the live site shows. Code changes still deploy by pushing to `main` as before.

### What the hosting project needs

All of this is already set on the Vercel project. It is listed so it can be recreated.

| Setting | Purpose |
|---|---|
| A Blob store connected to the project (private access) | Gives the functions and the build `BLOB_STORE_ID`. No read-write token is used. |
| `ADMIN_PASSWORD` (Production, six characters or more) | The admin's one password. Without it the build leaves the admin screens out entirely. After eight wrong tries in fifteen minutes, sign-in is refused until they age out. |
| `DEPLOY_HOOK_URL` (Production) | A deploy hook for `main`. Publish calls it. |

The store is private, so nothing in it has a public address. Content refers to an upload as `blob:media/<file>`; the build copies those files into `dist/media/`, and the admin and previews read them through `/api/admin/media`. Photos go through the admin's own server; larger files (videos) go straight from the browser to storage using a one-time address the server hands out (`mediaUploadTicket` in `lib/store.mjs`).

Enquiries are stored one file each under `enquiries/`, encrypted on top of the store being private. The form has a hidden field and a minimum time on the page to turn away bots, and a per-visitor limit.

`/api/selftest` runs a storage round trip. It only answers on preview deployments.

## Working on it

```
npm run dev        # the site and the admin on this computer: http://localhost:4173 and /admin
npm run admin      # the same, and opens the admin in a browser (open-admin.bat does this)
npm run build      # write dist/
npm run shots      # retake the pictures the admin shows above its fields (needs Chrome)
```

The local server only answers on this computer, so there is no sign-in step. It keeps drafts and uploads in `.local-store/` (git-ignored) and cannot reach the live storage. Its Publish button writes `content/site.json`, moves uploads into `assets/uploads/`, commits those paths and pushes to `main` (`lib/local-publish.mjs`); set `LOCAL_PUBLISH_GIT=off` to stop before the commit. That only changes the live site while nothing has been published from the online admin. After that it is for development, and the local admin says so on its Home screen.

To make a new thing editable: add it to the content, print it in `lib/render.mjs`, and add one line for it to the `SECTIONS` list in `admin/admin.js`.

The admin shows a picture of the matching part of the site above the fields that edit it. Those are plain image files in `admin/shots/`, taken by `scripts/admin-shots.mjs` from the starting content, and named by the `shot` value on a section or card in `SECTIONS`. They do not follow later content changes; run `npm run shots` and commit the result after changing the design. The admin itself uses a white theme with the site's red as its one accent; the public site is unchanged.

## Copy rules

These were set by the person who commissioned the site. The admin does not enforce them, so keep to them when editing.

- It is one person. First person "I", never "we", "our team" or "studio".
- Plain and humble. Captions and service lines are facts, not slogans.
- No prices, no package tiers, no promised numbers (photo counts, hours, turnaround).
- No em dashes.
- Reviews only when they are real. The reviews section on the home page stays hidden while its list is empty.

## Check these with Lee

Everything below was worked out from the photos and videos themselves, not confirmed by Lee. All of it can be changed in the admin.

1. **Instagram handle.** `@leesphotography1` comes from a credit in one of the video file names.
2. **Location.** "Melbourne" and "around Victoria" come from landmarks and signs in the photos.
3. **About text.** Written from what the photos show. Lee should replace it with his own words.
4. **About photo.** It carries a JBP Media watermark and is credited on the page. It was assumed Lee is the one in the Lee's Photography hoodie.
5. **Place names in captions.** Bright, Docklands, Queenscliff, Tatura, Beacon Cove and The Bluestone Manor were read off signs and landmarks in the shots.
6. **Video credit.** "With @badgalmoto" on the Halloween night ride comes from that video's file name.
7. **Email and phone.** None are on the site because none were supplied. Enquiries from the contact form go to the admin's Messages screen.
8. **Music in the videos.** The videos keep the audio they were posted with.

## Media

Originals go in `incoming/` (git-ignored, never published). The photos and videos the site launched with are in the repo:

- `assets/img/lee-NN.jpg` gallery size, `assets/img/full/lee-NN.jpg` viewer size, `assets/img/tall/lee-NN.jpg` vertical cuts of the landscape photos for the phone hero.
- `assets/video/*.mp4` full videos, `assets/video/preview/*.mp4` short muted loops for the autoplaying tiles, `assets/video/hero-halloween.mp4` the hero clip.

Anything added through the admin is kept in storage and copied into the site when it is built. The admin resizes photos in the browser (viewer size, gallery size, and a vertical cut for landscape photos). Videos are stored as they are, up to 200 MB, and also serve as their own preview loop, so keep them short.

## Design notes

Dark base with a street layer on top. Type is the Barlow family (Barlow Condensed for headlines, headings and buttons, Barlow for body text), which was drawn from number plates and road signs, plus UnifrakturCook (Old English, like Lee's own logo) for the wordmark and accent words. Colours are taken from his photos: road black, chrome white and one candy red. Red is a spot colour: the main button, rules, accent words. Over hero photos the accent word stays white so it reads on any picture. The street layer is one block at the bottom of `css/style.css`.

The hero plays its slides in the order set in the admin. On a wide screen a portrait photo (or the vertical clip) is shown whole on the right half over a blurred copy of itself; on a phone every slide fills the screen, using the vertical cut for landscape photos.

## Tech notes

- GSAP + ScrollTrigger, Lenis (set `SMOOTH_SCROLL = false` in `js/main.js` to turn it off) and SplitType are vendored in `js/vendor/`. Google Fonts is the only external dependency of the public site.
- `@vercel/blob` is the only npm dependency. The admin page itself loads no outside code.
- Respects `prefers-reduced-motion` and works with JavaScript off.
- The `example/` folder (a reference site used for inspiration early on) is git-ignored on purpose. It is someone else's copyrighted website and must not be published.
