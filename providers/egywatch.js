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
// Egywatch (gateway.egywatch.live) — Arabic catalogue; public JSON API.
// Chain: TMDB title -> API search (response carries tmdb_id, match it
// exactly) -> media/detail -> server embeds (Vidoba/Vidspeed packed JS)
// -> unpack Dean Edwards packer -> jwplayer sources[0].file HLS master.
// Movie only. The API CODE is baked into the public CloudStream provider
// code (not a user secret). Signed HLS URLs carry a 12h token — fetched
// fresh on every call, never stored. Public community TMDB key (same as
// the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const API = "https://gateway.egywatch.live/egywatchapp/public/api";
const CODE = "p2lbgWkFrykA4QyUmpHihzmc5BNzIABq";

async function tmdbMeta(tmdbId, mediaType) {
  try {
    const r = await fetch("https://api.themoviedb.org/3/" + mediaType + "/" + tmdbId + "?api_key=" + TMDB_KEY, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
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

function unescapeJs(s) {
  return s.replace(/\\(.)/g, function (m, ch) {
    if (ch === "n") return "\n";
    if (ch === "r") return "\r";
    if (ch === "t") return "\t";
    return ch;
  });
}

// Dean Edwards packer decode: the packed call is
// eval(function(p,a,c,k,e,d){...}('PAYLOAD',BASE,COUNT,'WORDS'.split('|'),0,{}))
// We only need the 4 arguments, then run the standard countdown replace.
function unpackPacked(src) {
  const i = src.indexOf("eval(function(p,a,c,k");
  if (i === -1) return null;
  const tail = src.slice(i);
  const m = tail.match(/\}\(\s*'((?:[^'\\]|\\.)*)'\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return null;
  let p = unescapeJs(m[1]);
  const a = parseInt(m[2], 10);
  const c = parseInt(m[3], 10);
  const k = unescapeJs(m[4]).split("|");
  for (let n = c - 1; n >= 0; n--) {
    if (k[n]) {
      const re = new RegExp("\\b" + n.toString(a) + "\\b", "g");
      const rep = k[n];
      p = p.replace(re, function () { return rep; });
    }
  }
  return p;
}

function parseHeader(h) {
  // Forms seen: "origin:https://vidspeed.org/|referer:https://vidspeed.org/"
  // or a plain URL "https://egybestvid.com/".
  const out = {};
  if (!h) return out;
  const parts = String(h).split("|");
  for (const part of parts) {
    const kv = part.split(":");
    if (part.indexOf("origin:") === 0) out.origin = part.slice(7);
    else if (part.indexOf("referer:") === 0) out.referer = part.slice(8);
    else if (/^https?:\/\//.test(part)) out.referer = part;
  }
  return out;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const sres = await fetch(API + "/search/" + encodeURIComponent(meta.title) + "/" + CODE, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!sres.ok) return [];
    const sj = await sres.json();
    const items = sj.search || sj.data || [];
    let best = null, bestScore = 0;
    for (const item of items) {
      if (item.tmdb_id && String(item.tmdb_id) === String(tmdbId)) { best = item; bestScore = 99; break; }
      let sc = titleScore(meta.title, (item.title || "") + " " + (item.original_name || ""));
      if (meta.year && (item.release_date || "").slice(0, 4) === meta.year) sc += 0.3;
      if (sc > bestScore) { bestScore = sc; best = item; }
    }
    if (!best || bestScore < 0.5) { console.log("[Egywatch] no API match for " + meta.title); return []; }
    const dres = await fetch(API + "/media/detail/" + best.id + "/" + CODE, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!dres.ok) return [];
    const dj = await dres.json();
    const videos = dj.videos || [];
    if (!videos.length) return [];
    // Packed-JS servers first (Vidoba/Vidspeed), then the rest.
    const ordered = videos.slice().sort(function (x, y) {
      const px = /vidoba|vidspeed/i.test(x.link || "") ? 0 : 1;
      const py = /vidoba|vidspeed/i.test(y.link || "") ? 0 : 1;
      return px - py;
    });
    const seen = {};
    const triedEmbeds = {};
    const jobs = [];
    for (const v of ordered.slice(0, 6)) {
      const embed = v.link;
      if (!embed || embed.indexOf("http") !== 0) continue;
      if (triedEmbeds[embed]) continue;
      triedEmbeds[embed] = true;
      jobs.push(v);
    }
    const results = await Promise.all(jobs.map(async function (v) {
      const embed = v.link;
      try {
        const hdr = parseHeader(v.header);
        const er = await fetch(embed, { headers: { "User-Agent": UA, "Referer": API + "/" }, signal: __timeoutSignal(25000) });
        if (!er.ok) return null;
        const ehtml = await er.text();
        let code = ehtml;
        if (ehtml.indexOf("eval(function(p,a,c,k") !== -1) {
          code = unpackPacked(ehtml) || "";
        }
        const fm = code.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/) ||
                   code.match(/['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/);
        if (!fm) return null;
        const url = fm[1];
        const headers = { "User-Agent": UA, "Referer": embed };
        if (hdr.origin) headers["Origin"] = hdr.origin;
        else if (hdr.referer) headers["Referer"] = hdr.referer;
        const q = await __measuredQuality(url, headers);
        if (q === null) return null;
        let host = "";
        try { host = embed.split("/")[2]; } catch (e) {}
        return { url: url, name: __houseName(meta, "Egywatch", q) + " | " + ["HLS", "Arabic", host].filter(Boolean).join(" | "), title: [q, "HLS", "Arabic", host].filter(Boolean).join(" \u2022 "), quality: q || "HLS", type: "m3u8", headers: headers, behaviorHints: { proxyHeaders: { request: headers } }, provider: "egywatch" };
      } catch (e) { return null; }
    }));
    const out = [];
    for (const r of results) {
      if (!r || seen[r.url]) continue;
      seen[r.url] = true;
      out.push(r);
    }
    return out;
  } catch (e) {
    console.log("[Egywatch] Error: " + (e && e.message));
    return [];
  }
}



if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Egywatch replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Egywatch";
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
