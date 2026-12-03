# Lee's Photography

Portfolio site for Lee, a one-person photographer who shoots lowriders, Harleys, street cars and the cruises, meets, shows and burnouts around them.

Live at **www.leesphotography.com.au**, hosted on Vercel, which rebuilds the site whenever `main` is pushed.

The site has an admin for changing the words, photos, videos, order and colours without touching code. It runs on your own computer: **double-click `open-admin.bat`** in this folder (or run `npm run admin`). See [ADMIN-GUIDE.md](ADMIN-GUIDE.md) for how to use it. Nothing needs setting up on the hosting account.

The earlier site this one was converted from (a different person and brand) is kept on the `eddie` branch.

## How it fits together

The whole site is one content file. Six pages are generated from it.

| Piece | Where | What it does |
|---|---|---|
| Content | `content/site.json` | Every word, photo, video and setting. This file is what the live site shows. |
| Page generator | `lib/render.mjs` | Turns content into the six pages. Escapes everything it prints. |
| Build | `scripts/build.mjs` | Runs on every Vercel deploy and writes the pages into `dist/`. |
| Admin screens | `admin/` | Plain HTML, CSS and JavaScript. Edits the content in the browser. |
| Admin server | `scripts/dev.mjs`, `api/admin.js`, `api/preview.js` | Serves the site and admin on this computer: save drafts, preview, publish, history. |
| Publishing | `lib/local-publish.mjs` | Writes `content/site.json`, moves new uploads into `assets/uploads/`, commits those two paths and pushes to `main`. |
| Drafts | `.local-store/` (git-ignored) | Saved drafts, and files uploaded but not yet published. |
| Styles and behaviour | `css/style.css`, `js/main.js` | Unchanged by the admin, apart from the colours it can override. |

Pressing **Publish** in the admin is a git commit and push of the content, made for you. Vercel then rebuilds, which takes about a minute, and the admin shows "Live" when the live site reports the new version. Visitors only ever get static files.

Because publishing is a push, the computer running the admin needs git set up with permission to push to this repository, which it already has if you can push code from it.

## Working on it

```
npm run admin      # start the site and admin on this computer and open the admin
npm run dev        # the same, without opening a browser: http://localhost:4173 and /admin
npm run build      # write dist/ from content/site.json
```

The local server only answers on this computer, so there is no sign-in step. Set `LOCAL_PUBLISH_GIT=off` to make Publish stop after writing the files, if you want to commit by hand.

To make a new thing editable: add it to `content/site.json`, print it in `lib/render.mjs`, and add one line for it to the `SECTIONS` list in `admin/admin.js`.

### Running the admin online (optional, not set up)

The same admin can run on the live site at `/admin`, so it could be used from a phone or by someone without this folder. That needs three things on the Vercel project: a Blob store connected to it, an `ADMIN_PASSWORD` environment variable (ten characters or more), and a deploy hook for `main` saved as `DEPLOY_HOOK_URL`. Until those exist the live site does not ship the admin screens at all. That path keeps content in Blob storage (`lib/store.mjs`) and has not been tested against real storage.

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
7. **Email and phone.** None are on the site because none were supplied.
8. **Music in the videos.** The videos keep the audio they were posted with.

## Media

Originals go in `incoming/` (git-ignored, never published). The photos and videos the site launched with are in the repo:

- `assets/img/lee-NN.jpg` gallery size, `assets/img/full/lee-NN.jpg` viewer size, `assets/img/tall/lee-NN.jpg` vertical cuts of the landscape photos for the phone hero.
- `assets/video/*.mp4` full videos, `assets/video/preview/*.mp4` short muted loops for the autoplaying tiles, `assets/video/hero-halloween.mp4` the hero clip.

Anything added through the admin lands in `assets/uploads/` when you publish. The admin resizes photos in the browser (viewer size, gallery size, and a vertical cut for landscape photos). Videos are stored as they are and also serve as their own preview loop, so keep them short. GitHub refuses files of 100 MB and over.

## Design notes

Dark base with a street layer on top. Type is the Barlow family (Barlow Condensed for headlines, headings and buttons, Barlow for body text), which was drawn from number plates and road signs, plus UnifrakturCook (Old English, like Lee's own logo) for the wordmark and accent words. Colours are taken from his photos: road black, chrome white and one candy red. Red is a spot colour: the main button, rules, accent words. Over hero photos the accent word stays white so it reads on any picture. The street layer is one block at the bottom of `css/style.css`.

The hero plays its slides in the order set in the admin. On a wide screen a portrait photo (or the vertical clip) is shown whole on the right half over a blurred copy of itself; on a phone every slide fills the screen, using the vertical cut for landscape photos.

## Tech notes

- GSAP + ScrollTrigger, Lenis (set `SMOOTH_SCROLL = false` in `js/main.js` to turn it off) and SplitType are vendored in `js/vendor/`. Google Fonts is the only external dependency of the public site.
- `@vercel/blob` is the only npm dependency, and is only used if the admin is ever run online.
- Respects `prefers-reduced-motion` and works with JavaScript off.
- The `example/` folder (a reference site used for inspiration early on) is git-ignored on purpose. It is someone else's copyrighted website and must not be published.
