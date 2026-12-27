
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
