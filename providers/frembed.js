// Frembed (French VF/VOSTFR/VO) PlugX plug. API chain adapted from yorik100's
// CloudStream Frembed provider (/api/films + /api/series by TMDB id,
// /api/stream redirect to host). Only Uqload rows are returned: that host's
// packed player page is unpacked here; other hosts (Voe/Dood/Netu) are gated.
// PlugX adaptation: Kotlinsyd. Original author credit: yorik100.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://frembed.cv";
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

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  const endpoint = isTv ? "tv" : "movie";
  const isImdb = typeof id === "string" && id.startsWith("tt");
  for (const key of TMDB_API_KEYS) {
    try {
      let tmdbId = null;
      if (!isImdb && /^\d+$/.test(String(id))) tmdbId = String(id);
      else if (isImdb) {
        const fr = await fetch("https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id",
          { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(5000) });
        if (!fr.ok) continue;
        const fd = await fr.json();
        const arr = isTv ? fd.tv_results : fd.movie_results;
        if (!arr || !arr.length) return null;
        tmdbId = String(arr[0].id);
      } else return null;
      const titles = [];
      let year = "";
      const langResults = await Promise.all(["fr-FR", "en-US"].map(async function (lang) {
        try {
          const r = await fetch("https://api.tmdb.org/3/" + endpoint + "/" + tmdbId + "?api_key=" + key + "&language=" + lang,
            { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(6000) });
          return r.ok ? await r.json() : null;
        } catch (_) { return null; }
      }));
      for (const d of langResults) {
        if (!d) continue;
        const t = d.title || d.name || "";
        const o = d.original_title || d.original_name || "";
        if (t && titles.indexOf(t) < 0) titles.push(t);
        if (o && titles.indexOf(o) < 0) titles.push(o);
        if (!year) year = String(d.release_date || d.first_air_date || "").split("-")[0];
      }
      if (titles.length) return { tmdbId: tmdbId, title: titles[titles.length - 1], titles: titles, year: year };
      // TMDB unreachable: Frembed is keyed by TMDB id and returns its own
      // title/year, so a numeric id is still safe to proceed with.
      return { tmdbId: tmdbId, title: "", titles: [], year: "" };
    } catch (_) {}
  }
  return null;
}

// Dean Edwards p,a,c,k,e,d unpacker (Uqload player page).
function unpackPacked(html) {
  const m = String(html || "").match(/eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('((?:[^'\\]|\\.)*)',(\d+),(\d+),'((?:[^'\\]|\\.)*)'\.split\('\|'\)/);
  if (!m) return null;
  let p = m[1].replace(/\\'/g, "'").replace(/\\\\/g, "\\");
  const a = parseInt(m[2], 10);
  let c = parseInt(m[3], 10);
  const k = m[4].split("|");
  function e(x) {
    return (x < a ? "" : e(parseInt(x / a, 10))) +
      ((x = x % a) > 35 ? String.fromCharCode(x + 29) : x.toString(36));
  }
  while (c--) {
    if (k[c]) p = p.replace(new RegExp("\\b" + e(c) + "\\b", "g"), k[c]);
  }
  return p;
}

async function measureQuality(url, referer) {
  try {
    const r = await fetch(url, {
      headers: { "User-Agent": UA, "Referer": referer },
      signal: __timeoutSignal(6000)
    });
    if (!r.ok) return "";
    const txt = await r.text();
    let bestH = 0;
    const re = /RESOLUTION=(\d+)x(\d+)/g;
    let m;
    while ((m = re.exec(txt)) !== null) {
      const h = parseInt(m[2], 10);
      if (h > bestH) bestH = h;
    }
    if (bestH >= 2000) return "2160p";
    if (bestH >= 1000) return "1080p";
    if (bestH >= 700) return "720p";
    if (bestH >= 460) return "480p";
    if (bestH > 0) return bestH + "p";
  } catch (_) {}
  return "";
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const sNum = parseInt(season, 10) || 1;
    const epNum = parseInt(episode, 10) || 1;
    const meta = /^\d+$/.test(String(tmdbId))
      ? { tmdbId: String(tmdbId), title: "", titles: [], year: "" }
      : await resolveTmdb(tmdbId, isTv ? "tv" : "movie");
    if (!meta || !meta.tmdbId) return [];

    const apiUrl = isTv
      ? BASE_URL + "/api/series?id=" + meta.tmdbId + "&sa=" + sNum + "&epi=" + epNum + "&idType=tmdb"
      : BASE_URL + "/api/films?id=" + meta.tmdbId + "&idType=tmdb";
    const pageUrl = isTv
      ? BASE_URL + "/series?id=" + meta.tmdbId + "&sa=" + sNum + "&epi=" + epNum
      : BASE_URL + "/films?id=" + meta.tmdbId;
    const res = await fetch(apiUrl, {
      headers: { "User-Agent": UA, "Referer": pageUrl, "Accept": "application/json" },
      signal: __timeoutSignal(20000)
    });
    if (!res.ok) return [];
    const data = await res.json();
    if (!data || String(data.tmdb || "") !== String(meta.tmdbId)) return [];
    if (isTv && (parseInt(data.sa, 10) !== sNum || parseInt(data.epi, 10) !== epNum)) return [];
    // Title guard when both sides known (API title is FR or original).
    if (meta.titles.length && data.title) {
      const sim = Math.max.apply(null, meta.titles.map(function (t) { return similarity(t, data.title); }));
      const simFr = data.title_fr
        ? Math.max.apply(null, meta.titles.map(function (t) { return similarity(t, data.title_fr); })) : 0;
      if (Math.max(sim, simFr) < 0.5) return [];
    }

    // Collect server links with language labels.
    const servers = [];
    const seenPath = {};
    function addServer(path, lang) {
      if (!path || typeof path !== "string") return;
      const url = path.startsWith("http") ? path : BASE_URL + path;
      if (seenPath[url]) return;
      seenPath[url] = true;
      servers.push({ url: url, lang: lang || "VF" });
    }
    if (Array.isArray(data.links)) {
      data.links.forEach(function (l) {
        if (l && l.host && String(l.host.slug || "").toLowerCase() === "uqload") {
          addServer(l.url, String(l.lang || "vf").toUpperCase());
        }
      });
    }
    if (!servers.length) {
      // No labelled Uqload link: probe legacy slots (Uqload is usually
      // link7 for movies, link4 for series; final-host check filters rest).
      ["link7", "link4", "link1", "link2", "link3"].forEach(function (k) {
        addServer(data[k], "VF");
      });
      ["link7vostfr", "link4vostfr", "link7vo", "link4vo"].forEach(function (k) {
        addServer(data[k], k.indexOf("vostfr") >= 0 ? "VOSTFR" : "VO");
      });
    }

    const rows = [];
    const seenEmbed = {};
    await Promise.all(servers.slice(0, 12).map(async function (srv) {
      try {
        const r = await fetch(srv.url, {
          headers: { "User-Agent": UA, "Referer": pageUrl },
          signal: __timeoutSignal(20000)
        });
        const finalUrl = r.url || "";
        if (!/uqload/i.test(finalUrl)) return; // only proven host
        if (seenEmbed[finalUrl]) return;
        seenEmbed[finalUrl] = true;
        if (!r.ok) return;
        const html = await r.text();
        const unpacked = unpackPacked(html) || html;
        const mm = unpacked.match(/https?:\/\/[^\s"'<>]+\.m3u8[^\s"'<>]*/);
        if (!mm) return;
        const streamUrl = mm[0].replace(/\\\//g, "/");
        const origin = finalUrl.split("/").slice(0, 3).join("/");
        const quality = await measureQuality(streamUrl, origin + "/");
        const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
        const headers = { "User-Agent": UA, "Referer": origin + "/" };
        rows.push({
          name: [meta.title || data.title || "Stream", meta.year || data.year || "", "Frembed", quality].filter(Boolean).join(" ") + seStr + " | " + ["HLS", srv.lang, "Uqload"].filter(Boolean).join(" | "),
          description: [quality, "HLS", srv.lang, "Uqload"].filter(Boolean).join(" \u2022 "),
          title: [quality, "HLS", srv.lang, "Uqload"].filter(Boolean).join(" \u2022 "),
          url: streamUrl,
          quality: quality || "HLS",
          type: "m3u8",
          headers: headers,
          behaviorHints: { proxyHeaders: { request: headers } },
          provider: "frembed"
        });
      } catch (_) {}
    }));
    // VF first, then VOSTFR, then VO; dedupe identical stream URLs.
    const rank = { VF: 0, VOSTFR: 1, VO: 2 };
    const seenUrl = {};
    return rows
      .filter(function (r) { if (seenUrl[r.url]) return false; seenUrl[r.url] = true; return true; })
      .sort(function (a, b) {
        const la = (a.title.match(/VF|VOSTFR|VO/) || ["VF"])[0];
        const lb = (b.title.match(/VF|VOSTFR|VO/) || ["VF"])[0];
        return (rank[la] || 0) - (rank[lb] || 0);
      });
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
