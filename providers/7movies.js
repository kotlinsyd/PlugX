/**
 * 7movies - Built from src/7movies/
 */
var __getOwnPropNames = Object.getOwnPropertyNames;
var __commonJS = (cb, mod) => function __require() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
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

// src/shared/provider-utils.js
var require_provider_utils = __commonJS({
  "src/shared/provider-utils.js"(exports2, module2) {
    var QUALITY_ORDER = {
      "4K": 6,
      "1440p": 5,
      "1080p": 4,
      "720p": 3,
      "480p": 2,
      "360p": 1,
      Auto: 0,
      Unknown: -1
    };
    var HEIGHT_STEPS = [
      [360, 1],
      [480, 2],
      [720, 3],
      [1080, 4],
      [1440, 5],
      [2160, 6]
    ];
    function qualityRank2(quality) {
      if (Object.prototype.hasOwnProperty.call(QUALITY_ORDER, quality))
        return QUALITY_ORDER[quality];
      const m = /^(\d{3,4})p$/.exec(String(quality));
      if (m) {
        const h = parseInt(m[1], 10);
        for (let i = 1; i < HEIGHT_STEPS.length; i++) {
          const [h0, r0] = HEIGHT_STEPS[i - 1];
          const [h1, r1] = HEIGHT_STEPS[i];
          if (h > h0 && h < h1)
            return r0 + (h - h0) / (h1 - h0) * (r1 - r0);
        }
      }
      return -2;
    }
    function sortByQuality2(streams) {
      return streams.sort((a, b) => qualityRank2(b.quality) - qualityRank2(a.quality));
    }
    function withTimeout(promise, ms, label) {
      if (typeof setTimeout !== "function")
        return promise;
      let timer;
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error((label || "Timeout") + " " + ms + "ms")), ms);
      });
      return Promise.race([promise, timeoutPromise]).then(
        (value) => {
          if (typeof clearTimeout === "function")
            clearTimeout(timer);
          return value;
        },
        (err) => {
          if (typeof clearTimeout === "function")
            clearTimeout(timer);
          throw err;
        }
      );
    }
    function normalizeMediaType2(mediaType) {
      const s = String(mediaType || "").trim().toLowerCase();
      return s === "tv" || s === "series" || s === "show" ? "tv" : "movie";
    }
    function safeSleep2(ms) {
      if (typeof setTimeout !== "function" || !(ms > 0))
        return Promise.resolve();
      return new Promise((resolve) => setTimeout(resolve, ms));
    }
    function allSettled(promises) {
      if (typeof Promise.allSettled === "function")
        return Promise.allSettled(promises);
      return Promise.all(
        promises.map(
          (p) => Promise.resolve(p).then(
            (value) => ({ status: "fulfilled", value }),
            (reason) => ({ status: "rejected", reason })
          )
        )
      );
    }
    function fetchWithTimeout2(url, init, ms, label, externalSignal) {
      if (typeof AbortController !== "function" || typeof setTimeout !== "function") {
        return withTimeout(fetch(url, init), ms, label);
      }
      if (externalSignal && externalSignal.aborted) {
        return Promise.reject(new Error((label || "Fetch") + " aborted"));
      }
      const controller = new AbortController();
      let onExternalAbort = null;
      if (externalSignal && typeof externalSignal.addEventListener === "function") {
        onExternalAbort = () => controller.abort();
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
      const cleanup = () => {
        if (externalSignal && onExternalAbort && typeof externalSignal.removeEventListener === "function") {
          externalSignal.removeEventListener("abort", onExternalAbort);
        }
      };
      const opts = Object.assign({}, init || {}, { signal: controller.signal });
      return withTimeout(fetch(url, opts), ms, label).then(
        (res) => {
          cleanup();
          return res;
        },
        (err) => {
          cleanup();
          controller.abort();
          throw err;
        }
      );
    }
    var TtlCache2 = class {
      constructor(limit, defaultTtlMs) {
        this.limit = limit;
        this.defaultTtlMs = defaultTtlMs;
        this.map = /* @__PURE__ */ new Map();
      }
      get(key) {
        const entry = this.map.get(key);
        if (!entry)
          return void 0;
        if (entry.expiresAt <= Date.now()) {
          this.map.delete(key);
          return void 0;
        }
        this.map.delete(key);
        this.map.set(key, entry);
        return entry.value;
      }
      has(key) {
        return this.get(key) !== void 0;
      }
      set(key, value, ttlMs) {
        if (this.map.has(key))
          this.map.delete(key);
        else if (this.map.size >= this.limit)
          this.map.delete(this.map.keys().next().value);
        this.map.set(key, { value, expiresAt: Date.now() + (ttlMs || this.defaultTtlMs) });
      }
      delete(key) {
        this.map.delete(key);
      }
      // Drops every entry whose value matches `pred`. O(n).
      deleteWhere(pred) {
        for (const [key, entry] of this.map)
          if (pred(entry.value))
            this.map.delete(key);
      }
      get size() {
        return this.map.size;
      }
    };
    module2.exports = {
      QUALITY_ORDER,
      qualityRank: qualityRank2,
      sortByQuality: sortByQuality2,
      withTimeout,
      fetchWithTimeout: fetchWithTimeout2,
      TtlCache: TtlCache2,
      normalizeMediaType: normalizeMediaType2,
      safeSleep: safeSleep2,
      allSettled
    };
  }
});

// src/shared/hls-master-playlist-parser.js
var require_hls_master_playlist_parser = __commonJS({
  "src/shared/hls-master-playlist-parser.js"(exports2, module2) {
    var STREAM_INF_RE = /#EXT-X-STREAM-INF:([^\r\n]*)\r?\n\s*([^\s#][^\r\n]*)/g;
    var RESOLUTION_RE = /(?:^|,)RESOLUTION=(\d+)x(\d+)/;
    var BANDWIDTH_RE = /(?:^|,)BANDWIDTH=(\d+)/;
    function resolveAgainst(url, base) {
      if (!url || url.startsWith("http"))
        return url;
      try {
        return new URL(url, base).toString();
      } catch (e) {
        return url;
      }
    }
    function parseMasterPlaylist2(text, playlistUrl) {
      const variants = [];
      STREAM_INF_RE.lastIndex = 0;
      let match;
      while ((match = STREAM_INF_RE.exec(text)) !== null) {
        const res = RESOLUTION_RE.exec(match[1]);
        const bw = BANDWIDTH_RE.exec(match[1]);
        variants.push({
          url: resolveAgainst(match[2].trim(), playlistUrl),
          width: res ? parseInt(res[1], 10) : null,
          height: res ? parseInt(res[2], 10) : null,
          bandwidth: bw ? parseInt(bw[1], 10) : null
        });
      }
      return variants;
    }
    module2.exports = { parseMasterPlaylist: parseMasterPlaylist2, resolveAgainst };
  }
});

// src/7movies/index.js
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var MEDIA_UA = "okhttp/4.12.0";
var {
  sortByQuality,
  fetchWithTimeout,
  TtlCache,
  normalizeMediaType,
  safeSleep,
  qualityRank
} = require_provider_utils();
var { parseMasterPlaylist } = require_hls_master_playlist_parser();
var VIDLINK_API = "https://vidlink.pro/api/b";
var ENC_API = "https://enc-dec.app/api/enc-vidlink";
var SEVENMOVIES_ORIGIN = "https://7movies.la";
var DOWNLOAD_FALLBACK_MAX = 3;
var DOWNLOAD_TIMEOUT_MS = 25e3; // downloads list/file resolves measured 10-20s from a slow seat
var MIN_STREAM_BYTES = 150 * 1024 * 1024;
var VIDLINK_HEADERS = {
  "User-Agent": UA,
  Referer: "https://vidlink.pro/",
  Origin: "https://vidlink.pro"
};
var LANG_CODES = {
  english: "en",
  spanish: "es",
  french: "fr",
  german: "de",
  italian: "it",
  portuguese: "pt",
  russian: "ru",
  japanese: "ja",
  korean: "ko",
  chinese: "zh",
  hindi: "hi",
  arabic: "ar",
  vietnamese: "vi",
  indonesian: "id",
  filipino: "tl",
  turkish: "tr",
  polish: "pl",
  dutch: "nl",
  swedish: "sv",
  thai: "th"
};
var MAX_CACHE_SIZE = 100;
var CACHE_TTL_MS = 10 * 60 * 1e3;
var EMPTY_TTL_MS = 2 * 60 * 1e3;
var UNCERTAIN_EMPTY_TTL_MS = 30 * 1e3;
var REQUEST_TIMEOUT_MS = 12e3;
var encCache = new TtlCache(MAX_CACHE_SIZE, 6 * 60 * 60 * 1e3);
var streamCache = new TtlCache(MAX_CACHE_SIZE, CACHE_TTL_MS);
function sleep(ms) {
  return safeSleep(ms);
}
var RETRYABLE_STATUS = { 429: true, 492: true, 503: true };
function fetchWithRetry(url, headers, retries = 2, baseDelay = 600) {
  return __async(this, null, function* () {
    for (let attempt = 0; attempt <= retries; attempt++) {
      let res;
      try {
        res = yield fetchWithTimeout(url, { headers: headers || {} }, REQUEST_TIMEOUT_MS, "7Movies fetch");
      } catch (err) {
        if (attempt >= retries)
          throw err;
        yield sleep(baseDelay * Math.pow(2, attempt) + Math.random() * 200);
        continue;
      }
      if (res.ok)
        return res;
      if (RETRYABLE_STATUS[res.status] && attempt < retries) {
        const retryAfter = res.headers && typeof res.headers.get === "function" ? res.headers.get("retry-after") : null;
        const delayMs = retryAfter ? Math.min(parseInt(retryAfter, 10) * 1e3 || baseDelay, 4e3) : baseDelay * Math.pow(2, attempt) + Math.random() * 200;
        yield sleep(delayMs);
        continue;
      }
      throw new Error("HTTP " + res.status + " for " + url);
    }
  });
}
function fetchJson(url, headers) {
  return __async(this, null, function* () {
    const res = yield fetchWithRetry(url, headers);
    return yield res.json();
  });
}
function fetchText(url, headers) {
  return __async(this, null, function* () {
    const res = yield fetchWithRetry(url, headers);
    return yield res.text();
  });
}
function qualityLabel(key) {
  const n = parseInt(key, 10);
  if (!isNaN(n)) {
    if (n >= 2160)
      return "4K";
    if (n >= 1440)
      return "1440p";
    if (n >= 1080)
      return "1080p";
    if (n >= 720)
      return "720p";
    if (n >= 480)
      return "480p";
    if (n >= 360)
      return "360p";
    return n + "p";
  }
  const s = String(key || "").toLowerCase();
  if (s.includes("2160") || s.includes("4k"))
    return "4K";
  if (s.includes("1080"))
    return "1080p";
  if (s.includes("720"))
    return "720p";
  if (s.includes("480"))
    return "480p";
  if (s.includes("360"))
    return "360p";
  return "Unknown";
}
function mapSubtitles(captions) {
  if (!Array.isArray(captions))
    return [];
  const out = [];
  const seenUrls = /* @__PURE__ */ new Set();
  for (const c of captions) {
    if (!c || !c.url || seenUrls.has(c.url))
      continue;
    seenUrls.add(c.url);
    const name = c.language || c.label || c.name || "Unknown";
    const code = LANG_CODES[String(name).trim().toLowerCase()] || (String(name).length === 2 ? String(name).toLowerCase() : "und");
    out.push({
      url: c.url,
      language: code,
      name: String(name),
      headers: { "User-Agent": MEDIA_UA }
    });
  }
  return out;
}
function playbackHeaders(qualityData, streamData) {
  const src = Object.assign(
    {},
    streamData && streamData.headers || {},
    qualityData && qualityData.headers || {}
  );
  const h = {
    "User-Agent": MEDIA_UA
  };
  for (const k of Object.keys(src)) {
    const val = src[k];
    if (val) {
      if (k.toLowerCase() === "referer")
        h["Referer"] = val;
      else if (k.toLowerCase() === "origin")
        h["Origin"] = val;
      else if (k.toLowerCase() === "user-agent") {
        h["User-Agent"] = val.includes("Mozilla") ? MEDIA_UA : val;
      } else
        h[k] = val;
    }
  }
  return h;
}
function expandPlaylist(playlistUrl, headers, subtitles, title) {
  return __async(this, null, function* () {
    try {
      const text = yield fetchText(playlistUrl, headers);
      const parsed = parseMasterPlaylist(text, playlistUrl);
      const variants = [];
      for (let i = 0; i < parsed.length; i++) {
        const resolvedUrl = parsed[i].url;
        const q = parsed[i].height ? qualityLabel(String(parsed[i].height)) : "Auto";
        variants.push({
          name: "7Movies - " + q + (title ? " | " + title : "") + " | M3U8",
          title,
          url: resolvedUrl,
          quality: q,
          headers,
          behaviorHints: {
            notWebReady: true,
            proxyHeaders: {
              request: headers
            }
          },
          subtitles
        });
      }
      if (!variants.length)
        throw new Error("no variants");
      return variants;
    } catch (e) {
      return [
        {
          name: "7Movies - Auto" + (title ? " | " + title : "") + " | M3U8",
          title,
          url: playlistUrl,
          quality: "Auto",
          headers,
          behaviorHints: {
            notWebReady: true,
            proxyHeaders: {
              request: headers
            }
          },
          subtitles
        }
      ];
    }
  });
}
function selectDownloadRows(rows, maxCount) {
  const limit = maxCount || DOWNLOAD_FALLBACK_MAX;
  if (!Array.isArray(rows) || !rows.length)
    return [];
  const valid = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r || typeof r !== "object")
      continue;
    if (typeof r.token !== "string" || !r.token.trim() || !r.quality)
      continue;
    valid.push(r);
  }
  if (!valid.length)
    return [];
  const isEnglishFriendly = (r) => {
    if (!Array.isArray(r.languages) || !r.languages.length)
      return true;
    for (let i = 0; i < r.languages.length; i++) {
      const l = String(r.languages[i] || "").trim().toLowerCase();
      if (l === "en" || l.includes("english"))
        return true;
    }
    return false;
  };
  const enRows = valid.filter(isEnglishFriendly);
  const pool = enRows.length ? enRows : valid;
  const byQuality = /* @__PURE__ */ new Map();
  const betterForStream = (candidate, current) => {
    const cb = Number(candidate.bytes) || 0;
    const kb = Number(current.bytes) || 0;
    const cOk = cb >= MIN_STREAM_BYTES;
    const kOk = kb >= MIN_STREAM_BYTES;
    if (cOk !== kOk)
      return cOk;
    if (cb > 0 && kb > 0)
      return cb < kb;
    return cb > 0 && kb <= 0;
  };
  for (let i = 0; i < pool.length; i++) {
    const r = pool[i];
    const q = qualityLabel(r.quality);
    const prev = byQuality.get(q);
    if (!prev || betterForStream(r, prev))
      byQuality.set(q, r);
  }
  return Array.from(byQuality.entries()).sort((a, b) => qualityRank(b[0]) - qualityRank(a[0])).slice(0, limit).map((entry) => ({ quality: entry[0], row: entry[1] }));
}
function formatSizeText(size) {
  if (typeof size === "number" && size > 0) {
    if (size >= 1024 * 1024 * 1024) return (size / (1024 * 1024 * 1024)).toFixed(1) + " GB";
    if (size >= 1024 * 1024) return (size / (1024 * 1024)).toFixed(0) + " MB";
    return size + " B";
  }
  if (typeof size === "string" && size.trim()) return size.trim();
  return "";
}
function fileContainerLabel(filename) {
  const s = String(filename || "").toLowerCase();
  if (/\.mp4(\?|$)/.test(s))
    return "MP4";
  if (/\.mkv(\?|$)/.test(s))
    return "MKV";
  return "Direct";
}
function fetch7MoviesDownloadsFallback(cleanId, normType, season, episode) {
  return __async(this, null, function* () {
    const referer = SEVENMOVIES_ORIGIN + "/" + normType + "/" + cleanId + "/watch";
    const headers = {
      "User-Agent": UA,
      Referer: referer,
      Accept: "application/json"
    };
    let qs = "type=" + normType + "&id=" + encodeURIComponent(cleanId);
    if (normType === "tv") {
      qs += "&season=" + (season || 1) + "&episode=" + (episode || 1);
    }
    let listRes;
    try {
      listRes = yield fetchWithTimeout(
        SEVENMOVIES_ORIGIN + "/api/downloads?" + qs,
        { headers },
        DOWNLOAD_TIMEOUT_MS,
        "7Movies downloads"
      );
    } catch (_) {
      return { streams: [], uncertain: true };
    }
    if (listRes.status === 429 || listRes.status >= 500) {
      return { streams: [], uncertain: true };
    }
    if (!listRes.ok) {
      return { streams: [], uncertain: false };
    }
    let listJson;
    try {
      listJson = yield listRes.json();
    } catch (_) {
      return { streams: [], uncertain: true };
    }
    const picks = selectDownloadRows(listJson && listJson.rows, DOWNLOAD_FALLBACK_MAX);
    if (!picks.length)
      return { streams: [], uncertain: false };
    const titlePrefix = normType === "tv" ? "S" + String(season || 1).padStart(2, "0") + "E" + String(episode || 1).padStart(2, "0") : "Movie";
    const streams = [];
    let uncertain = false;
    for (let i = 0; i < picks.length; i++) {
      const q = picks[i].quality;
      const row = picks[i].row;
      let fileRes;
      try {
        fileRes = yield fetchWithTimeout(
          SEVENMOVIES_ORIGIN + "/api/downloads/file?t=" + encodeURIComponent(row.token),
          { headers },
          DOWNLOAD_TIMEOUT_MS,
          "7Movies download file"
        );
      } catch (_) {
        uncertain = true;
        continue;
      }
      if (fileRes.status === 429) {
        uncertain = true;
        break;
      }
      if (!fileRes.ok)
        continue;
      let fileJson;
      try {
        fileJson = yield fileRes.json();
      } catch (_) {
        continue;
      }
      const resolvedUrl = fileJson && typeof fileJson.url === "string" ? fileJson.url.trim() : "";
      if (!/^https?:\/\//i.test(resolvedUrl))
        continue;
      const ext = fileContainerLabel(row.file);
      const sizeText = formatSizeText(row.size != null && row.size !== "" ? row.size : row.bytes);
      const langText = Array.isArray(row.languages) && row.languages.length ? row.languages.join("/") : "";
      const fileText = typeof row.file === "string" ? row.file : "";
      const nameDetails = [titlePrefix, langText, sizeText, ext, fileText].filter(Boolean);
      const streamObj = {
        name: "7Movies Direct - " + q + (nameDetails.length ? " | " + nameDetails.join(" | ") : ""),
        title: titlePrefix + " - " + q + " " + ext + (row.size ? " (" + row.size + ")" : ""),
        url: resolvedUrl,
        quality: q,
        headers: { "User-Agent": MEDIA_UA },
        behaviorHints: {
          notWebReady: true,
          proxyHeaders: {
            request: { "User-Agent": MEDIA_UA }
          }
        },
        subtitles: []
      };
      if (sizeText)
        streamObj.size = sizeText;
      streams.push(streamObj);
    }
    return { streams, uncertain };
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      if (!tmdbId)
        return [];
      const cleanId = String(tmdbId).trim();
      if (!cleanId)
        return [];
      const normType = normalizeMediaType(mediaType);
      const s = normType === "tv" ? Math.max(1, parseInt(season, 10) || 1) : null;
      const ep = normType === "tv" ? Math.max(1, parseInt(episode, 10) || 1) : null;
      const cacheKey = normType === "tv" ? `${cleanId}:${s}:${ep}` : cleanId;
      const cached = streamCache.get(cacheKey);
      if (cached)
        return cached;
      let encHash = encCache.get(cleanId);
      if (!encHash) {
        const enc = yield fetchJson(ENC_API + "?text=" + encodeURIComponent(cleanId), {
          "User-Agent": UA
        });
        if (!enc || !enc.result)
          return [];
        encHash = enc.result;
        encCache.set(cleanId, encHash);
      }
      const apiUrl = normType === "tv" ? `${VIDLINK_API}/tv/${encHash}/${s}/${ep}` : `${VIDLINK_API}/movie/${encHash}`;
      let data = null;
      let vidlinkMissing = false;
      try {
        data = yield fetchJson(apiUrl, VIDLINK_HEADERS);
      } catch (e) {
        if (/^HTTP 404\b/.test(e.message || "")) {
          vidlinkMissing = true;
        } else {
          if (/^HTTP \d+/.test(e.message || ""))
            streamCache.set(cacheKey, [], EMPTY_TTL_MS);
          throw e;
        }
      }
      if (vidlinkMissing || !data || !data.stream) {
        const fb = yield fetch7MoviesDownloadsFallback(cleanId, normType, s, ep);
        if (fb.streams.length) {
          sortByQuality(fb.streams);
          streamCache.set(cacheKey, fb.streams, CACHE_TTL_MS);
          return fb.streams;
        }
        streamCache.set(cacheKey, [], fb.uncertain ? UNCERTAIN_EMPTY_TTL_MS : EMPTY_TTL_MS);
        return [];
      }
      const stream = data.stream;
      const subtitles = mapSubtitles(stream.captions || data.captions);
      const title = normType === "tv" ? "S" + String(s).padStart(2, "0") + "E" + String(ep).padStart(2, "0") : "Movie";
      const streams = [];
      if (stream.qualities) {
        const keys = Object.keys(stream.qualities);
        for (let i = 0; i < keys.length; i++) {
          const key = keys[i];
          const qd = stream.qualities[key];
          if (!qd || !qd.url)
            continue;
          const q = qualityLabel(key);
          const headers = playbackHeaders(qd, stream);
          streams.push({
            name: "7Movies - " + q + " | " + title + (qd.type ? " | " + String(qd.type).toUpperCase() : ""),
            title: title + " - " + q + (qd.type ? " " + String(qd.type).toUpperCase() : ""),
            url: qd.url,
            quality: q,
            headers,
            behaviorHints: {
              notWebReady: true,
              proxyHeaders: {
                request: headers
              }
            },
            subtitles
          });
        }
      }
      if (stream.playlist) {
        const plHeaders = playbackHeaders(null, stream);
        const expanded = yield expandPlaylist(
          stream.playlist,
          plHeaders || VIDLINK_HEADERS,
          subtitles,
          title
        );
        for (let i = 0; i < expanded.length; i++) {
          streams.push(expanded[i]);
        }
      }
      // VidLink sometimes answers with a stream whose quality URLs are
      // not direct media (e.g. an .htm download page for every quality).
      // Those rows are unplayable and the house filter drops them, so
      // treat "no direct-media rows" like a missing VidLink stream and
      // run the 7Movies downloads fallback instead of returning [].
      const directStreams = streams.filter(function (r) {
        return r && typeof r.url === "string" && /\.(mp4|m3u8|mkv)(\?|$)/i.test(r.url);
      });
      if (!directStreams.length) {
        const fb2 = yield fetch7MoviesDownloadsFallback(cleanId, normType, s, ep);
        if (fb2.streams.length) {
          sortByQuality(fb2.streams);
          streamCache.set(cacheKey, fb2.streams, CACHE_TTL_MS);
          return fb2.streams;
        }
        streamCache.set(cacheKey, [], fb2.uncertain ? UNCERTAIN_EMPTY_TTL_MS : EMPTY_TTL_MS);
        return [];
      }
      sortByQuality(directStreams);
      streamCache.set(cacheKey, directStreams, CACHE_TTL_MS);
      return directStreams;
    } catch (e) {
      console.error("[7Movies] " + (e && e.message ? e.message : e));
      return [];
    }
  });
}
// ---- PlugX adaptation (Kotlinsyd): house row format, direct links only, guarded exports ----
var __origGetStreams = getStreams;
function __houseQuality(q){ q=String(q||""); if(/4k|2160/i.test(q))return "2160p"; var m=q.match(/(1080|720|480|360)p/i); return m?m[1]+"p":q; }
async function getStreamsHouse(tmdbId, mediaType, season, episode){
  var rows = await __origGetStreams(tmdbId, mediaType, season, episode);
  if(!Array.isArray(rows)) return [];
  // Direct-media rows only — but downloads-fallback rows resolve to
  // extension-less googleusercontent URLs, so keep those by name.
  rows = rows.filter(function(r){ return r && typeof r.url==="string" && (/\.(mp4|m3u8|mkv)(\?|$)/i.test(r.url) || /^7Movies Direct/.test(String(r.name||""))); });
  var title="", year="";
  try{
    var ep = (mediaType==="tv"||mediaType==="series") ? "tv" : "movie";
    var res = await fetch("https://db.wecollege.net/3/"+ep+"/"+tmdbId, {headers:{"User-Agent":"Mozilla/5.0"}});
    if(res.ok){ var d=await res.json(); title=d.title||d.name||""; year=String(d.release_date||d.first_air_date||"").split("-")[0]; }
  }catch(_){}
  var se = (mediaType==="tv"||mediaType==="series") && season ? " S"+String(season).padStart(2,"0")+"E"+String(episode||1).padStart(2,"0") : "";
  return rows.map(function(r){
    var q=__houseQuality(r.quality);
    var server=(String(r.name||"").match(/^(?:Movy|7Movies)\s+([A-Za-z]+)\s*-/)||[])[1]||"";
    var out=Object.assign({},r);
    out.name=[title||"7Movies",year,"7Movies",q].filter(Boolean).join(" ")+se;
    out.title=[q, /\.m3u8/i.test(r.url)?"HLS":"MP4", server].filter(Boolean).join(" \u2022 ");
    out.description=out.title;
    out.quality=q||r.quality;
    return out;
  });
}
if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams: getStreamsHouse }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreamsHouse; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// 7Movies replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "7Movies";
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
