#!/usr/bin/env node
/* Link check for Pepper News. No dependencies.
 *
 *   node tools/check-links.js              internal links only (files, #anchors, absolute links to our own site)
 *   node tools/check-links.js --external   also request every external link
 *
 * External links: a 404/410 or an unreachable host fails. 401/403/429/999 and timeouts are only warned about,
 * because news sites and social networks often refuse scripts even when the page is fine.
 */
"use strict";
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE = String(JSON.parse(fs.readFileSync(path.join(ROOT, "stories.json"), "utf8")).canonicalBase).replace(/\/+$/, "");
const PAGES = ["index.html", "fr/index.html", "404.html"];
const external = process.argv.includes("--external");

let failures = 0;
const fail = (msg) => { failures++; console.error("FAIL  " + msg); };
const warn = (msg) => console.warn("warn  " + msg);

function attrValues(html) {
  const out = [];
  const re = /\s(href|src|srcset|imagesrcset|content)="([^"]*)"/g;
  let m;
  while ((m = re.exec(html))) {
    const name = m[1], value = m[2].replace(/&amp;/g, "&");
    if (name === "content") { if (/^https?:\/\//.test(value)) out.push(value); continue; }
    if (name === "srcset" || name === "imagesrcset") value.split(",").forEach((p) => p.trim() && out.push(p.trim().split(/\s+/)[0]));
    else out.push(value);
  }
  return out;
}

function idsIn(html) {
  return new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
}

const externalLinks = new Map();
for (const page of PAGES) {
  const file = path.join(ROOT, page);
  const html = fs.readFileSync(file, "utf8");
  const ids = idsIn(html);
  for (const raw of new Set(attrValues(html))) {
    if (!raw || raw.startsWith("mailto:") || raw.startsWith("data:") || raw.startsWith("javascript:")) continue;
    if (raw === "#") { warn(page + ': link to "#" (jumps to the top of the page)'); continue; }
    if (raw.startsWith("#")) { if (!ids.has(raw.slice(1))) fail(page + ": missing anchor " + raw); continue; }
    let target = raw;
    if (target.startsWith(SITE + "/") || target === SITE) target = target.slice(SITE.length) || "/";
    if (/^https?:\/\//.test(target)) { (externalLinks.get(target) || externalLinks.set(target, []).get(target)).push(page); continue; }
    const clean = target.split("#")[0].split("?")[0];
    let resolved = clean.startsWith("/") ? path.join(ROOT, clean) : path.resolve(path.dirname(file), clean);
    if (clean === "" ) continue;
    if (fs.existsSync(resolved) && fs.statSync(resolved).isDirectory()) resolved = path.join(resolved, "index.html");
    if (!fs.existsSync(resolved)) fail(page + ": missing file " + raw);
  }
}

/* every image in stories.json must exist too */
const stories = JSON.parse(fs.readFileSync(path.join(ROOT, "stories.json"), "utf8"));
(function walk(node) {
  if (Array.isArray(node)) return node.forEach(walk);
  if (node && typeof node === "object") {
    if (typeof node.image === "string" && !/^https?:/.test(node.image) && !fs.existsSync(path.join(ROOT, node.image))) fail("stories.json: missing image " + node.image);
    Object.values(node).forEach(walk);
  }
})(stories);

async function check(url) {
  const opts = { redirect: "follow", signal: AbortSignal.timeout(20000), headers: { "user-agent": "Mozilla/5.0 (compatible; PepperNewsLinkCheck/1.0)", accept: "text/html,*/*" } };
  try {
    let res = await fetch(url, { ...opts, method: "HEAD" });
    if (res.status >= 400) res = await fetch(url, { ...opts, method: "GET" });
    return res.status;
  } catch (e) {
    return e.name === "TimeoutError" ? "timeout" : "error: " + ((e.cause && e.cause.code) || e.message);
  }
}

(async () => {
  if (external) {
    const urls = [...externalLinks.keys()];
    let i = 0;
    const workers = Array.from({ length: 6 }, async () => {
      while (i < urls.length) {
        const url = urls[i++];
        const status = await check(url);
        const where = externalLinks.get(url).join(", ");
        if (typeof status === "number" && status < 400) continue;
        if ([401, 403, 429, 999].includes(status) || status === "timeout") warn(status + " " + url + " (" + where + ")");
        else fail(status + " " + url + " (" + where + ")");
      }
    });
    await Promise.all(workers);
    console.log("Checked " + urls.length + " external links.");
  }
  console.log(failures ? failures + " problem(s)." : "Links OK.");
  process.exit(failures ? 1 : 0);
})();
