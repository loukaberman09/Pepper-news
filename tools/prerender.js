#!/usr/bin/env node
/* Pepper News prerender. No dependencies, no build output: it rewrites the files that are committed.
 *
 *   node tools/prerender.js          write the prerendered HTML (index.html, fr/index.html) and sitemap.xml
 *   node tools/prerender.js --check  change nothing; exit 1 if the committed files are out of date
 *
 * stories.json stays the single source of truth. This script runs the same render code the browser uses
 * (stories.js) and writes the result into the page, so crawlers and visitors without JavaScript get every story.
 * It also writes, between the "prerender:head" markers in each page's <head>: canonical + hreflang + share-image
 * tags, the JSON-LD, the hero image preload, a hash of stories.json and the image manifest.
 * Run it again after every change to stories.json, to an image in images/, or to the SITE address below.
 */
"use strict";
const fs = require("fs");
const path = require("path");
const lib = require("../stories.js");

const ROOT = path.resolve(__dirname, "..");
const jsonText = fs.readFileSync(path.join(ROOT, "stories.json"), "utf8");
const data = JSON.parse(jsonText);
const SITE = String(data.canonicalBase || "https://pepper-news-nu.vercel.app").replace(/\/+$/, ""); // set "canonicalBase" in stories.json when a custom domain is added
const PAGES = [
  { lang: "en", file: "index.html", url: SITE + "/", locale: "en-CA" },
  { lang: "fr", file: "fr/index.html", url: SITE + "/fr/", locale: "fr-CA" }
];
const check = process.argv.includes("--check");

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(ROOT, rel));
let stale = [];
function write(rel, text) {
  const old = exists(rel) ? read(rel) : null;
  if (old === text) return;
  if (check) { stale.push(rel); return; }
  fs.writeFileSync(path.join(ROOT, rel), text);
  console.log("wrote " + rel);
}

/* ---- image sizes, read straight from the file headers ---- */
function imageSize(rel) {
  if (!exists(rel)) return null;
  const b = fs.readFileSync(path.join(ROOT, rel));
  if (b.toString("latin1", 0, 4) === "RIFF" && b.toString("latin1", 8, 12) === "WEBP") {
    const kind = b.toString("latin1", 12, 16);
    if (kind === "VP8 ") return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    if (kind === "VP8L") { const v = b.readUInt32LE(21); return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 }; }
    if (kind === "VP8X") return { w: b.readUIntLE(24, 3) + 1, h: b.readUIntLE(27, 3) + 1 };
  }
  if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}

/* images/road.webp (or an older images/road.jpg) -> {src: images/road.webp, w, h, set: [[path, width], ...]} when WebP copies exist
   (made by tools/optimize-images.py); otherwise just the size of the original. */
function imageInfo(src) {
  if (!src || /^https?:/i.test(src) || src.startsWith("../")) return null;
  const rel = src.replace(/^\//, "");
  const stem = rel.replace(/\.[^.]+$/, "");
  const main = imageSize(stem + ".webp");
  if (!main) {
    const own = imageSize(rel);
    return own ? { w: own.w, h: own.h } : null;
  }
  const set = [];
  for (const w of [480, 800]) {
    const v = imageSize(`${stem}-${w}.webp`);
    if (v && v.w < main.w) set.push([`${stem}-${w}.webp`, v.w]);
  }
  set.push([stem + ".webp", main.w]);
  return { src: stem + ".webp", w: main.w, h: main.h, set };
}

/* ---- HTML helpers ---- */
function replaceInner(html, id, inner) {
  const open = new RegExp("<(\\w+)\\b[^>]*\\bid=\"" + id + "\"[^>]*>").exec(html);
  if (!open) throw new Error("no element with id " + id);
  const tag = open[1];
  const start = open.index + open[0].length;
  const tokens = new RegExp("<(/?)" + tag + "\\b[^>]*>", "g");
  tokens.lastIndex = start;
  let depth = 1, m, end = -1;
  while ((m = tokens.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) { end = m.index; break; }
  }
  if (end < 0) throw new Error("unbalanced element " + id);
  const lineStart = html.lastIndexOf("\n", open.index) + 1;
  const indent = /^[ \t]*/.exec(html.slice(lineStart))[0];
  const body = inner.split("\n").map((l) => indent + "  " + l).join("\n");
  return html.slice(0, start) + "\n" + body + "\n" + indent + html.slice(end);
}

function setBuyButton(html, buy) {
  return html.replace(/(<a\b[^>]*\bid="js-buy"[^>]*>)([\s\S]*?)(<\/a>)/, (all, openTag, text, close) =>
    openTag.replace(/href="[^"]*"/, 'href="' + lib.esc(buy.href) + '"') + lib.esc(buy.text) + close);
}

const attr = lib.esc;
const metaContent = (html, re) => { const m = re.exec(html); return m ? m[1].replace(/&amp;/g, "&").replace(/&quot;/g, '"') : ""; };

/* ---- main ---- */
const hash = lib.hashText(jsonText);
const newest = (data.stories || []).map((s) => s.datetime).filter(Boolean).sort().pop();

function absolute(rel) { return SITE + "/" + rel.replace(/^\.\.\//, "").replace(/^\//, ""); }

for (const page of PAGES) {
  const getImage = imageInfo;
  const renderer = lib.createRenderer(page.lang, getImage);
  const built = renderer.build(data);
  let html = read(page.file);

  for (const section of built.sections) html = replaceInner(html, section.id, section.html);
  if (built.buy) html = setBuyButton(html, built.buy);

  const title = metaContent(html, /<title>([^<]*)<\/title>/);
  const description = metaContent(html, /<meta name="description" content="([^"]*)"/);
  const storiesLabel = (/<h2[^>]*id="story-label"[^>]*><span>([^<]*)<\/span>/.exec(html) || [])[1] || "Stories";

  /* image manifest, so the browser fallback render keeps the optimized images */
  const manifest = {};
  const addImage = (src) => { const info = getImage(src); if (info) manifest[src] = info; };
  [data.lead, data.poster, ...(data.watch || []), ...(data.stories || [])].forEach((x) => x && x.image && addImage(x.image));

  const leadSrc = data.lead.image;
  /* share image: the same 1200x630 card as the main site */
  const ogRel = "images/og-image.jpg";
  const og = imageSize(ogRel) || {};
  const ogAlt = page.lang === "fr" ? "Pepper le raton laveur : carte titre sur fond vert." : "Pepper the Raccoon: title card on a green background.";

  const ids = lib.storyIds(data.stories);
  const sorted = lib.sortStoriesNewestFirst(data.stories);
  const articles = sorted.map((item, i) => {
    const loc = item[page.lang] || item.en || {};
    const article = {
      "@type": "NewsArticle",
      headline: loc.headline,
      description: loc.blurb,
      datePublished: item.datetime,
      inLanguage: page.locale,
      url: page.url + "#" + ids.get(item),
      isBasedOn: item.url,
      publisher: { "@id": SITE + "/#organization" }
    };
    if (item.image) {
      const info = getImage(item.image);
      article.image = absolute((info && info.src) || item.image);
    }
    return { "@type": "ListItem", position: i + 1, item: article };
  });
  const leadImage = renderer.imgAttrs(leadSrc, "lead");
  const graph = [
    { "@type": "WebSite", "@id": SITE + "/#website", url: SITE + "/", name: "Pepper News", inLanguage: ["en-CA", "fr-CA"], publisher: { "@id": SITE + "/#organization" } },
    { "@type": "Organization", "@id": SITE + "/#organization", name: "Pepper News", url: SITE + "/", logo: { "@type": "ImageObject", url: SITE + "/images/logo.webp", width: 160, height: 160 } },
    { "@type": "WebPage", "@id": page.url + "#webpage", url: page.url, name: title, description, inLanguage: page.locale, isPartOf: { "@id": SITE + "/#website" }, primaryImageOfPage: { "@type": "ImageObject", url: absolute(ogRel), width: og.w, height: og.h } },
    { "@type": "ItemList", "@id": page.url + "#stories", name: storiesLabel, itemListOrder: "https://schema.org/ItemListOrderDescending", numberOfItems: articles.length, itemListElement: articles }
  ];
  const ld = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }, null, 2).replace(/</g, "\\u003c");

  const head = [
    '<!-- prerender:head (generated by tools/prerender.js, do not edit by hand) -->',
    '<link rel="canonical" href="' + page.url + '">',
    ...PAGES.map((p) => '<link rel="alternate" hreflang="' + p.lang + '" href="' + p.url + '">'),
    '<link rel="alternate" hreflang="x-default" href="' + SITE + '/">',
    '<meta property="og:url" content="' + page.url + '">',
    '<meta property="og:site_name" content="Pepper News">',
    '<meta property="og:image" content="' + attr(absolute(ogRel)) + '">',
    og.w ? '<meta property="og:image:width" content="' + og.w + '">' : "",
    og.h ? '<meta property="og:image:height" content="' + og.h + '">' : "",
    '<meta property="og:image:alt" content="' + attr(ogAlt) + '">',
    '<meta name="twitter:image" content="' + attr(absolute(ogRel)) + '">',
    '<meta name="twitter:image:alt" content="' + attr(ogAlt) + '">',
    '<link rel="preload" as="image" href="' + attr(leadImage.src) + '"' +
      (leadImage.srcset ? ' imagesrcset="' + attr(leadImage.srcset) + '" imagesizes="' + attr(leadImage.sizes) + '"' : "") + ' fetchpriority="high">',
    '<meta name="stories-hash" content="' + hash + '">',
    '<script type="application/json" id="image-manifest">' + JSON.stringify(manifest) + "</script>",
    '<script type="application/ld+json">',
    ld,
    "</script>",
    "<!-- /prerender:head -->"
  ].filter(Boolean).map((l) => "  " + l).join("\n").replace(/^  /, "");
  const block = /<!-- prerender:head[\s\S]*?<!-- \/prerender:head -->/;
  if (!block.test(html)) throw new Error(page.file + ": missing the prerender:head markers");
  html = html.replace(block, () => head);

  write(page.file, html);
}

/* ---- sitemap.xml ---- */
const urls = PAGES.map((p) =>
  "  <url>\n    <loc>" + p.url + "</loc>\n" + (newest ? "    <lastmod>" + newest + "</lastmod>\n" : "") +
  PAGES.map((q) => '    <xhtml:link rel="alternate" hreflang="' + q.lang + '" href="' + q.url + '"/>\n').join("") +
  '    <xhtml:link rel="alternate" hreflang="x-default" href="' + SITE + '/"/>\n  </url>').join("\n");
write("sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' + urls + "\n</urlset>\n");

if (check) {
  if (stale.length) { console.error("Out of date, run: node tools/prerender.js\n  " + stale.join("\n  ")); process.exit(1); }
  console.log("Up to date.");
} else {
  console.log("Done. stories.json hash " + hash + ", " + (data.stories || []).length + " stories.");
}
