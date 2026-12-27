// TopFilmes (PT-BR) PlugX plug. Chain adapted from saimuelbr's CloudStream
// TopFilmes provider (site search -> player page -> direct MP4 source).
// PlugX adaptation: Kotlinsyd. Original author credit: saimuelbr.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://www.topfilmes.biz";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";

function norm(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ").trim();
}
function similarity(a, b) {
  const A = new Set(norm(a).split(" ").filter(Boolean));
  const B = new Set(norm(b).split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let hit = 0;
  A.forEach(function (w) { if (B.has(w)) hit++; });
  return hit / Math.max(A.size, B.size);
}
function decodeEntities(s) {
  return String(s || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  if (isTv) return null; // TopFilmes catalogue is movies only
  const isImdb = typeof id === "string" && id.startsWith("tt");
  for (const key of TMDB_API_KEYS) {
    try {
      let tmdbId = null, title = "", year = "";
      if (!isImdb && /^\d+$/.test(String(id))) {
        tmdbId = String(id);
      } else if (isImdb) {
        const fr = await fetch("https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id",
          { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(5000) });
        if (!fr.ok) continue;
        const fd = await fr.json();
        const arr = fd && fd.movie_results;
        if (!arr || !arr.length) return null;
        tmdbId = String(arr[0].id);
      } else return null;
      const titles = [];
      const langResults = await Promise.all(["pt-BR", "en-US"].map(async function (lang) {
        try {
          const r = await fetch("https://api.tmdb.org/3/movie/" + tmdbId + "?api_key=" + key + "&language=" + lang,
            { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(20000) });
          return r.ok ? await r.json() : null;
        } catch (_) { return null; }
      }));
      for (const d of langResults) {
        if (!d) continue;
        if (d.title && titles.indexOf(d.title) < 0) titles.push(d.title);
        if (d.original_title && titles.indexOf(d.original_title) < 0) titles.push(d.original_title);
        if (!year && d.release_date) year = String(d.release_date).split("-")[0];
        if (!title) title = d.title || "";
      }
      if (titles.length) return { tmdbId: tmdbId, title: titles[titles.length - 1], titles: titles, year: year };
    } catch (_) {}
  }
  return null;
}

async function fetchText(url, referer, ms) {
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Referer": referer || BASE_URL + "/", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.5" },
    signal: __timeoutSignal(ms || 20000)
  });
  if (!r.ok) return null;
  return await r.text();
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const meta = await resolveTmdb(tmdbId, mediaType || "movie");
    if (!meta) return [];

    // Search by PT-BR title first, then the other known titles.
    let slug = null;
    for (const q of meta.titles) {
      const html = await fetchText(BASE_URL + "/busca?q=" + encodeURIComponent(q), BASE_URL + "/");
      if (!html) continue;
      const cardRe = /<div class="filme">\s*<a href="(\/assistir\/[^"]+)"[^>]*>[\s\S]*?<div class="title">([^<]+)<\/div>\s*<div class="year">(\d{4})<\/div>/g;
      let m;
      while ((m = cardRe.exec(html)) !== null) {
        const cardTitle = decodeEntities(m[2]).trim();
        const cardYear = m[3];
        const sim = Math.max.apply(null, meta.titles.map(function (t) { return similarity(t, cardTitle); }));
        if (sim < 0.7) continue;
        if (meta.year && cardYear && Math.abs(parseInt(cardYear, 10) - parseInt(meta.year, 10)) > 1) continue;
        slug = m[1].replace("/assistir/", "");
        break;
      }
      if (slug) break;
    }
    if (!slug) return [];

    // Title page lists player numbers; each player page carries a direct MP4.
    const titleHtml = await fetchText(BASE_URL + "/assistir/" + slug, BASE_URL + "/");
    let players = [1];
    if (titleHtml) {
      const found = [];
      const pRe = /\/player\/[^"']+\?player=(\d+)/g;
      let pm;
      while ((pm = pRe.exec(titleHtml)) !== null) {
        const n = parseInt(pm[1], 10);
        if (found.indexOf(n) < 0) found.push(n);
      }
      if (found.length) players = found.slice(0, 4);
    }

    const rows = [];
    const seen = {};
    await Promise.all(players.map(async function (n) {
      try {
        const html = await fetchText(BASE_URL + "/player/" + slug + "?player=" + n,
          BASE_URL + "/assistir/" + slug);
        if (!html) return;
        const sRe = /<source\s+[^>]*src="([^"]+)"[^>]*>/g;
        let sm;
        while ((sm = sRe.exec(html)) !== null) {
          const sizeM = sm[0].match(/size="(\d+)"/);
          sm[2] = sizeM ? sizeM[1] : null;
          let src = decodeEntities(sm[1]);
          if (src.startsWith("//")) src = "https:" + src;
          if (!/^https?:\/\//.test(src) || seen[src]) continue;
          seen[src] = true;
          const size = sm[2] ? parseInt(sm[2], 10) : 0;
          const quality = size >= 2000 ? "2160p" : size >= 1000 ? "1080p" :
            size >= 700 ? "720p" : size >= 460 ? "480p" : size > 0 ? size + "p" : "";
          const headers = { "User-Agent": UA, "Referer": BASE_URL + "/" };
          rows.push({
            name: [meta.title, meta.year, "TopFilmes", quality].filter(Boolean).join(" ") + " | MP4 | PT-BR Dublado",
            description: [quality, "MP4", "PT-BR Dublado"].filter(Boolean).join(" \u2022 "),
            title: [quality, "MP4", "PT-BR Dublado"].filter(Boolean).join(" \u2022 "),
            url: src,
            quality: quality || "MP4",
            type: "mp4",
            headers: headers,
            behaviorHints: { proxyHeaders: { request: headers } },
            provider: "topfilmes"
          });
        }
      } catch (_) {}
    }));
    rows.sort(function (a, b) {
      return (parseInt(b.quality, 10) || 0) - (parseInt(a.quality, 10) || 0);
    });
    return rows;
  } catch (e) {
    return [];
  }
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
