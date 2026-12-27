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
// ArabSeed (myseed.sbs, moved from m.myseed.tv) — Arabic catalogue; gateway MP4.
// Chain: TMDB title/year -> /?s= search (302 to /find/?word=) -> movie
// page -> /watch/ -> server 0 /vids.php?t=<hex> -> d.myseed.sbs
// player-gateway iframe -> <video src> MP4 on cdn.makeup. Only server 0
// proves (server 1 loops, server 2 404s). The MP4 host ignores Range
// (returns the whole file) — the player still plays it. Movie only.
// Public community TMDB key (same as the 4KHDHub/MalluMV plugs).
const TMDB_KEY = "439c478a771f35c05022f9feabcca01c";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const BASE = "https://myseed.sbs";

async function tmdbMeta(tmdbId, mediaType) {
  try {
    const r = await fetch("https://api.themoviedb.org/3/" + mediaType + "/" + tmdbId + "?api_key=" + TMDB_KEY, { headers: { "User-Agent": UA }, signal: __timeoutSignal(30000) });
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
  const hay = (text || "").toLowerCase();
  let hit = 0;
  for (const w of words) { if (hay.indexOf(w) !== -1) hit++; }
  return hit / words.length;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  if (mediaType !== "movie") return [];
  try {
    const meta = await tmdbMeta(tmdbId, mediaType);
    if (!meta || !meta.title) return [];
    const sres = await fetch(BASE + "/?s=" + encodeURIComponent(meta.title), { headers: { "User-Agent": UA }, signal: __timeoutSignal(30000) });
    if (!sres.ok) return [];
    const html = await sres.text();
    const cheerio = require("cheerio");
    const $ = cheerio.load(html);
    let best = null, bestScore = 0;
    $("a[href*=\"myseed.sbs/\"]").each(function (_, el) {
      const href = $(el).attr("href") || "";
      if (href.indexOf("/watch/") !== -1) return;
      // The Arabic words in the path are percent-encoded (%d9%81...), so
      // decode before matching: /فيلم-<slug>-<year>-مترجم/
      let dec = href;
      try { dec = decodeURIComponent(href); } catch (e) {}
      if (dec.indexOf("فيلم-") === -1 && dec.indexOf("/movie/") === -1) return;
      const text = $(el).text() + " " + $(el).attr("title") + " " + dec;
      let sc = titleScore(meta.title, text);
      if (meta.year && dec.indexOf(meta.year) !== -1) sc += 0.3;
      if (sc > bestScore) { bestScore = sc; best = href.indexOf("http") === 0 ? href : BASE + href; }
    });
    if (!best || bestScore < 0.5) { console.log("[ArabSeed] no movie match for " + meta.title); return []; }
    const movieUrl = best;
    const wres = await fetch(movieUrl.replace(/\/$/, "") + "/watch/", { headers: { "User-Agent": UA, "Referer": movieUrl }, signal: __timeoutSignal(30000) });
    if (!wres.ok) return [];
    const whtml = await wres.text();
    const $w = cheerio.load(whtml);
    let vids = null;
    $w("[data-link]").each(function (_, el) {
      const dl = $w(el).attr("data-link") || "";
      if (!vids && dl.indexOf("/vids.php?t=") === 0) vids = dl;
    });
    if (!vids) {
      const m = whtml.match(/\/vids\.php\?t=[0-9a-f]{32,}/);
      if (m) vids = m[0];
    }
    if (!vids) { console.log("[ArabSeed] no server-0 vids.php link"); return []; }
    const vidsUrl = BASE + vids;
    const vres = await fetch(vidsUrl, { headers: { "User-Agent": UA, "Referer": movieUrl }, signal: __timeoutSignal(30000) });
    if (!vres.ok) return [];
    const vhtml = await vres.text();
    const im = vhtml.match(/<iframe[^>]+src="([^"]*player-gateway\.php[^"]*)"/) ||
               vhtml.match(/https?:\/\/d\.myseed\.tv\/player-gateway\.php[^"'<> ]+/);
    if (!im) { console.log("[ArabSeed] no gateway iframe"); return []; }
    let gateway = im[1].indexOf("http") === 0 ? im[1] : "https:" + im[1];
    // The iframe src in the HTML carries &amp; entities — unescape them,
    // or the gateway answers 400.
    gateway = gateway.replace(/&amp;/g, "&");
    const gres = await fetch(gateway, { headers: { "User-Agent": UA, "Referer": vidsUrl } });
    if (!gres.ok) return [];
    const ghtml = await gres.text();
    const vm = ghtml.match(/<video[^>]+src="([^"]+\.mp4[^"]*)"/) ||
               ghtml.match(/https?:\/\/[^"'<> ]+\.mp4/);
    if (!vm) { console.log("[ArabSeed] no video src in gateway"); return []; }
    // vm[1] is set only when the <video src="..."> form matched; the
    // bare-URL fallback has no capture group, so use vm[0] then.
    let url = vm[1] || vm[0];
    url = url.replace(/&amp;/g, "&");
    const headers = { "User-Agent": UA, "Referer": gateway };
    return [{ url: url, name: __houseName(meta, "ArabSeed", "") + " | Arabic | MP4", title: "MP4 \u2022 Arabic", quality: "MP4", type: "mp4", headers: headers, behaviorHints: { proxyHeaders: { request: headers } }, provider: "arabseed" }];
  } catch (e) {
    console.log("[ArabSeed] Error: " + (e && e.message));
    return [];
  }
}



if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }
if (typeof global !== "undefined") { global.getStreams = getStreams; }
