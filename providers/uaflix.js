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
// UAFlix (uafix.net) — Ukrainian catalogue (DLE); ZetVideo HLS backend.
// Chain: TMDB title/year -> DLE GET search -> /films/<slug>/ page
// -> zetvideo.net/vod/<id> iframe -> Playerjs file: HLS master.
// Movie only. Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const BASE = "https://uafix.net";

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
    const sres = await fetch(BASE + "/index.php?do=search&subaction=search&search_start=0&story=" + encodeURIComponent(meta.title), { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!sres.ok) return [];
    const html = await sres.text();
    const cheerio = require("cheerio");
    const $ = cheerio.load(html);
    let best = null, bestScore = 0;
    $("a.sres-wrap[href*=\"/films/\"]").each(function (_, el) {
      const href = $(el).attr("href");
      const text = $(el).text();
      let sc = titleScore(meta.title, text);
      if (meta.year && text.indexOf(meta.year) !== -1) sc += 0.3;
      if (sc > bestScore) { bestScore = sc; best = href; }
    });
    if (!best || bestScore < 0.5) { console.log("[UAFlix] no title match for " + meta.title); return []; }
    const pageUrl = best.indexOf("http") === 0 ? best : BASE + best;
    const pres = await fetch(pageUrl, { headers: { "User-Agent": UA }, signal: __timeoutSignal(25000) });
    if (!pres.ok) return [];
    const phtml = await pres.text();
    const $p = cheerio.load(phtml);
    const players = [];
    $p("iframe").each(function (_, el) {
      const src = $p(el).attr("data-src") || $p(el).attr("src") || "";
      if (src.indexOf("zetvideo.net/vod/") !== -1) {
        const u = src.indexOf("http") === 0 ? src : "https:" + src;
        if (players.indexOf(u) === -1) players.push(u);
      }
    });
    if (!players.length) {
      const re = /https:\/\/zetvideo\.net\/vod\/\d+/g;
      let m;
      while ((m = re.exec(phtml)) !== null) {
        if (players.indexOf(m[0]) === -1) players.push(m[0]);
      }
    }
    if (!players.length) { console.log("[UAFlix] no zetvideo player on " + pageUrl); return []; }
    const out = [];
    const seen = {};
    for (const playerUrl of players.slice(0, 3)) {
      try {
        const pr = await fetch(playerUrl, { headers: { "User-Agent": UA, "Referer": pageUrl }, signal: __timeoutSignal(25000) });
        if (!pr.ok) continue;
        const ph = await pr.text();
        const fm = ph.match(/file\s*:\s*['"](https?:\/\/[^'"]+\.m3u8[^'"]*)['"]/);
        if (!fm) continue;
        const url = fm[1];
        if (seen[url]) continue;
        seen[url] = true;
        const headers = { "User-Agent": UA, "Referer": playerUrl };
        const q = await __measuredQuality(url, headers);
        if (q === null) continue;
        out.push({ url: url, name: __houseName(meta, "UAFlix", q) + " | HLS | Ukrainian", title: [q, "HLS", "Ukrainian"].filter(Boolean).join(" \u2022 "), quality: q || "HLS", type: "m3u8", headers: headers, behaviorHints: { proxyHeaders: { request: headers } }, provider: "uaflix" });
      } catch (e) { continue; }
    }
    return out;
  } catch (e) {
    console.log("[UAFlix] Error: " + (e && e.message));
    return [];
  }
}



if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }
