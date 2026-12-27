// PlugX adaptation (Kotlinsyd): safe timeout without setTimeout reliance
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
async function __measuredQuality(url, headers) {
  try {
    const r = await fetch(url, { headers: headers, signal: __timeoutSignal(15000) });
    if (!r.ok) return null;
    const txt = await r.text();
    if (txt.indexOf("#EXTM3U") === -1) return null;
    let maxH = 0; const re = /RESOLUTION=\d+x(\d+)/g; let m;
    while ((m = re.exec(txt)) !== null) { const h = parseInt(m[1], 10); if (h > maxH) maxH = h; }
    if (txt.indexOf("#EXT-X-STREAM-INF") !== -1) {
      const lines = txt.split(/\r?\n/).filter(function (l) { return l && l.charAt(0) !== "#"; });
      if (lines.length) {
        let vurl = lines[0].trim();
        if (vurl.indexOf("http") !== 0) {
          const origin = url.split("/").slice(0, 3).join("/");
          vurl = vurl.charAt(0) === "/" ? origin + vurl : url.slice(0, url.lastIndexOf("/") + 1) + vurl;
        }
        const vr = await fetch(vurl, { headers: headers, signal: __timeoutSignal(15000) });
        if (!vr.ok) return null;
        const vtxt = await vr.text();
        if (vtxt.indexOf("#EXTM3U") === -1) return null;
      }
    }
    if (maxH >= 2000) return "2160p";
    if (maxH >= 1000) return "1080p";
    if (maxH >= 700) return "720p";
    if (maxH >= 460) return "480p";
    if (maxH > 0) return maxH + "p";
    return "";
  } catch (e) { return null; }
}
function __houseName(meta, plug, quality) {
  return [meta.title, meta.year || "", plug, quality || ""].filter(Boolean).join(" ");
}
// ArabSeed (myseed.sbs, moved from m.myseed.tv) — Arabic catalogue; gateway MP4.
// Chain: TMDB title/year -> /?s= search (302 to /find/?word=) -> movie
// page -> /watch/ -> server 0 /vids.php?t=<hex> -> d.myseed.sbs
// player-gateway iframe -> <video src> MP4 on cdn.makeup. Only server 0
// proves (server 1 loops, server 2 404s). The MP4 host ignores Range
// (returns the whole file) — the player still plays it. Movie only.
// Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const BASE = "https://myseed.sbs";

async function tmdbMeta(tmdbId, mediaType) {
  try {
    const r = await fetch("https://api.themoviedb.org/3/" + mediaType + "/" + tmdbId + "?api_key=" + TMDB_KEY, { headers: { "User-Agent": UA }, signal: __timeoutSignal(30000) });
    if (!r.ok) return null;
    const j = await r.json();
    const title = j.title || j.name || "";
    const date = j.release_date || j.first_air_date || "";
    return { title: title, year: date ? date.slice(0, 4) : "" };
  } catch (e) { return null; }
}

function titleScore(title, text) {
  const words = title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function (w) { return w.length > 2; });
  if (!words.length) return 0;
  const hay = (text || "").toLowerCase();
  let hit = 0;
  for (const w of words) { if (hay.indexOf(w) !== -1) hit++; }
  return hit / words.length;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const sres = await fetch(BASE + "/?s=" + encodeURIComponent(meta.title), { headers: { "User-Agent": UA }, signal: __timeoutSignal(30000) });
    if (!sres.ok) return [];
    const html = await sres.text();
    const cheerio = require("cheerio");
    const $ = cheerio.load(html);
    let best = null, bestScore = 0;
    $("a[href*=\"myseed.sbs/\"]").each(function (_, el) {
      const href = $(el).attr("href") || "";
      if (href.indexOf("/watch/") !== -1) return;
      // The Arabic words in the path are percent-encoded (%d9%81...), so
      // decode before matching: /فيلم-<slug>-<year>-مترجم/
      let dec = href;
      try { dec = decodeURIComponent(href); } catch (e) {}
      if (dec.indexOf("فيلم-") === -1 && dec.indexOf("/movie/") === -1) return;
      const text = $(el).text() + " " + $(el).attr("title") + " " + dec;
      let sc = titleScore(meta.title, text);
      if (meta.year && dec.indexOf(meta.year) !== -1) sc += 0.3;
      if (sc > bestScore) { bestScore = sc; best = href.indexOf("http") === 0 ? href : BASE + href; }
    });
    if (!best || bestScore < 0.5) { console.log("[ArabSeed] no movie match for " + meta.title); return []; }
    const movieUrl = best;
    const wres = await fetch(movieUrl.replace(/\/$/, "") + "/watch/", { headers: { "User-Agent": UA, "Referer": movieUrl }, signal: __timeoutSignal(30000) });
    if (!wres.ok) return [];
    const whtml = await wres.text();
    const $w = cheerio.load(whtml);
    let vids = null;
    $w("[data-link]").each(function (_, el) {
      const dl = $w(el).attr("data-link") || "";
      if (!vids && dl.indexOf("/vids.php?t=") === 0) vids = dl;
    });
    if (!vids) {
      const m = whtml.match(/\/vids\.php\?t=[0-9a-f]{32,}/);
      if (m) vids = m[0];
    }
    if (!vids) { console.log("[ArabSeed] no server-0 vids.php link"); return []; }
    const vidsUrl = BASE + vids;
    const vres = await fetch(vidsUrl, { headers: { "User-Agent": UA, "Referer": movieUrl }, signal: __timeoutSignal(30000) });
    if (!vres.ok) return [];
    const vhtml = await vres.text();
    const im = vhtml.match(/<iframe[^>]+src="([^"]*player-gateway\.php[^"]*)"/) ||
               vhtml.match(/https?:\/\/d\.myseed\.tv\/player-gateway\.php[^"'<> ]+/);
    if (!im) { console.log("[ArabSeed] no gateway iframe"); return []; }
    let gateway = im[1].indexOf("http") === 0 ? im[1] : "https:" + im[1];
    // The iframe src in the HTML carries &amp; entities — unescape them,
    // or the gateway answers 400.
    gateway = gateway.replace(/&amp;/g, "&");
    const gres = await fetch(gateway, { headers: { "User-Agent": UA, "Referer": vidsUrl } });
    if (!gres.ok) return [];
    const ghtml = await gres.text();
    const vm = ghtml.match(/<video[^>]+src="([^"]+\.mp4[^"]*)"/) ||
               ghtml.match(/https?:\/\/[^"'<> ]+\.mp4/);
    if (!vm) { console.log("[ArabSeed] no video src in gateway"); return []; }
    // vm[1] is set only when the <video src="..."> form matched; the
    // bare-URL fallback has no capture group, so use vm[0] then.
    let url = vm[1] || vm[0];
    url = url.replace(/&amp;/g, "&");
    const headers = { "User-Agent": UA, "Referer": gateway };
    return [{ url: url, name: __houseName(meta, "ArabSeed", "") + " | Arabic | MP4", title: "MP4 \u2022 Arabic", quality: "MP4", type: "mp4", headers: headers, behaviorHints: { proxyHeaders: { request: headers } }, provider: "arabseed" }];
  } catch (e) {
    console.log("[ArabSeed] Error: " + (e && e.message));
    return [];
  }
}



if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// ArabSeed replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "ArabSeed";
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
