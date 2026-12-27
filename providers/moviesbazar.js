// PlavioPlug — MoviesBazar (standalone on-device scraper) — PlugX v1.0.5
// Audit fix 2026-12-16: the search API (server.moviesbazar.media)
// is gone (Vercel DEPLOYMENT_NOT_FOUND) and the site moved
// moviesbazar.media -> moviesbazar.video. The watch page is keyed
// by numeric IMDb id, which TMDB already gives, so the dead search
// step is removed: TMDB imdb_id -> watch page directly.
// Replaces the dead JSON rule config (providers/moviesbazar.json v1.0.2).
// Why the JSON config died: the site's watch page lists several "servers"
// per title, but most of them are dead — the asrmo449ddj.com play host is
// offline ("We are offline now"), its signed stream2 index.m3u8 links all
// 404, and the mbstream p2p resolver answers "not found". The ONLY live
// source on the site is BunnyCDN (vz-*.b-cdn.net/.../playlist.m3u8), which
// serves only with a moviesbazar Referer (403 without it). A JSON regex
// cannot tell a live link from a dead one, so this JS plug probes every
// candidate and returns only links that byte-verify as HLS.
// Chain (server-free, no Plavio server calls):
//   TMDB lookup (public community key) -> title + year
//   POST https://server.moviesbazar.media/api/v1/movies/search?q=<title>
//       -> { moviesData: [{ imdbId, title, releaseYear, ... }] }
//   GET https://www.moviesbazar.media/watch/movie/x/<numeric imdb id>
//       -> Next.js page; movieDetails.watchLink[] holds
//          { source, label, labelTag } per server
//   Probe each .m3u8/.mp4 source (Range + Referer) in parallel, keep
//   only serving ones, deduped.
// Coverage (measured 2026-11-22): ~half the catalogue has a live BunnyCDN
// link (7 of 15 recent homepage titles; Inception + Sinners verified).
// Titles with no live link (e.g. The Holdovers, whose only server is the
// dead play host and which has no download links at all) honestly return
// []. Movie only — the site's series pages use a different watch pattern
// and the live manifest claims movie only.
// Playback headers: Referer https://www.moviesbazar.media/ is REQUIRED
// (BunnyCDN answers 403 without it). Declared on every row.

var TMDB_KEY = "439c478a771f35c05022f9feabcca01c"; // public community key, also used by the 4KHDHub/MalluMV plugs
var SITE = "https://www.moviesbazar.video";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
var FETCH_HEADERS = { "User-Agent": UA, "Referer": SITE + "/" };
var PLAYBACK_HEADERS = { "User-Agent": UA, "Referer": SITE + "/" };

function withTimeout(ms) {
  try {
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) return AbortSignal.timeout(ms);
  } catch (e) {}
  return undefined;
}

function fetchText(url, opts) {
  var o = opts || {};
  o.headers = o.headers || FETCH_HEADERS;
  o.redirect = "follow";
  var sig = withTimeout(o.timeoutMs || 20000);
  if (sig) o.signal = sig;
  delete o.timeoutMs;
  return fetch(url, o).then(function (r) {
    if (!r.ok) return null;
    return r.text().catch(function () { return null; });
  }).catch(function () { return null; });
}

function fetchJson(url, opts) {
  return fetchText(url, opts).then(function (t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
  });
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// Coverage-based title match: fraction of the query title's words found in
// the candidate title. Same guard shape as the other plugs (>= 0.7).
function titleScore(query, candidate) {
  var q = norm(query).split(/\s+/).filter(Boolean);
  var c = norm(candidate);
  if (!q.length || !c) return 0;
  var hit = 0;
  q.forEach(function (w) { if (c.indexOf(w) !== -1) hit++; });
  return hit / q.length;
}

/** Language named in the server label ("Server 1 Hindi (No Ads)") — the only
    language info this plug has. Empty when the label names none. */
function langOfLabel(label) {
  var m = String(label || "").match(/\b(Hindi|English|Tamil|Telugu|Malayalam|Kannada|Bengali|Punjabi|Marathi|Urdu|French|Spanish|Portuguese)\b/i);
  if (!m) return "";
  return m[1].charAt(0).toUpperCase() + m[1].slice(1).toLowerCase();
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return Promise.resolve([]);
  if (!/^\d+$/.test(String(tmdbId || ""))) return Promise.resolve([]);

  return fetchJson("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY + "&language=en-US")
    .then(function (meta) {
      if (!meta || !meta.title) return [];
      var title = meta.title;
      var year = (meta.release_date || "").slice(0, 4);
      console.log("[MoviesBazar] " + title + " (" + year + ")");
      // Audit fix 2026-12-16: no search API any more (see header).
      // TMDB's imdb_id is the exact key the watch page wants, so
      // there is no fuzzy title match left to guard.
      var numeric = String(meta.imdb_id || "").replace(/^tt/, "");
      if (!/^\d+$/.test(numeric)) return [];
      return Promise.resolve().then(function () {
          var watchUrl = SITE + "/watch/movie/x/" + numeric;
          return fetchText(watchUrl).then(function (html) {
            if (!html) return [];
            var un = html.replace(/\\"/g, '"').replace(/\\\\/g, "\\");
            var wl = un.match(/"watchLink":\[(.*?)\]/);
            if (!wl) return [];
            var seen = {}, cands = [];
            var re = /\{"source":"([^"]+)","label":"([^"]*)","labelTag":(?:"([^"]*)"|null)\}/g, m2;
            while ((m2 = re.exec(wl[1])) !== null) {
              var src = m2[1];
              if (!/^https:\/\//i.test(src)) continue;
              if (!/\.m3u8(\?|#|$)/i.test(src) && !/\.mp4(\?|#|$)/i.test(src)) continue;
              if (seen[src]) continue;
              seen[src] = true;
              cands.push({ url: src, label: m2[2] || "", tag: m2[3] || "" });
            }
            if (!cands.length) return [];
            // Probe every candidate in parallel; keep only serving links.
            // BunnyCDN needs the Referer — without it the probe 403s.
            return Promise.all(cands.map(function (c) {
              return fetchText(c.url, {
                headers: { "User-Agent": UA, "Referer": SITE + "/", "Range": "bytes=0-1023" },
                timeoutMs: 15000
              }).then(function (head) {
                if (!head) return null;
                var isHls = head.indexOf("#EXTM3U") === 0;
                var isMp4 = head.indexOf("ftyp") === 4;
                if (!isHls && !isMp4) return null;
                // House row format (display-only). No size is known (BunnyCDN
                // playlist carries none) and quality is never known — the old
                // "Unknown" quality is dropped, not shown. Language comes from
                // the server label; ext from the stream URL (.m3u8/.mp4); the
                // server label itself is the ℹ️ info (no filename exists).
                var label = [c.label, c.tag].filter(Boolean).join(" ");
                var lang = langOfLabel(label);
                var ext = /\.mp4(\?|#|$)/i.test(c.url) ? "MP4" : "M3U8";
                var parts = [];
                if (lang) parts.push("\uD83C\uDF10 " + lang);
                parts.push("\uD83C\uDF9E\uFE0F " + ext);
                if (label) parts.push("\u2139\uFE0F " + label);
                var row = {
                  name: (title + " " + (year || "") + " MoviesBazar").replace(/\s+/g, " ").trim() + " | " + [lang, ext, label].filter(Boolean).join(" | "),
                  title: parts.join("  |  "),
                  url: c.url,
                  headers: PLAYBACK_HEADERS
                };
                if (lang) row.language = lang;
                return row;
              });
            })).then(function (rows) {
              return rows.filter(Boolean);
            });
          });
        });
    })
    .catch(function (err) {
      console.log("[MoviesBazar] Error: " + (err && err.message));
      return [];
    });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// MoviesBazar replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "MoviesBazar";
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
