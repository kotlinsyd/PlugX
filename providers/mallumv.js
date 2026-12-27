// PlavioPlug — MalluMV (standalone on-device scraper)
// Port of the PlavioHD MalluMV lane, server-free. The site moved
// from mallumv.asia to mallumv.study (the old domain 301s there);
// page shapes are unchanged:
//   GET https://api.themoviedb.org/3/movie/<tmdbId>?api_key=<public key>
//       -> title + year (TMDB key below is the public community key
//          from the kit's 4khdhub.js example — Tapframe's public key)
//   GET https://mallumv.study/search.php?q=<title>
//       -> movie page link  movie/<id>/<slug>.xhtml  (title+year matched)
//   GET movie page -> /internal/<n>/<id>/<file>.xhtml links (one per
//       quality: 480p / 720p / 1080p / 4K, label carries size)
//   GET each internal page -> host links. PixelDrain no longer
//       appears on the internal pages themselves; the carrying
//       host is now HubCloud, resolved the way the sibling plugs
//       (MoviesDrive / 4KHDHub) resolve it:
//         hubcloud.mov/video/<id> page -> its gamerxyt.com
//         hubcloud.php link -> the GamerX page's download rows
//         (PixelServer -> pixeldrain.dev/api/file/<id>?download,
//          the 10Gbps instant row -> its redirect target, FSL rows
//          direct). A direct PixelDrain link on an internal page
//       is still honoured if one ever appears again.
// PixelDrain serves the raw file with no special headers (206 +
// EBML verified on Bandra 2023, 1080p MKV, 2.3 GB). Other hosts on
// the internal pages (GDFlix — Cloudflare challenge; FilePress;
// GoFile) are skipped.
// Catalogue is Malayalam / Tamil / South Indian focused; English and
// Hindi titles are usually absent, so movie-only, no tv claim.

var TMDB_API_KEY = "439c478a771f35c05022f9feabcca01c"; // public key from the kit's 4khdhub.js example (Tapframe)
var TMDB_BASE = "https://api.themoviedb.org/3";
var BASE = "https://mallumv.study";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
var FETCH_HEADERS = { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
var PLAYBACK_HEADERS = { "User-Agent": UA };

function fetchText(url) {
  return fetch(url, { redirect: "follow", headers: FETCH_HEADERS })
    .then(function (r) { if (!r.ok) return null; return r.text(); })
    .catch(function () { return null; });
}

function fetchJson(url) {
  return fetch(url, { redirect: "follow", headers: FETCH_HEADERS })
    .then(function (r) { if (!r.ok) return null; return r.json().catch(function () { return null; }); })
    .catch(function () { return null; });
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(/^\s+|\s+$/g, "");
}

function qualityOf(label) {
  var l = String(label || "");
  if (/2160p|4k/i.test(l)) return 2160;
  var m = l.match(/(\d{3,4})p/i);
  if (m) return parseInt(m[1], 10);
  return 0;
}

function qualityLabel(q) {
  return q >= 2160 ? "2160p" : q + "p";
}

// Human size for the title line; bytes for the size field come from
// sizeBytes() (parsed off the site's own label, e.g. "2.3 GB").
function humanSize(bytes) {
  if (bytes >= 1024 * 1024 * 1024) return (bytes / (1024 * 1024 * 1024)).toFixed(1) + " GB";
  if (bytes >= 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(0) + " MB";
  return bytes + " B";
}

function sizeBytes(label) {
  var m = String(label || "").match(/([\d.]+)\s*(GB|MB)/i);
  if (!m) return 0;
  var n = parseFloat(m[1]);
  return m[2].toUpperCase() === "GB" ? Math.round(n * 1024 * 1024 * 1024) : Math.round(n * 1024 * 1024);
}

/** Fetch following redirects; resolves { text, url } (final URL) or null. */
function fetchFollow(url, referer) {
  var headers = { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" };
  if (referer) headers.Referer = referer;
  return fetch(url, { redirect: "follow", headers: headers })
    .then(function (r) {
      if (!r.ok) return null;
      return r.text().then(function (t) { return { text: t, url: r.url || url }; });
    })
    .catch(function () { return null; });
}

/**
 * The GamerX page's download rows -> direct file URLs. Mirrors the
 * sibling plugs' HubCloud extraction: PixelServer rows become
 * PixelDrain api/file URLs, the 10Gbps / instant row is followed to
 * its redirect target, FSL rows are direct.
 */
function extractGamerX(html, pageUrl) {
  var $ = require("cheerio").load(html);
  var pxlMatch = html.match(/var\s+pxl\s*=\s*["']([^"']+)["']/);
  var blocked = ["tinyurl", "telegram", "hubcloud.cx/tg", "hubcloud.foo/tg"];
  var jobs = [];
  $("a[href]").each(function (_i, el) {
    var link = $(el).attr("href") || "";
    var text = ($(el).text() || "").toLowerCase().replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
    if (!link || !/^https?:\/\//i.test(link)) return;
    for (var b = 0; b < blocked.length; b++) { if (link.indexOf(blocked[b]) !== -1) return; }
    if (link.indexOf("negn6f") !== -1 && pxlMatch) link = pxlMatch[1];
    if (text.indexOf("pixel") !== -1 || link.indexOf("pixeldrain") !== -1) {
      var mm = link.match(/pixeldrain\.dev\/u\/([A-Za-z0-9]+)/);
      if (mm) jobs.push(Promise.resolve("https://pixeldrain.dev/api/file/" + mm[1] + "?download"));
      else jobs.push(Promise.resolve(link));
      return;
    }
    if (text.indexOf("fsl") !== -1) { jobs.push(Promise.resolve(link)); return; }
    if (text.indexOf("download") !== -1 && (text.indexOf("10gbps") !== -1 || text.indexOf("instant") !== -1)) {
      jobs.push(fetchFollow(link, pageUrl).then(function (res) {
        var u = res ? res.url : link;
        if (u.indexOf("link=") !== -1) u = u.split("link=")[1];
        return /^https?:\/\//i.test(u) ? u : null;
      }));
      return;
    }
  });
  return Promise.all(jobs).then(function (urls) {
    return urls.filter(function (u) { return !!u; });
  });
}

/**
 * hubcloud.mov/video/<id> page -> its gamerxyt hubcloud.php link ->
 * the GamerX page -> direct file URLs (see extractGamerX).
 */
function resolveHubCloud(hubUrl, referer) {
  return fetchFollow(hubUrl, referer).then(function (first) {
    if (!first) return [];
    if (/gamerxyt\.com/i.test(first.url)) return extractGamerX(first.text, first.url);
    var $ = require("cheerio").load(first.text);
    var php = $("a[href*='hubcloud.php']").attr("href") || $("#download").attr("href") || "";
    if (!php) {
      var vm = first.text.match(/var url = ['"]([^'"]+)['"]/);
      if (vm) php = vm[1];
    }
    if (!php) return [];
    if (php.indexOf("http") !== 0) {
      var uo = new URL(first.url);
      php = uo.protocol + "//" + uo.hostname + "/" + php.replace(/^\//, "");
    }
    return fetchFollow(php, first.url).then(function (second) {
      if (!second) return [];
      return extractGamerX(second.text, second.url);
    });
  }).catch(function () { return []; });
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (!/^\d+$/.test(String(tmdbId || ""))) return Promise.resolve([]);
  if (mediaType === "tv") return Promise.resolve([]);

  console.log("[MalluMV] Fetching movie " + tmdbId);

  return fetchJson(TMDB_BASE + "/movie/" + tmdbId + "?api_key=" + TMDB_API_KEY)
    .then(function (d) {
      if (!d || !d.title) return [];
      var title = d.title;
      var year = d.release_date ? parseInt(String(d.release_date).slice(0, 4), 10) : 0;
      var want = norm(title);
      return fetchText(BASE + "/search.php?q=" + encodeURIComponent(title)).then(function (html) {
        if (!html) return [];
        var $ = require("cheerio").load(html);
        var pageUrl = null;
        $("a[href*='movie/']").each(function (_i, el) {
          if (pageUrl) return;
          var href = $(el).attr("href") || "";
          var text = $(el).text() || "";
          if (!/(?:^|\/)movie\/\d+\//.test(href)) return;
          var m = text.match(/(.+?)\s*\((\d{4})\)/);
          if (!m) return;
          if (norm(m[1]) !== want) return;
          if (year && parseInt(m[2], 10) !== year) return;
          pageUrl = href.indexOf("http") === 0 ? href : BASE + (href.charAt(0) === "/" ? "" : "/") + href;
        });
        if (!pageUrl) { console.log("[MalluMV] No match for " + title + " (" + year + ")"); return []; }
        return fetchText(pageUrl).then(function (pageHtml) {
          if (!pageHtml) return [];
          var $$ = require("cheerio").load(pageHtml);
          var internals = [];
          $$("a[href*='/internal/']").each(function (_i, el) {
            var href = $$(el).attr("href") || "";
            var label = $$(el).text() || "";
            var q = qualityOf(label);
            if (!q) return;
            var abs = href.indexOf("http") === 0 ? href : BASE + (href.charAt(0) === "/" ? "" : "/") + href;
            internals.push({ url: abs, label: label.replace(/\s+/g, " ").trim(), quality: q });
          });
          if (!internals.length) return [];
          // Best first: 1080p, then 720p, then 4K, then the rest.
          var rank = function (q) { return q === 1080 ? 0 : q === 720 ? 1 : q === 2160 ? 2 : q === 480 ? 3 : 4; };
          internals.sort(function (a, b) { return rank(a.quality) - rank(b.quality); });
          var picked = internals.slice(0, 4);
          return Promise.all(picked.map(function (it) {
            return fetchText(it.url).then(function (inner) {
              if (!inner) return [];
              var $$$ = require("cheerio").load(inner);
              // Direct PixelDrain on the internal page itself —
              // gone from the new domain today, kept as a fallback
              // if it ever appears again.
              var direct = [];
              $$$("a[href*='pixeldrain.dev/u/']").each(function (_i, el) {
                var href = $$$(el).attr("href") || "";
                var mm = href.match(/pixeldrain\.dev\/u\/([A-Za-z0-9]+)/);
                if (mm) direct.push("https://pixeldrain.dev/api/file/" + mm[1] + "?download");
              });
              var chain;
              if (direct.length) {
                chain = Promise.resolve(direct);
              } else {
                var hub = null;
                $$$("a[href*='hubcloud.']").each(function (_i, el) {
                  if (hub) return;
                  var href = $$$(el).attr("href") || "";
                  if (/^https?:\/\//i.test(href)) hub = href;
                });
                chain = hub ? resolveHubCloud(hub, it.url) : Promise.resolve([]);
              }
              return chain.then(function (found) {
                // House row format (display-only): name carries
                // title, year, plug and quality; title carries
                // quality + size when the site label gives one. No
                // per-row language, filename or extension is known,
                // so those parts are left out. size is set only
                // when the label really carries one (never 0).
                var ql = qualityLabel(it.quality);
                var bytes = sizeBytes(it.label);
                return found.map(function (u) {
                  var row = {
                    name: (title + " " + (year || "") + " MalluMV " + ql).replace(/\s+/g, " ").trim() + (bytes > 0 ? " | " + humanSize(bytes) : ""),
                    title: "📺 " + ql + (bytes > 0 ? "  |  💾 " + humanSize(bytes) : ""),
                    url: u,
                    quality: ql,
                    headers: PLAYBACK_HEADERS
                  };
                  if (bytes > 0) row.size = humanSize(bytes);
                  return row;
                });
              });
            });
          })).then(function (rowSets) {
            var seen = {};
            var out = [];
            rowSets.forEach(function (rows) {
              (rows || []).forEach(function (r) {
                if (!r || !/^https:\/\//i.test(r.url)) return;
                if (seen[r.url]) return;
                seen[r.url] = true;
                out.push(r);
              });
            });
            return out;
          });
        });
      });
    })
    .catch(function (err) {
      console.error("[MalluMV] Error:", err && err.message);
      return [];
    });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
globalThis.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// MalluMV replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "MalluMV";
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
