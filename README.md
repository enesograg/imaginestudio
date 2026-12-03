# Lee's Photography

Portfolio site for Lee, a one-person photographer who shoots lowriders, Harleys, street cars and the cruises, meets, shows and burnouts around them.

Live at **www.leesphotography.com.au**, hosted on Vercel. The site has an admin at **/admin** where the words, photos, videos, order and colours can be changed without touching code. See [ADMIN-GUIDE.md](ADMIN-GUIDE.md) for how to use it.

The earlier site this one was converted from (a different person and brand) is kept on the `eddie` branch.

## How it fits together

The whole site is one content object. Six pages are generated from it.

| Piece | Where | What it does |
|---|---|---|
| Seed content | `content/site.json` | Every word, photo, video and setting, as it stood when the admin was added. Used until something is published from the admin. |
| Page generator | `lib/render.mjs` | Turns content into the six pages. Escapes everything it prints. |
| Build | `scripts/build.mjs` | Runs on every Vercel deploy. Reads the newest published content and writes the pages into `dist/`. |
| Admin screens | `admin/` | Plain HTML, CSS and JavaScript. Edits the content object in the browser. |
| Admin server | `api/admin.js`, `api/preview.js` | Sign-in, save, publish, history, upload tokens, and the preview pages. |
| Storage | `lib/store.mjs` | Saved versions and uploaded media live in Vercel Blob. Every save is a new file, so nothing is overwritten and the list is the history. |
| Sign-in | `lib/auth.mjs` | One password and a signed cookie. |
| Styles and behaviour | `css/style.css`, `js/main.js` | Unchanged by the admin, apart from the colours it can override. |

Publishing saves the content, then calls a Vercel deploy hook. Vercel rebuilds the static pages from the new content, which takes about a minute. Visitors only ever get static files, so the public site does not depend on the admin or on storage being up.

**Once something has been published from the admin, that published content is what the site shows.** Editing `content/site.json` in the repo no longer changes the live site; make content changes in the admin. Code changes (layout, styles, new fields) still go through git as usual.

## One-time setup on Vercel

The admin is installed but stays switched off until these exist. Until then the site builds from `content/site.json` exactly as before, and `/admin` explains what is missing.

1. **Storage.** Project, Storage, create a Blob store and connect it to this project. This adds `BLOB_READ_WRITE_TOKEN`.
2. **Password.** Settings, Environment Variables, add `ADMIN_PASSWORD` (ten characters or more).
3. **Publishing.** Settings, Git, Deploy Hooks, create a hook for the `main` branch and add its address as `DEPLOY_HOOK_URL`.
4. Redeploy so the new settings take effect.

To change the password later, change `ADMIN_PASSWORD` and redeploy. That also signs everyone out.

## Working on it locally

```
npm install
npm run dev        # site at http://localhost:4173, admin at http://localhost:4173/admin
npm run build      # writes dist/ from content/site.json
```

`npm run dev` keeps saved content and uploads in `.local-store/` and never touches the live storage. Its admin password is `local-dev-password`.

To make a new thing editable: add it to `content/site.json`, print it in `lib/render.mjs`, and add one line for it to the `SECTIONS` list in `admin/admin.js`.

## Copy rules

These were set by the person who commissioned the site. The admin does not enforce them, so keep to them when editing.

- It is one person. First person "I", never "we", "our team" or "studio".
- Plain and humble. Captions and service lines are facts, not slogans.
- No prices, no package tiers, no promised numbers (photo counts, hours, turnaround).
- No em dashes.
- Reviews only when they are real. The reviews section on the home page stays hidden while its list is empty.

## Check these with Lee

Everything below was worked out from the photos and videos themselves, not confirmed by Lee. All of it can now be changed in the admin.

1. **Instagram handle.** `@leesphotography1` comes from a credit in one of the video file names.
2. **Location.** "Melbourne" and "around Victoria" come from landmarks and signs in the photos.
3. **About text.** Written from what the photos show. Lee should replace it with his own words.
4. **About photo.** It carries a JBP Media watermark and is credited on the page. It was assumed Lee is the one in the Lee's Photography hoodie.
5. **Place names in captions.** Bright, Docklands, Queenscliff, Tatura, Beacon Cove and The Bluestone Manor were read off signs and landmarks in the shots.
6. **Video credit.** "With @badgalmoto" on the Halloween night ride comes from that video's file name.
7. **Email and phone.** None are on the site because none were supplied.
8. **Music in the videos.** The videos keep the audio they were posted with.

## Media

Originals go in `incoming/` (git-ignored, never published). The photos and videos the site launched with are in the repo:

- `assets/img/lee-NN.jpg` gallery size, `assets/img/full/lee-NN.jpg` viewer size, `assets/img/tall/lee-NN.jpg` vertical cuts of the landscape photos for the phone hero.
- `assets/video/*.mp4` full videos, `assets/video/preview/*.mp4` short muted loops for the autoplaying tiles, `assets/video/hero-halloween.mp4` the hero clip.

Anything uploaded through the admin goes to Blob storage instead, and the content refers to it by its full address. The admin resizes photos in the browser (viewer size, gallery size, and a vertical cut for landscape photos). Videos are uploaded as they are and also serve as their own preview loop, so keep them short.

## Design notes

Dark base with a street layer on top. Type is the Barlow family (Barlow Condensed for headlines, headings and buttons, Barlow for body text), which was drawn from number plates and road signs, plus UnifrakturCook (Old English, like Lee's own logo) for the wordmark and accent words. Colours are taken from his photos: road black, chrome white and one candy red. Red is a spot colour: the main button, rules, accent words. Over hero photos the accent word stays white so it reads on any picture. The street layer is one block at the bottom of `css/style.css`.

The hero plays its slides in the order set in the admin. On a wide screen a portrait photo (or the vertical clip) is shown whole on the right half over a blurred copy of itself; on a phone every slide fills the screen, using the vertical cut for landscape photos.

## Tech notes

- GSAP + ScrollTrigger, Lenis (set `SMOOTH_SCROLL = false` in `js/main.js` to turn it off) and SplitType are vendored in `js/vendor/`. Google Fonts is the only external dependency of the public site.
- The admin loads Vercel's upload client from esm.sh when a file is uploaded. `@vercel/blob` is the only npm dependency.
- Respects `prefers-reduced-motion` and works with JavaScript off.
- The `example/` folder (a reference site used for inspiration early on) is git-ignored on purpose. It is someone else's copyrighted website and must not be published.
