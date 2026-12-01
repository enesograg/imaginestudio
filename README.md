# Lee's Photography

Portfolio site for Lee, a one-person photographer who shoots lowriders, Harleys, street cars and the cruises, meets, shows and burnouts around them. Static HTML/CSS/JS, no build step, deployable anywhere.

Live at **www.leesphotography.com.au**. The site is hosted on Vercel, which rebuilds it from the `main` branch on every push. The earlier site this one was converted from (a different person and brand) is kept on the `eddie` branch.

## Pages

| Page | File | What's on it |
|---|---|---|
| Home | `index.html` | Hero that shows a short clip and every photo in turn, short intro, four featured shoots, five vertical videos, what Lee shoots |
| Photos | `photos.html` | 27 photos in a masonry gallery (nothing cropped), filters for Lowriders / Bikes / Burnouts / Cruises / Night / Street cars, lightbox |
| Videos | `videos.html` | Five vertical videos. Each tile plays a short muted loop, a click opens the full video with sound |
| Services | `packages.html` | Plain lists of what Lee shoots, each ending in "Get a quote". How it works, a short FAQ |
| About | `about.html` | A few lines about Lee, a photo, three shots |
| Contact | `contact.html` | Instagram first, plus an enquiry form |

## Copy rules

These were set by the person who commissioned the site. Keep to them.

- It is one person. First person "I", never "we", "our team" or "studio".
- Plain and humble. Captions and service lines are facts, not slogans.
- No prices, no package tiers, no promised numbers (photo counts, hours, turnaround).
- No em dashes.
- No reviews until Lee has real ones to quote. Invented testimonials are not allowed on a business site.

## Check these with Lee before going live

Everything below was worked out from the photos and videos themselves, not confirmed by Lee.

1. **Instagram handle.** `@leesphotography1` comes from a credit in one of the video file names. It appears in every page footer, the mobile menu and the contact page.
2. **Location.** "Melbourne" and "around Victoria" come from landmarks and signs in the photos.
3. **About text.** Written from what the photos show. Lee should replace it with his own words.
4. **About photo.** `assets/img/lee-12.jpg` carries a JBP Media watermark and is credited on the page. It was assumed Lee is the one in the Lee's Photography hoodie. Swap it if that is wrong, or if JBP Media would rather it wasn't used.
5. **Place names in captions.** Bright, Docklands, Queenscliff, Tatura, Beacon Cove and The Bluestone Manor were read off signs and landmarks in the shots.
6. **Video credit.** "With @badgalmoto" on the Halloween night ride comes from that video's file name.
7. **Email and phone.** None are on the site because none were supplied.
8. **Music in the videos.** The videos keep the audio they were posted with. If that includes commercial music, Lee should decide whether he is happy to host it on his own site.

## Contact form

The form in `contact.html` picks its behaviour from its own attributes:

1. `action` has a real Formspree id: it posts normally. Create a form at [formspree.io](https://formspree.io) and replace `YOUR_FORM_ID`.
2. No Formspree id, but `data-mailto="lee@example.com"` is set: it opens the visitor's email app.
3. Neither (the current state): the button reads "Copy enquiry". It copies the message so the visitor can paste it into an Instagram message, and shows a link to Instagram.

## Media

Originals go in `incoming/` (git-ignored, never published). The site uses resized copies:

- `assets/img/lee-NN.jpg` are gallery size (long edge 1100 px).
- `assets/img/full/lee-NN.jpg` are lightbox size (long edge 2000 px).
- The hero opens on the photo marked `data-open` in `index.html` (Halloween at Docklands), then plays `assets/video/hero-halloween.mp4` (a silent seven second cut from the Halloween night ride, taken from the steadiest stretch of that video), then runs through every other photo. The order is the same on phones and wide screens.
- `assets/img/tall/lee-NN.jpg` are vertical (9:16) cuts of the landscape photos, used only in the hero on phones so every slide fills the screen. Each cut is centred on the car or bike. Portrait photos need no cut.
- Each hero photo is one `hero-slide` placeholder line in `index.html`. To add one, copy a line, set `is-land` or `is-port` to match the photo's shape, point `data-img` at the `full/` file and `data-thumb` at the gallery-size file, and for a landscape photo add `data-img-tall` with its vertical cut. The photo taken by JBP Media is left out of the hero because it is not Lee's shot.
- `assets/img/card-*.jpg` are crops for two of the "What I shoot" cards. `assets/img/poster-*.jpg` are video stills.
- `assets/video/*.mp4` are the full videos (720 px wide). `assets/video/preview/*.mp4` are short muted loops used for the autoplaying tiles.

To add a photo, copy a `work-item` block in `photos.html`, point it at the new files, set `data-cat` (one or more of `lowriders bikes burnouts cruises night streetcars`, separated by spaces) and update the counts on the filter chips.

To add a video, copy a `reel` block, and supply the full video, a short preview loop and a poster still.

## Design notes

Dark base with a street layer on top. Type is the Barlow family (Barlow Condensed for headlines, headings and buttons, Barlow for body text), which was drawn from number plates and road signs, plus UnifrakturCook (Old English, like Lee's own logo) for the wordmark and accent words. Colours are taken from his photos: road black `#09090a`, chrome white `#eef0f1` and one candy red, `#d3162a` for fills and rules and `#ff4b55` where red is small text. Red is a spot colour: the main button, rules, accent words. Over hero photos the accent word stays white so it reads on any picture. Hard-edged buttons and tags, a white number-plate tag in the hero, a pinstripe rule above the closing banner. The street layer is one block at the bottom of `css/style.css`.

## Tech notes

- GSAP + ScrollTrigger (reveals), Lenis (smooth scroll, set `SMOOTH_SCROLL = false` in `js/main.js` to turn it off) and SplitType (headline reveals) are vendored in `js/vendor/`. Google Fonts is the only external dependency.
- The hero show holds at most three pictures in memory, waits for the next one to load before fading, and pauses when the hero is scrolled out of view. On a wide screen a portrait photo (or the vertical clip) is shown whole on the right half over a blurred copy of itself. On a phone every slide fills the screen.
- Respects `prefers-reduced-motion` (no slideshow, no autoplaying loops, everything visible) and works with JavaScript off.

## View it locally

Open `index.html`, or serve the folder with any static server.

## Deploy

Push to `main`. Vercel picks it up and publishes it to www.leesphotography.com.au within a minute or so. There is no build step.

The link-preview tags in each page's `<head>` (`og:url`, `og:image`, `canonical`) use the full `https://www.leesphotography.com.au` address. Update them if the domain changes.

The `example/` folder (a reference site used for inspiration early on) is git-ignored on purpose. It is someone else's copyrighted website and must not be published.
