/* myRock v1 app logic. Plain JavaScript, no build step. */
(function () {
  "use strict";

  var CFG = window.MYROCK_CONFIG || {};
  var TZ = "Europe/Malta";
  var SAVE_KEY = "myrock_saved";
  var reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var state = { events: [], when: "tonight", pickedDate: null, tab: "discover", sample: false };

  /* ---------- helpers ---------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function safeUrl(u) {
    u = String(u || "").trim();
    if (/^https?:\/\//i.test(u) || u.charAt(0) === "#" || /^mailto:/i.test(u)) return u;
    if (/^(images|data)\//.test(u)) return u;
    return "#";
  }
  function todayMalta() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  }
  function addDays(iso, n) {
    var d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function dow(iso) { return new Date(iso + "T00:00:00Z").getUTCDay(); }
  function fmtDay(iso) {
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })
      .format(new Date(iso + "T00:00:00Z"));
  }
  function shortDay(iso) {
    var t = todayMalta();
    if (iso === t) return "Tonight";
    if (iso === addDays(t, 1)) return "Tomorrow";
    return new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", timeZone: "UTC" }).format(new Date(iso + "T00:00:00Z"));
  }
  function getSaved() {
    try { return JSON.parse(localStorage.getItem(SAVE_KEY) || "[]"); } catch (e) { return []; }
  }
  function setSaved(list) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(list)); } catch (e) { /* storage blocked */ }
  }
  var toastTimer;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove("show"); }, 2200);
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) {} }
  }
  window.MYROCK_TOAST = toast;
  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(url + " " + r.status);
      return r.json();
    });
  }

  /* ---------- icons ---------- */
  var ICON = {
    pin: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    cal: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="8" y1="3" x2="8" y2="7"/><line x1="16" y1="3" x2="16" y2="7"/></svg>',
    arrow: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="13 6 19 12 13 18"/></svg>',
    ext: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="8 7 17 7 17 16"/></svg>',
    bookmark: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg>'
  };

  /* ---------- events ---------- */
  function normalise(list, sample) {
    var t = todayMalta();
    return (Array.isArray(list) ? list : []).map(function (e, i) {
      var ev = Object.assign({}, e);
      if (sample && typeof ev.dayOffset === "number") ev.date = addDays(t, ev.dayOffset);
      ev.id = ev.id || ("ev-" + i + "-" + (ev.date || ""));
      ev.end = ev.endDate || ev.date;
      return ev;
    }).filter(function (e) {
      return e.title && /^\d{4}-\d{2}-\d{2}$/.test(e.date || "") && e.end >= t;
    }).sort(function (a, b) {
      return (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""));
    });
  }

  function windowFor(mode) {
    var t = todayMalta();
    if (mode === "tonight") return { start: t, end: t, label: "Tonight, " + fmtDay(t), heading: "Tonight" };
    if (mode === "tomorrow") { var tm = addDays(t, 1); return { start: tm, end: tm, label: "Tomorrow, " + fmtDay(tm), heading: "Tomorrow" }; }
    if (mode === "weekend") {
      var d = dow(t), start, end;
      if (d === 5 || d === 6 || d === 0) { start = t; end = addDays(t, d === 0 ? 0 : 7 - d); }
      else { start = addDays(t, 5 - d); end = addDays(start, 2); }
      return { start: start, end: end, label: "This weekend, " + fmtDay(start) + " to " + fmtDay(end), heading: "This weekend" };
    }
    var p = state.pickedDate || t;
    return { start: p, end: p, label: fmtDay(p), heading: fmtDay(p) };
  }

  function inWindow(e, w) { return e.date <= w.end && e.end >= w.start; }

  // Official posters are shown whole (with a blurred copy behind), covers fill the card.
  function posterImg(e, lazy) {
    if (!e.image || !e.poster) return "";
    var src = esc(safeUrl(e.image)), l = lazy ? ' loading="lazy"' : "";
    if (!e.poster) return '<img src="' + src + '" alt=""' + l + '>';
    return '<img class="poster-bg" src="' + src + '" alt="" aria-hidden="true"' + l + '>' +
      '<img class="poster-img" src="' + src + '" alt="Poster: ' + esc(e.title) + '"' + l + '>' +
      (e.posterBy ? '<span class="poster-by">Poster: ' + esc(e.posterBy) + '</span>' : "");
  }

  function dayBadge(e) {
    var t = todayMalta();
    if (e.endDate && e.date < t) return "Till " + new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(e.endDate + "T00:00:00Z"));
    return shortDay(e.date);
  }

  function evCard(e, opts) {
    opts = opts || {};
    var saved = getSaved().indexOf(e.id) !== -1;
    var hidden = opts.hidden ? ' aria-hidden="true" tabindex="-1"' : "";
    var link = safeUrl(e.link);
    var target = /^https?:/i.test(link) ? ' target="_blank" rel="noopener noreferrer"' : "";
    var img = posterImg(e, true);
    var meta = [e.venue, e.town].filter(Boolean).join(", ") + (e.time ? " · " + e.time : "");
    return '<div class="ev-wrap">' +
      '<a class="ev card press' + (e.poster ? ' has-poster' : ' no-poster') + '" href="' + esc(link) + '"' + target + hidden + '>' + img +
        '<span class="scrim" aria-hidden="true"></span>' +
        '<span class="ev-top">' + (e.category ? '<span class="pill">' + esc(e.category) + '</span>' : '<span></span>') +
          '<span class="day">' + esc(dayBadge(e)) + '</span></span>' +
        '<span class="ev-bottom"><span class="ev-title">' + esc(e.title) + '</span>' +
          (meta ? '<span class="ev-meta">' + ICON.pin + esc(meta) + '</span>' : "") +
          (e.price ? '<span class="ev-meta">' + esc(e.price) + '</span>' : "") +
        '</span></a>' +
      '<button type="button" class="save-btn" data-save="' + esc(e.id) + '" aria-pressed="' + saved + '" aria-label="Save ' + esc(e.title) + '"' + (opts.hidden ? ' tabindex="-1" aria-hidden="true"' : "") + '>' + ICON.bookmark + '</button>' +
    '</div>';
  }

  function featuredCard(e) {
    var saved = getSaved().indexOf(e.id) !== -1;
    var link = safeUrl(e.link);
    var target = /^https?:/i.test(link) ? ' target="_blank" rel="noopener noreferrer"' : "";
    var where = [e.venue, e.town].filter(Boolean).join(", ");
    var when = dayBadge(e) + (e.time && e.date >= todayMalta() ? ", " + e.time : "");
    return '<div class="f-wrap">' +
      '<a class="featured press' + (e.poster ? ' has-poster' : ' no-poster') + '" href="' + esc(link) + '"' + target + '>' +
        posterImg(e, false) +
        '<span class="scrim" aria-hidden="true"></span>' +
        '<span class="pill">★ ' + (e.featured ? "Featured" : "Top pick") + '</span>' +
        '<span class="f-bottom"><span class="f-text">' +
          '<span class="f-title">' + esc(e.title) + '</span>' +
          '<span class="meta"><span>' + ICON.cal + esc(when) + '</span>' + (where ? '<span>' + ICON.pin + esc(where) + '</span>' : "") + '</span>' +
        '</span><span class="btn-white">Details ' + ICON.arrow + '</span></span>' +
      '</a>' +
      '<button type="button" class="save-btn" data-save="' + esc(e.id) + '" aria-pressed="' + saved + '" aria-label="Save ' + esc(e.title) + '">' + ICON.bookmark + '</button>' +
    '</div>';
  }

  function emptyCard(title, text, actionLabel, actionWhen) {
    return '<div class="empty glass">' +
      '<span class="empty-title neon-text">' + esc(title) + '</span>' +
      '<p>' + esc(text) + '</p>' +
      (actionLabel ? '<button type="button" class="btn-white press" data-goto="' + esc(actionWhen) + '">' + esc(actionLabel) + ' ' + ICON.arrow + '</button>' : "") +
    '</div>';
  }

  /* ---------- big-card feed (Malta Daily style, myRock colours) ---------- */
  function fdCard(e) {
    var saved = getSaved().indexOf(e.id) !== -1;
    var link = safeUrl(e.link);
    var target = /^https?:/i.test(link) ? ' target="_blank" rel="noopener noreferrer"' : "";
    var src = e.poster && e.image ? esc(safeUrl(e.image)) : "";
    var when = dayBadge(e) + (e.time && e.date >= todayMalta() ? " · " + e.time : "");
    var where = [e.venue, e.town].filter(Boolean).join(", ");
    var img = src ? '<span class="fd-img"><img class="fd-bg" src="' + src + '" alt="" aria-hidden="true" loading="lazy">' +
      '<img class="fd-poster" src="' + src + '" alt="Poster: ' + esc(e.title) + '" loading="lazy">' +
      (e.posterBy ? '<span class="poster-by">Poster: ' + esc(e.posterBy) + '</span>' : "") + '</span>' : "";
    return '<div class="fd-wrap">' +
      '<a class="fd press' + (src ? "" : " fd-glass") + (e.featured ? " fd-hot" : "") + '" href="' + esc(link) + '"' + target + '>' + img +
        '<span class="fd-band">' +
          '<span class="fd-chips"><span class="fd-chip">' + esc(e.featured ? "★ Featured" : (e.category || "Event")) + '</span><span class="fd-day">' + esc(when) + '</span></span>' +
          '<span class="fd-title">' + esc(e.title) + '</span>' +
          (where ? '<span class="fd-meta">' + ICON.pin + esc(where) + '</span>' : "") +
          '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span>' +
        '</span>' +
      '</a>' +
      '<button type="button" class="save-btn" data-save="' + esc(e.id) + '" aria-pressed="' + saved + '" aria-label="Save ' + esc(e.title) + '">' + ICON.bookmark + '</button>' +
    '</div>';
  }

  function newsCard(n) {
    return '<div class="fd-wrap"><a class="fd press fd-glass fd-news" href="' + esc(safeUrl(n.link || "#")) + '" target="_blank" rel="noopener noreferrer">' +
      '<span class="fd-band"><span class="fd-chips"><span class="fd-chip">News</span><span class="fd-day">' + esc(n.source || "") + '</span></span>' +
      '<span class="fd-title">' + esc(String(n.text || "").replace(/\s*\([^)]*\)\s*$/, "")) + '</span>' +
      '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span></span></a></div>';
  }

  function hasSponsor() { var sp = CFG.sponsor || {}; return !!(sp.name && sp.link); }

  // The in-feed card: a paying sponsor if there is one, otherwise our own "send us your event" card.
  function adCard() {
    // A picture ad from data/ads.json (first one still running) takes this slot first
    var ad = (state.ads || [])[0];
    if (ad) {
      return '<div class="fd-wrap"><a class="fd press" href="' + esc(safeUrl(ad.link)) + '" target="_blank" rel="noopener noreferrer sponsored">' +
        '<span class="fd-img"><img class="fd-bg" src="' + esc(safeUrl(ad.image)) + '" alt="" aria-hidden="true" loading="lazy"><img class="fd-poster" src="' + esc(safeUrl(ad.image)) + '" alt="' + esc(ad.name || "") + '" loading="lazy"></span>' +
        '<span class="fd-band"><span class="fd-chips"><span class="fd-chip">Ad</span></span>' +
        '<span class="fd-title">' + esc(ad.name || "") + '</span><span class="fd-meta">' + esc(ad.line || "") + '</span>' +
        '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span></span></a></div>';
    }
    var sp = CFG.sponsor || {};
    if (hasSponsor()) {
      return '<div class="fd-wrap"><a class="fd press fd-glass fd-ad" href="' + esc(safeUrl(sp.link)) + '" target="_blank" rel="noopener noreferrer sponsored">' +
        '<span class="fd-band"><span class="fd-chips"><span class="fd-chip">Sponsored</span></span>' +
        '<span class="fd-title">' + esc(sp.name) + '</span><span class="fd-meta">' + esc(sp.line || "") + '</span>' +
        '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span></span></a></div>';
    }
    var mail = "mailto:" + (CFG.adEmail || "geraldsmediahouse@gmail.com") + "?subject=" + encodeURIComponent("My event for myRock");
    return '<div class="fd-wrap"><a class="fd press fd-glass fd-ad" href="' + esc(mail) + '">' +
      '<span class="fd-band"><span class="fd-chips"><span class="fd-chip">Promoters</span></span>' +
      '<span class="fd-title">Throwing something?</span><span class="fd-meta">Party, gig, festa or pop up? Send us the details and the poster to get it on myRock.</span>' +
      '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span></span></a></div>';
  }

  // Spotlight: a picture post (news, rumour, promo) that switches itself off after its "until" time.
  function spotCard(x) {
    var img = esc(safeUrl(x.image)), open, close, go;
    if (x.link) {
      open = '<a class="fd press" href="' + esc(safeUrl(x.link)) + '" target="_blank" rel="noopener noreferrer">';
      close = '</a>'; go = '<span class="fd-go" aria-hidden="true">' + ICON.ext + '</span>';
    } else { open = '<div class="fd">'; close = '</div>'; go = ''; }
    return '<div class="fd-wrap">' + open +
      '<span class="fd-img"><img class="fd-bg" src="' + img + '" alt="" aria-hidden="true" loading="lazy"><img class="fd-poster" src="' + img + '" alt="' + esc(x.title || "") + '" loading="lazy"></span>' +
      '<span class="fd-band"><span class="fd-chips"><span class="fd-chip">' + esc(x.chip || "News") + '</span></span>' +
      '<span class="fd-title">' + esc(x.title || "") + '</span><span class="fd-meta">' + esc(x.text || "") + '</span>' +
      go + '</span>' + close + '</div>';
  }

  // Lays cards into 1 column on phones, 2 side by side on wider screens, keeping date order left to right.
  // Two-column feeds: move cards from the end of the longer column to the shorter one until they end level.
  function balanceFeeds() {
    document.querySelectorAll(".feed").forEach(function (f) {
      var c = f.querySelectorAll(":scope > .feed-col");
      if (c.length !== 2) return;
      // Original reading order: first card of column 1, first of column 2, second of column 1...
      var items = Array.prototype.slice.call(f.querySelectorAll(":scope > .feed-col > *"));
      if (!items[0].hasAttribute("data-ord")) {
        var A = Array.prototype.slice.call(c[0].children), B = Array.prototype.slice.call(c[1].children), k = 0;
        for (var i = 0; i < Math.max(A.length, B.length); i++) {
          if (A[i]) A[i].setAttribute("data-ord", k++);
          if (B[i]) B[i].setAttribute("data-ord", k++);
        }
      }
      items.sort(function (x, y) { return x.getAttribute("data-ord") - y.getAttribute("data-ord"); });
      // Each card goes to whichever column is shorter at that moment
      items.forEach(function (el) { el.remove(); });
      f.querySelectorAll(".fd-img").forEach(function (im) { im.style.minHeight = ""; });
      items.forEach(function (el) { (c[0].offsetHeight <= c[1].offsetHeight ? c[0] : c[1]).appendChild(el); });
      // Whatever gap is left, the shorter column's pictures grow to fill it (poster stays whole on its blurred backdrop)
      var a = c[0].offsetHeight, b = c[1].offsetHeight, S = a < b ? c[0] : c[1], gap = Math.abs(a - b);
      if (gap < 8) return;
      var imgs = Array.prototype.slice.call(S.querySelectorAll(".fd-img"));
      if (!imgs.length) return;
      var extra = gap / imgs.length;
      imgs.forEach(function (im) { im.style.minHeight = (im.offsetHeight + extra) + "px"; });
    });
  }
  window.addEventListener("resize", rebalanceSoon);
  var balTimer;
  function rebalanceSoon() { clearTimeout(balTimer); balTimer = setTimeout(balanceFeeds, 120); }
  document.addEventListener("load", function (e) { if (e.target.tagName === "IMG" && e.target.closest(".feed")) rebalanceSoon(); }, true);

  function feedHTML(cards) {
    rebalanceSoon();
    var cols = window.innerWidth >= 600 && cards.length > 1 ? 2 : 1;
    if (cols === 1) return '<div class="feed"><div class="feed-col">' + cards.join("") + '</div></div>';
    var a = [], b = [];
    cards.forEach(function (c, i) { (i % 2 ? b : a).push(c); });
    return '<div class="feed"><div class="feed-col">' + a.join("") + '</div><div class="feed-col">' + b.join("") + '</div></div>';
  }

  function renderDiscover() {
    var w = windowFor(state.when);
    $("whenLabel").textContent = w.label;
    var list = state.events.filter(function (e) { return inWindow(e, w); });
    list.sort(function (a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });

    var spots = (state.spotlight || []).map(spotCard);
    if (list.length) {
      var top = list.map(fdCard);
      Array.prototype.splice.apply(top, [1, 0].concat(spots));
      $("featured").innerHTML = feedHTML(top);
    } else if (spots.length) {
      $("featured").innerHTML = feedHTML(spots);
    } else {
      var other = state.when === "weekend" ? ["Check tonight", "tonight"] : ["Check the weekend", "weekend"];
      $("featured").innerHTML = state.events.length
        ? emptyCard("Nothing listed yet", "We haven't found anything for " + w.heading.toLowerCase() + " so far. New events land every week.", other[0], other[1])
        : emptyCard("Events dropping soon", "We're lining up the best of Malta and Gozo. Save this page to your home screen and check back this week.", "", "");
    }

    // Everything else coming up, with news and a sponsored card mixed in
    var rest = state.events.filter(function (e) { return !inWindow(e, w); });
    var news = (state.news || []).slice(0, 6), cards = [], ni = 0;
    rest.forEach(function (e, i) {
      cards.push(fdCard(e));
      if (i === 2) cards.push(adCard());
      if (i % 4 === 3 && news[ni]) cards.push(newsCard(news[ni++]));
    });
    $("thisWeekTitle").textContent = "Coming up";
    var row = $("eventRow");
    row.closest("section").hidden = !cards.length;
    row.innerHTML = cards.length ? feedHTML(cards) : "";
  }

  function renderSaved() {
    var ids = getSaved();
    var list = state.events.filter(function (e) { return ids.indexOf(e.id) !== -1; });
    $("savedList").innerHTML = list.length
      ? feedHTML(list.map(fdCard))
      : emptyCard("Nothing saved yet", "Tap the bookmark on any event and it will wait for you here.", "Find something", "tonight");
  }

  function render() {
    renderDiscover();
    if (state.tab === "saved") renderSaved();
  }

  /* ---------- filters ---------- */
  var WHEN_INDEX = { tonight: 0, tomorrow: 1, weekend: 2 };
  function setWhen(mode) {
    state.when = mode;
    var idx = WHEN_INDEX[mode];
    var ind = $("whenInd");
    document.querySelectorAll(".seg-btn").forEach(function (b) {
      b.setAttribute("aria-pressed", String(b.dataset.when === mode));
    });
    if (idx === undefined) { ind.style.opacity = "0"; }
    else { ind.style.opacity = "1"; ind.style.transform = "translateX(" + (idx * 100) + "%)"; }
    document.querySelector(".cal-btn").classList.toggle("active", mode === "date");
    renderDiscover();
  }

  /* ---------- tabs ---------- */
  var KNOCK_ON = (window.MYROCK_CONFIG || {}).knock !== false;
  var TAB_INDEX = KNOCK_ON ? { discover: 0, knock: 1, saved: 2, useful: 3 } : { discover: 0, saved: 1, useful: 2 };
  if (!KNOCK_ON) {
    var kb = document.querySelector('.tab[data-tab="knock"]'); if (kb) kb.remove();
    document.documentElement.classList.add("no-knock");
  }
  var VIEW_FOR = { discover: "view-discover", useful: "view-discover", knock: "view-knock", saved: "view-saved" };
  function setTab(tab) {
    if (!(tab in TAB_INDEX)) tab = "discover";
    var prev = TAB_INDEX[state.tab], next = TAB_INDEX[tab];
    state.tab = tab;
    $("tabInd").style.transform = "translateX(" + (next * 100) + "%)";
    document.querySelectorAll(".tab").forEach(function (b) {
      if (b.dataset.tab === tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
    });
    var target = $(VIEW_FOR[tab]);
    var wasHidden = target.hidden;
    ["view-discover", "view-knock", "view-saved"].forEach(function (id) { $(id).hidden = id !== VIEW_FOR[tab]; });
    document.documentElement.classList.toggle("on-knock", tab === "knock");
    if (wasHidden) {
      target.classList.remove("view-in", "from-left");
      void target.offsetWidth;
      target.classList.add("view-in");
      if (next < prev) target.classList.add("from-left");
    }
    // Keep #knock in the address so the billboard can be shared as a link.
    try {
      if (tab === "knock" && location.hash !== "#knock") history.replaceState(null, "", "#knock");
      else if (tab !== "knock" && location.hash === "#knock") history.replaceState(null, "", location.pathname + location.search);
    } catch (e) {}
    if (tab === "saved") renderSaved();
    if (tab === "knock" && window.KNOCK) window.KNOCK.render();
    if (tab === "useful") $("useful").scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    else window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
    if (navigator.vibrate) { try { navigator.vibrate(8); } catch (e) {} }
  }

  /* ---------- news ---------- */
  function renderNews(items) {
    if (!Array.isArray(items) || !items.length) items = [{ text: "Welcome to myRock" }];
    var one = items.map(function (n) {
      var text = esc(n.text || "");
      var inner = n.link ? '<a href="' + esc(safeUrl(n.link)) + '" target="_blank" rel="noopener noreferrer">' + text + "</a>" : text;
      return '<span class="item">' + inner + '</span><span class="sep" aria-hidden="true">●</span>';
    }).join("");
    $("ticker").innerHTML = '<span style="display:flex;align-items:center">' + one + '</span><span style="display:flex;align-items:center" aria-hidden="true">' + one + "</span>";
    // Same reading speed however many headlines there are.
    var chars = items.reduce(function (n, i) { return n + String(i.text || "").length; }, 0);
    $("ticker").style.animationDuration = Math.max(30, Math.round(chars * 0.16)) + "s";
  }

  /* ---------- weather ---------- */
  var WICON = {
    sun: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5"/><line x1="12" y1="2" x2="12" y2="4"/><line x1="12" y1="20" x2="12" y2="22"/><line x1="2" y1="12" x2="4" y2="12"/><line x1="20" y1="12" x2="22" y2="12"/><line x1="4.9" y1="4.9" x2="6.3" y2="6.3"/><line x1="17.7" y1="17.7" x2="19.1" y2="19.1"/><line x1="4.9" y1="19.1" x2="6.3" y2="17.7"/><line x1="17.7" y1="6.3" x2="19.1" y2="4.9"/></svg>',
    moon: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>',
    cloud: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 11a3.5 3.5 0 0 0 1 7z"/></svg>',
    rain: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 15h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z"/><line x1="9" y1="18" x2="8" y2="21"/><line x1="13" y1="18" x2="12" y2="21"/><line x1="17" y1="18" x2="16" y2="21"/></svg>',
    storm: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 15h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 8a3.5 3.5 0 0 0 1 7z"/><polyline points="12 15 10 19 13 19 11 23"/></svg>'
  };
  function describe(code, isDay) {
    if (code === 0) return [isDay ? "Sunny" : "Clear", isDay ? "sun" : "moon"];
    if (code === 1 || code === 2) return ["Partly cloudy", isDay ? "sun" : "moon"];
    if (code === 3) return ["Cloudy", "cloud"];
    if (code === 45 || code === 48) return ["Foggy", "cloud"];
    if (code >= 51 && code <= 67) return ["Rainy", "rain"];
    if (code >= 71 && code <= 77) return ["Snow?!", "cloud"];
    if (code >= 80 && code <= 82) return ["Showers", "rain"];
    if (code >= 95) return ["Storms", "storm"];
    return ["Weather", "cloud"];
  }
  function loadWeather() {
    var w = CFG.weather || { lat: 35.8989, lon: 14.5146, place: "Malta" };
    var base = "latitude=" + w.lat + "&longitude=" + w.lon + "&timezone=" + encodeURIComponent(TZ);
    var air = getJSON("https://api.open-meteo.com/v1/forecast?" + base + "&current=temperature_2m,weather_code,wind_speed_10m,is_day");
    var sea = getJSON("https://marine-api.open-meteo.com/v1/marine?" + base + "&current=sea_surface_temperature");
    Promise.allSettled([air, sea]).then(function (res) {
      if (res[0].status !== "fulfilled" || !res[0].value.current) {
        $("wDesc").textContent = "Weather unavailable";
        $("wSub").textContent = w.place;
        return;
      }
      var c = res[0].value.current;
      var d = describe(c.weather_code, c.is_day === 1);
      $("wIcon").innerHTML = WICON[d[1]];
      $("wTemp").textContent = Math.round(c.temperature_2m) + "°";
      $("wDesc").textContent = d[0] + " · " + w.place;
      var sub = "Wind " + Math.round(c.wind_speed_10m) + " km/h";
      if (res[1].status === "fulfilled" && res[1].value.current && typeof res[1].value.current.sea_surface_temperature === "number") {
        sub += " · Sea " + Math.round(res[1].value.current.sea_surface_temperature) + "°";
      }
      $("wSub").textContent = sub;
    });
  }

  /* ---------- Music on: 24/7 live YouTube streams (load only when tapped) ---------- */
  function renderStreams(list) {
    if (!Array.isArray(list) || !list.length) return;
    $("lmRow").innerHTML = list.map(function (v) {
      var id = String(v.id || "").replace(/[^A-Za-z0-9_-]/g, "");
      return '<div class="lm-card" data-yt="' + id + '">' +
        '<button type="button" class="lm-play press" aria-label="Play ' + esc(v.title || "") + '">' +
        '<img src="https://i.ytimg.com/vi/' + id + '/hqdefault.jpg" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">' +
        '<span class="lm-live">LIVE</span><span class="lm-btn" aria-hidden="true"><svg width="26" height="26" viewBox="0 0 24 24" fill="#fff"><path d="M8 5v14l11-7z"/></svg></span></button>' +
        '<div class="lm-meta"><span class="lm-tag">' + esc(v.tag || "") + '</span><span class="lm-title">' + esc(v.title || "") + '</span></div></div>';
    }).join("");
    $("liveMusic").hidden = false;
    $("lmRow").addEventListener("click", function (e) {
      var b = e.target.closest(".lm-play"); if (!b) return;
      var card = b.closest(".lm-card"), id = card.getAttribute("data-yt");
      // Only one stream plays at a time
      document.querySelectorAll(".lm-card iframe").forEach(function (f) {
        var c = f.closest(".lm-card"); f.remove(); c.querySelector(".lm-play").hidden = false;
      });
      var f = document.createElement("iframe");
      f.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1&rel=0";
      f.title = card.querySelector(".lm-title").textContent;
      f.allow = "autoplay; encrypted-media; picture-in-picture";
      f.allowFullscreen = true;
      b.hidden = true;
      card.insertBefore(f, card.firstChild);
    });
  }

  /* ---------- Minuta Kollox! (one minute videos) ---------- */
  function renderVideos(list) {
    if (!Array.isArray(list) || !list.length) return;
    list = list.slice().sort(function (a, b) { return String(b.added || "").localeCompare(String(a.added || "")); });
    $("mkRow").innerHTML = list.map(function (v) {
      return '<figure class="mk-card glass-dark"><video class="mk-vid" controls playsinline preload="none" poster="' + esc(v.poster || "") + '">' +
        '<source src="' + esc(v.src) + '" type="video/mp4"></video>' +
        '<figcaption class="mk-title">' + esc(v.title || "") + '</figcaption></figure>';
    }).join("");
    $("minuta").hidden = false;
    // Only one video plays at a time
    $("mkRow").addEventListener("play", function (e) {
      document.querySelectorAll(".mk-vid").forEach(function (v) { if (v !== e.target) v.pause(); });
    }, true);
  }

  /* ---------- links from config ---------- */
  function setupLinks() {
    // Top strip: a paying sponsor if there is one, otherwise "follow us on Facebook".
    var ad = $("adSlot"), sp = CFG.sponsor || {}, fb = (CFG.socials || {}).facebook;
    if (hasSponsor()) {
      ad.href = safeUrl(sp.link); ad.target = "_blank"; ad.rel = "noopener noreferrer sponsored";
      ad.querySelector(".ad-title").textContent = sp.name;
      ad.querySelector(".ad-sub").textContent = sp.line || ""; ad.querySelector(".ad-sub").hidden = !sp.line;
      ad.querySelector(".btn-white").textContent = "Check it out";
      if (sp.logo) ad.querySelector(".ad-logo").innerHTML = '<img src="' + esc(sp.logo) + '" alt="">';
    } else if (fb) {
      ad.href = safeUrl(fb); ad.target = "_blank"; ad.rel = "noopener noreferrer";
      ad.classList.add("ad-house");
      ad.querySelector(".kicker-sm").textContent = "Follow us";
      ad.querySelector(".ad-title").textContent = "myRock on Facebook";
      ad.querySelector(".ad-sub").textContent = ""; ad.querySelector(".ad-sub").hidden = true;
      ad.querySelector(".btn-white").textContent = "Follow";
      ad.querySelector(".ad-logo").innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M14.6 7.2h3V3.2h-3.4c-3.2 0-5.1 2-5.1 5.1v2.5H6.6v4.3h2.5v7.7h4.7v-7.7h3.3l.6-4.3h-3.9V8.8c0-.9.3-1.6.8-1.6z" stroke="#fff" stroke-width=".6" stroke-linejoin="round"/></svg>';
    } else {
      ad.hidden = true;
    }
    var fa = $("footAdvertise");
    if (fa && CFG.adEmail) fa.href = "mailto:" + CFG.adEmail + "?subject=" + encodeURIComponent("Advertise on myRock");
    else if (fa) fa.hidden = true;

    $("knockTile").addEventListener("click", function (e) {
      e.preventDefault();
      if (KNOCK_ON) { setTab("knock"); return; }
      var g = $("minuta"); if (g && !g.hidden) g.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    });

    var s = CFG.socials || {}, html = "";
    if (s.facebook) html += '<a class="glass press" href="' + esc(safeUrl(s.facebook)) + '" target="_blank" rel="noopener noreferrer">Facebook ' + ICON.ext + "</a>";
    if (s.instagram) html += '<a class="glass press" href="' + esc(safeUrl(s.instagram)) + '" target="_blank" rel="noopener noreferrer">Instagram ' + ICON.ext + "</a>";
    if (html) $("socialLinks").innerHTML = html; else $("socials").hidden = true;
  }

  /* ---------- events wiring ---------- */
  function wire() {
    document.querySelectorAll(".seg-btn").forEach(function (b) {
      b.addEventListener("click", function () { setWhen(b.dataset.when); });
    });
    $("datePick").min = todayMalta();
    $("datePick").addEventListener("change", function () {
      if (!this.value) return;
      state.pickedDate = this.value;
      setWhen("date");
    });
    document.querySelector(".cal-btn").addEventListener("click", function () {
      var dp = $("datePick");
      if (dp.showPicker) { try { dp.showPicker(); } catch (e) {} }
    });
    document.querySelectorAll(".tab").forEach(function (b) {
      b.addEventListener("click", function () { setTab(b.dataset.tab); });
    });
    document.addEventListener("click", function (e) {
      var sb = e.target.closest("[data-save]");
      if (sb) {
        e.preventDefault();
        var id = sb.getAttribute("data-save"), list = getSaved(), i = list.indexOf(id);
        if (i === -1) { list.push(id); toast("Saved"); } else { list.splice(i, 1); toast("Removed from saved"); }
        setSaved(list);
        document.querySelectorAll('[data-save="' + CSS.escape(id) + '"]').forEach(function (btn) {
          btn.setAttribute("aria-pressed", String(i === -1));
          btn.classList.remove("pop"); void btn.offsetWidth; btn.classList.add("pop");
        });
        if (state.tab === "saved") renderSaved();
        return;
      }
      var go = e.target.closest("[data-goto]");
      if (go) {
        if (state.tab !== "discover") setTab("discover");
        setWhen(go.getAttribute("data-goto"));
      }
    });
  }

  /* ---------- start ---------- */
  var lastCols = window.innerWidth >= 600;
  window.addEventListener("resize", function () {
    var c = window.innerWidth >= 600;
    if (c !== lastCols && state.events) { lastCols = c; render(); }
  });
  function start() {
    wire();
    setupLinks();
    $("featured").innerHTML = '<div class="skeleton" style="height:420px"></div>';
    var demo = CFG.demo === true || /[?&]demo=1/.test(location.search);

    getJSON("data/ads.json").then(function (l) {
      var now = Date.now();
      state.ads = (Array.isArray(l) ? l : []).filter(function (x) { return x.image && x.link && (!x.until || Date.parse(x.until) > now); });
      if (state.events) renderDiscover();
    }).catch(function () {});
    getJSON("data/spotlight.json").then(function (l) {
      var now = Date.now();
      state.spotlight = (Array.isArray(l) ? l : []).filter(function (x) { return x.image && (!x.until || Date.parse(x.until) > now); });
      if (state.events) renderDiscover();
    }).catch(function () {});
    getJSON("data/streams.json").then(renderStreams).catch(function () {});
    getJSON("data/videos.json").then(renderVideos).catch(function () {});
    getJSON("data/news.json").then(function (n) { state.news = Array.isArray(n) ? n : []; renderNews(n); if (state.events) renderDiscover(); }).catch(function () { renderNews([]); });

    getJSON("data/events.json").catch(function () { return []; }).then(function (real) {
      var list = normalise(real, false);
      if (!list.length && demo) {
        return getJSON("data/sample-events.json").then(function (s) {
          state.sample = true;
          $("sampleBanner").hidden = false;
          return normalise(s, true);
        }).catch(function () { return []; });
      }
      return list;
    }).then(function (list) {
      state.events = list.filter(function (e) { return e.poster && e.image; }); // house rule: no official poster, no listing
      // Default to the first window that has something on.
      var mode = "tonight";
      if (!list.some(function (e) { return inWindow(e, windowFor("tonight")); })) {
        if (list.some(function (e) { return inWindow(e, windowFor("tomorrow")); })) mode = "tomorrow";
        else if (list.some(function (e) { return inWindow(e, windowFor("weekend")); })) mode = "weekend";
      }
      setWhen(mode);
    });

    if (window.KNOCK && KNOCK_ON) window.KNOCK.init(demo);
    if (KNOCK_ON) {
      if (location.hash === "#knock") setTab("knock");
      window.addEventListener("hashchange", function () { if (location.hash === "#knock") setTab("knock"); });
    }

    loadWeather();
    setInterval(loadWeather, 30 * 60 * 1000);

    if ("serviceWorker" in navigator && location.protocol === "https:") {
      navigator.serviceWorker.register("sw.js").catch(function () {});
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
