
// PlugX adaptation (Kotlinsyd): safe timeout without setTimeout reliance
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve, reject) => {
    var fulfilled = (value) => {
      try {
        step(generator.next(value));
      } catch (e) {
        reject(e);
      }
    };
    var rejected = (value) => {
      try {
        step(generator.throw(value));
      } catch (e) {
        reject(e);
      }
    };
    var step = (x) => x.done ? resolve(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};

const BASE_URL = "https://flixtrz.com";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36",
  "Referer": `${BASE_URL}/`,
  "Origin": BASE_URL
};

if (typeof AbortSignal !== "undefined" && !AbortSignal.timeout) {
  AbortSignal.timeout = function (ms) {
    const controller = new AbortController();
    setTimeout(function () {
      try {
        controller.abort();
      } catch (_) {}
    }, ms);
    return controller.signal;
  };
}

function decodeB64Json(b64) {
  try {
    let norm = String(b64 || "").replace(/-/g, "+").replace(/_/g, "/");
    while (norm.length % 4 !== 0) norm += "=";
    let text = "";
    if (typeof atob === "function") text = atob(norm);
    else if (typeof Buffer !== "undefined") text = Buffer.from(norm, "base64").toString("utf8");
    return JSON.parse(text);
  } catch (_) {
    return null;
  }
}

function resolveTmdb(id, mediaType) {
  return __async(this, null, function* () {
    const isTv = mediaType === "tv" || mediaType === "series";
    const endpoint = isTv ? "tv" : "movie";
    const isImdb = typeof id === "string" && id.startsWith("tt");

    if (!isImdb && /^\d+$/.test(String(id))) {
      for (const key of TMDB_API_KEYS) {
        try {
          const r = yield fetch(`https://api.tmdb.org/3/${endpoint}/${id}?api_key=${key}`, {
            headers: { Accept: "application/json", "User-Agent": HEADERS["User-Agent"] },
            signal: __timeoutSignal(4000)
          });
          if (r.ok) {
            const d = yield r.json();
            return {
              tmdbId: String(id),
              title: d.title || d.name || "",
              year: (d.release_date || d.first_air_date || "").split("-")[0]
            };
          }
        } catch (_) {}
      }
      return { tmdbId: String(id), title: "", year: "" };
    }

    if (isImdb) {
      for (const key of TMDB_API_KEYS) {
        try {
          const r = yield fetch(`https://api.tmdb.org/3/find/${id}?api_key=${key}&external_source=imdb_id`, {
            headers: { Accept: "application/json", "User-Agent": HEADERS["User-Agent"] },
            signal: __timeoutSignal(4000)
          });
          if (r.ok) {
            const d = yield r.json();
            const arr = isTv ? d.tv_results : d.movie_results;
            if (arr && arr.length > 0) {
              const item = arr[0];
              return {
                tmdbId: String(item.id),
                title: item.title || item.name || "",
                year: (item.release_date || item.first_air_date || "").split("-")[0]
              };
            }
          }
        } catch (_) {}
      }
      try {
        const cr = yield fetch(`https://v3-cinemeta.strem.io/meta/${isTv ? "series" : "movie"}/${id}.json`, {
          signal: __timeoutSignal(4000)
        });
        if (cr.ok) {
          const cd = yield cr.json();
          if (cd && cd.meta && cd.meta.moviedb_id) {
            return {
              tmdbId: String(cd.meta.moviedb_id),
              title: cd.meta.name || "",
              year: cd.meta.year ? String(cd.meta.year).split(/[-–]/)[0] : ""
            };
          }
        }
      } catch (_) {}
    }
    return null;
  });
}

function getStreams(tmdbId, mediaType = "movie", season = 1, episode = 1) {
  return __async(this, null, function* () {
    try {
      const isTv = mediaType === "tv" || mediaType === "series";
      const sNum = parseInt(season, 10) || 1;
      const epNum = parseInt(episode, 10) || 1;
      const meta = yield resolveTmdb(tmdbId, isTv ? "tv" : "movie");
      if (!meta || !meta.tmdbId) return [];

      const apiUrl = isTv
        ? `${BASE_URL}/api/stream/tv/${meta.tmdbId}/${sNum}/${epNum}`
        : `${BASE_URL}/api/stream/movie/${meta.tmdbId}`;

      const res = yield fetch(apiUrl, { headers: HEADERS, signal: __timeoutSignal(10000) });
      if (!res.ok) return [];
      const data = yield res.json();
      if (!data || typeof data.url !== "string" || !data.url.startsWith("http")) return [];

      let streamUrl = data.url;
      let referer = `${BASE_URL}/`;
      const proxyMatch = streamUrl.match(/\/api\/hls-proxy\/([A-Za-z0-9_=-]+)/);
      if (proxyMatch && proxyMatch[1]) {
        const decoded = decodeB64Json(proxyMatch[1]);
        if (decoded && typeof decoded.u === "string" && decoded.u.startsWith("http")) {
          streamUrl = decoded.u;
          if (typeof decoded.r === "string" && decoded.r.startsWith("http")) {
            referer = decoded.r;
          }
        }
      }

      // PlugX house format + measured quality from the HLS master playlist
      let quality = "";
      try {
        const pr = yield fetch(streamUrl, { headers: { "User-Agent": HEADERS["User-Agent"], "Referer": referer }, signal: __timeoutSignal(6000) });
        if (pr.ok) {
          const txt = yield pr.text();
          let bestH = 0;
          const re = /RESOLUTION=(\d+)x(\d+)/g; let m;
          while ((m = re.exec(txt)) !== null) { const h = parseInt(m[2], 10); if (h > bestH) bestH = h; }
          if (bestH >= 2000) quality = "2160p";
          else if (bestH >= 1000) quality = "1080p";
          else if (bestH >= 700) quality = "720p";
          else if (bestH >= 460) quality = "480p";
          else if (bestH > 0) quality = bestH + "p";
        }
      } catch (_) {}
      const titleStr = meta.title || "Stream";
      const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
      const serverLabel = data.sourceLabel || "";
      const name = [titleStr, meta.year || "", "Flixtrz", quality].filter(Boolean).join(" ") + seStr + " | " + ["HLS", serverLabel].filter(Boolean).join(" | ");
      const title = [quality, "HLS", serverLabel].filter(Boolean).join(" \u2022 ");
      const streamHeaders = {
        "User-Agent": HEADERS["User-Agent"],
        "Referer": referer
      };
      return [{
        name: name,
        description: title,
        title: title,
        url: streamUrl,
        quality: quality || "HLS",
        type: "m3u8",
        headers: streamHeaders,
        behaviorHints: { proxyHeaders: { request: streamHeaders } },
        provider: "flixtrz"
      }];
    } catch (e) {
      return [];
    }
  });
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
}
if (typeof globalThis !== "undefined") {
  globalThis.getStreams = getStreams;
}
if (typeof global !== "undefined") {
  global.getStreams = getStreams;
}

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// Flixtrz replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "Flixtrz";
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
