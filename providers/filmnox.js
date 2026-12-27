// FilmNox (filmnox.com -> filmynax.top since 2026-12-27 audit) — Hindi/Bollywood download-index site.
// Chain: TMDB title/year -> DLE GET search -> post page -> go_link short link
// -> linkmake.in/view page -> filesdl.in/cloud pages -> "Direct Download"
// fffast.filesdl.in/zdownload.php link (Google Drive backend, byte-verified
// MKV). Movie only. Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
// NOTE: the filesdl pages also list HubCloud / GDFlix / PixelDrain / GoFile
// mirrors — those are DELIBERATELY skipped: HubCloud+GDFlix are already
// covered by the live MoviesDrive plug and PixelDrain by the live PixelDrain
// plug. Only the fffast direct-download rows (a backend no live plug uses)
// are returned.
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const BASE = "https://filmynax.top"; // audit 2026-12-27: filmnox.com 301s to filmynax.top homepage (path dropped); search works on new base

async function tmdbMeta(tmdbId, mediaType) {
  try {
    const r = await fetch("https://api.themoviedb.org/3/" + mediaType + "/" + tmdbId + "?api_key=" + TMDB_KEY, { headers: { "User-Agent": UA } });
    if (!r.ok) return null;
    const j = await r.json();
    const title = j.title || j.name || "";
    const date = j.release_date || j.first_air_date || "";
    return { title: title, year: date ? date.slice(0, 4) : "" };
  } catch (e) { return null; }
}

function titleScore(title, text) {
  const words = title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function (w) { return w.length > 2; });
  if (!words.length) return 0;
  const hay = text.toLowerCase();
  let hit = 0;
  for (const w of words) { if (hay.indexOf(w) !== -1) hit++; }
  return hit / words.length;
}

function qualityOf(text) {
  const m = text.match(/(2160p|1080p|720p|480p|360p)/i);
  return m ? m[1].toLowerCase() : "";
}

// House row-format helpers (display-only; same streams, new name/title).
// Size on the site is a human string ("1.35 GB") — parse it to byte number.
function parseSizeBytes(text) {
  const m = String(text || "").match(/(\d+(?:\.\d+)?)\s*(gb|mb|kb)/i);
  if (!m) return null;
  const v = parseFloat(m[1]);
  const u = m[2].toLowerCase();
  if (u === "gb") return Math.round(v * 1024 * 1024 * 1024);
  if (u === "mb") return Math.round(v * 1024 * 1024);
  return Math.round(v * 1024);
}

function humanSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(0) + " MB";
  return bytes + " B";
}

function cleanName(name) {
  return String(name || "").replace(/\.(mkv|mp4|avi|webm|m3u8)$/i, "")
    .replace(/[\[\]()._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extOf(fname) {
  const m = String(fname || "").match(/\.(mkv|mp4|avi|webm|m3u8)$/i);
  return m ? m[1].toUpperCase() : "";
}

// Language from the release filename; FilmNox is a Hindi/Bollywood index,
// so a filename with no language marker is still Hindi audio.
function languageOf(fname) {
  const t = String(fname || "");
  if (/\bdual\b/i.test(t)) return "Dual Audio";
  if (/\bmulti\b/i.test(t)) return "Multi Audio";
  return "Hindi";
}

function houseRow(meta, fname, sizeText, href) {
  const q = qualityOf(fname || href);
  const sizeBytes = parseSizeBytes(sizeText);
  const ext = extOf(fname);
  const lang = languageOf(fname);
  const clean = cleanName(fname);
  const title = (meta && meta.title) || "";
  const year = (meta && meta.year) || "";
  const name = (title + " " + year + " FilmNox" + (q ? " " + q : "")).replace(/\s+/g, " ").trim();
  const parts = [];
  if (q) parts.push("📺 " + q);
  if (lang) parts.push("🌐 " + lang);
  if (sizeBytes !== null) parts.push("💾 " + humanSize(sizeBytes));
  if (ext) parts.push("🎞️ " + ext);
  if (clean) parts.push("ℹ️ " + clean);
  // Full details in name too (Nuvio shows name, hides title).
  const nameParts = [name];
  if (lang) nameParts.push(lang);
  if (sizeBytes !== null) nameParts.push(humanSize(sizeBytes));
  if (ext) nameParts.push(ext);
  if (clean) nameParts.push(clean);
  const row = {
    url: href,
    name: nameParts.join(" | "),
    title: parts.join("  |  "),
    headers: { "User-Agent": UA }
  };
  if (q) row.quality = q;
  if (sizeBytes !== null) row.size = humanSize(sizeBytes);
  if (lang) row.language = lang;
  return row;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie" && mediaType !== "tv") return [];
  try {
    const meta = await tmdbMeta(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const cheerio = require("cheerio");
    // TV: match the season pack (e.g. "breaking-bad-s1-2008-...").
    // A season pack holds the whole season; the returned rows say so.
    const seasonRe = (mediaType === "tv" && season) ? new RegExp("(?:^|[^0-9])s0?" + season + "(?:[^0-9]|$)", "i") : null;
    const seasonText = (mediaType === "tv" && season) ? ("season " + season) : "";
    // 1. DLE GET search (POST times out from some seats; GET works).
    // Fall back to the first word: DLE search with a colon/subtitle
    // (e.g. "Pushpa: The Rise") can return nothing while "Pushpa" finds it.
    let cands = [];
    const queries = [meta.title];
    const firstWord = meta.title.split(/[\s:–—-]+/).filter(function (w) { return w.length > 2; })[0];
    if (firstWord && firstWord.toLowerCase() !== meta.title.toLowerCase()) queries.push(firstWord);
    for (const q of queries) {
      const sres = await fetch(BASE + "/index.php?do=search&subaction=search&story=" + encodeURIComponent(q), { headers: { "User-Agent": UA } });
      if (!sres.ok) continue;
      const html = await sres.text();
      const $ = cheerio.load(html);
      $("a[href]").each(function (_, el) {
        const href = $(el).attr("href");
        if (!href || href.indexOf(".html") === -1) return;
        if (href.indexOf("page-") !== -1 || href.indexOf("site-") !== -1) return;
        const text = $(el).text() + " " + href;
        let sc = titleScore(meta.title, text);
        if (meta.year && text.indexOf(meta.year) !== -1) sc += 0.3;
        if (seasonRe && seasonRe.test(href)) sc += 0.4;
        else if (seasonRe && seasonText && text.toLowerCase().indexOf(seasonText) !== -1) sc += 0.4;
        if (sc < 0.5) return;
        const url = href.indexOf("http") === 0 ? href : BASE + href;
        if (!cands.some(function (c) { return c.url === url; })) cands.push({ url: url, score: sc, text: text });
      });
      if (cands.length) break;
    }
    if (!cands.length) { console.log("[FilmNox] no title match for " + meta.title); return []; }
    // Best score first; skip a candidate whose text carries a different
    // year than the title (sequel / wrong-year guard).
    cands.sort(function (a, b) { return b.score - a.score; });
    const out = [];
    for (const cand of cands) {
      // Movie year guard: skip a candidate carrying a different year
      // (sequel / wrong-year). TV skips it: a season pack carries its own
      // season year, not the series' first-air year; the season token
      // in the score already picks the right season.
      if (mediaType === "movie" && meta.year) {
        const ym = cand.text.match(/\b(19|20)\d{2}\b/g) || [];
        if (ym.length && ym.indexOf(meta.year) === -1) continue;
      }
      const streams = await streamsForPost(cand.url, cheerio, meta);
      if (streams.length) return streams;
    }
    return out;
  } catch (e) {
    console.error("[FilmNox] " + (e && e.message ? e.message : e));
    return [];
  }
}

async function streamsForPost(best, cheerio, meta) {
    // 2. Post page -> go_link short link.
    const pres = await fetch(best, { headers: { "User-Agent": UA } });
    if (!pres.ok) return [];
    const phtml = await pres.text();
    const $p = cheerio.load(phtml);
    let goLink = null;
    $p("a[href*=\"/go_link/\"]").each(function (_, el) {
      if (!goLink) { const h = $p(el).attr("href"); goLink = h.indexOf("http") === 0 ? h : BASE + h; }
    });
    if (!goLink) { console.log("[FilmNox] no go_link on post page"); return []; }
    // 3. go_link -> linkmake.in/view page listing filesdl /cloud/ links.
    const lres = await fetch(goLink, { headers: { "User-Agent": UA, "Referer": best } });
    if (!lres.ok) return [];
    const lhtml = await lres.text();
    const $l = cheerio.load(lhtml);
    const cloudLinks = [];
    $l("a[href*=\"filesdl.in/cloud/\"], a[href*=\"filesdl.top/cloud/\"]").each(function (_, el) {
      const h = $l(el).attr("href");
      if (h && cloudLinks.indexOf(h) === -1) cloudLinks.push(h);
    });
    if (!cloudLinks.length) { console.log("[FilmNox] no filesdl cloud links"); return []; }
    // 4. Each cloud page -> direct-download link only.
    // Audit 2026-12-27: the old fffast.filesdl.in/zdownload.php button is
    // gone; the cloud page (now new*.filesdl.top) carries a "Fast Cloud
    // Direct" button to fast_r2_dl.filesdl.in/fast_downalod_page.php?id=..
    // whose POST form (id + action=download) 303s to a direct r2.dev file
    // (206 + EBML verified on Dangal). HubCloud/GDFlix/PixelDrain mirrors
    // on the same page stay deliberately skipped (duplicate backends).
    const perCloud = await Promise.all(cloudLinks.map(async function (cl) {
      const rows = [];
      try {
        const cres = await fetch(cl, { headers: { "User-Agent": UA, "Referer": lres.url } });
        if (!cres.ok) return rows;
        const chtml = await cres.text();
        const $c = cheerio.load(chtml);
        let fname = "";
        $c("div.title").each(function (_, el) { if (!fname) fname = $c(el).text().trim(); });
        let size = "";
        $c("div.info").each(function (_, el) { const t = $c(el).text(); if (!size && t.indexOf("Size:") !== -1) size = t.replace("Size:", "").trim(); });
        // Legacy direct button, if it ever returns.
        $c("a[href*=\"fffast.filesdl.in/zdownload.php\"]").each(function (_, el) {
          const href = $c(el).attr("href");
          if (href) rows.push(houseRow(meta, fname, size, href));
        });
        if (rows.length) return rows;
        let fastPage = null;
        $c("a[href*=\"fast_downalod_page.php\"]").each(function (_, el) {
          if (!fastPage) fastPage = $c(el).attr("href");
        });
        if (!fastPage) return rows;
        const idm = fastPage.match(/[?&]id=([^&]+)/);
        if (!idm) return rows;
        const pres2 = await fetch(fastPage, {
          method: "POST",
          redirect: "manual",
          headers: { "User-Agent": UA, "Referer": fastPage, "Content-Type": "application/x-www-form-urlencoded" },
          body: "id=" + encodeURIComponent(idm[1]) + "&action=download"
        });
        const loc = pres2.headers.get("location");
        if (!loc || !/^https:\/\//i.test(loc)) return rows;
        if (!fname) {
          try { fname = decodeURIComponent(loc.split("/").pop().split("?")[0]); } catch (e) {}
        }
        rows.push(houseRow(meta, fname, size, loc));
      } catch (e) { /* one dead cloud link must not kill the rest */ }
      return rows;
    }));
    return perCloud.reduce(function (a, r) { return a.concat(r); }, []);
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// FilmNox replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "FilmNox";
  var orig = null;
  try { orig = (typeof module !== "undefined" && module.exports && module.exports.getStreams) || null; } catch (e) {}
  if (!orig) { try { orig = (typeof globalThis !== "undefined" && globalThis.getStreams) || null; } catch (e) {} }
  if (!orig) { try { orig = (typeof global !== "undefined" && global.getStreams) || null; } catch (e) {} }
  if (!orig || orig.__plugxEmoji) return;

  var FLAGS = { hindi: "🇮🇳", english: "🇬🇧", tamil: "🇮🇳", telugu: "🇮🇳", malayalam: "🇮🇳", kannada: "🇮🇳", bengali: "🇮🇳", punjabi: "🇮🇳", marathi: "🇮🇳", urdu: "🇵🇰", arabic: "🇸🇦", turkish: "🇹🇷", spanish: "🇪🇸", french: "🇫🇷", german: "🇩🇪", portuguese: "🇧🇷", italian: "🇮🇹", ukrainian: "🇺🇦", russian: "🇷🇺", indonesian: "🇮🇩", japanese: "🇯🇵", korean: "🇰🇷", chinese: "🇨🇳", polish: "🇵🇱" };
  function clean(s) { return String(s == null ? "" : s).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}️]/gu, " ").replace(/\s+/g, " ").trim(); }
  function qLabel(q) {
    if (!q) return null;
    var m = String(q).match(/(2160|1440|1080|720|576|480|360|240)p?/i);
    if (m) { var n = m[1]; return n === "2160" ? "4K" : n === "1080" ? "FHD" : n === "720" ? "HD" : n + "p"; }
    if (/4k|uhd/i.test(q)) return "4K";
    if (/fhd/i.test(q)) return "FHD";
    if (/^hd$/i.test(String(q).trim())) return "HD";
    return null;
  }
  function fmtRow(row) {
    if (!row || typeof row !== "object" || !row.name) return row;
    var name = String(row.name);
    if (name.indexOf("🔥") === 0) return row;
    var title = clean(row.title || "");
    var segs = name.split("|").map(function (s) { return clean(s); }).filter(Boolean);
    var head = segs.shift() || "";
    var all = clean(name + " " + title);
    // quality
    var quality = row.quality || (all.match(/\b(2160|1440|1080|720|576|480|360|240)p\b/i) || [])[0] || null;
    var label = qLabel(quality);
    // episode
    var ep = (all.match(/\bS(\d{1,2})\s?E(\d{1,3})\b/i) || []);
    var epStr = ep.length ? "S" + ("0" + ep[1]).slice(-2) + " E" + ("0" + ep[2]).slice(-2) : null;
    // title + year from head: strip plug, quality, episode
    var t = head;
    if (PLUG) t = t.replace(new RegExp("\\b" + PLUG.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "i"), " ");
    t = t.replace(/\b(2160|1440|1080|720|576|480|360|240)p\b/gi, " ").replace(/\bS\d{1,2}\s?E\d{1,3}\b/gi, " ").replace(/\s+/g, " ").trim();
    var years = t.match(/\b(19|20)\d{2}\b/g) || [];
    var year = years.length ? years[years.length - 1] : null;
    if (year) { var yi = t.lastIndexOf(year); t = (t.slice(0, yi) + t.slice(yi + year.length)).replace(/\s+/g, " ").trim(); }
    // classify remaining segments
    var size = null, ext = null, lang = null, extra = [];
    segs.forEach(function (s) {
      if (!size && /^\d+(\.\d+)?\s?(GB|MB|GiB|MiB)$/i.test(s)) size = s.replace(/iB$/i, "B");
      else if (!ext && /^(MKV|MP4|HLS|M3U8|AVI|WEBM|TS)$/i.test(s)) ext = s.toUpperCase();
      else if (!lang && s.length <= 40 && !/\d{4}/.test(s) && /(hindi|english|tamil|telugu|malayalam|kannada|bengali|punjabi|marathi|urdu|arabic|turkish|spanish|french|german|portuguese|italian|ukrainian|russian|indonesian|japanese|korean|chinese|polish|original|dual|multi|sub|dub)/i.test(s)) lang = s;
      else extra.push(s);
    });
    if (!size) { var sm = all.match(/\b\d+(\.\d+)?\s?(GB|MB)\b/i); if (sm) size = sm[0].replace(/\s+/, " "); }
    if (row.size && typeof row.size === "string" && /\d/.test(row.size) && !size) size = row.size;
    if (!lang && row.language) lang = clean(row.language);
    // source / codec / audio from file segment + title (real tokens only)
    var src = (all.match(/\b(WEB[- ]?DL|WEBRip|BluRay|BRRip|HDRip|DVDRip|HDTV|CAM|TS)\b/i) || [])[0] || null;
    var codec = (all.match(/\b(H\.?264|H\.?265|x264|x265|HEVC|AV1|VP9)\b/i) || [])[0] || null;
    var audio = (all.match(/\b(AAC|EAC3|AC3|DTS(?:-HD)?|TrueHD|Atmos|MP3|Opus)(?:\s?[257]\.\d)?\b/i) || [])[0] || null;
    var lines = [];
    lines.push("🔥 " + (label || ext || PLUG));
    if (t) lines.push("🎬 " + t + (year ? " (" + year + ")" : "") + (epStr ? " " + epStr : ""));
    var vline = [src ? src.replace(/WEB\s?DL/i, "WEB-DL") : null, codec ? codec.replace(/^H265$/i, "H.265").replace(/^H264$/i, "H.264") : null, (!src && !codec) ? ext : null].filter(Boolean).join(" ");
    if (vline) lines.push("🎥 " + vline);
    var aline = [];
    if (audio) aline.push(audio.toUpperCase().replace(/^EAC3/, "EAC3"));
    if (lang) {
      var lf = lang.split(/[,+/&]/).map(function (p) { p = p.trim(); var f = FLAGS[p.toLowerCase()]; return f ? f + " " + p : p; }).join(" / ");
      aline.push(lf);
    }
    if (aline.length) lines.push("🎧 " + aline.join(" "));
    if (size) lines.push("📦 " + size);
    lines.push("💻 Web Link 🔍 " + PLUG);
    row.name = lines.join("\n");
    return row;
  }
  function wrapped() {
    var args = arguments;
    return Promise.resolve(orig.apply(this, args)).then(function (rows) {
      if (Array.isArray(rows)) rows.forEach(fmtRow);
      return rows;
    });
  }
  wrapped.__plugxEmoji = true;
  try { if (typeof module !== "undefined" && module.exports) module.exports.getStreams = wrapped; } catch (e) {}
  try { if (typeof globalThis !== "undefined") globalThis.getStreams = wrapped; } catch (e) {}
  try { if (typeof global !== "undefined") global.getStreams = wrapped; } catch (e) {}
})();
