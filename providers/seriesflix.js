// SeriesFlix (Spanish/Latino series) PlugX plug. Chain adapted from
// Stormunblessed's storm-ext CloudStream Seriesflix provider (site search ->
// episode page -> base64 server buttons -> nupload watch page decode -> HLS).
// Only nupload rows are returned; the Voe buttons on the same page are gated.
// PlugX adaptation: Kotlinsyd. Original author credit: Stormunblessed.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://seriesflixhd.homes";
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
function b64decode(s) {
  try {
    let norm64 = String(s || "").replace(/-/g, "+").replace(/_/g, "/");
    while (norm64.length % 4 !== 0) norm64 += "=";
    if (typeof atob === "function") return atob(norm64);
    if (typeof Buffer !== "undefined") return Buffer.from(norm64, "base64").toString("utf8");
  } catch (_) {}
  return "";
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  if (!isTv) return null; // SeriesFlix catalogue is series only
  const isImdb = typeof id === "string" && id.startsWith("tt");
  for (const key of TMDB_API_KEYS) {
    try {
      let tmdbId = null;
      if (!isImdb && /^\d+$/.test(String(id))) tmdbId = String(id);
      else if (isImdb) {
        const fr = await fetch("https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id",
          { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(5000) });
        if (!fr.ok) continue;
        const fd = await fr.json();
        const arr = fd && fd.tv_results;
        if (!arr || !arr.length) return null;
        tmdbId = String(arr[0].id);
      } else return null;
      const titles = [];
      let year = "";
      const langResults = await Promise.all(["es-ES", "en-US"].map(async function (lang) {
        try {
          const r = await fetch("https://api.tmdb.org/3/tv/" + tmdbId + "?api_key=" + key + "&language=" + lang,
            { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(20000) });
          return r.ok ? await r.json() : null;
        } catch (_) { return null; }
      }));
      for (const d of langResults) {
        if (!d) continue;
        if (d.name && titles.indexOf(d.name) < 0) titles.push(d.name);
        if (d.original_name && titles.indexOf(d.original_name) < 0) titles.push(d.original_name);
        if (!year && d.first_air_date) year = String(d.first_air_date).split("-")[0];
      }
      if (titles.length) return { tmdbId: tmdbId, title: titles[titles.length - 1], titles: titles, year: year };
    } catch (_) {}
  }
  return null;
}

async function fetchText(url, referer, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Referer": referer || BASE_URL + "/", "Accept-Language": "es-ES,es;q=0.9,en;q=0.5" },
    signal: __timeoutSignal(ms || 20000)
  });
  if (!r.ok) return null;
  return await r.text();
}

// nupload watch page: var <arr> = ["b64",...]; <arr>.forEach(... parseInt(...replace...<magic>)
// each b64 decodes to digits; char = digit - magic; sesz token appended as ?s=
async function resolveNupload(watchUrl, referer) {
  const html = await fetchText(watchUrl, referer);
  if (!html) return null;
  const fm = html.match(/(\w+)\.forEach\s*\(/);
  const mm = html.match(/parseInt\([\s\S]*?replace\([\s\S]*?(\d+)/);
  const sm = html.match(/sesz\s*=\s*"([^"]+)"/);
  if (!fm || !mm || !sm) return null;
  const arr = html.match(new RegExp("var\\s+" + fm[1] + "\\s*=\\s*\\[([^\\]]+)\\]\\s*;"));
  if (!arr) return null;
  const magic = parseInt(mm[1], 10);
  const items = arr[1].match(/"([^"]+)"/g) || [];
  let urlBase = "";
  for (const raw of items) {
    const dec = b64decode(raw.replace(/"/g, ""));
    const num = dec.replace(/[^0-9]/g, "");
    if (num) urlBase += String.fromCharCode(parseInt(num, 10) - magic);
  }
  if (!/^https?:\/\//.test(urlBase)) return null;
  const r = await fetch(urlBase + "?s=" + sm[1], {
    headers: { "User-Agent": UA, "Referer": watchUrl, "Origin": "https://nupload.top" },
    signal: __timeoutSignal(20000)
  });
  if (!r.ok) return null;
  const playlist = await r.text();
  if (playlist.indexOf("#EXTM3U") < 0) return null;
  return r.url || (urlBase + "?s=" + sm[1]);
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const sNum = parseInt(season, 10) || 1;
    const epNum = parseInt(episode, 10) || 1;
    const meta = await resolveTmdb(tmdbId, mediaType || "tv");
    if (!meta) return [];

    // Search ES title first, then EN/original. Guard >= 0.7 vs any known title.
    let slug = null;
    for (const q of meta.titles) {
      const html = await fetchText(BASE_URL + "/?s=" + encodeURIComponent(q), BASE_URL + "/");
      if (!html) continue;
      const cardRe = /<article class="TPost B">[\s\S]*?<a href="([^"]*\/serie\/([^"/]+)\/?)"[\s\S]*?<h2 class="Title">([^<]+)<\/h2>/g;
      let m;
      while ((m = cardRe.exec(html)) !== null) {
        const cardTitle = decodeEntities(m[3]).replace(/\s*\(\d{4}\)\s*$/, "").trim();
        const sim = Math.max.apply(null, meta.titles.map(function (t) { return similarity(t, cardTitle); }));
        if (sim >= 0.7) { slug = m[2]; break; }
      }
      if (slug) break;
    }
    if (!slug) return [];

    const epUrl = BASE_URL + "/episodio/" + slug + "-" + sNum + "x" + epNum + "/";
    const epHtml = await fetchText(epUrl, BASE_URL + "/serie/" + slug + "/");
    if (!epHtml) return [];
    // Episode guard: page must name this exact SxE.
    const titleM = epHtml.match(/<title>([^<]+)<\/title>/i);
    if (titleM && titleM[1].indexOf(sNum + "x" + epNum) < 0) return [];

    const buttons = [];
    const bRe = /data-url="([^"]+)"/g;
    let bm;
    while ((bm = bRe.exec(epHtml)) !== null) {
      const raw = b64decode(bm[1]);
      if (/nupload\.[a-z]+\/watch\//.test(raw)) buttons.push(raw);
    }
    if (!buttons.length) return [];

    const rows = [];
    const seen = {};
    await Promise.all(buttons.slice(0, 4).map(async function (watchUrl) {
      try {
        const streamUrl = await resolveNupload(watchUrl, epUrl);
        if (!streamUrl || seen[streamUrl]) return;
        seen[streamUrl] = true;
        const seStr = " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0");
        const headers = { "User-Agent": UA, "Referer": watchUrl, "Origin": "https://nupload.top" };
        rows.push({
          name: [meta.title, meta.year, "SeriesFlix"].filter(Boolean).join(" ") + seStr + " | HLS | Latino", // full-name: title details also in name
          description: "HLS \u2022 Latino",
          title: "HLS \u2022 Latino",
          url: streamUrl,
          quality: "HLS",
          type: "m3u8",
          headers: headers,
          behaviorHints: { proxyHeaders: { request: headers } },
          provider: "seriesflix"
        });
      } catch (_) {}
    }));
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
// SeriesFlix replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "SeriesFlix";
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
