/* Renders Pepper News from stories.json (English, Québec French, Mexican Spanish). */
(function () {
  var htmlLang = (document.documentElement.lang || "en").toLowerCase();
  var lang = "en";
  if (htmlLang.indexOf("fr") === 0) lang = "fr";
  else if (htmlLang.indexOf("es") === 0) lang = "es";
  var assetBase = lang === "en" ? "" : "../";

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function pick(obj, key) {
    if (!obj) return "";
    if (obj[lang] != null && typeof obj[lang] === "object" && key) return obj[lang][key] || "";
    if (key && obj[key] != null && typeof obj[key] === "object") {
      if (obj[key][lang]) return obj[key][lang];
      if (lang !== "es" && obj[key].en) return obj[key].en;
      return "";
    }
    if (obj[lang] != null && typeof obj[lang] === "string") return obj[lang];
    if (lang === "es") return "";
    return obj[key] || "";
  }

  function str(item) {
    if (!item) return "";
    if (typeof item === "string") return item;
    if (item[lang]) return item[lang];
    if (lang !== "es" && item.en) return item.en;
    return "";
  }

  function imgPath(src) {
    if (!src) return "";
    if (/^https?:/i.test(src) || src.indexOf("../") === 0) return src;
    return assetBase + src.replace(/^\//, "");
  }

  /* Intrinsic sizes after images were resized for the layout. */
  var IMG_SIZE = {
    "avatar.jpg": [800, 800],
    "barely.jpg": [1204, 1600],
    "beat.jpg": [1280, 1234],
    "ctv.jpg": [1280, 576],
    "donut.jpg": [1280, 1263],
    "heading.jpg": [1280, 426],
    "holder.jpg": [1091, 1600],
    "narcity.jpg": [1200, 600],
    "pantelis.jpg": [718, 500],
    "photogenic.jpg": [1199, 1800],
    "postcard.jpg": [361, 640],
    "road.jpg": [1280, 888],
    "stronger.jpg": [1280, 1700]
  };

  function mediaTag(src, alt, opts) {
    opts = opts || {};
    var file = String(src || "").split("/").pop();
    var dim = IMG_SIZE[file] || [0, 0];
    var jpg = imgPath(src);
    var webp = jpg.replace(/\.jpe?g$/i, ".webp");
    var cls = opts.imgClass ? ' class="' + esc(opts.imgClass) + '"' : "";
    var wh = dim[0] ? ' width="' + dim[0] + '" height="' + dim[1] + '"' : "";
    var priority = opts.eager ? ' fetchpriority="high"' : ' loading="lazy"';
    var sources = "";
    if (opts.eager && file === "road.jpg") {
      var dir = jpg.slice(0, jpg.lastIndexOf("/") + 1);
      sources =
        '<source media="(max-width: 720px)" srcset="' + esc(dir + "road-m.webp") + '" type="image/webp">' +
        '<source media="(max-width: 720px)" srcset="' + esc(dir + "road-m.jpg") + '" type="image/jpeg">';
      wh = ' width="800" height="450"';
    }
    return "<picture>" +
      sources +
      '<source srcset="' + esc(webp) + '" type="image/webp">' +
      "<img" + cls + ' src="' + esc(jpg) + '" alt="' + esc(alt || "") + '"' + wh + ' decoding="async"' + priority + ">" +
      "</picture>";
  }

  /* canonicalBase in stories.json is the one live origin for these tags. */
  function applySiteMeta(data) {
    var origin = String((data && data.canonicalBase) || "https://pepper-news-nu.vercel.app").replace(/\/$/, "");
    var path = lang === "fr" ? "/fr/" : lang === "es" ? "/es/" : "/";
    var pageUrl = origin + path;
    var image = origin + "/images/road.jpg";
    function ensureLink(rel, href, hreflang) {
      var sel = 'link[rel="' + rel + '"]';
      if (hreflang) sel += '[hreflang="' + hreflang + '"]';
      var el = document.head.querySelector(sel);
      if (!el) {
        el = document.createElement("link");
        el.rel = rel;
        if (hreflang) el.setAttribute("hreflang", hreflang);
        document.head.appendChild(el);
      }
      el.href = href;
    }
    function ensureMeta(attr, key, content) {
      var el = document.head.querySelector("meta[" + attr + '="' + key + '"]');
      if (!el) {
        el = document.createElement("meta");
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute("content", content);
    }
    ensureLink("canonical", pageUrl);
    ensureLink("alternate", origin + "/", "en");
    ensureLink("alternate", origin + "/fr/", "fr");
    ensureLink("alternate", origin + "/es/", "es");
    ensureLink("alternate", origin + "/", "x-default");
    ensureMeta("property", "og:url", pageUrl);
    ensureMeta("property", "og:image", image);
    ensureMeta("name", "twitter:card", "summary_large_image");
    ensureMeta("name", "twitter:image", image);
  }

  function fill(id, html) {
    var el = document.getElementById(id);
    if (el) el.innerHTML = html;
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
    applySiteMeta(data);
    if (data.ticker) {
      fill("js-ticker", data.ticker.map(function (item) {
        var msg = str(item);
        if (!msg) return "";
        return '<span class="support-bar__msg">' + esc(msg) + "</span>";
      }).join(""));
    }

    if (data.buyButton) {
      var btn = document.getElementById("js-buy");
      if (btn) {
        btn.href = data.buyButton.url;
        var buyLabel = str(data.buyButton);
        if (buyLabel) btn.textContent = buyLabel;
      }
    }

    if (data.network) {
      fill("js-network", data.network.map(function (item) {
        var label = str(item);
        if (!label) return "";
        var cls = item.current ? ' class="on"' : "";
        return "<a" + cls + ' href="' + esc(item.url) + '">' + esc(label) + "</a>";
      }).join(""));
      setupNetworkTicker();
    }

    if (data.sectionNav) {
      fill("js-section-nav", data.sectionNav.map(function (item) {
        var label = str(item);
        if (!label) return "";
        var cls = item.className ? ' class="' + esc(item.className) + '"' : "";
        return "<a" + cls + ' href="' + esc(item.url) + '">' + esc(label) + "</a>";
      }).join(""));
    }

    if (data.lead && !document.querySelector("#js-lead img[fetchpriority='high']")) {
      var lead = data.lead;
      fill("js-lead",
        '<article class="lead">' +
          '<a class="m" href="' + esc(lead.url) + '">' +
            mediaTag(lead.image, pick(lead, "imageAlt"), { eager: true }) +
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
      fill("js-hot-links", data.hotTopics.map(function (item) {
        var label = str(item);
        if (!label) return "";
        return '<a href="' + esc(item.url) + '">' + esc(label) + "</a>";
      }).join(""));
    }

    if (data.watch) {
      fill("js-watch", data.watch.map(function (item) {
        var headline = pick(item, "headline");
        if (!headline) return "";
        var related = (item.related || []).map(function (rel) {
          var label = str(rel);
          if (!label) return "";
          return "<li><a href=\"" + esc(rel.url) + "\">" + esc(label) + "</a></li>";
        }).join("");
        return "<article>" +
          '<a class="m" href="' + esc(item.url) + '">' +
            mediaTag(item.image, pick(item, "imageAlt"), { imgClass: item.imageClass }) +
            '<p class="kicker"><span>' + esc(pick(item, "kicker")) + "</span></p>" +
          "</a>" +
          "<h3><a href=\"" + esc(item.url) + "\">" + esc(headline) + "</a></h3>" +
          (related ? '<ul class="related">' + related + "</ul>" : "") +
        "</article>";
      }).join(""));
    }

    if (data.poster) {
      var poster = data.poster;
      var posterEl = document.getElementById("js-poster");
      if (posterEl) {
        posterEl.innerHTML =
          '<a class="m banner" href="' + esc(poster.url) + '">' +
            mediaTag(poster.image, pick(poster, "imageAlt")) +
          "</a>" +
          '<h3 id="poster-title"><a href="' + esc(poster.url) + '">' + esc(pick(poster, "headline")) + "</a></h3>" +
          "<p>" + esc(pick(poster, "credit")) + "</p>";
      }
    }

    if (data.stories) {
      fill("js-river", sortStoriesNewestFirst(data.stories).map(function (item) {
        var loc = item[lang] || (lang === "es" ? null : (item.en || null));
        if (!loc || !loc.headline) return "";
        var hasImage = !!item.image;
        var img = hasImage
          ? mediaTag(item.image, loc.imageAlt || "")
          : "";
        var cls = hasImage ? "row" : "row plain";
        return '<a class="' + cls + '" href="' + esc(item.url) + '">' +
          img +
          "<div>" +
            '<time datetime="' + esc(item.datetime || "") + '">' + esc(loc.dateLabel || "") + "</time>" +
            "<h3>" + esc(loc.headline || "") + "</h3>" +
            (loc.blurb ? "<p>" + esc(loc.blurb) + "</p>" : "") +
          "</div>" +
        "</a>";
      }).join(""));
    }

    if (data.latest) {
      fill("js-latest", data.latest.map(function (item) {
        var loc = item[lang] || (lang === "es" ? null : (item.en || null));
        if (!loc || !loc.label) return "";
        return "<li><a href=\"" + esc(item.url) + "\"><time>" + esc(loc.dateLabel || "") + "</time>" + esc(loc.label || "") + "</a></li>";
      }).join(""));
    }

    if (data.press) {
      fill("js-press", data.press.filter(function (item) {
        return !!(item[lang]);
      }).map(function (item) {
        var loc = item[lang];
        return "<li><a href=\"" + esc(item.url) + "\"><time>" + esc(loc.time || "") + "</time>" + esc(loc.label || "") + "</a></li>";
      }).join(""));
    }
  }

  setupNetworkTicker();

  fetch(assetBase + "stories.json", { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("Could not load stories.json");
      return res.json();
    })
    .then(render)
    .catch(function (err) {
      console.warn("Pepper News: keeping the bundled stories.", err);
    });
})();
