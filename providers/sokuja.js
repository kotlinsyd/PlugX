// Sokuja (x6.sokuja.uk) — Indonesian-subtitled anime. PlugX plug by Kotlinsyd;
// site API chain noted from ExtremeBoyGG/nonton-indo (CloudStream) Sokuja provider.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://x6.sokuja.uk";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Referer": BASE_URL + "/" };

const __pageCache = {};
async function fetchText(url, ms) {
  if (__pageCache[url]) return __pageCache[url];
  const r = await fetch(url, { headers: HEADERS, signal: __timeoutSignal(ms || 12000) });
  if (!r.ok) return "";
  const t = await r.text();
  __pageCache[url] = t;
  return t;
}
async function fetchJson(url, ms) {
  const t = await fetchText(url, ms);
  try { return JSON.parse(t); } catch (_) { return null; }
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  const endpoint = isTv ? "tv" : "movie";
  let tmdbId = /^\d+$/.test(String(id)) ? String(id) : null;
  if (!tmdbId && typeof id === "string" && id.startsWith("tt")) {
    for (const key of TMDB_API_KEYS) {
      const d = await fetchJson(`https://api.tmdb.org/3/find/${id}?api_key=${key}&external_source=imdb_id`, 15000);
      const arr = d && (isTv ? d.tv_results : d.movie_results);
      if (arr && arr.length) { tmdbId = String(arr[0].id); break; }
    }
  }
  if (!tmdbId) return null;
  const detail = await new Promise(resolve => {
      let left = TMDB_API_KEYS.length, done = false;
      for (const key of TMDB_API_KEYS) {
        fetchJson(`https://api.tmdb.org/3/${endpoint}/${tmdbId}?api_key=${key}`, 15000).then(d => {
          if (!done && d && (d.title || d.name)) { done = true; resolve(d); }
          else if (--left === 0 && !done) resolve(null);
        });
      }
    });
    { const d = detail;
    if (d && (d.title || d.name)) {
      return {
        title: d.title || d.name || "",
        original: d.original_title || d.original_name || "",
        year: (d.release_date || d.first_air_date || "").split("-")[0]
      };
    }
  }
  return null;
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
// Season number declared by a Sokuja result title/slug, or null when unmarked.
function declaredSeason(r) {
  const t = " " + norm(r.title) + " " + norm(r.slug) + " ";
  let m = t.match(/\bseason (\d+)\b/) || t.match(/\bs(\d+)\b/) || t.match(/\b(\d+)(?:st|nd|rd|th) season\b/);
  if (m) return parseInt(m[1], 10);
  m = t.match(/\bpart (\d+)\b/);
  return null;
}
function isPartEntry(r) { return /\bpart \d+\b/.test(norm(r.title) + " " + norm(r.slug)); }

async function searchSite(query) {
  const d = await fetchJson(`${BASE_URL}/api/search/?q=${encodeURIComponent(query)}`, 20000);
  return (d && Array.isArray(d.results)) ? d.results : [];
}

function pickResult(results, meta, isTv, season) {
  const wantTitle = norm(meta.title);
  const cands = results.filter(r => r && r.slug);
  if (!isTv) {
    // Movie: exact type + year guard so a different film of the same series is never returned.
    const movies = cands.filter(r => String(r.type || "").toLowerCase() === "movie");
    const byYear = movies.filter(r => meta.year && String(r.year || "") === meta.year);
    return byYear[0] || null;
  }
  const tv = cands.filter(r => String(r.type || "").toLowerCase() !== "movie");
  // Exact season match first; unmarked entries only count as season 1.
  let pool = tv.filter(r => declaredSeason(r) === season && !isPartEntry(r));
  if (!pool.length && season === 1) pool = tv.filter(r => declaredSeason(r) === null && !isPartEntry(r));
  if (!pool.length) return null;
  // Prefer a title that shares the most words with the TMDB title.
  const wantWords = new Set(wantTitle.split(" ").filter(w => w.length > 2));
  pool.sort((a, b) => {
    const score = r => norm(r.title).split(" ").filter(w => wantWords.has(w)).length;
    return score(b) - score(a);
  });
  return pool[0];
}

async function episodePageUrl(result, isTv, season, episode) {
  // Fast path: episode slug = series slug with -episode-{n} before the subtitle suffix.
  const guessSlug = result.slug.replace(/-(subtitle|bahasa)-indonesia$/, `-episode-${episode}-$1-indonesia`);
  if (guessSlug !== result.slug) {
    const guessUrl = `${BASE_URL}/${guessSlug}/`;
    const guessHtml = await fetchText(guessUrl, 20000);
    if (guessHtml && /episodeId/.test(guessHtml)) return guessUrl;
  }
  // Series page lists episode links; match the exact episode number in the slug.
  const html = await fetchText(`${BASE_URL}/anime/${result.slug}/`, 20000);
  if (!html) return null;
  const hrefs = [...html.matchAll(/href="(\/[^"]*episode[^"]*)"/gi)].map(m => m[1]);
  const exact = hrefs.filter(h => {
    const m = h.match(/episode-(\d+)(?:[-/]|$)/i);
    return m && parseInt(m[1], 10) === episode;
  });
  if (!exact.length) return null;
  // If several (e.g. other seasons listed), prefer one naming the requested season.
  const seasonNamed = exact.filter(h => new RegExp("season-" + season + "[-/]", "i").test(h));
  const chosen = (seasonNamed[0] || exact[0]).replace(/&amp;/g, "&");
  return BASE_URL + chosen;
}

async function mirrorsFor(pageUrl) {
  const html = await fetchText(pageUrl, 20000);
  if (!html) return [];
  const m = html.match(/\\?"episodeId\\?":\s*(\d+)/);
  if (!m) return [];
  const d = await fetchJson(`${BASE_URL}/api/video-mirrors/?e=${m[1]}`, 20000);
  return (d && Array.isArray(d.mirrors)) ? d.mirrors : [];
}

async function getStreams(tmdbId, mediaType = "movie", season = 1, episode = 1) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const sNum = parseInt(season, 10) || 1;
    const epNum = parseInt(episode, 10) || 1;
    const meta = await resolveTmdb(tmdbId, mediaType);
    if (!meta || !meta.title) return [];

    let results = await searchSite(meta.title);
    let picked = pickResult(results, meta, isTv, sNum);
    if (!picked && meta.original && norm(meta.original) !== norm(meta.title)) {
      results = await searchSite(meta.original);
      picked = pickResult(results, meta, isTv, sNum);
    }
    if (!picked) return [];

    let pageUrl;
    if (isTv) {
      pageUrl = await episodePageUrl(picked, isTv, sNum, epNum);
      if (!pageUrl) return [];
    } else {
      pageUrl = `${BASE_URL}/anime/${picked.slug}/`;
    }
    let mirrors = await mirrorsFor(pageUrl);
    if (!mirrors.length && !isTv) {
      // Some movie entries keep the player on an episode-style page linked from the series page.
      const html = await fetchText(pageUrl, 20000);
      const hrefs = [...html.matchAll(/href="(\/[^"]*episode[^"]*)"/gi)].map(m => m[1]);
      if (hrefs.length) mirrors = await mirrorsFor(BASE_URL + hrefs[0]);
    }
    if (!mirrors.length) return [];

    const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    const rows = [];
    for (const mir of mirrors) {
      const url = mir.embedUrl || "";
      if (!/^https?:\/\//.test(url)) continue;
      const quality = mir.quality || "";
      const isMp4 = /\.mp4(\?|$)/i.test(url) || String(mir.embedType || "").toLowerCase() === "mp4";
      const isHls = /\.m3u8(\?|$)/i.test(url);
      if (!isMp4 && !isHls) continue; // direct files only, no embed pages
      const name = [meta.title, meta.year || "", "Sokuja", quality].filter(Boolean).join(" ") + seStr + " | " + [isHls ? "HLS" : "MP4", "Sub Indo", mir.serverName || ""].filter(Boolean).join(" | ");
      const title = [quality, isHls ? "HLS" : "MP4", "Sub Indo", mir.serverName || ""].filter(Boolean).join(" • ");
      const headers = { "User-Agent": UA, "Referer": BASE_URL + "/" };
      rows.push({
        name, description: title, title, url,
        quality: quality || (isHls ? "HLS" : "MP4"),
        type: isHls ? "m3u8" : "mp4",
        headers,
        behaviorHints: { proxyHeaders: { request: headers } },
        provider: "sokuja"
      });
    }
    return rows;
  } catch (_) {
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams };
}
if (typeof globalThis !== "undefined") globalThis.getStreams = getStreams;
if (typeof global !== "undefined") global.getStreams = getStreams;
