// 67Movies (vidqueen.st servers via q.vidgold.vip API) — English/multi-sub HLS+MP4.
// Original plug: KhooLy (khooly/nuvio-providers). PlugX adaptation (Kotlinsyd):
// house row format with TMDB title/year, __timeoutSignal (no setTimeout
// reliance), guarded exports, Nuvio wrapper junk dropped, 2160p label.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
var TMDB_API_KEYS=["1865f43a0549ca50d341dd9ab8b29f49","439c478a771f35c05022f9feabcca01c","8265bd1679663a7ea12ac168da84d2e8"];
function resolveTmdb(id,isTv){
  function tryKeys(i){
    if(i>=TMDB_API_KEYS.length)return Promise.resolve({title:"",year:""});
    return fetch("https://api.tmdb.org/3/"+(isTv?"tv":"movie")+"/"+id+"?api_key="+TMDB_API_KEYS[i],
      {headers:{Accept:"application/json","User-Agent":UA},signal:__timeoutSignal(12000)})
      .then(function(r){return r.ok?r.json():null;})
      .then(function(d){if(!d)return tryKeys(i+1);
        return {title:d.title||d.name||"",year:String(d.release_date||d.first_air_date||"").split("-")[0]};})
      .catch(function(){return tryKeys(i+1);});
  }
  return tryKeys(0);
}
var __meta={title:"",year:"",type:"movie",sea:1,ep:1};
var API_BASE = "https://q.vidgold.vip";
var PLAYER_BASE = "https://vidqueen.st";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/116.0.0.0 Safari/537.36";

var API_HEADERS = {
  "User-Agent": UA,
  "Accept": "application/json",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Fetch-Site": "none",
  "Sec-Fetch-Mode": "navigate",
  "Sec-Fetch-Dest": "document",
  "Sec-Fetch-User": "?1",
  "Upgrade-Insecure-Requests": "1",
  "Origin": PLAYER_BASE,
  "Referer": PLAYER_BASE + "/"
};

var STREAM_HEADERS = {
  "User-Agent": UA,
  "Referer": PLAYER_BASE + "/"
};

var SERVER_LABELS = {
  "s1": "Bloodstone",
  "s9": "Darkmatter",
  "s8": "Blackhole",
  "s4": "Obsidian",
  "s2": "Garnet",
  "s3": "Ruby",
  "s5": "Jet",
  "s7": "Amethyst",
  "s6": "Nightshade"
};

var PRIMARY_SERVERS = ["", "s1", "s9"];
var SECONDARY_SERVERS = ["s8", "s4", "s2", "s3", "s5", "s7", "s6"];

var LANG_MAP = {
  "english": "en", "eng": "en", "turkish": "tr", "turkce": "tr",
  "spanish": "es", "castellano": "es", "latino": "es", "french": "fr", "francais": "fr",
  "german": "de", "deutsch": "de", "italian": "it", "italiano": "it",
  "portuguese": "pt", "brazilian": "pt", "russian": "ru", "arabic": "ar",
  "hindi": "hi", "japanese": "ja", "korean": "ko", "chinese": "zh",
  "simplified": "zh", "traditional": "zh", "polish": "pl", "dutch": "nl",
  "swedish": "sv", "danish": "da", "norwegian": "no", "finnish": "fi",
  "greek": "el", "hebrew": "he", "thai": "th", "vietnamese": "vi",
  "indonesian": "id", "malay": "ms", "czech": "cs", "slovak": "sk",
  "hungarian": "hu", "romanian": "ro", "bulgarian": "bg", "ukrainian": "uk",
  "croatian": "hr", "serbian": "sr", "slovenian": "sl", "albanian": "sq",
  "macedonian": "mk", "bosnian": "bs", "estonian": "et", "latvian": "lv",
  "lithuanian": "lt", "icelandic": "is", "filipino": "fil", "tagalog": "fil",
  "bengali": "bn", "tamil": "ta", "telugu": "te", "malayalam": "ml",
  "kannada": "kn", "punjabi": "pa", "marathi": "mr", "gujarati": "gu",
  "urdu": "ur", "persian": "fa", "farsi": "fa", "swahili": "sw",
  "afrikaans": "af", "georgian": "ka", "armenian": "hy", "azerbaijani": "az",
  "kazakh": "kk", "uzbek": "uz", "mongolian": "mn", "nepali": "ne",
  "sinhala": "si", "khmer": "km", "lao": "lo", "burmese": "my", "tibetan": "bo"
};

var LANG_PRIORITY = [
  "en", "tr", "es", "fr", "de", "it", "pt", "ru", "ar", "hi", "ja", "ko", "zh",
  "pl", "nl", "sv", "da", "no", "fi", "el", "he", "cs", "hu", "ro", "bg", "uk",
  "hr", "sr", "sk", "sl", "id", "vi", "th", "fa", "ur", "ta", "te", "ml", "bn", "fil"
];

function enabled() {
  try {
    var settings = globalThis.SCRAPER_SETTINGS || {};
    return settings["67movies"] !== false;
  } catch (e) {
    return true;
  }
}

function fetchJson(url, timeoutMs) {
  return fetch(url, { headers: API_HEADERS, signal: __timeoutSignal(timeoutMs || 12000) })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
}

function apiUrl(type, id, season, episode, sourceKey) {
  var suffix = sourceKey ? "&sources=" + sourceKey : "";
  if (type === "tv") {
    return API_BASE + "/tv?id=" + encodeURIComponent(id) +
      "&season=" + season + "&episode=" + episode + "&mode=json" + suffix;
  }
  return API_BASE + "/movie?id=" + encodeURIComponent(id) + "&mode=json" + suffix;
}

function subtitleUrl(type, id, season, episode) {
  if (type === "tv") {
    return API_BASE + "/subtitles/tv/" + encodeURIComponent(id) + "/" + season + "/" + episode;
  }
  return API_BASE + "/subtitles/movie/" + encodeURIComponent(id);
}

function cleanLabel(label) {
  return String(label || "")
    .toLowerCase()
    .replace(/[\s._-]*\d+\s*$/, "")
    .replace(/\b(hi|cc|sdh|forced|full)\b/g, "")
    .replace(/\([^)]*\)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function languageOf(label) {
  var cleaned = cleanLabel(label);
  if (!cleaned) return "und";
  if (LANG_MAP[cleaned]) return LANG_MAP[cleaned];
  var tokens = cleaned.split(" ");
  for (var i = 0; i < tokens.length; i++) {
    if (LANG_MAP[tokens[i]]) return LANG_MAP[tokens[i]];
  }
  return cleaned;
}

function languageRank(code) {
  var index = LANG_PRIORITY.indexOf(code);
  return index === -1 ? 100 : index;
}

function directSubtitleUrl(raw) {
  var value = String(raw || "");
  var match = value.match(/[?&]url=([^&]+)/);
  if (match && /\/subtitle\?/.test(value)) {
    try { value = decodeURIComponent(match[1]); } catch (e) {}
  }
  value = value.replace(/ /g, "%20");
  return /^https?:\/\//i.test(value) ? value : "";
}

function buildSubtitles(list) {
  if (!Array.isArray(list) || !list.length) return [];
  var byLang = {};
  list.forEach(function (item) {
    if (!item) return;
    var url = directSubtitleUrl(item.file || item.url);
    if (!url) return;
    var label = item.label || item.language || item.name || "Subtitle";
    var code = languageOf(label);
    var exact = !/[\s._-]*\d+\s*$/.test(String(label)) && !/\b(hi|cc|sdh|forced)\b/i.test(String(label));
    var existing = byLang[code];
    if (!existing || (exact && !existing.exact)) {
      byLang[code] = { url: url, language: code, name: label, exact: exact };
    }
  });
  var rows = Object.keys(byLang).map(function (key) { return byLang[key]; });
  rows.sort(function (a, b) {
    var diff = languageRank(a.language) - languageRank(b.language);
    if (diff !== 0) return diff;
    return String(a.name).localeCompare(String(b.name));
  });
  return rows.slice(0, 15).map(function (row) {
    return { url: row.url, language: row.language, name: row.name };
  });
}

function normalizeQuality(value) {
  var text = String(value || "").toLowerCase();
  if (/2160|4k|uhd/.test(text)) return "2160p";
  if (/1080/.test(text)) return "1080p";
  if (/720/.test(text)) return "720p";
  if (/480/.test(text)) return "480p";
  if (/360/.test(text)) return "360p";
  return "";
}

function heightQuality(height) {
  var value = parseInt(height, 10) || 0;
  if (value >= 2000) return "2160p";
  if (value >= 1080) return "1080p";
  if (value >= 720) return "720p";
  if (value >= 480) return "480p";
  if (value >= 360) return "360p";
  return value > 0 ? "HD" : "";
}

function sourceType(source, quality) {
  if (quality && quality.type === "hls") return "hls";
  if (quality && quality.type === "mp4") return "mp4";
  if (source && source.manifest) return "hls";
  if (source && /^(s1|s3|s4)$/i.test(String(source.source || ""))) return "hls";
  if (source && /tcloud|hls/i.test(String(source.label || ""))) return "hls";
  return "mp4";
}

function buildRows(entry, subtitles) {
  var source = entry && entry.json && entry.json.source;
  if (!source || typeof source.url !== "string" || !/^https?:\/\//i.test(source.url)) return [];
  var label = source.label || SERVER_LABELS[entry.key] || "Server";
  var qualities = Array.isArray(source.qualities) ? source.qualities.filter(function (quality) {
    return quality && typeof quality.url === "string" && /^https?:\/\//i.test(quality.url);
  }) : [];
  var rows = [];
  if (qualities.length > 1) {
    qualities.forEach(function (quality) {
      var resolved = normalizeQuality(quality.quality) || heightQuality(source.h);
      var type = sourceType(source, quality);
      rows.push(makeRow(label, resolved, quality.codec, type, quality.url, subtitles));
    });
    return rows;
  }
  var single = qualities.length === 1 ? qualities[0] : null;
  var url = single ? single.url : source.url;
  var resolved = normalizeQuality(single && single.quality) || heightQuality(source.h);
  var type = sourceType(source, single);
  rows.push(makeRow(label, resolved, single && single.codec, type, url, subtitles));
  return rows;
}

function makeRow(label, quality, codec, type, url, subtitles) {
  var kind = type === "hls" ? "HLS" : "MP4";
  var seStr = __meta.type === "tv"
    ? " S" + String(__meta.sea).padStart(2, "0") + "E" + String(__meta.ep).padStart(2, "0") : "";
  var name = [__meta.title || "Stream", __meta.year || "", "67Movies", quality || ""]
    .filter(Boolean).join(" ") + seStr;
  var nameDetails = [kind, label, codec ? String(codec).toUpperCase() : ""].filter(Boolean);
  if (nameDetails.length) name += " | " + nameDetails.join(" | ");
  var title = [quality, kind, label, codec ? String(codec).toUpperCase() : ""]
    .filter(Boolean).join(" \u2022 ");
  var row = {
    name: name,
    description: title,
    title: title,
    url: url,
    quality: quality || kind,
    type: type === "hls" ? "m3u8" : "mp4",
    headers: STREAM_HEADERS,
    behaviorHints: { proxyHeaders: { request: STREAM_HEADERS } },
    provider: "67movies"
  };
  if (subtitles && subtitles.length) row.subtitles = subtitles;
  return row;
}

function getStreams(tmdbId, mediaType, season, episode) {
  if (!enabled()) return Promise.resolve([]);
  var id = String(tmdbId || "").trim();
  if (!/^\d+$/.test(id)) return Promise.resolve([]);
  var type = mediaType === "tv" || mediaType === "series" ? "tv" : "movie";
  var sea = parseInt(season, 10) || 1;
  var ep = parseInt(episode, 10) || 1;

  function fetchEntries(keys) {
    return Promise.all(keys.map(function (key) {
      return fetchJson(apiUrl(type, id, sea, ep, key), 12000).then(function (json) {
        return json && json.source ? { key: key, json: json } : null;
      }).catch(function () {
        return null;
      });
    })).then(function (entries) {
      return entries.filter(Boolean);
    });
  }

  var subsJob = fetchJson(subtitleUrl(type, id, sea, ep), 8000).catch(function () {
    return null;
  });
  var metaJob = resolveTmdb(id, type === "tv").catch(function () { return { title: "", year: "" }; });

  return fetchEntries(PRIMARY_SERVERS).then(function (primary) {
    return primary.length ? primary : fetchEntries(SECONDARY_SERVERS);
  }).then(function (hits) {
    return Promise.all([subsJob, metaJob]).then(function (both) {
      var subs = both[0];
      __meta = { title: both[1].title, year: both[1].year, type: type, sea: sea, ep: ep };
      var embedded = null;
      hits.forEach(function (entry) {
        if (!embedded && Array.isArray(entry.json.subtitles) && entry.json.subtitles.length) {
          embedded = entry.json.subtitles;
        }
      });
      var subtitles = buildSubtitles(Array.isArray(subs) ? subs : embedded);
      var rows = [];
      var seen = {};
      hits.forEach(function (entry) {
        buildRows(entry, subtitles).forEach(function (row) {
          // Same stream minted per server differs only by token — one row.
          var dedupeKey = row.url.replace(/([?&])token=[^&]*/i, "$1");
          if (seen[dedupeKey]) return;
          seen[dedupeKey] = true;
          rows.push(row);
        });
      });
      return rows;
    });
  }).catch(function (error) {
    console.log("[67Movies] " + (error && error.message ? error.message : error));
    return [];
  });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams: getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// 67Movies replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "67Movies";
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
