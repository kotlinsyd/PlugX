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
// Aflaam (aflaam.com) — Arabic catalogue; direct MP4s, no Referer needed.
// Chain: TMDB title/year -> site search ?q= -> movie page -> /watch/ pages
// -> direct MP4 links on dl365s.com (host moved from af3.downet.net, Dec 2026) (quality in filename).
// Movie only. Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const BASE = "https://aflaam.com";

async function tmdbMeta(tmdbId, mediaType) {
  try {
    const r = await fetch("https://api.themoviedb.org/3/" + mediaType + "/" + tmdbId + "?api_key=" + TMDB_KEY, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!r.ok) return null;
    const j = await r.json();
    const title = j.title || j.name || "";
    const date = j.release_date || j.first_air_date || "";
    return { title: title, year: date ? date.slice(0, 4) : "" };
  } catch (e) { return null; }
}

function titleScore(title, text) {
  const words = title.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function (w) { return w.length > 2; });
  if (!words.length) return 0;
  const hay = text.toLowerCase();
  let hit = 0;
  for (const w of words) { if (hay.indexOf(w) !== -1) hit++; }
  return hit / words.length;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const sres = await fetch(BASE + "/search?q=" + encodeURIComponent(meta.title), { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!sres.ok) return [];
    const html = await sres.text();
    const cheerio = require("cheerio");
    const $ = cheerio.load(html);
    let best = null, bestScore = 0;
    $("a[href*=\"/movie/\"]").each(function (_, el) {
      const href = $(el).attr("href");
      const m = href && href.match(/\/movie\/(\d+)\/([^/?#]+)/);
      if (!m) return;
      const box = $(el).closest(".entry-box");
      const text = box.length ? box.text() : $(el).text();
      let sc = Math.max(titleScore(meta.title, text), titleScore(meta.title, (m[2] || "").replace(/-/g, " ")));
      if (meta.year && text.indexOf(meta.year) !== -1) sc += 0.3;
      if (sc > bestScore) { bestScore = sc; best = href.indexOf("http") === 0 ? href : BASE + href; }
    });
    if (!best || bestScore < 0.5) { console.log("[Aflaam] no title match for " + meta.title); return []; }
    const mres = await fetch(best, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!mres.ok) return [];
    const mhtml = await mres.text();
    const $m = cheerio.load(mhtml);
    const watchLinks = [];
    $m("a[href*=\"/watch/\"]").each(function (_, el) {
      const href = $m(el).attr("href");
      if (href) watchLinks.push(href.indexOf("http") === 0 ? href : BASE + href);
    });
    if (!watchLinks.length) return [];
    const pages = await Promise.all(watchLinks.slice(0, 6).map(function (u) {
      return fetch(u, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) }).then(function (r) { return r.ok ? r.text() : ""; }).catch(function () { return ""; });
    }));
    const seen = {};
    const out = [];
    for (const p of pages) {
      const matches = p.match(/https:\/\/[^"'<> ]+\.mp4(?:\?[^"'<> ]*)?/g) || [];
      for (const url of matches) {
        if (seen[url]) continue;
        seen[url] = true;
        const qm = url.match(/(2160p|1080p|720p|480p|360p)/);
        const q = qm ? qm[1] : "";
        const headers = { "User-Agent": UA };
        out.push({ url: url, name: __houseName(meta, "Aflaam", q) + " | Arabic | MP4", title: [q, "MP4", "Arabic"].filter(Boolean).join(" \u2022 "), quality: q || "MP4", type: "mp4", headers: headers, behaviorHints: { proxyHeaders: { request: headers } }, provider: "aflaam" });
      }
    }
    const rank = { "2160p": 5, "1080p": 4, "720p": 3, "480p": 2, "360p": 1 };
    out.sort(function (a, b) { return (rank[b.quality] || 0) - (rank[a.quality] || 0); });
    const byQuality = {};
    const deduped = [];
    for (const row of out) {
      if (byQuality[row.quality]) continue;
      byQuality[row.quality] = true;
      deduped.push(row);
    }
    return deduped;
  } catch (e) {
    console.log("[Aflaam] Error: " + (e && e.message));
    return [];
  }
}



if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }
