# Island Breeze Seniors Day Program — Website

Hand-written static site for Island Breeze Seniors Day Program (Markham, ON). Plain HTML/CSS/JS, no framework, no build step.

```
content/site-content.json   editable content (monthly calendar, milestones, FAQ, partners)
scripts/                    render-content.mjs, optimize-images.mjs (dev tools, no deps), make-calendar-pdf.mjs (dev tool, needs Playwright)
docs/content-checklist.md   sources + open questions (not published)
public/
  index.html        the whole site (single page)
  styles.css        design tokens, layout, components, motion (reduced-motion safe)
  main.js           menu, scroll reveal, scroll-spy, lazy map, contact form, Join Now panel, calendar (today, next program, print, add to calendar), (retired) scripted Help assistant
  data/faq.json     knowledge for the retired scripted Help assistant (unused)
  data/calendar.json generated from the content file: the calendar data the page and the chat assistant read
  calendar/         the monthly calendar as a one-page printable PDF (made by scripts/make-calendar-pdf.mjs)
  thanks.html       no-JS form landing page
  404.html          real 404 (stops Pages serving the home page for missing URLs)
  robots.txt, sitemap.xml, _headers
  fonts/            self-hosted Atkinson Hyperlegible (SIL OFL), used for headings and text
  img/              og-image.jpg (1200x630 share image) + optimized photos
  logo.png / logo-600.png / logo-*.webp   the organization's own logo (transparent background)
  favicon-32.png, icon-192.png, apple-touch-icon.png   the logo's sun, cut from the same image
wrangler.toml       pages_build_output_dir = ./public
```

## Cloudflare Pages build configuration

| Setting | Value |
|---|---|
| Framework preset | None |
| Build command | *(leave empty)* |
| Build output directory | `public` |
| Root directory | *(leave empty — repo root)* |
| Production branch | `main` |

CLI alternative: `npx wrangler pages deploy public --project-name island-breeze-seniors`

## Each month: the program calendar

1. In `content/site-content.json`, under `calendar.months`, replace the old month with the new one (copy its shape): `id` (`2027-02`), `title`, `pdf` (`calendar/february-2027.pdf`), and one line per program day under `events`: `date`, `kind`, `start` and `end` in 24-hour time. Optional: `"note"` for a short extra line ("Free smoothie", "Presented by ..."), `"noteIcon"` for a small picture beside it, and `"venue": "milliken"` (or a new venue under `calendar.venues`) when an event isn't in the Amenity Room. Days without a line show as "No program". Holidays go under `observances`.
2. New kind of event? Add it under `calendar.kinds` with a name, an icon id (the colour `p-...` pictures in the sprite in `index.html`), an accent (`palm`, `ocean`, `sunset`, `pink`, `grape`, `teal`) and a one-line description. Put anything important from the `note` in the description too (free food, presenter): the chat assistant reads the description, not the note.
3. Run `node scripts/render-content.mjs`.
4. Run `node scripts/make-calendar-pdf.mjs` to make the PDF download. It's the same page the **Print** button prints. Check that it's one page, and delete last month's PDF.
5. Optional: a poster under the calendar (`flyer`: base, w, h, alt; files `public/img/<base>-800.{webp,jpg}` and `<base>-<width>.{webp,jpg}`) or a holiday closure (`closed`: from, to, label, returns). The Monday rule (no program on statutory holidays) is `calendar.mondayRule`. Run the render script again after either.

That rebuilds the month grid and phone list, the "Every Monday…" cards, the special event cards, the hero's "Times", the "When are the programs?" FAQ answer, the Event structured data for Google, and `public/data/calendar.json`, which the chat assistant reads live to answer questions like "what's on Tuesday?". The page shows the first month that hasn't ended yet. On the live page, `main.js` marks today and past days (Toronto time), shows the next program with **Add to my calendar** (.ics) and **Directions**, folds away past weeks on phones, and prints just the calendar on one landscape page.

## Updating content (milestones, FAQ, partners)

The past activities (`activityGroups`) and the 2026 project (`featuredProject`) are still kept in the content file for the Help assistant and future use, but the home page no longer shows a section for them (removed at the client's request, Nov 2026).

All of it lives in **`content/site-content.json`**. After editing:

```bash
node scripts/render-content.mjs
```

This rewrites the marked blocks (`<!-- @content:NAME -->`) in `public/index.html`. It has no dependencies and the output is committed, so Cloudflare Pages still needs no build step. Only add facts that have a source or come from the owner. `docs/content-checklist.md` tracks what's verified and what's still open.

### Partner logos

The grid in "Our story so far" comes from `partners` in the content file. To add one (GHSI is still to come):

1. `npm i --no-save sharp`, then `node scripts/optimize-logos.mjs "GHSI Logo.png" ghsi`
2. Add `{ "name": "...", "base": "ghsi", "w": ..., "h": ... }` (the script prints the size) and run `node scripts/render-content.mjs`.

## Contact form (Web3Forms)

The contact form, the Join Now form and the chat assistant's call-back requests all send through **Web3Forms** (`https://api.web3forms.com/submit`) to **islandbreezeseniors@gmail.com**. FormSubmit was dropped in Dec 2026 after it began timing out and returning "Server Error".

- **The access key decides the inbox.** It's the hidden `access_key` field at the top of the contact form in `public/index.html`. Every other form reads it from there, so it's one edit. To get or replace one, enter the inbox address at web3forms.com; the key is emailed to that inbox. The key is meant to be public, so it can sit in the page.
- Until a real key is in place, the forms don't try to send. Visitors get the phone number and a **"send it by email instead"** link, with their message already filled in.
- Visitors choose **"Call me back"** (phone required, email optional) or **"Email me"** (email required). An email address they give becomes the reply-to.
- A success message appears only when Web3Forms replies `success: true`. Any other reply, a network failure, or no answer within **15 seconds** shows the phone number and the email link instead, so the button never hangs on "Sending…".
- Spam: a hidden `botcheck` field (bots fill it in, people don't). Free plan: 250 messages a month.
- Without JavaScript, the form posts directly and Web3Forms redirects to `thanks.html`.

## Join Now panel and chat assistant

- **Join Now** (header) opens a panel: Call, Email, or Send a message. Without JavaScript it's a link to the contact form.
- **Ask a question** (bottom-right) is `public/chat-widget.js`, an AI chat assistant (Nov 2026). It replaced the scripted Help assistant described below. The widget calls the `ib-chat` Supabase Edge Function (project "Physio & TheLuxs", tables prefixed `ib_`), which answers only from the Island Breeze knowledge file plus the live `data/calendar.json`, so a new month's calendar reaches the bot as soon as it's published. Knowledge changes go through the Teach page (`train.html`, kept outside this repo with the backend source in `../island-breeze-chatbot/`), not this repo.
- Call-back requests the bot collects are saved in Supabase (`ib_leads`) and also emailed through the contact form's Web3Forms endpoint and key (read from `#contact-form`, so on pages without that form only the Supabase copy exists).
- The widget tells visitors their messages go to an AI service and are saved. Keep that notice accurate.

### Old scripted Help assistant (retired)

Its markup was removed from `index.html`; its code in `main.js` and `data/faq.json` remain but do nothing without the markup. To bring it back, restore the `help-launcher` button and `help-panel` dialog from git history.

- **Help** (bottom-right) was a *scripted* assistant, not an AI, so it never invents facts. It knows about 70 topics (owner, location and room, directions, joining, cost, caregivers, every calendar event, past activities, partners and more) from `public/data/faq.json`, and answers schedule questions live from `data/calendar.json` ("what's on Wednesday?", "when is bingo?", "this week", "November 18", "today").
- Typos are fine: about 300 common misspellings are fixed first ("loction", "excercise", "wensday", "Charmain"), and any remaining word within one or two letters of a keyword (including swapped letters) still matches. Words it already knows are never treated as typos of other words.
- When it isn't sure, it says so and offers Call / Email / Send a message, plus "You might also ask" suggestions. No tracking, cookies or third-party scripts; nothing is stored.
- To add an answer, add an entry to `faq.json` (`q`, `keywords`, `answer`). Only add facts that are on the site or confirmed by the owner.
- Both forms send through the **same Web3Forms endpoint and access key as the main contact form**. They read both from that form, so changing the recipient is one edit.

## Images

`scripts/optimize-images.mjs` turns a source image into `public/img/<name>-{800,1280}.{webp,jpg}` using Playwright's Chromium (the 1280 size is skipped for small sources, so nothing is upscaled):

```bash
node scripts/optimize-images.mjs incoming/bingo.jpg photo-bingo
node scripts/render-content.mjs
```

Photos are listed under `photos` in the content file (file base, alt text, caption, proportions, optional crop position). Then:
- `galleryGroups` sets the sections, photos and order on the Gallery page (`public/gallery.html`). To add a photo, put its key in a group; to add a section, add a group with an `id`, `title` and `photos`.
- `galleryPreview` sets the photos on the home page, above the "See all photos" button. Three fit best.
- `photoSlots` sets where photos appear elsewhere: hero arch, activity groups (by group id), joining, about, story and the call band.

A photo appears only once its files exist, so there are never empty placeholders. The current photos were supplied by the owner in October 2026, with consent confirmed, and lightly colour-corrected and sharpened before optimizing.

Five more were added in January 2027 (Christmas lunch, birthday, bowling, dental talk), with consent confirmed. Text stickers were cropped off and the words moved into captions. Captions don't name members.

On the Gallery page, photos are shown whole, never cropped (`w` and `h` must match the file's shape). Tapping one opens a full-screen viewer with Previous, Next and Close; arrow keys, Escape and swiping work too. Without JavaScript, each photo links to its full-size file.

## Logo

The site uses the organization's own logo, exactly as supplied (Nov 2026): sun over the sea, palm-tree "I", "Island Breeze / Seniors Day Program" and "Where Every Senior Matters". The white background was made transparent without redrawing anything, so it sits on the sand-coloured header and on a sand plaque in the footer. The favicons are the logo's sun, cut from the same image. To replace it, export a new transparent PNG at the same names (`logo.png`, `logo-600.png`, `logo-600.webp`, `logo-400.webp`).

## Before launch — owner questions

See `docs/content-checklist.md` (section "Unresolved").

## Moving islandbreezeseniors.ca to this site

1. In Cloudflare Pages → the project → **Custom domains**, add `islandbreezeseniors.ca` and `www.islandbreezeseniors.ca`.
2. **Check for email first.** In GoDaddy DNS, note any MX, TXT (SPF/DKIM) and CNAME records. If they exist, the domain has email and those records must be copied exactly.
3. Either (a) move DNS to Cloudflare: add the domain to Cloudflare (free plan), check every imported record against GoDaddy, then change the nameservers at GoDaddy to the two Cloudflare ones; or (b) keep DNS at GoDaddy and add the CNAME records Cloudflare Pages shows you. Option (a) is simpler and required for the bare `islandbreezeseniors.ca`.
4. Cancel the GoDaddy Website Builder plan only after the new site loads on the domain. Keep the domain registration itself.
5. In `index.html`, `robots.txt` and `sitemap.xml`, replace `https://island-breeze-seniors.pages.dev/` with `https://islandbreezeseniors.ca/` (canonical, og:url, og:image, JSON-LD, sitemap).
6. Redirect `island-breeze-seniors.pages.dev` to the .ca with a Cloudflare **Bulk Redirect** (301, preserve path).
7. Add the .ca to Google Search Console and submit `sitemap.xml`.

## Google Business Profile (biggest local-search win)

1. Go to business.google.com and sign in with the organization's Google account (islandbreezeseniors@gmail.com).
2. Search for "Island Breeze Seniors Day Program". Claim it if a listing exists; otherwise create one.
3. Category: **Senior citizen center** (add *Non-profit organization* as secondary).
4. Address: 4460 14th Avenue, Unit 314, Markham, ON L3R 1H1. Phone 416-319-7763. Website: the site URL.
5. Verify: Google offers video, phone/SMS, or a postcard. The owner (or someone on site) must do it.
6. After verification: add hours (once confirmed), description, photos (with consent), and post events like the Monday crochet class.
7. Ask happy members and families for Google reviews.
