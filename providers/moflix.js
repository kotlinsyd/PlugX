// Moflix (German) PlugX plug — adapted by Kotlinsyd from InvalidPandaa's
// German Providers (moflix-stream.xyz). Fresh implementation: TMDB title ->
// site search (bootstrapData, tmdb_id guard) -> titles/episodes API ->
// embed mirrors resolved in parallel (GET-only hoster extraction).
// Premium "stream" entries are login-gated HTML and are skipped.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

var BASE = "https://moflix-stream.xyz";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var TMDB_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];

function norm(s) {
  s = String(s || "").toLowerCase();
  if (s.normalize) s = s.normalize("NFD").replace(/[̀-ͯ]/g, "");
  return s.replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, " ").trim();
}
async function fetchText(url, headers, timeoutMs) {
  var h = { "User-Agent": UA };
  if (headers) for (var k in headers) h[k] = headers[k];
  var r = await fetch(url, { headers: h, signal: __timeoutSignal(timeoutMs || 20000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return { text: await r.text(), url: r.url || url };
}
async function resolveTmdb(id, isTv) {
  var endpoint = isTv ? "tv" : "movie";
  var isImdb = typeof id === "string" && id.indexOf("tt") === 0;
  for (var i = 0; i < TMDB_KEYS.length; i++) {
    try {
      var url = isImdb
        ? "https://api.themoviedb.org/3/find/" + id + "?api_key=" + TMDB_KEYS[i] + "&external_source=imdb_id&language=de-DE"
        : "https://api.themoviedb.org/3/" + endpoint + "/" + id + "?api_key=" + TMDB_KEYS[i] + "&language=de-DE&append_to_response=translations";
      var r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(10000) });
      if (!r.ok) continue;
      var d = await r.json();
      var item = isImdb ? ((isTv ? d.tv_results : d.movie_results) || [])[0] : d;
      if (!item) continue;
      var titles = [item.title || item.name, item.original_title || item.original_name];
      var tr = (item.translations && item.translations.translations) || [];
      for (var j = 0; j < tr.length; j++) {
        if (tr[j].iso_639_1 === "en" && tr[j].data) titles.push(tr[j].data.title || tr[j].data.name);
      }
      titles = titles.filter(function (t, x, a) { return t && a.indexOf(t) === x; });
      return {
        tmdbId: String(item.id),
        title: titles[0] || "",
        titles: titles,
        year: String(item.release_date || item.first_air_date || "").split("-")[0]
      };
    } catch (_) {}
  }
  return null;
}
// Extract a JSON array starting at the first '[' after marker, string-aware.
function extractArray(html, marker) {
  var i = html.indexOf(marker);
  if (i < 0) return null;
  var start = html.indexOf("[", i + marker.length);
  if (start < 0) return null;
  var depth = 0, inStr = false, esc = false;
  for (var p = start; p < html.length; p++) {
    var c = html[p];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "[") depth++;
    else if (c === "]") { depth--; if (depth === 0) {
      try { return JSON.parse(html.slice(start, p + 1)); } catch (_) { return null; }
    } }
  }
  return null;
}
async function findTitle(meta, isTv) {
  for (var qi = 0; qi < meta.titles.length; qi++) {
    try {
      var page = await fetchText(BASE + "/search/" + encodeURIComponent(meta.titles[qi]), { Referer: BASE + "/" });
      var spIdx = page.text.indexOf('"searchPage"');
      var results = (spIdx >= 0 ? extractArray(page.text.slice(spIdx), '"results":') : null) || [];
      for (var i = 0; i < results.length; i++) {
        var r = results[i];
        // Hard guard: site's tmdb_id must equal requested id, type must match.
        if (r && String(r.tmdb_id) === meta.tmdbId && !!r.is_series === isTv) return r;
      }
    } catch (_) {}
  }
  return null;
}
async function getVideos(hit, isTv, season, episode) {
  var path = isTv
    ? "titles/" + hit.id + "/seasons/" + season + "/episodes/" + episode + "?loader=episodePage"
    : "titles/" + hit.id + "?loader=titlePage";
  var r = await fetch(BASE + "/api/v1/" + path, {
    headers: { "User-Agent": UA, Referer: BASE + "/", Accept: "application/json" },
    signal: __timeoutSignal(20000)
  });
  if (!r.ok) return [];
  var d = await r.json();
  if (isTv) {
    var ep = d && d.episode;
    // Episode guard: exact season/episode numbers or nothing.
    if (!ep || Number(ep.season_number) !== season || Number(ep.episode_number) !== episode) return [];
    return ep.videos || [];
  }
  return (d && d.title && d.title.videos) || [];
}

// --- hoster extraction (GET only) ---
function originOf(url) {
  var m = String(url).match(/^(https?:\/\/[^\/]+)/);
  return m ? m[1] : "";
}
function unpack(text) {
  var packed = (String(text).match(/eval\(function\(p,a,c,k,e,[\s\S]*?\.split\('\|'\)[^)]*\)\)/) || [])[0];
  var m = packed && packed.match(/\}\s*\('([\s\S]*)',\s*(.*?),\\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/);
  if (!m) {
    m = packed && packed.match(/\}\s*\('([\s\S]*)',\s*(.*?),\s*(\d+),\s*'([\s\S]*?)'\.split\('\|'\)/);
  }
  if (!m) return null;
  var payload = m[1].replace(/\\'/g, "'");
  var radix = parseInt(m[2], 10) || 36;
  var symtab = m[4].split("|");
  if (symtab.length !== Number(m[3])) return null;
  var alphabet = radix > 36
    ? (radix <= 62 ? "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
      : " !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~").slice(0, radix)
    : null;
  function unbase(w) {
    if (!alphabet) return parseInt(w, radix);
    var n = 0, rev = w.split("").reverse();
    for (var i = 0; i < rev.length; i++) n += Math.pow(radix, i) * alphabet.indexOf(rev[i]);
    return n;
  }
  return payload.replace(/\b\w+\b/g, function (w) { return symtab[unbase(w)] || w; });
}
function jwSources(script, base) {
  var out = [];
  if (!script) return out;
  function fix(u) {
    u = String(u).replace(/\\\//g, "/");
    if (/^https?:/.test(u)) return u;
    if (u.indexOf("//") === 0) return "https:" + u;
    if (u.indexOf("/") === 0) return originOf(base) + u;
    return originOf(base) + "/" + u;
  }
  var re = /"?sources"?:\s*(\[.*?\])/g, m;
  while ((m = re.exec(script)) !== null) {
    try {
      var json = m[1].replace(/"?(file|label|type)"?\s*:/g, '"$1":').replace(/'/g, '"');
      var arr = JSON.parse(json);
      for (var i = 0; i < arr.length; i++) {
        if (arr[i].file) out.push({ url: fix(arr[i].file), quality: qualityOf(arr[i].label) });
      }
    } catch (_) {}
  }
  if (!out.length) {
    var urlRe = /[:=]\s*"([^"\s]+(\.m3u8|master\.txt)[^"\s]*)/g;
    while ((m = urlRe.exec(script)) !== null) out.push({ url: fix(m[1]), quality: "" });
  }
  return out;
}
function qualityOf(label) {
  var m = String(label || "").match(/(\d{3,4})p/i) || String(label || "").match(/^(\d{3,4})$/);
  return m ? m[1] + "p" : "";
}
function scriptsOf(html) {
  var out = [], re = /<script[^>]*>([\s\S]*?)<\/script>/g, m;
  while ((m = re.exec(html)) !== null) out.push(m[1]);
  return out;
}
async function resolveEmbed(url, depth) {
  depth = depth || 0;
  if (!url) return [];
  if (url.indexOf("//") === 0) url = "https:" + url;
  var host = (url.match(/^https?:\/\/(?:www\.)?([^\/:?#]+)/i) || [])[1] || "";
  if (/dood|d000|ds2play|do7go/i.test(host)) return [];
  var embed = url;
  if (/moflix-stream\.click|vidhide|filelions|smoothpre|dhtpre|peytonepre|ryderjet/.test(host)) {
    embed = url.replace(/\/(d|download|file|f|e)\//, "/v/");
  } else if (/streamwish|luluvdo|streamruby|savefiles|wishembed|swdyu|strwish/.test(host)) {
    embed = url.replace(/\/[fe]\//, "/");
  }
  var page = await fetchText(embed, { Referer: BASE + "/" }, 18000);
  var html = page.text, finalUrl = page.url;
  var headers = { "User-Agent": UA, Referer: originOf(finalUrl) + "/", Origin: originOf(finalUrl) };

  // VOE-style redirect + encoded JSON
  var redirects = html.match(/window\.location\.href\s*=\s*'(https?:\/\/[^']+)'/g) || [];
  if (redirects.length && depth < 3) {
    var target = redirects[redirects.length - 1].match(/'(https?:\/\/[^']+)'/)[1];
    if (target !== embed && target !== finalUrl) return resolveEmbed(target, depth + 1);
  }
  var jsonScript = (html.match(/<script type="application\/json">([\s\S]*?)<\/script>/) || [])[1];
  if (jsonScript && /voe/i.test(host + html.slice(0, 2000))) {
    try {
      var s = jsonScript.trim().replace(/^\["/, "").replace(/"\]$/, "");
      s = s.replace(/[a-zA-Z]/g, function (c) {
        var b = c <= "Z" ? 65 : 97;
        return String.fromCharCode((c.charCodeAt(0) - b + 13) % 26 + b);
      });
      ["@$", "^^", "~@", "%?", "*~", "!!", "#&"].forEach(function (p) { s = s.split(p).join("_"); });
      var dec = typeof atob === "function" ? atob : function (x) { return Buffer.from(x, "base64").toString("binary"); };
      s = dec(s.replace(/_/g, ""));
      s = s.split("").map(function (c) { return String.fromCharCode(c.charCodeAt(0) - 3); }).reverse().join("");
      var data = JSON.parse(dec(s));
      var voeOut = [];
      if (data.source) voeOut.push({ url: data.source, quality: "", headers: headers, host: host });
      if (data.direct_access_url) voeOut.push({ url: data.direct_access_url, quality: "", headers: { "User-Agent": UA, Referer: finalUrl }, host: host });
      if (voeOut.length) return voeOut;
    } catch (_) {}
  }
  // Streamtape botlink
  var bot = (html.match(/botlink'\)\.innerHTML\s*=\s*([^\n;]+)/) || [])[1];
  if (bot) {
    var value = bot.split("+").map(function (part) {
      var str = (part.match(/'([^']*)'/) || [])[1] || "";
      var re2 = /\.substring\((\d+)\)/g, mm;
      while ((mm = re2.exec(part)) !== null) str = str.substring(Number(mm[1]));
      return str;
    }).join("");
    if (value) return [{ url: "https:" + value + "&stream=1", quality: "", headers: { "User-Agent": UA, Referer: finalUrl }, host: host }];
  }
  // Vidoza sourcesCode
  var sc = (html.match(/sourcesCode:\s*(\[[^\n]*\])/) || [])[1];
  if (sc) {
    try {
      var arr2 = JSON.parse(sc.replace(/"?(src|type|label|res)"?\s*:/g, '"$1":'));
      return arr2.filter(function (x) { return x.src; }).map(function (x) {
        return { url: x.src, quality: qualityOf(x.res || x.label), headers: { "User-Agent": UA, Referer: finalUrl }, host: host };
      });
    } catch (_) {}
  }
  // hex-obfuscated direct URL
  var hex = (html.match(/_0x1 = '([0-9a-f|]+)'/) || [])[1];
  if (hex) {
    var decoded = hex.split("|").join("").replace(/../g, function (b) { return String.fromCharCode(parseInt(b, 16)); });
    return [{ url: decoded.split("").reverse().join(""), quality: "", headers: headers, host: host }];
  }
  // packed JWPlayer sources (vidhide/streamwish/filemoon family)
  var found = jwSources(unpack(html) || "", finalUrl);
  if (!found.length) {
    var scripts = scriptsOf(html);
    for (var i = 0; i < scripts.length && !found.length; i++) {
      if (scripts[i].indexOf("sources:") >= 0 || scripts[i].indexOf("sources :") >= 0) {
        found = jwSources(scripts[i], finalUrl);
      }
    }
  }
  return found.map(function (x) {
    return { url: x.url, quality: x.quality, headers: headers, host: host };
  });
}
async function measureQuality(playlistUrl, headers) {
  try {
    var r = await fetch(playlistUrl, { headers: headers, signal: __timeoutSignal(12000) });
    if (!r.ok) return "";
    var txt = await r.text();
    if (txt.indexOf("#EXTM3U") !== 0) return "";
    var bestH = 0, bestW = 0, m, re = /RESOLUTION=(\d+)x(\d+)/g;
    while ((m = re.exec(txt)) !== null) {
      var w = parseInt(m[1], 10), h = parseInt(m[2], 10);
      if (h > bestH) bestH = h;
      if (w > bestW) bestW = w;
    }
    if (bestH >= 2000 || bestW >= 3500) return "2160p";
    if (bestH >= 1000 || bestW >= 1800) return "1080p";
    if (bestH >= 700) return "720p";
    if (bestH >= 460) return "480p";
    if (bestH > 0) return bestH + "p";
  } catch (_) {}
  return "";
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    var isTv = mediaType === "tv" || mediaType === "series";
    var sNum = parseInt(season, 10) || 1;
    var epNum = parseInt(episode, 10) || 1;
    var meta = await resolveTmdb(tmdbId, isTv);
    if (!meta || !meta.title) return [];
    var hit = await findTitle(meta, isTv);
    if (!hit) return [];
    var videos = await getVideos(hit, isTv, sNum, epNum);
    // Embed mirrors only; "stream" entries are premium/login HTML.
    var embeds = videos.filter(function (v) { return v && v.type === "embed" && v.src; }).slice(0, 9);
    if (!embeds.length) return [];

    var resolved = await Promise.all(embeds.map(async function (v) {
      try {
        var streams = await resolveEmbed(v.src);
        return streams.map(function (s) {
          s.lang = v.language || "";
          return s;
        });
      } catch (_) { return []; }
    }));
    var flat = [];
    resolved.forEach(function (list) { list.forEach(function (s) { flat.push(s); }); });
    // Dedupe by URL, cap rows.
    var seen = {}, rows = [];
    flat.forEach(function (s) {
      if (s.url && !seen[s.url]) { seen[s.url] = true; rows.push(s); }
    });
    rows = rows.slice(0, 8);

    var seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    var out = await Promise.all(rows.map(async function (s) {
      var isHls = /\.m3u8|master\.txt|\/hls\//i.test(s.url);
      var quality = s.quality || "";
      if (isHls) quality = (await measureQuality(s.url, s.headers)) || quality;
      var lang = s.lang === "de" ? "Deutsch" : (s.lang || "");
      var name = [meta.title, meta.year || "", "Moflix", quality].filter(Boolean).join(" ") + seStr + " | " + [isHls ? "HLS" : "MP4", lang, s.host].filter(Boolean).join(" | ");
      var title = [quality, isHls ? "HLS" : "MP4", lang, s.host].filter(Boolean).join(" • ");
      return {
        name: name,
        description: title,
        title: title,
        url: s.url,
        quality: quality || (isHls ? "HLS" : "MP4"),
        type: isHls ? "m3u8" : "mp4",
        headers: s.headers,
        behaviorHints: { proxyHeaders: { request: s.headers } },
        provider: "moflix"
      };
    }));
    return out;
  } catch (_) {
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams: getStreams };
}
if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof global !== "undefined") global.getStreams = getStreams;

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Moflix replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Moflix";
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
