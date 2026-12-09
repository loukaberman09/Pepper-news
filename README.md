# Pepper News

**Pepper News** is a bilingual (English and Québec French) static website: a "breaking news" style page about Pepper the raccoon, with links to the original sources for every story. It is a fan and story page. It is not a news network, not financial advice and not a charity.

| | English | Français |
|---|---|---|
| Production (Vercel) | <https://pepper-news-nu.vercel.app/> | <https://pepper-news-nu.vercel.app/fr/> |
| GitHub Pages copy | <https://thanoswon96-ai.github.io/Pepper-news/> | <https://thanoswon96-ai.github.io/Pepper-news/fr/> |

Official site: <https://peppertheraccooncto.com>

There is no database, no CMS and no build service. It is plain HTML, CSS and a little JavaScript, plus one small Node script (`tools/prerender.js`) that you run by hand.

---

## Quick start

```bash
git clone https://github.com/thanoswon96-ai/Pepper-news.git
cd Pepper-news
npx serve .            # or: python3 -m http.server 8000
```

Open the address it prints. French is at `/fr/`.

---

## Editing stories (`stories.json`)

`stories.json` is the single source of truth: the lead story, the timeline, watch cards, the "Latest" and "From the wires" lists, the tickers and the buy button. Every entry has an English and a French version. Step-by-step help is in **[HOW-TO-ADD-A-STORY.md](./HOW-TO-ADD-A-STORY.md)**; the editorial rules are in **[AGENTS.md](./AGENTS.md)**.

After you change `stories.json`, run the prerender (next section) and commit the result along with it.

## Prerender: `node tools/prerender.js`

The page is **prerendered**: the stories are written straight into `index.html` and `fr/index.html`, so search engines, social previews and visitors without JavaScript see every story. This is why the site stays fast and crawlable without a build step on the host.

```bash
node tools/prerender.js          # rewrite index.html, fr/index.html and sitemap.xml from stories.json
node tools/prerender.js --check  # change nothing; exit 1 if they are out of date (this is what CI runs)
```

It needs Node 18 or newer and no packages. It writes:

- every section that comes from `stories.json` (tickers, nav, lead, hot topics, watch cards, poster, timeline, latest, press, buy button);
- between the `prerender:head` markers in each page: canonical, `hreflang`, Open Graph and Twitter image tags, JSON-LD (`WebSite`, `Organization`, `WebPage` and an `ItemList` of `NewsArticle`), the preload for the top photo, a hash of `stories.json`, and the image manifest;
- `sitemap.xml`.

Do not edit those generated blocks by hand. The production address comes from `canonicalBase` in `stories.json`; change it there when a custom domain is added, then rerun the script and update `Sitemap:` in `robots.txt` and the URLs in `llms.txt`.

**What if someone edits `stories.json` and forgets to run it?** The page still works. The browser compares a hash of the live `stories.json` with the hash stored in the page; if they differ it redraws the sections from the fresh file (the old behaviour). If they match it does nothing, so there is no flash and no duplicate content. Search engines only see the new stories after the prerender is run and committed, and the **Check site** workflow fails until then.

## Images

The site serves **WebP only**. `stories.json` points at `images/<name>.webp` (for example `images/road.webp`). Next to it are smaller copies, `images/<name>-480.webp` and `images/<name>-800.webp`, which the prerender adds as `srcset`, together with `sizes`, `width` and `height`, so the page stays small and does not jump while loading. The original JPG or PNG files are not in the repo any more (they are still in the git history).

**Adding a new photo**

1. Keep the photo (JPG or PNG) in a folder outside the repo, for example `~/pepper-photos/new-photo.jpg`.
2. Run:
   ```bash
   pip install pillow            # one time
   python3 tools/optimize-images.py ~/pepper-photos/new-photo.jpg
   ```
   This writes `images/new-photo.webp` (max 1200 px wide), `images/new-photo-480.webp` and `images/new-photo-800.webp`.
3. In `stories.json` use `"image": "images/new-photo.webp"` and write an `imageAlt` in English and French that describes what is visible.
4. Run `node tools/prerender.js` and commit `stories.json`, the new WebP files and the regenerated pages. Do not commit the JPG.

The share image used for link previews is `images/og-image.jpg` (1200 × 630). It is not a story photo.

## Folder map

```
.
├── index.html, fr/index.html   the two pages (English and Québec French); generated parts are marked
├── stories.json                all stories and links, in both languages (edit this)
├── stories.js                  renders stories.json; used by the browser and by tools/prerender.js
├── styles.css                  the design (shares its look with peppertheraccooncto.com)
├── fonts/                      self-hosted Fraunces, Nunito and Oswald (woff2)
├── images/                     WebP photos (full size plus 480 and 800 px), logo and share image
├── 404.html                    not-found page (Vercel and GitHub Pages both serve it)
├── robots.txt, sitemap.xml, llms.txt
├── vercel.json                 security and cache headers for Vercel
├── favicon.ico, favicon-64.png, apple-touch-icon.png
├── tools/
│   ├── prerender.js            stories.json → HTML, JSON-LD and sitemap
│   ├── check-links.js          link, anchor and image check
│   └── optimize-images.py      turns a new photo into the WebP copies
├── .github/workflows/check.yml checks on every pull request
├── docs/                       markup templates and the source list
├── AGENTS.md, HOW-TO-ADD-A-STORY.md
├── .vercelignore               keeps repo-only files out of the Vercel deploy
└── _config.yml                 keeps repo-only files out of the GitHub Pages site
```

Paths in the pages are relative (`images/…`, `../images/…` on the French page), so the site works at the Vercel root and under `/Pepper-news/` on GitHub Pages.

---

## Deploys

It is a static site with nothing to build. Whatever is committed is what is served, minus the repo-only files listed below.

**Repo-only files** are `README.md`, `AGENTS.md`, `HOW-TO-ADD-A-STORY.md`, `docs/`, `tools/`, `.github/`, `.gitignore`, `.htmlvalidate.json`, `.vercelignore`, `_config.yml` and `vercel.json`. They stay in the repository but are not published:

- **Vercel** uses `.vercelignore` (same syntax as `.gitignore`). Files listed there are not uploaded, so they are not served. This works for a static deploy with no build step.
- **GitHub Pages** (deploy from branch `main`, folder `/`) has no ignore file of its own, and a `.nojekyll` file would switch its Jekyll step off. There is no `.nojekyll` here, so Pages runs Jekyll, and Jekyll leaves out the paths in the `exclude:` list of `_config.yml`. None of the site files uses Jekyll syntax (`{{` or `{%`), so the pages are copied unchanged.

`robots.txt` still disallows those paths as a second line of defence. After a deploy, check that a repo-only file such as `/AGENTS.md` returns 404.

**Vercel** (production, `pepper-news-nu.vercel.app`): connect the repository, framework preset **Other**, no build command, output directory `.` (the repository root). Every push to the production branch goes live. `vercel.json` adds the security headers and long cache times for `fonts/` and `images/`. HTML and `stories.json` are always revalidated, so a new story shows up right after a deploy.

**GitHub Pages**: Settings → Pages → deploy from branch `main`, folder `/ (root)`. The pages declare the Vercel address as canonical, so search engines treat the GitHub Pages copy as a duplicate and index the Vercel one. `vercel.json` is ignored there (GitHub Pages has no custom headers).

## Checks (`.github/workflows/check.yml`)

On every pull request and push to `main`, GitHub Actions runs the commands below (you can run the same ones locally). Nothing is deployed by the workflow.

| Step | Command |
|---|---|
| Prerender in sync | `node tools/prerender.js --check` |
| JSON and sitemap well formed | `node -e "JSON.parse(require('fs').readFileSync('stories.json','utf8'))"` |
| HTML validation | `npx html-validate@9 index.html fr/index.html 404.html` |
| Internal links, anchors, images | `node tools/check-links.js` |
| External links (warnings only) | `node tools/check-links.js --external` |

Some sites (DexScreener, news sites, social networks) answer scripts with 403 even when the page is fine, so those are reported as warnings.

---

## Notes for editors and coding agents

- Keep English and French in the same `stories.json` entry. Do not invent facts, quotes, amounts or dates.
- Do not change the `$PEPPER` contract address or the buy link without Louka's written OK.
- Keep the visual design as it is unless a change is asked for.
- Run `node tools/prerender.js` before committing any change to `stories.json`, an image or the head of a page.
