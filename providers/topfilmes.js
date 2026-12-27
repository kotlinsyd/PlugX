// TopFilmes (PT-BR) PlugX plug. Chain adapted from saimuelbr's CloudStream
// TopFilmes provider (site search -> player page -> direct MP4 source).
// PlugX adaptation: Kotlinsyd. Original author credit: saimuelbr.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://www.topfilmes.biz";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";

function norm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function similarity(a, b) {
  const A = new Set(norm(a).split(" ").filter(Boolean));
  const B = new Set(norm(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  A.forEach(function (w) { if (B.has(w)) hit++; });
  return hit / Math.max(A.size, B.size);
}
function decodeEntities(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  if (isTv) return null; // TopFilmes catalogue is movies only
  const isImdb = typeof id === "string" && id.startsWith("tt");
  for (const key of TMDB_API_KEYS) {
    try {
      let tmdbId = null, title = "", year = "";
      if (!isImdb && /^\d+$/.test(String(id))) {
        tmdbId = String(id);
      } else if (isImdb) {
        const fr = await fetch("https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id",
          { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(5000) });
        if (!fr.ok) continue;
        const fd = await fr.json();
        const arr = fd && fd.movie_results;
        if (!arr || !arr.length) return null;
        tmdbId = String(arr[0].id);
      } else return null;
      const titles = [];
      const langResults = await Promise.all(["pt-BR", "en-US"].map(async function (lang) {
        try {
          const r = await fetch("https://api.tmdb.org/3/movie/" + tmdbId + "?api_key=" + key + "&language=" + lang,
            { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(20000) });
          return r.ok ? await r.json() : null;
        } catch (_) { return null; }
      }));
      for (const d of langResults) {
        if (!d) continue;
        if (d.title && titles.indexOf(d.title) < 0) titles.push(d.title);
        if (d.original_title && titles.indexOf(d.original_title) < 0) titles.push(d.original_title);
        if (!year && d.release_date) year = String(d.release_date).split("-")[0];
        if (!title) title = d.title || "";
      }
      if (titles.length) return { tmdbId: tmdbId, title: titles[titles.length - 1], titles: titles, year: year };
    } catch (_) {}
  }
  return null;
}

async function fetchText(url, referer, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Referer": referer || BASE_URL + "/", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.5" },
    signal: __timeoutSignal(ms || 20000)
  });
  if (!r.ok) return null;
  return await r.text();
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const meta = await resolveTmdb(tmdbId, mediaType || "movie");
    if (!meta) return [];

    // Search by PT-BR title first, then the other known titles.
    let slug = null;
    for (const q of meta.titles) {
      const html = await fetchText(BASE_URL + "/busca?q=" + encodeURIComponent(q), BASE_URL + "/");
      if (!html) continue;
      const cardRe = /<div class="filme">\s*<a href="(\/assistir\/[^"]+)"[^>]*>[\s\S]*?<div class="title">([^<]+)<\/div>\s*<div class="year">(\d{4})<\/div>/g;
      let m;
      while ((m = cardRe.exec(html)) !== null) {
        const cardTitle = decodeEntities(m[2]).trim();
        const cardYear = m[3];
        const sim = Math.max.apply(null, meta.titles.map(function (t) { return similarity(t, cardTitle); }));
        if (sim < 0.7) continue;
        if (meta.year && cardYear && Math.abs(parseInt(cardYear, 10) - parseInt(meta.year, 10)) > 1) continue;
        slug = m[1].replace("/assistir/", "");
        break;
      }
      if (slug) break;
    }
    if (!slug) return [];

    // Title page lists player numbers; each player page carries a direct MP4.
    const titleHtml = await fetchText(BASE_URL + "/assistir/" + slug, BASE_URL + "/");
    let players = [1];
    if (titleHtml) {
      const found = [];
      const pRe = /\/player\/[^"']+\?player=(\d+)/g;
      let pm;
      while ((pm = pRe.exec(titleHtml)) !== null) {
        const n = parseInt(pm[1], 10);
        if (found.indexOf(n) < 0) found.push(n);
      }
      if (found.length) players = found.slice(0, 4);
    }

    const rows = [];
    const seen = {};
    await Promise.all(players.map(async function (n) {
      try {
        const html = await fetchText(BASE_URL + "/player/" + slug + "?player=" + n,
          BASE_URL + "/assistir/" + slug);
        if (!html) return;
        const sRe = /<source\s+[^>]*src="([^"]+)"[^>]*>/g;
        let sm;
        while ((sm = sRe.exec(html)) !== null) {
          const sizeM = sm[0].match(/size="(\d+)"/);
          sm[2] = sizeM ? sizeM[1] : null;
          let src = decodeEntities(sm[1]);
          if (src.startsWith("//")) src = "https:" + src;
          if (!/^https?:\/\//.test(src) || seen[src]) continue;
          seen[src] = true;
          const size = sm[2] ? parseInt(sm[2], 10) : 0;
          const quality = size >= 2000 ? "2160p" : size >= 1000 ? "1080p" :
            size >= 700 ? "720p" : size >= 460 ? "480p" : size > 0 ? size + "p" : "";
          const headers = { "User-Agent": UA, "Referer": BASE_URL + "/" };
          rows.push({
            name: [meta.title, meta.year, "TopFilmes", quality].filter(Boolean).join(" ") + " | MP4 | PT-BR Dublado",
            description: [quality, "MP4", "PT-BR Dublado"].filter(Boolean).join(" \u2022 "),
            title: [quality, "MP4", "PT-BR Dublado"].filter(Boolean).join(" \u2022 "),
            url: src,
            quality: quality || "MP4",
            type: "mp4",
            headers: headers,
            behaviorHints: { proxyHeaders: { request: headers } },
            provider: "topfilmes"
          });
        }
      } catch (_) {}
    }));
    rows.sort(function (a, b) {
      return (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0);
    });
    return rows;
  } catch (e) {
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
}
if (typeof globalThis !== "undefined") {
  globalThis.getStreams = getStreams;
}
if (typeof global !== "undefined") {
  global.getStreams = getStreams;
}

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// TopFilmes replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "TopFilmes";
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
