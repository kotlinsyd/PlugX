// FlyStream (flystream.net) PlugX plug — UNPROVEN phone-test candidate, 2026-12-16.
// Chain: Anubis proof-of-work (fast, difficulty 3) -> session cookie (IP-bound JWT,
// ~7 days) -> GET /api/streams JSON -> HLS rows. Byte-check from the build seat was
// blocked: /api/streams returns nginx 403 there even with a valid Anubis session
// (other /api/* endpoints return 200). On a phone (single IP) the same flow is
// expected to work; it must be phone-tested before being called proven.
// Hermes / QuickJS safe: no URL / URLSearchParams / crypto globals, no setTimeout
// reliance. SHA-256 below is a compact pure-JS implementation (public-domain style,
// written for this plug) used only for the Anubis PoW.

function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

const BASE_URL = "https://flystream.net";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];

// ---- pure JS SHA-256 (ASCII input -> lowercase hex) ----
function sha256Hex(ascii) {
  function rr(v, a) { return (v >>> a) | (v << (32 - a)); }
  const K = [
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
  ];
  let H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
  const bytes = [];
  for (let i = 0; i < ascii.length; i++) bytes.push(ascii.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  // 64-bit length, high word 0 for our short inputs
  bytes.push(0, 0, 0, 0, (bitLen >>> 24) & 0xff, (bitLen >>> 16) & 0xff, (bitLen >>> 8) & 0xff, bitLen & 0xff);
  const w = new Array(64);
  for (let block = 0; block < bytes.length; block += 64) {
    for (let t = 0; t < 16; t++) {
      const i = block + t * 4;
      w[t] = (bytes[i] << 24) | (bytes[i + 1] << 16) | (bytes[i + 2] << 8) | bytes[i + 3];
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rr(w[t - 15], 7) ^ rr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
      const s1 = rr(w[t - 2], 17) ^ rr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
    }
    let a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
    for (let t = 0; t < 64; t++) {
      const S1 = rr(e, 6) ^ rr(e, 11) ^ rr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[t] + w[t]) | 0;
      const S0 = rr(a, 2) ^ rr(a, 13) ^ rr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    H = [(H[0] + a) | 0, (H[1] + b) | 0, (H[2] + c) | 0, (H[3] + d) | 0,
         (H[4] + e) | 0, (H[5] + f) | 0, (H[6] + g) | 0, (H[7] + h) | 0];
  }
  return H.map(function (x) { return ("0000000" + (x >>> 0).toString(16)).slice(-8); }).join("");
}

// ---- Anubis session ----
let sessionCookie = ""; // cached for the app session; cookie is IP-bound, ~7 days

function collectCookies(res, jar) {
  try {
    let list = [];
    if (res.headers && typeof res.headers.getSetCookie === "function") list = res.headers.getSetCookie();
    else if (res.headers && typeof res.headers.get === "function") {
      const one = res.headers.get("set-cookie");
      if (one) list = [one];
    }
    for (const c of list) {
      const pair = String(c).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
    }
  } catch (_) {}
}
function cookieString(jar) {
  return Object.keys(jar).map(function (k) { return k + "=" + jar[k]; }).join("; ");
}

async function solveSession() {
  const jar = {};
  const home = await fetch(BASE_URL + "/", {
    headers: { "User-Agent": UA },
    signal: __timeoutSignal(10000)
  });
  collectCookies(home, jar);
  const html = await home.text();
  const m = html.match(/id="anubis_challenge"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return cookieString(jar); // no challenge (already passed / gate off)
  const parsed = JSON.parse(m[1]);
  const ch = parsed.challenge || {};
  const difficulty = ch.difficulty || (parsed.rules && parsed.rules.difficulty) || 3;
  const prefix = new Array(difficulty + 1).join("0");
  let nonce = 0, hash = "";
  const t0 = Date.now();
  while (nonce < 5000000) {
    hash = sha256Hex(String(ch.randomData || "") + nonce);
    if (hash.indexOf(prefix) === 0) break;
    nonce++;
  }
  const elapsed = Math.max(900, Date.now() - t0);
  const passUrl = BASE_URL + "/.within.website/x/cmd/anubis/api/pass-challenge?id=" +
    encodeURIComponent(ch.id || "") + "&response=" + hash + "&nonce=" + nonce +
    "&redir=" + encodeURIComponent(BASE_URL + "/") + "&elapsedTime=" + elapsed;
  const pass = await fetch(passUrl, {
    headers: { "User-Agent": UA, "Cookie": cookieString(jar) },
    redirect: "manual",
    signal: __timeoutSignal(10000)
  });
  collectCookies(pass, jar);
  try { await pass.text(); } catch (_) {}
  return cookieString(jar);
}

async function resolveTmdb(id, mediaType) {
  const isTv = mediaType === "tv" || mediaType === "series";
  const endpoint = isTv ? "tv" : "movie";
  const isImdb = typeof id === "string" && id.indexOf("tt") === 0;
  if (!isImdb && /^\d+$/.test(String(id))) {
    for (const key of TMDB_API_KEYS) {
      try {
        const r = await fetch("https://api.tmdb.org/3/" + endpoint + "/" + id + "?api_key=" + key, {
          headers: { Accept: "application/json", "User-Agent": UA },
          signal: __timeoutSignal(4000)
        });
        if (r.ok) {
          const d = await r.json();
          return { tmdbId: String(id), imdbId: d.imdb_id || "", title: d.title || d.name || "",
                   year: String(d.release_date || d.first_air_date || "").split("-")[0] };
        }
      } catch (_) {}
    }
    return { tmdbId: String(id), imdbId: "", title: "", year: "" };
  }
  if (isImdb) {
    for (const key of TMDB_API_KEYS) {
      try {
        const r = await fetch("https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id", {
          headers: { Accept: "application/json", "User-Agent": UA },
          signal: __timeoutSignal(4000)
        });
        if (r.ok) {
          const d = await r.json();
          const arr = isTv ? d.tv_results : d.movie_results;
          if (arr && arr.length > 0) {
            const item = arr[0];
            return { tmdbId: String(item.id), imdbId: id, title: item.title || item.name || "",
                     year: String(item.release_date || item.first_air_date || "").split("-")[0] };
          }
        }
      } catch (_) {}
    }
  }
  return null;
}

function randomViewerId() {
  let out = "";
  for (let i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
  return out;
}

function normalizeQuality(raw) {
  const q = String(raw || "");
  if (/2160|4k|uhd/i.test(q)) return "2160p";
  if (/1440/.test(q)) return "1440p";
  if (/1080/.test(q)) return "1080p";
  if (/720/.test(q)) return "720p";
  if (/480/.test(q)) return "480p";
  if (/360/.test(q)) return "360p";
  return q.trim();
}

async function fetchStreams(meta, isTv, sNum, epNum, cookie) {
  const params = [
    ["type", isTv ? "tv" : "movie"],
    ["viewerId", randomViewerId()],
    ["title", meta.title || ""]
  ];
  if (meta.tmdbId) params.push(["tmdbId", meta.tmdbId]);
  if (meta.imdbId) params.push(["imdb", meta.imdbId]);
  if (meta.year) params.push(["year", meta.year]);
  if (isTv) { params.push(["season", String(sNum)]); params.push(["episode", String(epNum)]); }
  const qs = params.map(function (p) { return encodeURIComponent(p[0]) + "=" + encodeURIComponent(p[1]); }).join("&");
  const headers = { "User-Agent": UA, "Referer": BASE_URL + "/", "Accept": "application/json" };
  if (cookie) headers["Cookie"] = cookie;
  const res = await fetch(BASE_URL + "/api/streams?" + qs, { headers: headers, signal: __timeoutSignal(12000) });
  if (!res.ok) return null;
  const data = await res.json();
  return data && Array.isArray(data.streams) ? data.streams : null;
}

async function getStreams(tmdbId, mediaType, season, episode) {
  try {
    const isTv = mediaType === "tv" || mediaType === "series";
    const sNum = parseInt(season, 10) || 1;
    const epNum = parseInt(episode, 10) || 1;
    const meta = await resolveTmdb(tmdbId, isTv ? "tv" : "movie");
    if (!meta || !meta.tmdbId) return [];

    if (!sessionCookie) sessionCookie = await solveSession();
    let streams = await fetchStreams(meta, isTv, sNum, epNum, sessionCookie);
    if (!streams) { // session may be stale / IP changed: re-solve once
      sessionCookie = await solveSession();
      streams = await fetchStreams(meta, isTv, sNum, epNum, sessionCookie);
    }
    if (!streams) return [];

    const titleStr = meta.title || "Stream";
    const seStr = isTv ? " S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0") : "";
    const out = [];
    for (const s of streams) {
      let url = String((s && s.url) || "");
      if (url.indexOf("/") === 0) url = BASE_URL + url;
      if (!/^https?:\/\//.test(url)) continue;
      const quality = normalizeQuality(s.quality);
      const name = [titleStr, meta.year || "", "FlyStream", quality].filter(Boolean).join(" ") + seStr;
      const bits = [quality, s.videoCodec || "", s.size || "", /\.m3u8(\?|$)/i.test(url) ? "HLS" : ""].filter(Boolean);
      const title = bits.join(" \u2022 ");
      const streamHeaders = { "User-Agent": UA, "Referer": BASE_URL + "/" };
      if (sessionCookie) streamHeaders["Cookie"] = sessionCookie;
      out.push({
        name: name,
        description: title,
        title: title,
        url: url,
        quality: quality || "Auto",
        type: /\.m3u8(\?|$)/i.test(url) ? "m3u8" : "mp4",
        headers: streamHeaders,
        behaviorHints: { proxyHeaders: { request: streamHeaders } },
        provider: "flystream"
      });
    }
    return out;
  } catch (e) {
    return [];
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { getStreams: getStreams, _sha256Hex: sha256Hex };
}
if (typeof globalThis !== "undefined") {
  globalThis.getStreams = getStreams;
}
if (typeof global !== "undefined") {
  global.getStreams = getStreams;
}
