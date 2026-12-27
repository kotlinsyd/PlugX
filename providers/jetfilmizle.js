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
// JetFilmizle (jetfilmizle.eu) — Turkish catalogue, Turkish dub/sub HLS.
// Chain re-mapped 2026-12-16 (site moved .net -> .eu, player changed):
// TMDB title (EN+TR) -> direct /film/<slug> page (IMDb id on the page must
// match TMDB's, wrong-title guard) -> session cookie from the page ->
// POST /jetplayer (film_id, source_index, player_type) -> PlayerX embed ->
// jwplayer sources file (relative watch/<id>/<token> HLS master).
// Movie only. Original community plug: port @keyiflerolsun / Wekmed
// (MoonCrown Nuvio repo); this chain is a fresh re-map by Kotlinsyd.
// Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
const BASE = "https://jetfilmizle.eu";

function titleToSlug(t) {
  return (t || "").toLowerCase()
    .replace(/ğ/g, "g").replace(/ü/g, "u").replace(/ş/g, "s")
    .replace(/ı/g, "i").replace(/İ/g, "i").replace(/ö/g, "o")
    .replace(/ç/g, "c").replace(/â/g, "a").replace(/û/g, "u")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

async function tmdbMeta(tmdbId) {
  const out = { title: "", titleTr: "", year: "", imdbId: "" };
  try {
    const r = await fetch("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY,
      { headers: { "User-Agent": UA }, signal: __timeoutSignal(20000) });
    if (r.ok) {
      const j = await r.json();
      out.title = j.title || j.original_title || "";
      out.year = (j.release_date || "").slice(0, 4);
      out.imdbId = j.imdb_id || "";
    }
  } catch (e) {}
  try {
    const r = await fetch("https://api.themoviedb.org/3/movie/" + tmdbId + "?api_key=" + TMDB_KEY + "&language=tr-TR",
      { headers: { "User-Agent": UA }, signal: __timeoutSignal(20000) });
    if (r.ok) {
      const j = await r.json();
      out.titleTr = j.title || "";
    }
  } catch (e) {}
  return out.title ? out : null;
}

async function fetchFilmPage(slug) {
  try {
    const url = BASE + "/film/" + slug;
    const r = await fetch(url, { headers: { "User-Agent": UA, "Referer": BASE + "/" }, signal: __timeoutSignal(30000) });
    if (!r.ok) return null;
    const html = await r.text();
    const idm = html.match(/name="film_id" value="(\d+)"/);
    if (!idm) return null;
    let cookie = "";
    try {
      const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
      cookie = sc.map(function (c) { return c.split(";")[0].trim(); }).join("; ");
    } catch (e) {}
    const imdb = (html.match(/imdb\.com\/title\/(tt\d+)/) || [])[1] || "";
    return { url: url, html: html, filmId: idm[1], cookie: cookie, imdb: imdb };
  } catch (e) { return null; }
}

async function resolveSource(page, source, meta) {
  try {
    const headers = {
      "User-Agent": UA,
      "Referer": page.url,
      "Origin": BASE,
      "X-Requested-With": "XMLHttpRequest",
      "Content-Type": "application/x-www-form-urlencoded"
    };
    if (page.cookie) headers["Cookie"] = page.cookie;
    const r = await fetch(BASE + "/jetplayer", {
      method: "POST",
      headers: headers,
      body: "film_id=" + page.filmId + "&source_index=" + source.index + "&player_type=" + source.type,
      signal: __timeoutSignal(30000)
    });
    if (!r.ok) return null;
    const html = await r.text();
    const im = html.match(/<iframe[^>]+src=['"]([^'"]+)['"]/i);
    if (!im) return null;
    let embed = im[1].replace(/&amp;/g, "&");
    if (embed.indexOf("//") === 0) embed = "https:" + embed;
    const er = await fetch(embed, { headers: { "User-Agent": UA, "Referer": BASE + "/" }, signal: __timeoutSignal(30000) });
    if (!er.ok) return null;
    const ehtml = await er.text();
    let file = null;
    const fm = ehtml.match(/"sources"\s*:\s*\[\s*\{\s*"file"\s*:\s*"((?:[^"\\]|\\.)*)"/) ||
               ehtml.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/);
    if (fm) file = fm[1].replace(/\\\//g, "/");
    if (!file) {
      const mm = ehtml.match(/https?:\/\/[^"'<> ]+\.m3u8[^"'<> ]*/);
      if (mm) file = mm[0];
    }
    if (!file) return null;
    let url = file;
    if (url.indexOf("http") !== 0) {
      const origin = embed.split("/").slice(0, 3).join("/");
      url = origin + "/" + url.replace(/^\//, "");
    }
    const playHeaders = { "User-Agent": UA, "Referer": embed };
    const q = await __measuredQuality(url, playHeaders);
    if (q === null) return null;
    const label = source.type === "dublaj" ? "Turkish Dub" :
                  source.type === "altyazili" ? "Turkish Sub" : "Original";
    return {
      url: url,
      name: __houseName(meta, "JetFilmizle", q) + " | " + ["HLS", label].filter(Boolean).join(" | "),
      title: [q, "HLS", label].filter(Boolean).join(" \u2022 "),
      quality: q || "HLS",
      type: "m3u8",
      headers: playHeaders,
      behaviorHints: { proxyHeaders: { request: playHeaders } },
      provider: "jetfilmizle"
    };
  } catch (e) { return null; }
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId);
    if (!meta) return [];
    const slugs = [];
    for (const t of [meta.title, meta.titleTr]) {
      const s = titleToSlug(t);
      if (s && slugs.indexOf(s) === -1) slugs.push(s);
      if (s && meta.year && slugs.indexOf(s + "-" + meta.year) === -1) slugs.push(s + "-" + meta.year);
    }
    const pages = await Promise.all(slugs.map(fetchFilmPage));
    let page = null;
    for (const p of pages) {
      if (!p) continue;
      // Wrong-title guard: page IMDb id must match TMDB's when both known.
      if (meta.imdbId && p.imdb && p.imdb !== meta.imdbId) continue;
      if (meta.imdbId && !p.imdb) continue;
      page = p;
      break;
    }
    if (!page) { console.log("[JetFilmizle] no film page for " + meta.title); return []; }
    const sources = [];
    const re = /player-source-btn" data-source-index="(\d+)" data-player-type="([a-z]+)"/g;
    let m;
    while ((m = re.exec(page.html)) !== null) {
      sources.push({ index: m[1], type: m[2] });
    }
    if (!sources.length) sources.push({ index: "0", type: "dublaj" });
    // Dub first, then sub, then original; cap the fan-out.
    const rank = { dublaj: 0, altyazili: 1, genel: 2 };
    sources.sort(function (a, b) { return (rank[a.type] ?? 3) - (rank[b.type] ?? 3); });
    const picked = sources.slice(0, 4);
    const results = await Promise.all(picked.map(function (s) { return resolveSource(page, s, meta); }));
    const out = [];
    const seen = {};
    for (const r of results) {
      if (!r || seen[r.url]) continue;
      seen[r.url] = true;
      out.push(r);
    }
    return out;
  } catch (e) {
    console.log("[JetFilmizle] Error: " + (e && e.message));
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }
