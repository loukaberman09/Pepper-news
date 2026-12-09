/* Renders Pepper News from stories.json (English + Québec French).
 *
 * The same render code is used in two places:
 *   1. In Node by tools/prerender.js, which writes the finished HTML into index.html and fr/index.html
 *      so browsers and crawlers get all stories without running any JavaScript.
 *   2. In the browser, only when stories.json has changed since the last prerender
 *      (the page carries a hash of the stories.json it was built from). If the hash matches, nothing is
 *      re-rendered, so there is no flash and no duplicate content. If it does not match, the sections are
 *      re-rendered from the fresh stories.json, as before.
 */
(function () {
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function sortStoriesNewestFirst(stories) {
    if (!stories || !stories.length) return stories || [];
    return stories
      .map(function (item, index) {
        return { item: item, index: index };
      })
      .sort(function (a, b) {
        var da = a.item && a.item.datetime ? String(a.item.datetime) : "";
        var db = b.item && b.item.datetime ? String(b.item.datetime) : "";
        if (da !== db) return da < db ? 1 : -1;
        return a.index - b.index;
      })
      .map(function (entry) {
        return entry.item;
      });
  }

  /* Small non-crypto hash (FNV-1a, 32 bit). Used to tell whether stories.json changed since the prerender. */
  function hashText(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0;
    }
    return ("00000000" + h.toString(16)).slice(-8);
  }

  /* One stable id per story, the same in English and French, e.g. "story-2026-11-09-sanctuary-site-two-and-it-feels-right".
     Built from the date and the English headline. Returns a Map of story object -> id. */
  function storyIds(stories) {
    var ids = new Map();
    var used = {};
    (stories || []).forEach(function (item) {
      var en = (item && item.en) || {};
      var slug = String(en.headline || "")
        .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
        .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
        .slice(0, 60).replace(/-+$/, "");
      var base = "story-" + (item && item.datetime ? String(item.datetime) + "-" : "") + slug;
      var id = base;
      for (var n = 2; used[id]; n++) id = base + "-" + n;
      used[id] = true;
      ids.set(item, id);
    });
    return ids;
  }

  /* sizes hints per image slot; they match the CSS breakpoints in styles.css. */
  var SIZES = {
    lead: "(min-width: 1440px) 640px, (min-width: 1101px) calc((100vw - 384px) * 0.61), calc(100vw - 32px)",
    card: "(min-width: 1101px) 340px, (min-width: 721px) calc((100vw - 72px) / 2), calc(100vw - 32px)",
    row: "(min-width: 721px) 156px, 110px",
    banner: "(min-width: 1440px) 1080px, (min-width: 1101px) calc(100vw - 360px), calc(100vw - 32px)"
  };

  /* getImage(src) returns optional {src, w, h, set: [[path, width], ...]} for an optimized copy of an image. */
  function createRenderer(lang, getImage) {
    var assetBase = lang === "fr" ? "../" : "";

    function pick(obj, key) {
      if (!obj) return "";
      if (obj[lang] != null && typeof obj[lang] === "object" && key) return obj[lang][key] || "";
      if (key && obj[key] != null && typeof obj[key] === "object") return obj[key][lang] || "";
      if (obj[lang] != null && typeof obj[lang] === "string") return obj[lang];
      return obj[key] || "";
    }

    function imgPath(src) {
      if (!src) return "";
      if (/^https?:/i.test(src) || src.indexOf("../") === 0) return src;
      return assetBase + src.replace(/^\//, "");
    }

    function imgAttrs(src, slot) {
      var info = (getImage && getImage(src)) || {};
      var attrs = { src: imgPath(info.src || src) };
      if (info.set && info.set.length > 1) {
        attrs.srcset = info.set.map(function (s) { return imgPath(s[0]) + " " + s[1] + "w"; }).join(", ");
        attrs.sizes = SIZES[slot];
      }
      if (info.w && info.h) {
        attrs.width = info.w;
        attrs.height = info.h;
      }
      return attrs;
    }

    function imgTag(src, alt, slot, className, eager) {
      var a = imgAttrs(src, slot);
      return "<img" + (className ? ' class="' + esc(className) + '"' : "") +
        ' src="' + esc(a.src) + '"' +
        (a.srcset ? ' srcset="' + esc(a.srcset) + '" sizes="' + esc(a.sizes) + '"' : "") +
        (a.width ? ' width="' + a.width + '" height="' + a.height + '"' : "") +
        ' alt="' + esc(alt) + '"' +
        (eager ? ' fetchpriority="high" decoding="async"' : ' loading="lazy" decoding="async"') + ">";
    }

    /* Returns {sections: [{id, html}], buy: {href, text} | null} for every part of the page that comes from stories.json. */
    function build(data) {
      var out = [];
      function add(id, html) { out.push({ id: id, html: html }); }

      if (data.ticker) {
        add("js-ticker", data.ticker.map(function (item) {
          return '<span class="support-bar__msg">' + esc(item[lang] || "") + "</span>";
        }).join("\n"));
      }

      if (data.network) {
        add("js-network", data.network.map(function (item) {
          var cls = item.current ? ' class="on"' : "";
          return "<a" + cls + ' href="' + esc(item.url) + '">' + esc(item[lang] || "") + "</a>";
        }).join("\n"));
      }

      if (data.sectionNav) {
        add("js-section-nav", data.sectionNav.map(function (item) {
          var cls = item.className ? ' class="' + esc(item.className) + '"' : "";
          return "<a" + cls + ' href="' + esc(item.url) + '">' + esc(item[lang] || "") + "</a>";
        }).join("\n"));
      }

      if (data.lead) {
        var lead = data.lead;
        add("js-lead",
          '<article class="lead">' +
            '<a class="m" href="' + esc(lead.url) + '">' +
              imgTag(lead.image, pick(lead, "imageAlt"), "lead", "", true) +
              '<p class="kicker"><span>' + esc(pick(lead, "kicker")) + "</span></p>" +
            "</a>" +
            '<div class="info">' +
              '<p class="eyebrow">' + esc(pick(lead, "eyebrow")) + "</p>" +
              '<h1 id="title"><a href="' + esc(lead.url) + '">' + esc(pick(lead, "headline")) + "</a></h1>" +
              '<p class="dek">' + esc(pick(lead, "dek")) + "</p>" +
            "</div>" +
          "</article>"
        );
      }

      if (data.hotTopics) {
        add("js-hot-links", data.hotTopics.map(function (item) {
          return '<a href="' + esc(item.url) + '">' + esc(item[lang] || "") + "</a>";
        }).join("\n"));
      }

      if (data.watch) {
        add("js-watch", data.watch.map(function (item) {
          /* A watch card whose link is missing or "#" has nowhere to go: render it as plain elements, not links. */
          var linked = !!item.url && String(item.url).trim() !== "#";
          var related = (item.related || []).map(function (rel) {
            return "<li><a href=\"" + esc(rel.url) + "\">" + esc(rel[lang] || "") + "</a></li>";
          }).join("");
          return "<article>" +
            (linked ? '<a class="m" href="' + esc(item.url) + '">' : '<div class="m">') +
              imgTag(item.image, pick(item, "imageAlt"), "card", item.imageClass, false) +
              '<p class="kicker"><span>' + esc(pick(item, "kicker")) + "</span></p>" +
            (linked ? "</a>" : "</div>") +
            "<h3>" + (linked ? "<a href=\"" + esc(item.url) + "\">" : "") + esc(pick(item, "headline")) + (linked ? "</a>" : "") + "</h3>" +
            '<ul class="related">' + related + "</ul>" +
          "</article>";
        }).join("\n"));
      }

      if (data.poster) {
        var poster = data.poster;
        add("js-poster",
          '<a class="m banner" href="' + esc(poster.url) + '">' +
            imgTag(poster.image, pick(poster, "imageAlt"), "banner", "", false) +
          "</a>" +
          '<h3 id="poster-title"><a href="' + esc(poster.url) + '">' + esc(pick(poster, "headline")) + "</a></h3>" +
          "<p>" + esc(pick(poster, "credit")) + "</p>"
        );
      }

      if (data.stories) {
        var ids = storyIds(data.stories);
        add("js-river", sortStoriesNewestFirst(data.stories).map(function (item) {
          var loc = item[lang] || item.en || {};
          var hasImage = !!item.image;
          var img = hasImage ? imgTag(item.image, loc.imageAlt || "", "row", "", false) : "";
          var cls = hasImage ? "row" : "row plain";
          return '<a class="' + cls + '" id="' + ids.get(item) + '" href="' + esc(item.url) + '">' +
            img +
            "<div>" +
              '<time datetime="' + esc(item.datetime || "") + '">' + esc(loc.dateLabel || "") + "</time>" +
              "<h3>" + esc(loc.headline || "") + "</h3>" +
              "<p>" + esc(loc.blurb || "") + "</p>" +
            "</div>" +
          "</a>";
        }).join("\n"));
      }

      if (data.latest) {
        add("js-latest", data.latest.map(function (item) {
          var loc = item[lang] || item.en || {};
          return "<li><a href=\"" + esc(item.url) + "\"><time>" + esc(loc.dateLabel || "") + "</time>" + esc(loc.label || "") + "</a></li>";
        }).join("\n"));
      }

      if (data.press) {
        add("js-press", data.press.filter(function (item) {
          return !!(item[lang]);
        }).map(function (item) {
          var loc = item[lang];
          return "<li><a href=\"" + esc(item.url) + "\"><time>" + esc(loc.time || "") + "</time>" + esc(loc.label || "") + "</a></li>";
        }).join("\n"));
      }

      return {
        sections: out,
        buy: data.buyButton ? { href: data.buyButton.url, text: data.buyButton[lang] || data.buyButton.en } : null
      };
    }

    return { build: build, imgAttrs: imgAttrs, pick: pick };
  }

  var api = {
    esc: esc,
    hashText: hashText,
    sortStoriesNewestFirst: sortStoriesNewestFirst,
    storyIds: storyIds,
    createRenderer: createRenderer
  };
  if (typeof module === "object" && module.exports) {
    module.exports = api;
    return;
  }

  var lang = (document.documentElement.lang || "en").toLowerCase().indexOf("fr") === 0 ? "fr" : "en";
  var assetBase = lang === "fr" ? "../" : "";

  function readImageManifest() {
    var el = document.getElementById("image-manifest");
    try {
      return el ? JSON.parse(el.textContent) : {};
    } catch (e) {
      return {};
    }
  }

  function fill(id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  var tickerResizeBound = false;

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function collectNetworkLinks(nav) {
    var label = nav.querySelector("a.on") || nav.querySelector("a");
    var source = nav.querySelector(".network__set") || nav;
    var found = source.querySelectorAll("a");
    var links = [];
    var i;
    for (i = 0; i < found.length; i++) {
      if (found[i] === label) continue;
      links.push(found[i].cloneNode(true));
    }
    return {
      label: label ? label.cloneNode(true) : null,
      links: links
    };
  }

  function hideFromFocus(set) {
    var anchors = set.querySelectorAll("a");
    var i;
    for (i = 0; i < anchors.length; i++) anchors[i].setAttribute("tabindex", "-1");
  }

  function makeNetworkSet(links, hidden) {
    var set = document.createElement("div");
    set.className = "network__set";
    if (hidden) set.setAttribute("aria-hidden", "true");
    var i;
    for (i = 0; i < links.length; i++) {
      set.appendChild(links[i].cloneNode(true));
      var sep = document.createElement("span");
      sep.className = "network__sep";
      sep.setAttribute("aria-hidden", "true");
      sep.textContent = "•";
      set.appendChild(sep);
    }
    if (hidden) hideFromFocus(set);
    return set;
  }

  function syncNetworkTickerSpeed(nav) {
    var track = nav.querySelector(".network__track");
    var viewport = nav.querySelector(".network__viewport");
    var firstSet = nav.querySelector(".network__set");
    if (!track || !viewport || !firstSet) return;

    if (prefersReducedMotion()) {
      track.classList.remove("is-scrolling");
      track.style.removeProperty("--ticker-shift");
      track.style.removeProperty("--ticker-duration");
      return;
    }

    var setWidth = firstSet.getBoundingClientRect().width;
    var viewWidth = viewport.getBoundingClientRect().width;
    if (setWidth < 1) return;

    var needed = Math.max(2, Math.ceil((viewWidth + setWidth) / setWidth));
    var sets = track.querySelectorAll(".network__set");
    var i;
    for (i = sets.length; i < needed; i++) {
      var clone = firstSet.cloneNode(true);
      clone.setAttribute("aria-hidden", "true");
      hideFromFocus(clone);
      track.appendChild(clone);
    }
    sets = track.querySelectorAll(".network__set");
    for (i = sets.length - 1; i >= needed; i--) {
      if (sets[i].getAttribute("aria-hidden") === "true") {
        track.removeChild(sets[i]);
      }
    }

    var duration = setWidth / 75;
    track.style.setProperty("--ticker-shift", setWidth + "px");
    track.style.setProperty("--ticker-duration", duration + "s");
    track.classList.add("is-scrolling");
  }

  function bindTickerChrome() {
    if (tickerResizeBound) return;
    tickerResizeBound = true;
    var timer = null;
    function refresh() {
      var current = document.getElementById("js-network");
      if (current && current.classList.contains("is-ready")) {
        syncNetworkTickerSpeed(current);
      }
    }
    window.addEventListener("resize", function () {
      clearTimeout(timer);
      timer = setTimeout(refresh, 150);
    });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(refresh);
    }
    if (window.matchMedia) {
      var mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      if (mq.addEventListener) mq.addEventListener("change", refresh);
      else if (mq.addListener) mq.addListener(refresh);
    }
  }

  function setupNetworkTicker() {
    var nav = document.getElementById("js-network");
    if (!nav) return;

    var parts = collectNetworkLinks(nav);
    if (!parts.label || !parts.links.length) return;

    var viewport = document.createElement("div");
    viewport.className = "network__viewport";

    var track = document.createElement("div");
    track.className = "network__track";
    track.appendChild(makeNetworkSet(parts.links, false));
    track.appendChild(makeNetworkSet(parts.links, true));
    viewport.appendChild(track);

    nav.innerHTML = "";
    nav.appendChild(parts.label);
    nav.appendChild(viewport);
    nav.classList.add("is-ready");

    function pause() { track.style.animationPlayState = "paused"; }
    function resume() { track.style.animationPlayState = ""; }
    viewport.addEventListener("touchstart", pause, { passive: true });
    viewport.addEventListener("touchend", resume, { passive: true });
    viewport.addEventListener("touchcancel", resume, { passive: true });

    syncNetworkTickerSpeed(nav);
    bindTickerChrome();
  }

  function render(data) {
    var manifest = readImageManifest();
    var built = createRenderer(lang, function (src) { return manifest[src]; }).build(data);
    var btn = document.getElementById("js-buy");
    if (built.buy && btn) {
      btn.href = built.buy.href;
      btn.textContent = built.buy.text;
    }
    var networkChanged = false;
    built.sections.forEach(function (section) {
      fill(section.id, section.html);
      if (section.id === "js-network") networkChanged = true;
    });
    if (networkChanged) setupNetworkTicker();
  }

  setupNetworkTicker();

  /* The page is already prerendered. Only re-render if stories.json no longer matches the prerendered copy. */
  var meta = document.querySelector('meta[name="stories-hash"]');
  var builtHash = meta ? meta.getAttribute("content") : "";

  fetch(assetBase + "stories.json", { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("Could not load stories.json");
      return res.text();
    })
    .then(function (text) {
      if (builtHash && hashText(text) === builtHash) return;
      render(JSON.parse(text));
    })
    .catch(function (err) {
      console.warn("Pepper News: keeping the bundled stories.", err);
    });
})();
