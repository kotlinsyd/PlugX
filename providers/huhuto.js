// Huhu.to (German) PlugX plug — adapted by Kotlinsyd from InvalidPandaa's
// German Providers. Chain: TMDB meta -> POST huhu.to/mediaurl-source.json
// with tmdb_id (exact guard) -> embed mirrors (VOE etc.) resolved in parallel.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

var BASE = "https://huhu.to";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var TMDB_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
var LANG = { de: "Deutsch", en: "English", fr: "French", es: "Spanish", ja: "Japanese", jp: "Japanese" };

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
        : "https://api.themoviedb.org/3/" + endpoint + "/" + id + "?api_key=" + TMDB_KEYS[i] + "&language=de-DE&append_to_response=external_ids";
      var r = await fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(10000) });
      if (!r.ok) continue;
      var d = await r.json();
      var item = isImdb ? ((isTv ? d.tv_results : d.movie_results) || [])[0] : d;
      if (!item) continue;
      return {
        tmdbId: String(item.id),
        title: item.title || item.name || "",
        year: String(item.release_date || item.first_air_date || "").split("-")[0],
        imdbId: (item.external_ids && item.external_ids.imdb_id) || item.imdb_id || (isImdb ? id : null)
      };
    } catch (_) {}
  }
  return null;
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

    var payload = {
      language: "de", region: "DE", clientVersion: "3.1.0",
      type: isTv ? "series" : "movie",
      ids: { tmdb_id: meta.tmdbId, imdb_id: meta.imdbId },
      name: meta.title
    };
    if (isTv) payload.episode = { season: sNum, episode: epNum };
    var res = await fetch(BASE + "/mediaurl-source.json", {
      method: "POST",
      headers: { "Content-Type": "application/json; charset=utf-8", "User-Agent": "MediaUrl/2" },
      body: JSON.stringify(payload),
      signal: __timeoutSignal(20000)
    });
    if (!res.ok) return [];
    var list = await res.json();
    if (!Array.isArray(list)) return [];
    list = list.filter(function (s) { return s && s.type === "url" && s.url; });
    list.sort(function (a, b) {
      var ga = (a.languages || ["de"]).indexOf("de") >= 0 ? 0 : 1;
      var gb = (b.languages || ["de"]).indexOf("de") >= 0 ? 0 : 1;
      return ga - gb;
    });
    list = list.slice(0, 10);

    var resolved = await Promise.all(list.map(async function (src) {
      try {
        var url = src.url;
        if (url.indexOf("huhu.to/") >= 0) {
          var page = await fetchText(url, { Referer: BASE + "/" }, 18000);
          url = page.url;
        }
        var streams = await resolveEmbed(url);
        return streams.map(function (s) {
          s.langs = src.languages || ["de"];
          s.tag = src.tag || "";
          return s;
        });
      } catch (_) { return []; }
    }));
    var flat = [];
    resolved.forEach(function (l) { l.forEach(function (s) { flat.push(s); }); });
    var seen = {}, rows = [];
    flat.forEach(function (s) {
      if (s.url && !seen[s.url]) { seen[s.url] = true; rows.push(s); }
    });
    rows = rows.slice(0, 10);

    var seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    var out = await Promise.all(rows.map(async function (s) {
      var isHls = /\.m3u8|master\.txt|\/hls\//i.test(s.url);
      var quality = s.quality || "";
      if (isHls) quality = (await measureQuality(s.url, s.headers)) || quality;
      var lang = s.langs.map(function (l) { return LANG[l] || String(l).toUpperCase(); }).join("/");
      var name = [meta.title, meta.year || "", "Huhu", quality].filter(Boolean).join(" ") + seStr + " | " + [isHls ? "HLS" : "MP4", lang, s.host].filter(Boolean).join(" | ");
      var title = [quality, isHls ? "HLS" : "MP4", lang, s.host].filter(Boolean).join(" \u2022 ");
      return {
        name: name,
        description: title,
        title: title,
        url: s.url,
        quality: quality || (isHls ? "HLS" : "MP4"),
        type: isHls ? "m3u8" : "mp4",
        headers: s.headers,
        behaviorHints: { proxyHeaders: { request: s.headers } },
        provider: "huhuto"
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
// Huhu replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Huhu";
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
