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
