# TrackXpense website

Static site built with Astro. The hero is a three.js scene that loads after the page's words are on screen.

## Run it

```bash
npm install
npm run dev       # http://localhost:4321
npm run build     # output in dist/
npm run check     # type check
```

## Before going live

Fill the empty values in `src/site.config.json`. The legal pages and the footer read from there.

| Value | What goes there |
|---|---|
| `legalName` | The person or company that publishes the app, as on the Play listing |
| `registeredAddress` | A postal address where notices can be served |
| `grievanceOfficer` | The named person who answers complaints |
| `effectiveDate` | The day the pages go live, such as `5 January 2027` |
| `city` | The city whose courts apply (terms only) |
| `playStoreUrl` | Optional. Once set, "Tell me at launch" becomes "Get it on Google Play" |

A production deploy on Vercel **fails on purpose** while any of the first five is empty. Preview deploys work and show the blanks highlighted.

## Deploy on Vercel

1. Import the repository. If this folder is not the top of the repository, set **Root Directory** to `web`. Vercel detects Astro; nothing else to set.
2. Under Domains, add `trackxpense.co.in` as the main address and let `www` redirect to it.
3. Check both of these print a line:

```bash
curl -s https://trackxpense.co.in/privacy.html | grep -i "Privacy Policy"
curl -s https://trackxpense.co.in/delete-account.html | grep -i "Delete your account"
```

## Search engines

- The sitemap is built from the page list in `src/lib/site.ts` and served at https://trackxpense.co.in/sitemap.xml. `public/robots.txt` points to it.
- When the words on a page change, change its `updated` date in that list. Leave it alone otherwise.
- A new public page must be added to that list to be in the sitemap.
- Once the app is on Google Play with real ratings, app markup (`MobileApplication`, with price and rating) can be added in `src/pages/index.astro`. Google reports it as an error without both.

## Where things are

| Path | What |
|---|---|
| `src/content/legal/*.md` | Approved legal and home page text. Shown as written. Change it only with the app team |
| `src/components/` | One file per section of the home page |
| `src/scripts/hero-scene.ts` | The 3D hero |
| `public/3d/` | Hero textures, made from the app's screenshots, and the still pictures shown before or instead of the 3D |

The Gmail addendum is left out of this folder on purpose. It must not be published yet.
