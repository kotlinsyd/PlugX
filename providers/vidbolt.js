// PlavioPlug — VidBolt (standalone on-device scraper)
// Port of the PlavioHD VidBolt lane (vidbolt.xyz), server-free:
//   GET https://vidbolt.xyz/api/resolve?type=movie&id=<tmdbId>
//   GET https://vidbolt.xyz/api/resolve?type=tv&id=<tmdbId>&season=<s>&episode=<e>
//       -> { stream: { server, sources: [{ url, kind: "hls",
//          quality, master }] } }  — the url is a direct HLS master
//          playlist on img.rousav.tech with a per-resolve api_key.
// The master itself lists 1080p / 720p / 480p variants plus English
// and Hindi audio tracks. The api_key is minted per resolve and is
// short-lived (a key probed minutes after its resolve no longer
// serves; a fresh key serves at once), so the plug returns the
// freshly resolved URL and nothing is cached — the player and the
// app's dead-row probe both run within seconds of the resolve.
// No TMDB key needed: the API is keyed by TMDB id directly.
// Playback headers: desktop UA + vidbolt.xyz Referer on every row.

var BASE = "https://vidbolt.xyz";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var FETCH_HEADERS = {
  "User-Agent": UA,
  "Referer": BASE + "/",
  "Accept": "application/json"
};
var PLAYBACK_HEADERS = {
  "User-Agent": UA,
  "Referer": BASE + "/"
};

function fetchJson(url) {
  return fetch(url, { redirect: "follow", headers: FETCH_HEADERS })
    .then(function (r) { if (!r.ok) return null; return r.json().catch(function () { return null; }); })
    .catch(function () { return null; });
}

/* ---------------- house row format (display-only) ----------------
   "4K" normalises to "2160p". No TMDB lookup: the API is keyed by
   TMDB id directly, so no title/year is known and the name stays
   "VidBolt {Quality}". The resolve API gives a quality per source
   (no quality is claimed when it gives none). The master playlist
   carries English + Hindi audio tracks (plug's own chain note), so
   🌐 is "English + Hindi"; every row is an HLS master (🎞️ M3U8).
   No file size or filename exists; the server name rides in ℹ️. */
function normalizeQuality(q) {
  if (!q) return "";
  var s = String(q).trim();
  if (/^4k$/i.test(s)) return "2160p";
  return s;
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (!/^\d+$/.test(String(tmdbId || ""))) return Promise.resolve([]);
  var apiType = mediaType === "tv" ? "tv" : "movie";
  if (apiType === "tv" && (season == null || episode == null)) return Promise.resolve([]);

  console.log("[VidBolt] Fetching " + apiType + " " + tmdbId +
    (apiType === "tv" ? " S" + season + "E" + episode : ""));

  var q = "type=" + apiType + "&id=" + tmdbId;
  if (apiType === "tv") q += "&season=" + season + "&episode=" + episode;

  return fetchJson(BASE + "/api/resolve?" + q).then(function (j) {
    if (!j || !j.stream || !j.stream.sources || !j.stream.sources.length) return [];
    var seen = {};
    var out = [];
    j.stream.sources.forEach(function (s) {
      if (!s || !s.url || !/^https:\/\//i.test(s.url)) return;
      if (seen[s.url]) return;
      seen[s.url] = true;
      var ql = normalizeQuality(s.quality);
      var parts = [];
      if (ql) parts.push("📺 " + ql);
      parts.push("🌐 English + Hindi");
      parts.push("🎞️ M3U8");
      parts.push("ℹ️ " + (j.stream.server || "orion"));
      var row = {
        name: (ql ? "VidBolt " + ql : "VidBolt") + " | English + Hindi | M3U8 | " + (j.stream.server || "orion"),
        title: parts.join("  |  "),
        url: s.url,
        language: "English + Hindi",
        headers: PLAYBACK_HEADERS
      };
      if (ql) row.quality = ql;
      out.push(row);
    });
    return out;
  }).catch(function (err) {
    console.error("[VidBolt] Error:", err && err.message);
    return [];
  });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// VidBolt replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "VidBolt";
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
