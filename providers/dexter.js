// PlavioPlug — Dexter (standalone on-device scraper)
// Port of the PlavioHD Dexter lane (dexter.pw). TMDB-keyed, plain
// fetches only — no signing, no JS execution, no Plavio server:
//   GET https://dexter.pw/api/downloads/movie/{tmdbId}
//   GET https://dexter.pw/api/downloads/tv/{tmdbId}/{s}/{e}
// Each answers {"source": "a.111477.xyz", "folder": "<autoindex
// folder URL>"} (folder is null when the title is not carried).
// The folder is an autoindex page whose entry rows carry
// data-name / data-url / size; rows are direct video files.
// (The plug's original /api/s/{serverId}/… playlist API is gone
// — every server id 404s — so the fetch layer rides the
// downloads API the site's own current frontend uses.)
// Quality rule (the source's own hard floor): the quality token
// is read from the filename — 2160p (or 4K/UHD) and 1080p are
// served, anything below is dropped — nothing sub-1080 is
// served. TV rows are filtered to the requested SxxEyy.
// Playback headers: desktop UA + dexter.pw Referer/Origin on
// every row. HTTPS only, deduped, best first.
// Note: the file host behind the folders has historically
// answered a Cloudflare challenge from datacenter egress IPs;
// that is an IP fence at the source, not a server dependency —
// on a user's own device connection the plain fetch is the
// whole chain.

var BASE = "https://dexter.pw";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36";
var FETCH_HEADERS = {
  "User-Agent": UA,
  "Referer": BASE + "/",
  "Origin": BASE
};
var PLAYBACK_HEADERS = {
  "User-Agent": UA,
  "Referer": BASE + "/",
  "Origin": BASE
};


/* House row format (display only — same streams, URLs, order, counts). */
function houseName(title, year, plug, quality) {
  var parts = [];
  if (title) parts.push(title);
  if (year) parts.push(year);
  parts.push(plug);
  if (quality) parts.push(quality);
  return parts.join(' ');
}
function houseTitle(parts) {
  return parts.filter(function (p) { return !!p; }).join('  |  ');
}
function normQuality(q) {
  if (q == null) return null;
  var s = String(q).trim();
  if (!s) return null;
  if (/^4k$/i.test(s)) return '2160p';
  if (/^\d{3,4}p$/i.test(s)) return s;
  if (/^\d{3,4}$/.test(s)) return s + 'p';
  return null;
}
function extOf(url, fallback) {
  var u = String(url || '').split('?')[0];
  var m = u.match(/\.([A-Za-z0-9]+)$/);
  var e = m ? m[1] : (fallback || '');
  return e ? e.toUpperCase() : null;
}
function cleanName(name) {
  return String(name || '').replace(/\.(mkv|mp4|avi|webm|m3u8)$/i, '').replace(/[\[\]()._-]/g, ' ').replace(/\s+/g, ' ').trim();
}
function parseSize(str) {
  if (typeof str !== 'string') return null;
  var m = str.match(/([\d.]+)\s*([KMGT]B)/i);
  if (!m) return null;
  var n = parseFloat(m[1]);
  var u = m[2].toUpperCase();
  var mult = u === 'KB' ? 1024 : u === 'MB' ? 1024 * 1024 : u === 'GB' ? 1024 * 1024 * 1024 : 1024 * 1024 * 1024 * 1024;
  return Math.round(n * mult);
}
function formatSize(bytes) {
  if (!bytes || bytes <= 0) return null;
  var gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return (Math.round(gb * 10) / 10) + " GB";
  var mb = bytes / (1024 * 1024);
  return Math.round(mb) + " MB";
}

/** Fetch JSON, never throws — null on any failure. */
function fetchJson(url) {
  return fetch(url, { redirect: "follow", headers: FETCH_HEADERS })
    .then(function (r) {
      if (!r.ok) return null;
      return r.json().catch(function () { return null; });
    })
    .catch(function () { return null; });
}

/** Fetch text, never throws — null on any failure. */
function fetchText(url, headers) {
  return fetch(url, { redirect: "follow", headers: headers || FETCH_HEADERS })
    .then(function (r) {
      if (!r.ok) return null;
      return r.text().catch(function () { return null; });
    })
    .catch(function () { return null; });
}

/** The filename quality rule: 2160 / 1080, or not served. */
function qualityFromName(name) {
  var n = String(name || "");
  if (/2160p/i.test(n) || /\b4k\b/i.test(n) || /\buhd\b/i.test(n)) return 2160;
  if (/1080p/i.test(n)) return 1080;
  return 0;
}

function pad2(n) {
  n = parseInt(n, 10);
  return (n < 10 ? "0" : "") + n;
}

/**
 * Parse the autoindex folder page. Entry rows look like:
 *   <tr data-entry="true" data-name="…" data-url="/movies/…/file.mkv">
 *     … <td class="size" data-sort="5662935720">5.3 GB</td> …
 * Returns [{name, url, sizeBytes}] with url absolute.
 */
function parseFolder(html, folderUrl) {
  var out = [];
  var chunks = String(html || "").split('<tr data-entry="true"');
  for (var i = 1; i < chunks.length; i++) {
    var chunk = chunks[i];
    var end = chunk.indexOf("</tr>");
    if (end >= 0) chunk = chunk.slice(0, end);
    var nm = chunk.match(/data-name="([^"]+)"/);
    var um = chunk.match(/data-url="([^"]+)"/);
    if (!nm || !um) continue;
    var name = nm[1];
    if (!/\.(mkv|mp4|avi)$/i.test(name)) continue;
    var sizeM = chunk.match(/class="size"\s+data-sort="(\d+)"/);
    var sizeBytes = sizeM ? parseInt(sizeM[1], 10) : 0;
    var abs = null;
    try { abs = new URL(um[1], folderUrl).href; } catch (e) { abs = null; }
    if (!abs || !/^https:\/\//i.test(abs)) continue;
    out.push({ name: name, url: abs, sizeBytes: sizeBytes });
  }
  return out;
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (!/^\d+$/.test(String(tmdbId || ""))) return Promise.resolve([]);
  var apiType = mediaType === "tv" ? "tv" : "movie";
  if (apiType === "tv" && (season == null || episode == null)) return Promise.resolve([]);

  console.log("[Dexter] Fetching " + apiType + " " + tmdbId +
    (apiType === "tv" ? " S" + season + "E" + episode : ""));

  var apiUrl = BASE + "/api/downloads/" + apiType + "/" + tmdbId;
  if (apiType === "tv") apiUrl += "/" + season + "/" + episode;

  return fetchJson(apiUrl).then(function (info) {
    if (!info || !info.folder) return [];
    var folderUrl = String(info.folder);
    // The folder lives on the file host; fetch it with a plain UA
    // (the index is a static page — no dexter session involved).
    return fetchText(folderUrl, { "User-Agent": UA }).then(function (html) {
      if (!html) return [];
      var files = parseFolder(html, folderUrl);
      var epPat = null;
      if (apiType === "tv") {
        epPat = new RegExp("S" + pad2(season) + "E" + pad2(episode) + "\\b", "i");
      }
      var seen = {};
      var rows = [];
      files.forEach(function (f) {
        if (epPat && !epPat.test(f.name)) return;
        var q = qualityFromName(f.name);
        if (!q) return; // the ≥1080p floor
        if (seen[f.url]) return;
        seen[f.url] = true;
        rows.push({ file: f, quality: q });
      });
      rows.sort(function (a, b) {
        if (b.quality !== a.quality) return b.quality - a.quality;
        return (b.file.sizeBytes || 0) - (a.file.sizeBytes || 0);
      });
      return rows.map(function (r) {
        var q = normQuality(r.quality + "p");
        var ext = extOf(r.file.url, "mkv");
        var size = formatSize(r.file.sizeBytes);
        return {
          // Full details in name too (Nuvio shows name, hides title).
          name: ["Dexter" + (q ? " " + q : ""), size, ext].filter(Boolean).join(" | "),
          title: houseTitle([q ? "📺 " + q : null, ext ? "🎞️ " + ext : null, size ? "💾 " + size : null]),
          url: r.file.url,
          quality: q,
          size: size || undefined,
          headers: PLAYBACK_HEADERS
        };
      });
    });
  }).catch(function (err) {
    console.error("[Dexter] Error:", err && err.message);
    return [];
  });
}

module.exports = { getStreams };

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Dexter replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Dexter";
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
