// KickAssAnime (kaa.al) — anime SUB (ja-JP) + DUB (en-US), HLS up to 1080p.
// PlugX plug by Kotlinsyd, written against the site's public JSON API.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://kaa.al";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Referer": BASE_URL + "/" };

async function fetchText(url, opts, ms) {
  try {
    const r = await fetch(url, Object.assign({ headers: HEADERS, signal: __timeoutSignal(ms || 15000) }, opts || {}));
    if (!r.ok) return "";
    return await r.text();
  } catch (_) { return ""; }
}
async function fetchJson(url, opts, ms) {
  const t = await fetchText(url, opts, ms);
  try { return JSON.parse(t); } catch (_) { return null; }
}

async function tmdb(path) {
  return new Promise(resolve => {
    let left = TMDB_API_KEYS.length, done = false;
    for (const key of TMDB_API_KEYS) {
      fetchJson(`https://api.tmdb.org/3/${path}?api_key=${key}`, null, 15000).then(d => {
        if (!done && d && !d.status_code) { done = true; resolve(d); }
        else if (--left === 0 && !done) resolve(null);
      });
    }
  });
}

async function resolveMeta(id, mediaType, season) {
  const isTv = mediaType === "tv" || mediaType === "series";
  let tmdbId = /^\d+$/.test(String(id)) ? String(id) : null;
  if (!tmdbId && typeof id === "string" && id.startsWith("tt")) {
    const d = await tmdb(`find/${id}?external_source=imdb_id`);
    const arr = d && (isTv ? d.tv_results : d.movie_results);
    if (arr && arr.length) tmdbId = String(arr[0].id);
  }
  if (!tmdbId) return null;
  const d = await tmdb(`${isTv ? "tv" : "movie"}/${tmdbId}`);
  if (!d || !(d.title || d.name)) return null;
  const meta = {
    title: d.title || d.name || "",
    original: d.original_title || d.original_name || "",
    year: (d.release_date || d.first_air_date || "").split("-")[0],
    seasonYear: ""
  };
  if (isTv && Array.isArray(d.seasons)) {
    const s = d.seasons.find(x => x.season_number === season);
    if (s && s.air_date) meta.seasonYear = s.air_date.split("-")[0];
  }
  return meta;
}

function norm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
function titleScore(entry, meta) {
  const want = new Set(norm(meta.title).split(" ").filter(w => w.length > 2));
  const have = new Set((norm(entry.title_en) + " " + norm(entry.title)).split(" "));
  let score = 0;
  for (const w of want) if (have.has(w)) score++;
  return want.size ? score / want.size : 0;
}
function declaredSeason(entry) {
  const t = " " + norm(entry.title_en) + " " + norm(entry.title) + " ";
  const m = t.match(/\bseason (\d+)\b/) || t.match(/\b(\d+)(?:st|nd|rd|th) season\b/);
  return m ? parseInt(m[1], 10) : null;
}

async function searchSite(query) {
  const d = await fetchJson(`${BASE_URL}/api/search`, {
    method: "POST",
    headers: Object.assign({}, HEADERS, { "Content-Type": "application/json" }),
    body: JSON.stringify({ query })
  }, 15000);
  return Array.isArray(d) ? d : [];
}

function pickEntry(results, meta, isTv, season) {
  let pool = results.filter(r => r && r.slug && titleScore(r, meta) >= 0.6);
  if (!isTv) {
    pool = pool.filter(r => r.type === "movie" && meta.year && String(r.year) === meta.year);
    pool.sort((a, b) => titleScore(b, meta) - titleScore(a, meta));
    return pool[0] || null;
  }
  pool = pool.filter(r => r.type === "tv");
  // Season guard: an entry naming a different season is never used.
  pool = pool.filter(r => { const ds = declaredSeason(r); return ds === null || ds === season; });
  if (!pool.length) return null;
  const wantYear = meta.seasonYear || (season === 1 ? meta.year : "");
  pool.sort((a, b) => {
    const ya = wantYear && String(a.year) === wantYear ? 1 : 0;
    const yb = wantYear && String(b.year) === wantYear ? 1 : 0;
    if (ya !== yb) return yb - ya;
    const da = declaredSeason(a) === season ? 1 : 0;
    const db = declaredSeason(b) === season ? 1 : 0;
    if (da !== db) return db - da;
    return titleScore(b, meta) - titleScore(a, meta);
  });
  // For season > 1 without a season-named or season-year entry, the match is
  // not trustworthy (could be season 1) — return nothing rather than wrong season.
  const top = pool[0];
  if (season > 1 && declaredSeason(top) !== season && !(wantYear && String(top.year) === wantYear)) return null;
  return top;
}

async function episodeServers(entry, episode, lang) {
  const list = await fetchJson(
    `${BASE_URL}/api/show/${entry.slug}/episodes?ep=${episode}&lang=${lang}`, null, 15000);
  const eps = list && Array.isArray(list.result) ? list.result : [];
  const ep = eps.find(e => Number(e.episode_number) === episode);
  if (!ep) return [];
  const detail = await fetchJson(
    `${BASE_URL}/api/show/${entry.slug}/episode/ep-${episode}-${ep.slug}`, null, 15000);
  const servers = detail && Array.isArray(detail.servers) ? detail.servers : [];
  return servers.filter(s => s && s.src && /vidstream/i.test(s.src + " " + (s.name || "")));
}

async function resolvePlayer(src) {
  const html = await fetchText(src, { headers: { "User-Agent": UA, "Referer": BASE_URL + "/" } }, 15000);
  if (!html) return null;
  const m = html.match(/https:\/\/[a-zA-Z0-9._-]+\/manifest\/[a-zA-Z0-9]+\/master\.m3u8/);
  if (!m) return null;
  const sub = html.match(/https:\/\/[a-zA-Z0-9._-]+\/[a-zA-Z0-9]+\/[a-zA-Z0-9]+\.vtt/);
  // Measured quality from the master playlist.
  let quality = "";
  const master = await fetchText(m[0], { headers: { "User-Agent": UA, "Referer": "https://krussdomi.com/" } }, 10000);
  let best = 0;
  for (const r of master.matchAll(/RESOLUTION=(\d+)x(\d+)/g)) best = Math.max(best, parseInt(r[2], 10));
  if (best >= 1000) quality = "1080p";
  else if (best >= 700) quality = "720p";
  else if (best >= 460) quality = "480p";
  else if (best > 0) quality = best + "p";
  return { url: m[0], quality, subtitle: sub ? sub[0] : "" };
}

async function getStreams(tmdbId, mediaType = "movie", season = 1, episode = 1) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const sNum = parseInt(season, 10) || 1;
    const epNum = isTv ? (parseInt(episode, 10) || 1) : 1;
    const meta = await resolveMeta(tmdbId, mediaType, sNum);
    if (!meta || !meta.title) return [];

    let entry = pickEntry(await searchSite(meta.title), meta, isTv, sNum);
    if (!entry && meta.original && norm(meta.original) !== norm(meta.title)) {
      entry = pickEntry(await searchSite(meta.original), meta, isTv, sNum);
    }
    if (!entry) return [];

    const langs = isTv
      ? [{ code: "ja-JP", label: "SUB" }, { code: "en-US", label: "DUB" }]
      : [{ code: "ja-JP", label: "SUB" }];
    const rows = [];
    const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    for (const lang of langs) {
      const servers = await episodeServers(entry, epNum, lang.code);
      for (const server of servers.slice(0, 1)) {
        const resolved = await resolvePlayer(server.src);
        if (!resolved) continue;
        const name = [meta.title, meta.year || "", "KickAssAnime", resolved.quality].filter(Boolean).join(" ") + seStr + " | " + ["HLS", lang.label, server.name || "VidStreaming"].filter(Boolean).join(" | ");
        const title = [resolved.quality, "HLS", lang.label, server.name || "VidStreaming"].filter(Boolean).join(" • ");
        const headers = { "User-Agent": UA, "Referer": "https://krussdomi.com/" };
        const row = {
          name, description: title, title, url: resolved.url,
          quality: resolved.quality || "HLS",
          type: "m3u8",
          headers,
          behaviorHints: { proxyHeaders: { request: headers } },
          provider: "kickassanime"
        };
        if (resolved.subtitle) {
          row.subtitles = [{ url: resolved.subtitle, lang: "en", label: "English" }];
        }
        rows.push(row);
      }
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
// KickAssAnime replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "KickAssAnime";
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
