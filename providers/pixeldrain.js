// PlavioPlug — PixelDrain (standalone on-device scraper)
// Links the dead `pixeldrain` entry to a site that actually carries
// PixelDrain links: HDHub4u. The old JSON config pointed at the
// MoviesBazar chain, whose watch pages contain ZERO pixeldrain links.
// Chain (server-free, no Plavio server calls):
//   TMDB lookup (public community key) -> title + year + imdb id
//   GET https://search.pingora.fyi/collections/post/documents/search
//       (the site's own search API; needs Referer + Origin or
//       Cloudflare 403s) -> post permalink + imdb id
//   GET post page -> hubdrive.blog/file/<id> links
//   GET hubdrive page -> button -> hubcloud.mov/drive/<id>
//   GET hubcloud page -> var url -> gamerxyt.com/hubcloud.php
//   GET gamerxyt page -> the download rows. The PixelDrain mirror
//       that used to sit here (var pxl = "https://pixeldrain.dev/
//       u/<id>" — the anchor href was a DECOY that 404'd; the JS
//       var held the real id, proven on Brawlers 2026) is GONE:
//       HubCloud replaced it with their own routes, so the plug
//       now takes those (re-pointed 2026-12-05, owner's call):
//         "Download [Server : 10Gbps]" -> pixel.hubcloud.mov/?id=…
//             (302 -> a workers.dev file host)
//         "Download File [<size>]"    -> a *.workers.dev direct
//       The pxl extraction stays below as a fallback if the
//       PixelDrain mirror ever returns. Direct rows are verified
//       with the same Range probe as PixelDrain rows before they
//       are returned, so a route that does not serve from the
//       user's own connection simply yields no row.
//   PixelDrain ids (when present) are confirmed through
//       GET https://pixeldrain.com/api/file/<id>/info (name + size +
//       existence: dead ids answer success:false) + Range probe of
//       https://pixeldrain.dev/api/file/<id>?download (must answer
//       200/206) -> return only serving rows.
// Coverage (measured 2026-11-22): only posts that carry hubdrive links
// whose HubCloud files have a PixelDrain mirror — about half of recent
// movie posts sampled (Brawlers, Drones, Perfect Liars yes; The Holdovers
// and The Raid have no hubdrive links at all). Titles with no such link
// honestly return []. Movie only: series posts carry only season-pack
// hubdrive links, and the one pack tested (Breaking Bad S1) had no
// PixelDrain mirror, so TV is not claimed.
// Playback headers: User-Agent only (PixelDrain serves with no special
// headers — 206 + EBML verified).

var TMDB_KEY = "439c478a771f35c05022f9feabcca01c"; // public community key, also used by the 4KHDHub/MalluMV plugs
var SEARCH_API = "https://search.pingora.fyi/collections/post/documents/search";
var SITE = "https://new19.hdhub4u.cl"; // audit 2026-12-27: site moved new18 -> new19 (new18 redirects to new19)
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var FETCH_HEADERS = { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
var SEARCH_HEADERS = { "User-Agent": UA, "Accept": "application/json", "Referer": SITE + "/search.html", "Origin": SITE };
var PLAYBACK_HEADERS = { "User-Agent": UA };

function withTimeout(ms) {
  try {
    if (typeof AbortSignal !== "undefined" && AbortSignal.timeout) return AbortSignal.timeout(ms);
  } catch (e) {}
  return undefined;
}

function fetchText(url, headers, timeoutMs) {
  if (!/^https?:\/\//i.test(String(url || ""))) return Promise.resolve(null);
  var o = { headers: headers || FETCH_HEADERS, redirect: "follow" };
  var sig = withTimeout(timeoutMs || 20000);
  if (sig) o.signal = sig;
  return fetch(url, o).then(function (r) {
    if (!r.ok) return null;
    return r.text().catch(function () { return null; });
  }).catch(function () { return null; });
}

function fetchJson(url, headers, timeoutMs) {
  return fetchText(url, headers, timeoutMs).then(function (t) {
    if (!t) return null;
    try { return JSON.parse(t); } catch (e) { return null; }
  });
}

// Returns true if a Range probe of the URL answers 2xx (serving).
function probeOk(url) {
  var o = { headers: { "User-Agent": UA, "Range": "bytes=0-1023" }, redirect: "follow" };
  var sig = withTimeout(15000);
  if (sig) o.signal = sig;
  return fetch(url, o).then(function (r) { return !!r && r.ok; }).catch(function () { return false; });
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

function qualityOf(text) {
  var m = String(text || "").match(/(2160|1080|720|480)\s*p/i);
  if (!m) return 0;
  return parseInt(m[1], 10);
}

function qualityLabel(q) {
  return q >= 2160 ? "2160p" : q > 0 ? q + "p" : "Unknown";
}

// House row format helpers (display-only): human size for the title
// line, clean file name for the ℹ️ part (strip extension, dots /
// underscores / brackets become spaces).
function humanSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(0) + " MB";
  return bytes + " B";
}

function cleanName(name) {
  return String(name || "").replace(/\.(mkv|mp4|avi|webm|m3u8)$/i, "")
    .replace(/[\[\]()._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// One hubdrive link -> its GamerX-page targets: { ids, directs }
// where ids are PixelDrain file ids (the retired mirror, fallback)
// and directs are { url, sizeText } replacement-route rows
// (pixel.hubcloud.mov 10Gbps link, *.workers.dev file link).
function resolveHubdrive(hubUrl, referer) {
  // Audit fix 2026-12-16: posts now also link hubcloud.mov directly
  // (no hubdrive hop); accept those links as-is.
  if (/^https:\/\/hubcloud\./i.test(hubUrl)) return resolveHubcloud(hubUrl, referer);
  return fetchText(hubUrl, { "User-Agent": UA, "Referer": referer }, 20000).then(function (html) {
    if (!html) return { ids: [], directs: [] };
    var hcUrl = null;
    var tagRe = /<a\b[^>]*>/g, m;
    while ((m = tagRe.exec(html)) !== null) {
      if (m[0].indexOf("btn-success1") === -1) continue;
      var hm = m[0].match(/href="(https:\/\/hubcloud[^"]+)"/);
      if (hm) { hcUrl = hm[1]; break; }
    }
    if (!hcUrl) return { ids: [], directs: [] };
    return resolveHubcloud(hcUrl, hubUrl);
  }).catch(function () { return { ids: [], directs: [] }; });
}

function resolveHubcloud(hcUrl, referer) {
    return fetchText(hcUrl, { "User-Agent": UA, "Referer": referer }, 20000).then(function (hcHtml) {
      if (!hcHtml) return { ids: [], directs: [] };
      var vm = hcHtml.match(/var url = '([^']+)'/);
      if (!vm) return { ids: [], directs: [] };
      return fetchText(vm[1], { "User-Agent": UA, "Referer": hcUrl }, 20000).then(function (gxHtml) {
        if (!gxHtml) return { ids: [], directs: [] };
        var seen = {}, ids = [];
        var re = /var pxl\s*=\s*"https:\/\/pixeldrain\.dev\/u\/([A-Za-z0-9]+)"/g, m2;
        while ((m2 = re.exec(gxHtml)) !== null) {
          if (!seen[m2[1]]) { seen[m2[1]] = true; ids.push(m2[1]); }
        }
        var re2 = /pixeldrain\.dev\/u\/([A-Za-z0-9]+)/g;
        while ((m2 = re2.exec(gxHtml)) !== null) {
          if (!seen[m2[1]]) { seen[m2[1]] = true; ids.push(m2[1]); }
        }
        // The replacement routes (see header): the 10Gbps anchor
        // (pixel.hubcloud.mov) and the direct workers.dev file
        // anchor. Telegram / tinyurl promo rows are skipped.
        var directs = [], seenU = {};
        var aRe = /<a\b[^>]*href="(https:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g, am;
        while ((am = aRe.exec(gxHtml)) !== null) {
          var href = am[1];
          var text = (am[2] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
          if (/tinyurl|telegram|hubcloud\.mov\/tg/i.test(href)) continue;
          var isPixel = /pixel\.hubcloud\.mov/i.test(href);
          var isWorkerFile = /workers\.dev/i.test(href) && /download/i.test(text);
          if (!isPixel && !isWorkerFile) continue;
          if (seenU[href]) continue;
          seenU[href] = true;
          var szM = text.match(/\[([\d.]+\s*(?:GB|MB))\]/i);
          directs.push({ url: href, sizeText: szM ? szM[1].replace(/\s+/g, " ") : "" });
        }
        return { ids: ids, directs: directs };
      });
    }).catch(function () { return { ids: [], directs: [] }; });
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return Promise.resolve([]);
  if (!/^\d+$/.test(String(tmdbId || ""))) return Promise.resolve([]);

  return fetchJson("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY + "&language=en-US")
    .then(function (meta) {
      if (!meta || !meta.title) return [];
      var title = meta.title;
      var year = (meta.release_date || "").slice(0, 4);
      var imdb = meta.imdb_id || "";
      console.log("[PixelDrain] " + title + " (" + year + ")");
      var q = SEARCH_API + "?q=" + encodeURIComponent(title) +
        "&query_by=post_title,category,stars,director,imdb_id" +
        "&query_by_weights=4,2,2,2,4&sort_by=sort_by_date:desc&limit=15&highlight_fields=none";
      return fetchJson(q, SEARCH_HEADERS, 20000).then(function (res) {
        if (!res || !res.hits || !res.hits.length) return [];
        var best = null, bestScore = 0;
        res.hits.forEach(function (h) {
          var doc = (h && h.document) || {};
          if (!doc.permalink || !doc.post_title) return;
          if (imdb && doc.imdb_id && doc.imdb_id === imdb) { best = doc; bestScore = 1; return; }
          var s = titleScore(title, doc.post_title);
          if (year && doc.post_title.indexOf(year) === -1) s -= 0.3;
          if (s > bestScore) { bestScore = s; best = doc; }
        });
        if (!best || bestScore < 0.7) {
          console.log("[PixelDrain] no title match (best " + bestScore.toFixed(2) + ")");
          return [];
        }
        // Audit fix 2026-12-16: search permalinks are now relative
        // ("/slug/"); fetching one raw throws and killed every call.
        var postUrl = /^https?:\/\//i.test(best.permalink) ? best.permalink
          : SITE + (best.permalink.charAt(0) === "/" ? "" : "/") + best.permalink;
        return fetchText(postUrl, null, 20000).then(function (html) {
          if (!html) {
            // Search-index permalinks sometimes point at a dead mirror;
            // retry the same slug on the known-good domain.
            var slug = postUrl.replace(/^https?:\/\/[^/]+/, "");
            if (slug && slug !== "/") return fetchText(SITE + slug, null, 20000);
            return null;
          }
          return html;
        }).then(function (html) {
          if (!html) return [];
          var seen = {}, links = [];
          // Audit fix 2026-12-16: hubdrive AND direct hubcloud links.
          var re = /<a\b[^>]*href="(https:\/\/(?:hubdrive\.blog\/file\/\d+|hubcloud\.[a-z]+\/(?:drive|video)\/[A-Za-z0-9]+))"[^>]*>([\s\S]*?)<\/a>/g, m;
          while ((m = re.exec(html)) !== null) {
            if (seen[m[1]]) continue;
            seen[m[1]] = true;
            var label = (m[2] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
            links.push({ url: m[1], label: label });
          }
          if (!links.length) {
            console.log("[PixelDrain] no hubdrive/hubcloud links on post");
            return [];
          }
          var picked = links.slice(0, 4);
          return Promise.all(picked.map(function (l) {
            return resolveHubdrive(l.url, postUrl).then(function (res) {
              return { label: l.label, ids: res.ids || [], directs: res.directs || [] };
            });
          })).then(function (groups) {
            var seenId = {}, ids = [], labelById = {};
            var directs = [], seenD = {};
            groups.forEach(function (g) {
              (g.ids || []).forEach(function (id) {
                if (!seenId[id]) { seenId[id] = true; ids.push(id); labelById[id] = g.label; }
              });
              (g.directs || []).forEach(function (d) {
                if (!seenD[d.url]) { seenD[d.url] = true; directs.push({ url: d.url, sizeText: d.sizeText, label: g.label }); }
              });
            });
            var use = ids.slice(0, 6);
            var pdPromise = Promise.all(use.map(function (id) {
              var dl = "https://pixeldrain.dev/api/file/" + id + "?download";
              return Promise.all([
                fetchJson("https://pixeldrain.com/api/file/" + id + "/info", { "User-Agent": UA }, 15000),
                probeOk(dl)
              ]).then(function (pair) {
                var info = pair[0], serves = pair[1];
                if (!serves) return null;
                if (!info || info.success !== true) return null;
                var name = info.name || "";
                var q = qualityOf(name) || qualityOf(labelById[id]);
                // House row format (display-only): name carries title,
                // year, plug and quality; title carries quality, size
                // (PixelDrain API bytes), extension and clean file
                // name — each only when really known. "Unknown"
                // quality and 0/missing size are left out, never shown.
                // No per-row language is known.
                var ql = q ? qualityLabel(q) : "";
                var extM = name.match(/\.([A-Za-z0-9]+)$/);
                var ext = extM ? extM[1].toUpperCase() : "";
                var bytes = (typeof info.size === "number" && info.size > 0) ? info.size : 0;
                var parts = [];
                if (ql) parts.push("📺 " + ql);
                if (bytes > 0) parts.push("💾 " + humanSize(bytes));
                if (ext) parts.push("🎞️ " + ext);
                if (name) parts.push("ℹ️ " + cleanName(name));
                var row = {
                  name: (title + " " + (year || "") + " PixelDrain" + (ql ? " " + ql : "")).replace(/\s+/g, " ").trim() + [bytes > 0 ? humanSize(bytes) : "", ext, name ? cleanName(name) : ""].filter(Boolean).map(function (x) { return " | " + x; }).join(""), // full-name: size/ext/file also in name
                  url: dl,
                  headers: PLAYBACK_HEADERS
                };
                if (parts.length) row.title = parts.join("  |  ");
                if (ql) row.quality = ql;
                if (bytes > 0) row.size = humanSize(bytes); // formatted, never raw bytes
                return row;
              });
            }));
            // Replacement-route rows: same serving discipline as
            // the PixelDrain rows — a direct link is returned only
            // when the Range probe answers 2xx from this connection.
            var directPromise = Promise.all(directs.slice(0, 6).map(function (d) {
              return probeOk(d.url).then(function (serves) {
                if (!serves) return null;
                var q = qualityOf(d.label);
                var ql = q ? qualityLabel(q) : "";
                var bytes = 0;
                var szM = String(d.sizeText || "").match(/([\d.]+)\s*(GB|MB)/i);
                if (szM) {
                  var n = parseFloat(szM[1]);
                  bytes = Math.round(n * (szM[2].toUpperCase() === "GB" ? 1024 * 1024 * 1024 : 1024 * 1024));
                }
                var parts = [];
                if (ql) parts.push("📺 " + ql);
                if (bytes > 0) parts.push("💾 " + humanSize(bytes));
                var clean = cleanName(d.label);
                if (clean) parts.push("ℹ️ " + clean);
                var row = {
                  name: (title + " " + (year || "") + " PixelDrain" + (ql ? " " + ql : "")).replace(/\s+/g, " ").trim() + [bytes > 0 ? humanSize(bytes) : "", clean].filter(Boolean).map(function (x) { return " | " + x; }).join(""), // full-name: size/file also in name
                  url: d.url,
                  headers: PLAYBACK_HEADERS
                };
                if (parts.length) row.title = parts.join("  |  ");
                if (ql) row.quality = ql;
                if (bytes > 0) row.size = humanSize(bytes); // formatted, never raw bytes
                return row;
              });
            }));
            return Promise.all([pdPromise, directPromise]).then(function (pair) {
              var rows = pair[0].concat(pair[1]);
              var seenUrl = {}, out = [];
              rows.forEach(function (r) {
                if (!r || !/^https:\/\//i.test(r.url)) return;
                if (seenUrl[r.url]) return;
                seenUrl[r.url] = true;
                out.push(r);
              });
              return out;
            });
          });
        });
      });
    })
    .catch(function (err) {
      console.log("[PixelDrain] Error: " + (err && err.message));
      return [];
    });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Pixeldrain replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Pixeldrain";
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
