// 111477 — wraps the official 111477 addon (st.111477.xyz) from the
// device. PlugX v1.0.4: full details in name too (Nuvio test), size formatted.
// device. The plug asks st. for streams itself, on the user's own
// connection, and returns the worker links st. mints. No Plavio
// server is involved at any point.
// Chain:
//   TMDB id -> IMDb id (TMDB API; public community key, the same
//   one the other PlugX plugs use)
//   GET https://st.111477.xyz/config/<cfg>/stream/movie/<imdb>.json
//   GET https://st.111477.xyz/config/<cfg>/stream/series/<imdb>:<s>:<e>.json
//   <cfg> = url-safe base64 (no padding) of the public no-key
//   config "https://a.111477.xyz/" — the bare base, exactly the
//   config a default st. install carries (an earlier build used
//   a "::sort=file-desc::limit=3" suffix borrowed from a watch
//   config; its rows hung on the owner's phone while the bare
//   config played, so the suffix is gone). st. returns streams
//   for it without any TMDB key, so none is embedded here.
// st. answers {"streams":[{"title":"<release name> [a11 <size>]",
// "url":"https://<fleet>.workers.dev/d/<32-hex>"}]}. Quality and
// size exist ONLY as that title text — rows pass the text through
// verbatim (the quality token and the "[a11 …]" size are parsed
// out of the same text, never upgraded). st. specifies no
// playback headers, so rows declare none.
// Known behaviour of the source: st. flags datacenter IPs by
// answering a single "Spammy IP" stub stream (filtered out below —
// it is never returned as a row), and its worker fleet runs a
// per-file concurrency lock that can answer 429 "id busy" while a
// file is hot. On a user's own connection this addon is the
// working route to the 111477 catalogue.

var ST_BASE = "https://st.111477.xyz";
var ST_CONFIG_PLAIN = "https://a.111477.xyz/";
var TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function stConfig() {
  return btoa(ST_CONFIG_PLAIN).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Fetch JSON, never throws — null on any failure. */
function fetchJson(url, headers) {
  return fetch(url, { redirect: "follow", headers: headers || {} })
    .then(function (r) {
      if (!r.ok) return null;
      return r.json().catch(function () { return null; });
    })
    .catch(function () { return null; });
}

/** TMDB id -> { imdbId, title, year } (title/year feed the house row name), or null. */
function tmdbImdbId(tmdbId, mediaType) {
  var url = "https://api.themoviedb.org/3/" + (mediaType === "tv" ? "tv" : "movie") + "/" + tmdbId +
    "?api_key=" + TMDB_KEY + "&append_to_response=external_ids";
  return fetchJson(url, { "User-Agent": UA }).then(function (j) {
    if (!j) return null;
    var imdbId = j.imdb_id || (j.external_ids && j.external_ids.imdb_id) || null;
    if (!imdbId) return null;
    return {
      imdbId: imdbId,
      title: j.title || j.name || "",
      year: (j.release_date || j.first_air_date || "").slice(0, 4)
    };
  });
}

/** Quality token exactly as stated in st.'s text ("2160p", "1080p", …). */
function qualityOf(text) {
  var m = String(text || "").match(/(2160p|1440p|1080p|720p|480p|360p|4k)/i);
  if (!m) return "";
  return /4k/i.test(m[1]) ? "2160p" : m[1].toLowerCase();
}

function humanSize(bytes) {
  if (bytes >= 1024 ** 3) return (bytes / 1024 ** 3).toFixed(1) + " GB";
  if (bytes >= 1024 ** 2) return (bytes / 1024 ** 2).toFixed(0) + " MB";
  return bytes + " B";
}

/** Language tokens in the release name: multi/dub tags, EN/ENG, Hindi, ITA. Else "Original" (port house rule). */
function detectLanguage(name) {
  if (/\b(HIN|TAM|TEL|Multi|Dual|DUB|Multi-Audio|MULTI)\b/i.test(name)) return "Multi Audio";
  if (/\b(EN|ENG|English)\b/i.test(name)) return "English";
  if (/\bHindi\b/i.test(name)) return "Hindi";
  if (/\b(ITA|Italian)\b/i.test(name)) return "Italian";
  return "Original";
}

function cleanName(name) {
  return name.replace(/\.(mkv|mp4|avi|webm|m3u8)$/i, "")
    .replace(/[\[\]()._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extOf(fileName) {
  var m = String(fileName || "").match(/\.(mkv|mp4|avi|webm|m3u8)$/i);
  return m ? m[1].toUpperCase() : "";
}

/** The "[a11 118.7 GB]" tag -> bytes (1024-based), or undefined. */
function sizeOf(text) {
  var m = String(text || "").match(/\[a11\s+([\d.]+)\s*(GB|MB|KB)\]/i);
  if (!m) return undefined;
  var n = parseFloat(m[1]);
  if (!isFinite(n)) return undefined;
  var unit = m[2].toUpperCase();
  var mult = unit === "GB" ? 1073741824 : unit === "MB" ? 1048576 : 1024;
  return Math.round(n * mult);
}

async function getStreams(tmdbId, mediaType, season, episode) {
  var id = parseInt(tmdbId, 10);
  if (!id || (mediaType !== "movie" && mediaType !== "tv")) return [];
  if (mediaType === "tv" && (season == null || episode == null)) return [];
  try {
    console.log("[111477] Fetching " + mediaType + " " + id +
      (mediaType === "tv" ? " S" + season + "E" + episode : ""));
    var meta = await tmdbImdbId(id, mediaType);
    if (!meta || !meta.imdbId) {
      console.error("[111477] no IMDb id for TMDB " + id);
      return [];
    }
    var imdbId = meta.imdbId;
    var path = mediaType === "tv"
      ? "/stream/series/" + imdbId + ":" + season + ":" + episode + ".json"
      : "/stream/movie/" + imdbId + ".json";
    var data = await fetchJson(ST_BASE + "/config/" + stConfig() + path);
    if (!data || !Array.isArray(data.streams)) {
      console.error("[111477] st. returned no stream list for " + imdbId);
      return [];
    }
    var out = [];
    var seen = {};
    for (var i = 0; i < data.streams.length; i++) {
      var s = data.streams[i] || {};
      var url = typeof s.url === "string" ? s.url : "";
      var title = typeof s.title === "string" ? s.title : "";
      if (url.indexOf("http") !== 0) continue;
      // st.'s IP-flag stub is a notice, not a stream — never a row.
      if (url.indexOf("st.111477.xyz/slowdown") !== -1 || /spammy/i.test(title)) {
        console.error("[111477] st. flagged this connection (Spammy IP stub) for " + imdbId);
        continue;
      }
      if (seen[url]) continue;
      seen[url] = true;
      // House row format (display-only): name = "{Title} {Year} 111477 {Quality}";
      // title = quality | language | size | ext | clean file name. The release
      // name in st.'s title text is the only filename; size/quality are parsed
      // out of that same text (see qualityOf/sizeOf above), never upgraded.
      var fileName = title.replace(/\s*\[a11[^\]]*\]\s*$/i, "").trim();
      var q = qualityOf(title);
      var sz = sizeOf(title);
      var lang = detectLanguage(fileName);
      var ext = extOf(fileName);
      var parts = [];
      if (q) parts.push("\uD83D\uDCFA " + q);
      parts.push("\uD83C\uDF10 " + lang);
      if (sz !== undefined) parts.push("\uD83D\uDCBE " + humanSize(sz));
      if (ext) parts.push("\uD83C\uDF9E\uFE0F " + ext);
      var clean = cleanName(fileName);
      if (clean) parts.push("\u2139\uFE0F " + clean);
      var rowName = meta.title
        ? (meta.title + " " + (meta.year || "") + " 111477 " + (q || "")).replace(/\s+/g, " ").trim()
        : "111477" + (q ? " " + q : "");
      // v1.0.4 test: full details also in name (Nuvio shows name, hides title;
      // Plavio shows both). Only real parsed data. Size formatted, never raw bytes.
      var nameParts = [rowName];
      if (lang) nameParts.push(lang);
      if (sz !== undefined) nameParts.push(humanSize(sz));
      if (ext) nameParts.push(ext);
      if (clean) nameParts.push(clean);
      var row = { url: url, name: nameParts.join(" | "), title: parts.join("  |  ") };
      if (q) row.quality = q;
      if (sz !== undefined) row.size = humanSize(sz);
      if (lang !== "Original") row.language = lang;
      out.push(row);
    }
    console.log("[111477] " + imdbId + " -> " + out.length + " streams");
    return out;
  } catch (e) {
    console.error("[111477] " + (e && e.message ? e.message : e));
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// 111477 replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "111477";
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
