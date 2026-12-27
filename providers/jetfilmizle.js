// PlugX adaptation (Kotlinsyd): safe timeout without setTimeout reliance
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
async function __measuredQuality(url, headers) {
  try {
    const r = await fetch(url, { headers: headers, signal: __timeoutSignal(15000) });
    if (!r.ok) return null;
    const txt = await r.text();
    if (txt.indexOf("#EXTM3U") === -1) return null;
    let maxH = 0; const re = /RESOLUTION=\d+x(\d+)/g; let m;
    while ((m = re.exec(txt)) !== null) { const h = parseInt(m[1], 10); if (h > maxH) maxH = h; }
    if (txt.indexOf("#EXT-X-STREAM-INF") !== -1) {
      const lines = txt.split(/\r?\n/).filter(function (l) { return l && l.charAt(0) !== "#"; });
      if (lines.length) {
        let vurl = lines[0].trim();
        if (vurl.indexOf("http") !== 0) {
          const origin = url.split("/").slice(0, 3).join("/");
          vurl = vurl.charAt(0) === "/" ? origin + vurl : url.slice(0, url.lastIndexOf("/") + 1) + vurl;
        }
        const vr = await fetch(vurl, { headers: headers, signal: __timeoutSignal(15000) });
        if (!vr.ok) return null;
        const vtxt = await vr.text();
        if (vtxt.indexOf("#EXTM3U") === -1) return null;
      }
    }
    if (maxH >= 2000) return "2160p";
    if (maxH >= 1000) return "1080p";
    if (maxH >= 700) return "720p";
    if (maxH >= 460) return "480p";
    if (maxH > 0) return maxH + "p";
    return "";
  } catch (e) { return null; }
}
function __houseName(meta, plug, quality) {
  return [meta.title, meta.year || "", plug, quality || ""].filter(Boolean).join(" ");
}
// JetFilmizle (jetfilmizle.uk) — Turkish catalogue, Turkish dub/sub HLS.
// Chain re-mapped 2026-12-16 (site moved .net -> .eu, player changed):
// TMDB title (EN+TR) -> direct /film/<slug> page (IMDb id on the page must
// match TMDB's, wrong-title guard) -> session cookie from the page ->
// POST /jetplayer (film_id, source_index, player_type) -> PlayerX embed ->
// jwplayer sources file (relative watch/<id>/<token> HLS master).
// Movie only. Original community plug: port @keyiflerolsun / Wekmed
// (MoonCrown Nuvio repo); this chain is a fresh re-map by Kotlinsyd.
// Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
const BASE = "https://jetfilmizle.uk";

function titleToSlug(t) {
  return (t || "").toLowerCase()
    .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s")
    .replace(/ı/g, "i").replace(/İ/g, "i").replace(/ö/g, "o")
    .replace(/ç/g, "c").replace(/â/g, "a").replace(/û/g, "u")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function tmdbMeta(tmdbId) {
  const out = { title: "", titleTr: "", year: "", imdbId: "" };
  try {
    const r = await fetch("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY,
      { headers: { "User-Agent": UA }, signal: __timeoutSignal(20000) });
    if (r.ok) {
      const j = await r.json();
      out.title = j.title || j.original_title || "";
      out.year = (j.release_date || "").slice(0, 4);
      out.imdbId = j.imdb_id || "";
    }
  } catch (e) {}
  try {
    const r = await fetch("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY + "&language=tr-TR",
      { headers: { "User-Agent": UA }, signal: __timeoutSignal(20000) });
    if (r.ok) {
      const j = await r.json();
      out.titleTr = j.title || "";
    }
  } catch (e) {}
  return out.title ? out : null;
}

async function fetchFilmPage(slug) {
  try {
    const url = BASE + "/film/" + slug;
    const r = await fetch(url, { headers: { "User-Agent": UA, "Referer": BASE + "/" }, signal: __timeoutSignal(30000) });
    if (!r.ok) return null;
    const html = await r.text();
    const idm = html.match(/name="film_id" value="(\d+)"/);
    if (!idm) return null;
    let cookie = "";
    try {
      const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
      cookie = sc.map(function (c) { return c.split(";")[0].trim(); }).join("; ");
    } catch (e) {}
    const imdb = (html.match(/imdb\.com\/title\/(tt\d+)/) || [])[1] || "";
    return { url: url, html: html, filmId: idm[1], cookie: cookie, imdb: imdb };
  } catch (e) { return null; }
}

async function resolveSource(page, source, meta) {
  try {
    const headers = {
      "User-Agent": UA,
      "Referer": page.url,
      "Origin": BASE,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded"
    };
    if (page.cookie) headers["Cookie"] = page.cookie;
    const r = await fetch(BASE + "/jetplayer", {
      method: "POST",
      headers: headers,
      body: "film_id=" + page.filmId + "&source_index=" + source.index + "&player_type=" + source.type,
      signal: __timeoutSignal(30000)
    });
    if (!r.ok) return null;
    const html = await r.text();
    const im = html.match(/<iframe[^>]+src=['"]([^'"]+)['"]/i);
    if (!im) return null;
    let embed = im[1].replace(/&amp;/g, "&");
    if (embed.indexOf("//") === 0) embed = "https:" + embed;
    const er = await fetch(embed, { headers: { "User-Agent": UA, "Referer": BASE + "/" }, signal: __timeoutSignal(30000) });
    if (!er.ok) return null;
    const ehtml = await er.text();
    let file = null;
    const fm = ehtml.match(/"sources"\s*:\s*\[\s*\{\s*"file"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
               ehtml.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/);
    if (fm) file = fm[1].replace(/\\\//g, "/");
    if (!file) {
      const mm = ehtml.match(/https?:\/\/[^"'<> ]+\.m3u8[^"'<> ]*/);
      if (mm) file = mm[0];
    }
    if (!file) return null;
    let url = file;
    if (url.indexOf("http") !== 0) {
      const origin = embed.split("/").slice(0, 3).join("/");
      url = origin + "/" + url.replace(/^\//, "");
    }
    const playHeaders = { "User-Agent": UA, "Referer": embed };
    const q = await __measuredQuality(url, playHeaders);
    if (q === null) return null;
    const label = source.type === "dublaj" ? "Turkish Dub" :
                  source.type === "altyazili" ? "Turkish Sub" : "Original";
    return {
      url: url,
      name: __houseName(meta, "JetFilmizle", q) + " | " + ["HLS", label].filter(Boolean).join(" | "),
      title: [q, "HLS", label].filter(Boolean).join(" \u2022 "),
      quality: q || "HLS",
      type: "m3u8",
      headers: playHeaders,
      behaviorHints: { proxyHeaders: { request: playHeaders } },
      provider: "jetfilmizle"
    };
  } catch (e) { return null; }
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId);
    if (!meta) return [];
    const slugs = [];
    for (const t of [meta.title, meta.titleTr]) {
      const s = titleToSlug(t);
      if (s && slugs.indexOf(s) === -1) slugs.push(s);
      if (s && meta.year && slugs.indexOf(s + "-" + meta.year) === -1) slugs.push(s + "-" + meta.year);
    }
    const pages = await Promise.all(slugs.map(fetchFilmPage));
    let page = null;
    for (const p of pages) {
      if (!p) continue;
      // Wrong-title guard: page IMDb id must match TMDB's when both known.
      if (meta.imdbId && p.imdb && p.imdb !== meta.imdbId) continue;
      if (meta.imdbId && !p.imdb) continue;
      page = p;
      break;
    }
    if (!page) { console.log("[JetFilmizle] no film page for " + meta.title); return []; }
    const sources = [];
    const re = /player-source-btn" data-source-index="(\d+)" data-player-type="([a-z]+)"/g;
    let m;
    while ((m = re.exec(page.html)) !== null) {
      sources.push({ index: m[1], type: m[2] });
    }
    if (!sources.length) sources.push({ index: "0", type: "dublaj" });
    // Dub first, then sub, then original; cap the fan-out.
    const rank = { dublaj: 0, altyazili: 1, genel: 2 };
    sources.sort(function (a, b) { return (rank[a.type] ?? 3) - (rank[b.type] ?? 3); });
    const picked = sources.slice(0, 4);
    const results = await Promise.all(picked.map(function (s) { return resolveSource(page, s, meta); }));
    const out = [];
    const seen = {};
    for (const r of results) {
      if (!r || seen[r.url]) continue;
      seen[r.url] = true;
      out.push(r);
    }
    return out;
  } catch (e) {
    console.log("[JetFilmizle] Error: " + (e && e.message));
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// JetFilmizle replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "JetFilmizle";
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
