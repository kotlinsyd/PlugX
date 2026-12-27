// Oppadrama (oppadrama.io) — Indonesian-subtitled movies & TV/drama.
// PlugX plug by Kotlinsyd; Vidara embed chain (token retry)
// noted from ExtremeBoyGG/nonton-indo (CloudStream) Oppadrama provider.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://oppadrama.io";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";

async function fetchText(url, referer, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Referer": referer || BASE_URL + "/" },
    signal: __timeoutSignal(ms || 12000)
  });
  if (!r.ok) return "";
  return r.text();
}
async function fetchJson(url, ms) {
  const t = await fetchText(url, null, ms || 6000);
  try { return JSON.parse(t); } catch (_) { return null; }
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  const endpoint = isTv ? "tv" : "movie";
  let tmdbId = /^\d+$/.test(String(id)) ? String(id) : null;
  if (!tmdbId && typeof id === "string" && id.startsWith("tt")) {
    for (const key of TMDB_API_KEYS) {
      const d = await fetchJson(`https://api.tmdb.org/3/find/${id}?api_key=${key}&external_source=imdb_id`, 15000);
      const arr = d && (isTv ? d.tv_results : d.movie_results);
      if (arr && arr.length) { tmdbId = String(arr[0].id); break; }
    }
  }
  if (!tmdbId) return null;
  const detail = await new Promise(resolve => {
      let left = TMDB_API_KEYS.length, done = false;
      for (const key of TMDB_API_KEYS) {
        fetchJson(`https://api.tmdb.org/3/${endpoint}/${tmdbId}?api_key=${key}`, 15000).then(d => {
          if (!done && d && (d.title || d.name)) { done = true; resolve(d); }
          else if (--left === 0 && !done) resolve(null);
        });
      }
    });
    { const d = detail;
    if (d && (d.title || d.name)) {
      return { title: d.title || d.name || "", year: (d.release_date || d.first_air_date || "").split("-")[0] };
    }
  }
  return null;
}

function slugify(s) {
  return String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}
function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }

// Find the exact episode/movie page. Slug patterns on the site:
//   TV:    /{slug}-season-{s}-episode-{e}/   (season part absent for some S1)
//   Movie: /movie-{slug}-{year}-.../
// Search results are checked first; a guarded direct-slug guess is the fallback.
// Every candidate must name the requested season+episode (or movie year) in its slug.
async function findPage(meta, isTv, season, episode) {
  const slug = slugify(meta.title);
  const html = await fetchText(`${BASE_URL}/?s=${encodeURIComponent(meta.title)}`, null, 20000);
  const links = [...new Set([...html.matchAll(/href="(https:\/\/oppadrama\.io\/[^"]+)"/gi)].map(m => m[1]))];
  const pathOf = u => { try { return new URL(u).pathname; } catch (_) { return ""; } };

  if (isTv) {
    const want = links.filter(u => {
      const p = pathOf(u);
      if (!p.includes(slug)) return false;
      const em = p.match(/episode-(\d+)\/?$/);
      if (!em || parseInt(em[1], 10) !== episode) return false;
      const sm = p.match(/season-(\d+)-episode/);
      if (sm) return parseInt(sm[1], 10) === season;
      return season === 1; // unmarked season only counts as S1
    });
    if (want.length) return want[0];
    const guesses = [
      `${BASE_URL}/${slug}-season-${season}-episode-${episode}/`,
      ...(season === 1 ? [`${BASE_URL}/${slug}-episode-${episode}/`] : [])
    ];
    for (const g of guesses) {
      const page = await fetchText(g, null, 15000);
      if (page && norm(page).includes(norm(meta.title))) return g;
    }
    return null;
  }
  const want = links.filter(u => {
    const p = pathOf(u);
    return p.startsWith("/movie-") && p.includes(slug) && (!meta.year || p.includes("-" + meta.year));
  });
  return want[0] || null;
}

function embedUrls(html) {
  const urls = [];
  for (const m of html.matchAll(/<iframe[^>]+src="([^"]+)"/gi)) urls.push(m[1]);
  for (const m of html.matchAll(/<option value="([A-Za-z0-9+/=]{40,})"/g)) {
    try {
      const decoded = typeof atob === "function"
        ? atob(m[1])
        : Buffer.from(m[1], "base64").toString("utf8");
      const src = decoded.match(/src="([^"]+)"/);
      if (src) urls.push(src[1]);
    } catch (_) {}
  }
  return [...new Set(urls.map(u => u.startsWith("//") ? "https:" + u : u))];
}

// Vidara / embedorigin: first page carries an empty hls + an "ad" token;
// re-asking with that token returns the real HLS/MP4 in the so-play JSON.
async function extractVidara(url, referer) {
  const page = url.split("?")[0];
  const origin = new URL(page).origin;
  const parse = h => {
    const m = h.match(/<script id="so-play"[^>]*>([\s\S]*?)<\/script>/);
    try { return JSON.parse(m[1]).data; } catch (_) { return null; }
  };
  let data = parse(await fetchText(page, referer, 20000));
  if (!data) return null;
  if (!data.hls && !data.mp4) {
    const key = data.ad ? "ad" : (data.rn ? "rn" : null);
    if (!key) return null;
    const retry = `${page}?ref=${encodeURIComponent(referer)}&${key}=${encodeURIComponent(data[key])}`;
    data = parse(await fetchText(retry, page, 20000));
    if (!data) return null;
  }
  const stream = data.hls || data.mp4 || "";
  if (!/^https?:\/\//.test(stream)) return null;
  return { url: stream, isHls: !!data.hls, server: "Vidara", headers: { "User-Agent": UA, "Origin": origin, "Referer": origin + "/" } };
}


async function measuredQuality(url, headers) {
  try {
    const r = await fetch(url, { headers, signal: __timeoutSignal(8000) });
    if (!r.ok) return "";
    const txt = await r.text();
    let best = 0;
    for (const m of txt.matchAll(/RESOLUTION=(\d+)x(\d+)/g)) best = Math.max(best, parseInt(m[2], 10));
    if (best >= 2000) return "2160p";
    if (best >= 1000) return "1080p";
    if (best >= 700) return "720p";
    if (best >= 460) return "480p";
    if (best > 0) return best + "p";
  } catch (_) {}
  return "";
}

async function getStreams(tmdbId, mediaType = "movie", season = 1, episode = 1) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const sNum = parseInt(season, 10) || 1;
    const epNum = parseInt(episode, 10) || 1;
    const meta = await resolveTmdb(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const pageUrl = await findPage(meta, isTv, sNum, epNum);
    if (!pageUrl) return [];
    const html = await fetchText(pageUrl, null, 20000);
    if (!html) return [];
    const embeds = embedUrls(html);
    const found = [];
    await Promise.all(embeds.map(async u => {
      try {
        if (/embedorigin|vidara/i.test(u)) {
          const v = await extractVidara(u, pageUrl);
          if (v) found.push(v);
        }
        // Abyss embeds are skipped: their final host blocks this seat (403),
        // so those rows are unproven and must not ship.
      } catch (_) {}
    }));
    const seen = new Set();
    const rows = [];
    const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    for (const f of found) {
      if (seen.has(f.url)) continue;
      seen.add(f.url);
      let quality = f.quality || "";
      if (!quality && f.isHls) quality = await measuredQuality(f.url, f.headers);
      const name = [meta.title, meta.year || "", "Oppadrama", quality].filter(Boolean).join(" ") + seStr + " | " + [f.isHls ? "HLS" : "MP4", "Sub Indo", f.server].filter(Boolean).join(" | "); // full-name: title details also in name
      const title = [quality, f.isHls ? "HLS" : "MP4", "Sub Indo", f.server].filter(Boolean).join(" • ");
      rows.push({
        name, description: title, title, url: f.url,
        quality: quality || (f.isHls ? "HLS" : "MP4"),
        type: f.isHls ? "m3u8" : "mp4",
        headers: f.headers,
        behaviorHints: { proxyHeaders: { request: f.headers } },
        provider: "oppadrama"
      });
    }
    return rows;
  } catch (_) {
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
}
if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof global !== "undefined") global.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Oppadrama replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Oppadrama";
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
