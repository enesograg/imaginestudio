# Running the site from the admin

Everything visitors see can be changed from the admin. No code.

## Opening it

In the project folder, double-click **open-admin.bat**. A black window appears and the admin opens in your browser. Leave the black window open while you work, and close it when you are done.

There is no password: the admin only works on the computer it is running on.

## The two buttons that matter

- **Preview** saves what you have as a draft and opens it as real pages in a new tab. The live site is not touched. Use it as often as you like.
- **Publish** puts your changes on the live site. It takes about a minute. The dot at the top turns green and says "Live" when it is done.

If you close the page with changes you have not saved, the browser warns you first.

## What's where

| Section | What it's for |
|---|---|
| **Overview** | What is live right now, and every earlier version. Load an old one to bring it back. |
| **Site details** | Business name, logo words, Instagram, email, phone, the footer line, the picture shown when a link is shared |
| **Colours** | The accent red, background and text colours |
| **Photos** | Every photo on the site: add, title, categorise, reorder, hide, remove |
| **Hero** | The opening screen: headline, buttons, the video clip, and the order of the slides |
| **Videos** | The vertical videos, and the wording on the Videos page |
| **Home page** | The intro, featured shoots, moving banner, "What I shoot" cards, reviews, closing banner |
| **Photos page** | The wording at the top of the Photos page |
| **Services page** | Services, "How it works", and the questions |
| **About page** | Your picture and your story |
| **Contact page** | The wording around the enquiry form |

## Photos

**Adding.** Drop photos onto the box, or click **choose files**. Straight off the camera is fine: they are resized in your browser before they upload. New photos land at the front of the list.

**Editing.** Click a photo.

- **Title** shows under the photo and in the viewer.
- **Small label** is the short word beside the title, like "Lowriders".
- **Description** says what is in the photo, for people using screen readers and for search engines. Write what you would say out loud: "Black lowrider on three wheels under palm trees".
- **Categories** decide which filter buttons show it.
- **Show on the Photos page**: untick to keep a photo for the hero or a feature without listing it in the gallery.
- **Phone crop** (wide photos only): on phones the hero shows a tall slice of a wide photo. Slide to choose which part, then press **Re-cut for phones**.
- **Darken the bottom left in the hero**: tick this when the photo's own watermark sits bottom left, so it does not clash with the headline.

**Order.** Drag a photo to move it. The order here is the order on the Photos page.

**Categories.** The list under the photos. Adding one adds a filter button.

## Hero

The **Slides** list plays top to bottom, then starts again. The first one is what people see when the page opens. Use the arrows to reorder, the cross to take one out, and the buttons underneath to add photos or the clip.

The **video clip** plays as one of the slides, silent. Keep it under about ten seconds and steady. Shaky footage looks bad at that size.

In the headline, put `*stars*` around a word to show it in the Old English accent style: `and *burnouts*`.

## Videos

**Upload a video**, then give it a title and labels. A still is grabbed from the video automatically; replace it under "Still shown before it plays" if it caught a poor frame.

Videos are uploaded as they are, and each one also plays silently on its tile. Short and already compressed (as exported for Instagram) is ideal. A long or very large file makes the home page slow to load.

## Reviews

Home page, Reviews. Only add real ones, in the client's own words. The section stays hidden while the list is empty.

## Contact details and the enquiry form

Site details. Leave email or phone empty and it is simply not shown.

The enquiry form works in three ways, depending on what you have filled in:

1. With a **Formspree form id** (free at formspree.io), the form emails you.
2. With no form id but an **email address**, it opens the visitor's own email app with the message written.
3. With neither, it copies the message so the visitor can paste it into an Instagram message.

## House rules for the wording

- It is one person: "I", not "we".
- Plain facts, no sales talk.
- No prices, no packages, no promised numbers.
- No long dashes.

## If something goes wrong

- **A change looks wrong on the live site.** Overview, find the version from before, **Load**, then **Publish**.
- **"Saved, but it could not be pushed"** means the computer could not reach GitHub. Check the internet connection and press Publish again.
- **Published, but the site has not changed after a few minutes.** Hard refresh the page first (Ctrl+Shift+R). If it is still old, publish again.
- **The admin will not open.** Make sure the black window from open-admin.bat is still open. If it closed, double-click the file again.
