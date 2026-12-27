var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getOwnPropSymbols = Object.getOwnPropertySymbols;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __propIsEnum = Object.prototype.propertyIsEnumerable;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp.call(b, prop))
      __defNormalProp(a, prop, b[prop]);
  if (__getOwnPropSymbols)
    for (var prop of __getOwnPropSymbols(b)) {
      if (__propIsEnum.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    }
  return a;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __async = (__this, __arguments, generator) => {
  return new Promise((resolve5, reject) => {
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
    var step = (x) => x.done ? resolve5(x.value) : Promise.resolve(x.value).then(fulfilled, rejected);
    step((generator = generator.apply(__this, __arguments)).next());
  });
};
var cinecalidad_exports = {};
__export(cinecalidad_exports, {
  getStreams: () => getStreams
});
if (typeof module !== "undefined" && module.exports) { module.exports = __toCommonJS(cinecalidad_exports); }
globalThis.getStreams = getStreams;
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
var TIER_MAPS = {
  vimeos: { h: "720p", n: "480p" },
  goodstream: { x: "1080p", h: "720p", n: "480p", l: "360p" },
  vidhide: { n: "720p", l: "480p" },
  streamwish: { x: "1080p", h: "1080p", n: "720p", l: "480p" },
  voe: { n: "720p", l: "360p" }
};
var TIER_PRIORITY = ["x", "o", "h", "n", "l"];
function getCdnTierMap(url) {
  if (url.includes("vimeos"))
    return TIER_MAPS.vimeos;
  if (url.includes("goodstream"))
    return TIER_MAPS.goodstream;
  if (url.includes("cloudwindow-route"))
    return TIER_MAPS.voe;
  if (url.includes("minochinos") || url.includes("vidhide") || url.includes("dintezuvio") || url.includes("dramiyos"))
    return TIER_MAPS.vidhide;
  if (url.includes("premilkyway") || url.includes("hlswish") || url.includes("vibuxer") || url.includes("streamwish"))
    return TIER_MAPS.streamwish;
  return null;
}
function smartQuality(_0) {
  return __async(this, arguments, function* (url, headers = {}) {
    const inferred = inferQuality(url);
    if (inferred !== "Unknown")
      return inferred;
    return yield detectQuality(url, headers);
  });
}
function inferQuality(url) {
  if (!url)
    return "Unknown";
  const tierMap = getCdnTierMap(url);
  if (tierMap) {
    const tierMatch = url.match(/_,([a-z,]+),\.urlset/);
    if (tierMatch) {
      const tiers = tierMatch[1].split(",").filter(Boolean);
      for (const t of TIER_PRIORITY) {
        if (tiers.includes(t) && tierMap[t])
          return tierMap[t];
      }
    }
  }
  const numMatch = url.match(/[_\-\/](\d{3,4})p/);
  if (numMatch)
    return numMatch[1] + "p";
  return "Unknown";
}
function normalizeResolution(width, height) {
  if (width >= 3840 || height >= 2160)
    return "4K";
  if (width >= 1920 || height >= 1080)
    return "1080p";
  if (width >= 1280 || height >= 720)
    return "720p";
  if (width >= 854 || height >= 480)
    return "480p";
  return "360p";
}
function detectQuality(_0) {
  return __async(this, arguments, function* (m3u8Url, headers = {}) {
    try {
      const res = yield fetch(m3u8Url, {
        headers: __spreadValues({ "User-Agent": UA }, headers),
        redirect: "follow"
      });
      const data = yield res.text();
      if (!data.includes("#EXT-X-STREAM-INF")) {
        const match = m3u8Url.match(/[_-](\d{3,4})p/);
        return match ? `${match[1]}p` : "Unknown";
      }
      let bestWidth = 0;
      let bestHeight = 0;
      for (const line of data.split("\n")) {
        const m = line.match(/RESOLUTION=(\d+)x(\d+)/);
        if (m) {
          const h = parseInt(m[2]);
          if (h > bestHeight) {
            bestHeight = h;
            bestWidth = parseInt(m[1]);
          }
        }
      }
      return bestHeight > 0 ? normalizeResolution(bestWidth, bestHeight) : "Unknown";
    } catch (e) {
      return "Unknown";
    }
  });
}
var UA2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
function resolve(embedUrl) {
  return __async(this, null, function* () {
    try {
      console.log(`[GoodStream] Resolviendo: ${embedUrl}`);
      const response = yield fetch(embedUrl, {
        headers: {
          "User-Agent": UA2,
          "Referer": "https://goodstream.one",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
        },
        redirect: "follow"
      });
      if (!response.ok)
        throw new Error(`HTTP ${response.status}`);
      const html = yield response.text();
      const match = html.match(/file:\s*"([^"]+)"/);
      if (!match) {
        console.log('[GoodStream] No se encontr\xF3 patr\xF3n file:"..."');
        return null;
      }
      const videoUrl = match[1];
      const refererHeaders = { "Referer": embedUrl, "Origin": "https://goodstream.one", "User-Agent": UA2 };
      const quality = inferQuality(videoUrl);
      console.log(`[GoodStream] URL encontrada (${quality}): ${videoUrl.substring(0, 80)}...`);
      return { url: videoUrl, quality, headers: refererHeaders };
    } catch (err) {
      console.log(`[GoodStream] Error: ${err.message}`);
      return null;
    }
  });
}
var UA3 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
function b64toString(str) {
  try {
    if (typeof atob !== "undefined")
      return atob(str);
    return Buffer.from(str, "base64").toString("utf8");
  } catch (e) {
    return null;
  }
}
function voeDecode(ct, luts) {
  try {
    const rawLuts = luts.replace(/^\[|\]$/g, "").split("','").map((s) => s.replace(/^'+|'+$/g, ""));
    const escapedLuts = rawLuts.map((i) => i.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    let txt = "";
    for (let ch of ct) {
      let x = ch.charCodeAt(0);
      if (x > 64 && x < 91)
        x = (x - 52) % 26 + 65;
      else if (x > 96 && x < 123)
        x = (x - 84) % 26 + 97;
      txt += String.fromCharCode(x);
    }
    for (const pat of escapedLuts)
      txt = txt.replace(new RegExp(pat, "g"), "_");
    txt = txt.split("_").join("");
    const decoded1 = b64toString(txt);
    if (!decoded1)
      return null;
    let step4 = "";
    for (let i = 0; i < decoded1.length; i++) {
      step4 += String.fromCharCode((decoded1.charCodeAt(i) - 3 + 256) % 256);
    }
    const revBase64 = step4.split("").reverse().join("");
    const finalStr = b64toString(revBase64);
    if (!finalStr)
      return null;
    return JSON.parse(finalStr);
  } catch (e) {
    console.log("[VOE] voeDecode error:", e.message);
    return null;
  }
}
function fetchUrl(_0) {
  return __async(this, arguments, function* (url, headers = {}) {
    const resp = yield fetch(url, {
      method: "GET",
      headers: __spreadValues({
        "User-Agent": UA3,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
      }, headers),
      redirect: "follow"
    });
    return resp;
  });
}
function resolve2(embedUrl) {
  return __async(this, null, function* () {
    try {
      console.log(`[VOE] Resolviendo: ${embedUrl}`);
      let pageResp = yield fetchUrl(embedUrl, { Referer: embedUrl });
      if (!pageResp.ok)
        throw new Error(`HTTP ${pageResp.status}`);
      let data = yield pageResp.text();
      if (/permanentToken/i.test(data)) {
        const m2 = data.match(/window\.location\.href\s*=\s*'([^']+)'/i);
        if (m2) {
          console.log(`[VOE] Permanent token redirect -> ${m2[1]}`);
          const r2 = yield fetchUrl(m2[1], { Referer: embedUrl });
          if (r2.ok) {
            data = yield r2.text();
          }
        }
      }
      const rMain = data.match(
        /json">\s*\[\s*['"]([^'"]+)['"]\s*\]\s*<\/script>\s*<script[^>]*src=['"]([^'"]+)['"]/i
      );
      if (rMain) {
        const encodedArray = rMain[1];
        const loaderUrl = rMain[2].startsWith("http") ? rMain[2] : new URL(rMain[2], embedUrl).href;
        console.log(`[VOE] Found encoded array + loader: ${loaderUrl}`);
        const jsResp = yield fetchUrl(loaderUrl, { Referer: embedUrl });
        const jsData = jsResp.ok ? yield jsResp.text() : "";
        const replMatch = jsData.match(/(\[(?:'[^']{1,10}'[\s,]*){4,12}\])/i) || jsData.match(/(\[(?:"[^"]{1,10}"[,\s]*){4,12}\])/i);
        if (replMatch) {
          const decoded = voeDecode(encodedArray, replMatch[1]);
          if (decoded && (decoded.source || decoded.direct_access_url)) {
            const url = decoded.source || decoded.direct_access_url;
            const quality = inferQuality(url);
            console.log(`[VOE] URL encontrada: ${url.substring(0, 80)}...`);
            return { url, quality, headers: { Referer: embedUrl } };
          }
        }
      }
      const re1 = /(?:mp4|hls)'\s*:\s*'([^']+)'/gi;
      const re2 = /(?:mp4|hls)"\s*:\s*"([^"]+)"/gi;
      const matches = [];
      let m;
      while ((m = re1.exec(data)) !== null)
        matches.push(m);
      while ((m = re2.exec(data)) !== null)
        matches.push(m);
      for (const match of matches) {
        const candidate = match[1];
        if (!candidate)
          continue;
        let url = candidate;
        if (url.startsWith("aHR0")) {
          try {
            url = atob(url);
          } catch (e) {
          }
        }
        console.log(`[VOE] URL encontrada (fallback): ${url.substring(0, 80)}...`);
        return { url, quality: inferQuality(url), headers: { Referer: embedUrl } };
      }
      console.log("[VOE] No se encontr\xF3 URL");
      return null;
    } catch (err) {
      console.log(`[VOE] Error: ${err.message}`);
      return null;
    }
  });
}
var UA4 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
function unpackEval(payload, radix, symtab) {
  const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const unbase = (str) => {
    let result = 0;
    for (let i = 0; i < str.length; i++) {
      const pos = chars.indexOf(str[i]);
      if (pos === -1)
        return NaN;
      result = result * radix + pos;
    }
    return result;
  };
  return payload.replace(/\b([0-9a-zA-Z]+)\b/g, (match) => {
    const idx = unbase(match);
    if (isNaN(idx) || idx >= symtab.length)
      return match;
    return symtab[idx] && symtab[idx] !== "" ? symtab[idx] : match;
  });
}
function extractHlsUrl(unpacked, embedHost) {
  const objMatch = unpacked.match(/\{[^{}]*"hls[234]"\s*:\s*"([^"]+)"[^{}]*\}/);
  if (objMatch) {
    try {
      const normalized = objMatch[0].replace(/(\w+)\s*:/g, '"$1":');
      const obj = JSON.parse(normalized);
      const url = obj.hls4 || obj.hls3 || obj.hls2;
      if (url)
        return url.startsWith("/") ? embedHost + url : url;
    } catch (e) {
      const urlMatch = objMatch[0].match(/"hls[234]"\s*:\s*"([^"]+\.m3u8[^"]*)"/);
      if (urlMatch) {
        const url = urlMatch[1];
        return url.startsWith("/") ? embedHost + url : url;
      }
    }
  }
  const m3u8Match = unpacked.match(/["']([^"']{30,}\.m3u8[^"']*)['"]/i);
  if (m3u8Match) {
    const url = m3u8Match[1];
    return url.startsWith("/") ? embedHost + url : url;
  }
  return null;
}
var DOMAIN_MAP = {
  "hglink.to": "vibuxer.com"
};
function resolve3(embedUrl) {
  return __async(this, null, function* () {
    var _a;
    try {
      let fetchUrl2 = embedUrl;
      for (const [from, to] of Object.entries(DOMAIN_MAP)) {
        if (fetchUrl2.includes(from)) {
          fetchUrl2 = fetchUrl2.replace(from, to);
          break;
        }
      }
      const embedHost = ((_a = fetchUrl2.match(/^(https?:\/\/[^/]+)/)) == null ? void 0 : _a[1]) || "https://hlswish.com";
      console.log(`[HLSWish] Resolviendo: ${embedUrl}`);
      if (fetchUrl2 !== embedUrl)
        console.log(`[HLSWish] \u2192 Mapped to: ${fetchUrl2}`);
      const resp = yield fetch(fetchUrl2, {
        headers: {
          "User-Agent": UA4,
          "Referer": "https://embed69.org/",
          "Origin": "https://embed69.org",
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "es-MX,es;q=0.9"
        },
        redirect: "follow"
      });
      if (!resp.ok)
        throw new Error(`HTTP ${resp.status}`);
      const data = yield resp.text();
      const fileMatch = data.match(/file\s*:\s*["']([^"']+)["']/i);
      if (fileMatch) {
        let url = fileMatch[1];
        if (url.startsWith("/"))
          url = embedHost + url;
        if (url.includes("vibuxer.com/stream/")) {
          console.log(`[HLSWish] Siguiendo redirect: ${url.substring(0, 80)}...`);
          try {
            const redirectResp = yield fetch(url, {
              headers: { "User-Agent": UA4, "Referer": embedHost + "/" },
              redirect: "follow"
            });
            const finalUrl = redirectResp.url;
            if (finalUrl && finalUrl.includes(".m3u8")) {
              url = finalUrl;
            }
          } catch (e) {
          }
        }
        console.log(`[HLSWish] URL encontrada: ${url.substring(0, 80)}...`);
        return { url, quality: smartQuality(url), headers: { "User-Agent": UA4, "Referer": embedHost + "/" } };
      }
      const packMatch = data.match(
        /eval\(function\(p,a,c,k,e,[a-z]\)\{[^}]+\}\s*\('([\s\S]+?)',\s*(\d+),\s*(\d+),\s*'([\s\S]+?)'\.split\('\|'\)/
      );
      if (packMatch) {
        const unpacked = unpackEval(packMatch[1], parseInt(packMatch[2]), packMatch[4].split("|"));
        const url = extractHlsUrl(unpacked, embedHost);
        if (url) {
          console.log(`[HLSWish] URL encontrada: ${url.substring(0, 80)}...`);
          return { url, quality: smartQuality(url), headers: { "User-Agent": UA4, "Referer": embedHost + "/" } };
        }
      }
      const rawM3u8 = data.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/i);
      if (rawM3u8) {
        console.log(`[HLSWish] URL encontrada: ${rawM3u8[0].substring(0, 80)}...`);
        return { url: rawM3u8[0], quality: smartQuality(rawM3u8[0]), headers: { "User-Agent": UA4, "Referer": embedHost + "/" } };
      }
      console.log("[HLSWish] No se encontr\xF3 URL");
      return null;
    } catch (err) {
      console.log(`[HLSWish] Error: ${err.message}`);
      return null;
    }
  });
}
var UA5 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36";
function resolve4(embedUrl) {
  return __async(this, null, function* () {
    try {
      console.log(`[Vimeos] Resolviendo: ${embedUrl}`);
      // vimeos.net now gates the embed behind an auto-submit form:
      // the GET must look like a browser iframe load from the
      // embedding site (a vimeos self-referer gets a 403 on the
      // POST), and the form's hidden fields must be POSTed back
      // with the session cookies before the player page is served.
      const jar = {};
      const jarHarvest = (resp) => {
        try {
          let raw = [];
          if (typeof resp.headers.getSetCookie === "function")
            raw = resp.headers.getSetCookie() || [];
          else {
            const combined = resp.headers.get("set-cookie");
            if (combined) raw = [combined];
          }
          raw.forEach((cookie) => {
            const pair = String(cookie).split(";")[0].split("=");
            if (pair.length >= 2)
              jar[pair[0].trim()] = pair.slice(1).join("=").trim();
          });
        } catch (e) {}
      };
      const jarHeader = () => Object.keys(jar).map((k) => k + "=" + jar[k]).join("; ");
      let resp = yield fetch(embedUrl, {
        headers: {
          "User-Agent": UA5,
          "Referer": `${HOST}/`,
          "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Sec-Fetch-Dest": "iframe",
          "Sec-Fetch-Mode": "navigate",
          "Sec-Fetch-Site": "cross-site"
        },
        redirect: "follow",
        signal: __timeoutSignal(30000)
      });
      if (!resp.ok)
        throw new Error(`HTTP ${resp.status}`);
      jarHarvest(resp);
      let data = yield resp.text();
      if (data.includes("pg_challenge") || data.includes("pg_credential")) {
        const fields = {};
        const inputRe = /<input\b[^>]*>/gi;
        let im;
        while ((im = inputRe.exec(data)) !== null) {
          const tag = im[0];
          if (!/type\s*=\s*["']hidden["']/i.test(tag))
            continue;
          const nameM = tag.match(/name\s*=\s*"([^"]+)"/i) || tag.match(/name\s*=\s*'([^']+)'/i);
          const valM = tag.match(/value\s*=\s*"([^"]*)"/i) || tag.match(/value\s*=\s*'([^']*)'/i);
          if (nameM)
            fields[nameM[1]] = valM ? valM[1] : "";
        }
        if (fields.op && fields.file_code) {
          const gateUrl = resp.url || embedUrl;
          const body = Object.keys(fields).map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(fields[k])).join("&");
          const postHeaders = {
            "User-Agent": UA5,
            "Referer": gateUrl,
            "Origin": "https://vimeos.net",
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Sec-Fetch-Dest": "iframe",
            "Sec-Fetch-Mode": "navigate",
            "Sec-Fetch-Site": "same-origin"
          };
          const cookie = jarHeader();
          if (cookie)
            postHeaders.Cookie = cookie;
          resp = yield fetch(gateUrl, {
            method: "POST",
            headers: postHeaders,
            body,
            redirect: "follow",
            signal: __timeoutSignal(30000)
          });
          if (!resp.ok)
            throw new Error(`HTTP ${resp.status} (gate POST)`);
          jarHarvest(resp);
          data = yield resp.text();
        }
      }
      // vimeos.net playback guard (2026-12): the player page carries
      // XVSPlaybackGuard.create({url, credential}); master, variant
      // and segment requests all 403 without the credential sent as
      // X-XVS-Playback (proven 2026-12-16: 403 -> 200/206 with it).
      const grantMatch = data.match(/XVSPlaybackGuard\.create\((\{[\s\S]*?\})\);/);
      if (grantMatch) {
        try {
          const grant = JSON.parse(grantMatch[1]);
          if (grant && grant.url && grant.credential) {
            const refererHeaders = { "User-Agent": UA5, "Referer": "https://vimeos.net/", "X-XVS-Playback": grant.credential };
            let quality = inferQuality(grant.url);
            if (quality === "Unknown") {
              const tier = grant.url.match(/\/hls2\/pg\/\d+\/\d+\/[^/]*_([a-z])\//);
              if (tier && TIER_MAPS.vimeos[tier[1]])
                quality = TIER_MAPS.vimeos[tier[1]];
            }
            console.log(`[Vimeos] URL encontrada: ${grant.url.substring(0, 80)}...`);
            return { url: grant.url, quality, headers: refererHeaders };
          }
        } catch (e) {
        }
      }
      const packMatch = data.match(
        /eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]+?\}\('([\s\S]+?)',(\d+),(\d+),'([\s\S]+?)'\.split\('\|'\)/
      );
      if (packMatch) {
        const payload = packMatch[1];
        const radix = parseInt(packMatch[2]);
        const symtab = packMatch[4].split("|");
        const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const unbase = (str) => {
          let result = 0;
          for (let i = 0; i < str.length; i++) {
            result = result * radix + chars.indexOf(str[i]);
          }
          return result;
        };
        const unpacked = payload.replace(/\b(\w+)\b/g, (match) => {
          const idx = unbase(match);
          return symtab[idx] && symtab[idx] !== "" ? symtab[idx] : match;
        });
        const m3u8Match = unpacked.match(/["']([^"']+\.m3u8[^"']*)['"]/i);
        if (m3u8Match) {
          const url = m3u8Match[1];
          const refererHeaders = { "User-Agent": UA5, "Referer": "https://vimeos.net/" };
          const quality = inferQuality(url);
          console.log(`[Vimeos] URL encontrada: ${url.substring(0, 80)}...`);
          return { url, quality, headers: refererHeaders };
        }
      }
      const rawM3u8 = data.match(/https?:\/\/[^"'\s\\]+\.m3u8[^"'\s\\]*/i);
      if (rawM3u8) {
        const url = rawM3u8[0];
        const refererHeaders = { "User-Agent": UA5, "Referer": "https://vimeos.net/" };
        const quality = inferQuality(url);
        console.log(`[Vimeos] URL encontrada: ${url.substring(0, 80)}...`);
        return { url, quality, headers: refererHeaders };
      }
      console.log("[Vimeos] No se encontr\xF3 URL");
      return null;
    } catch (err) {
      console.log(`[Vimeos] Error: ${err.message}`);
      return null;
    }
  });
}
var TMDB_API_KEY = "439c478a771f35c05022f9feabcca01c";
var HOST = "https://www.cinecalidad.vg";
var UA6 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
var HEADERS = {
  "User-Agent": UA6,
  "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "es-MX,es;q=0.9",
  "Connection": "keep-alive",
  "Upgrade-Insecure-Requests": "1",
  "Referer": "https://www.cinecalidad.vg/"
};
var RESOLVERS = {
  "goodstream.one": resolve,
  "hlswish.com": resolve3,
  "streamwish.com": resolve3,
  "streamwish.to": resolve3,
  "strwish.com": resolve3,
  "voe.sx": resolve2,
  //'filemoon.sx':    resolveFilemoon,
  //'filemoon.to':    resolveFilemoon,
  "vimeos.net": resolve4
};
var getServerName = (url) => {
  if (url.includes("goodstream"))
    return "GoodStream";
  if (url.includes("hlswish") || url.includes("streamwish") || url.includes("strwish"))
    return "StreamWish";
  if (url.includes("voe.sx"))
    return "VOE";
  if (url.includes("filemoon"))
    return "Filemoon";
  if (url.includes("vimeos"))
    return "Vimeos";
  return "Online";
};
var getResolver = (url) => {
  if (!url || !url.startsWith("http"))
    return null;
  for (const pattern in RESOLVERS) {
    if (url.includes(pattern))
      return RESOLVERS[pattern];
  }
  return null;
};
function b64decode(str) {
  try {
    if (typeof atob !== "undefined")
      return atob(str);
    return Buffer.from(str, "base64").toString("utf8");
  } catch (e) {
    return null;
  }
}
function getTmdbData(tmdbId, mediaType) {
  return __async(this, null, function* () {
    const langs = ["es-MX", "es-ES", "en-US"];
    const results = yield Promise.all(langs.map(
      (lang) => fetch(`https://api.themoviedb.org/3/${mediaType}/${tmdbId}?api_key=${TMDB_API_KEY}&language=${lang}`, { headers: HEADERS }).then((r) => r.json()).catch(() => null)
    ));
    const [mx, es, en] = results;
    const base = mx || es || en;
    if (!base)
      return null;
    const pick = (d) => d ? mediaType === "movie" ? d.title : d.name : null;
    const title = pick(mx);
    const titleEs = pick(es);
    const titleEn = pick(en);
    const originalTitle = mediaType === "movie" ? base.original_title : base.original_name;
    const year = (base.release_date || base.first_air_date || "").substring(0, 4);
    const display = title || titleEs || titleEn;
    console.log(`[CineCalidad] TMDB: "${display}" | ES: "${titleEs}" | Original: "${originalTitle}"`);
    return { title: title || titleEs || titleEn, titleEs, originalTitle, year };
  });
}
function buildSlug(title) {
  return title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s-]/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}
function extractYearFromHtml(html) {
  const match = html.match(/<h1[^>]*>[^<]*\((\d{4})\)[^<]*<\/h1>/);
  return match ? match[1] : null;
}
function getMovieUrl(slug, expectedYear) {
  return __async(this, null, function* () {
    const slugsToTry = [slug, `${slug}-2`, `${slug}-3`];
    for (const s of slugsToTry) {
      const url = `${HOST}/pelicula/${s}/`;
      try {
        const res = yield fetch(url, { headers: HEADERS });
        if (!res.ok)
          continue;
        const html = yield res.text();
        const year = extractYearFromHtml(html);
        if (!year || !expectedYear || year === expectedYear) {
          console.log(`[CineCalidad] \u2713 Slug directo: /pelicula/${s}/ (${year || "?"})`);
          return {
            url,
            html
          };
        }
        console.log(`[CineCalidad] A\xF1o no coincide: esperado ${expectedYear}, encontrado ${year} en /pelicula/${s}/`);
      } catch (e) {
      }
    }
    return null;
  });
}
var KNOWN_EMBED_DOMAINS = [
  "goodstream.one",
  "voe.sx",
  "filemoon.sx",
  "filemoon.to",
  "hlswish.com",
  "streamwish.com",
  "streamwish.to",
  "strwish.com",
  "vimeos.net"
];
function isKnownEmbed(url) {
  return KNOWN_EMBED_DOMAINS.some((d) => url.includes(d));
}
function extractEmbedLists(data) {
  // Sync extraction only — no fetches. Returns the direct embeds plus the
  // intermediate (shortener/redirect) URLs that still need one fetch each.
  const embedLinks = [];
  const regex = /data-src="([A-Za-z0-9+/=]{20,})"/g;
  let match;
  while ((match = regex.exec(data)) !== null)
    embedLinks.push(match[1]);
  const decodedUrls = [...new Set(
    embedLinks.map((b64) => b64decode(b64)).filter((url) => url && url.startsWith("http"))
  )];
  const directEmbeds = decodedUrls.filter(isKnownEmbed);
  const intermediateUrls = decodedUrls.filter((u) => !isKnownEmbed(u));
  console.log(`[CineCalidad] ${directEmbeds.length} embeds directos, ${intermediateUrls.length} intermedios`);
  return { directEmbeds, intermediateUrls };
}
function fetchIntermediateEmbeds(intermediateUrls) {
  return __async(this, null, function* () {
    const out = [];
    if (intermediateUrls.length === 0)
      return out;
    const results = yield Promise.allSettled(intermediateUrls.map((decoded) => __async(this, null, function* () {
      try {
        const midData = yield fetch(decoded, { headers: HEADERS }).then((r) => r.text());
        let finalUrl = "";
        const btnMatch = midData.match(/id="btn_enlace"[^>]*>[\s\S]*?href="([^"]+)"/);
        if (btnMatch)
          finalUrl = btnMatch[1];
        if (!finalUrl) {
          const iframeMatch = midData.match(/<iframe[^>]+src="([^"]+)"/);
          if (iframeMatch)
            finalUrl = iframeMatch[1];
        }
        if (!finalUrl && decoded.includes("/e/"))
          finalUrl = decoded;
        if (finalUrl && finalUrl.startsWith("http"))
          return finalUrl;
        return null;
      } catch (e) {
        return null;
      }
    })));
    for (const r of results)
      if (r.status === "fulfilled" && r.value)
        out.push(r.value);
    return out;
  });
}
function dedupeEmbeds(embedUrls) {
  // Same embed served with a ?cf= token is the same video — resolve it once.
  // Prefer the query-less twin; a lone ?cf= embed (no twin) is kept as-is.
  // (The ?cf= twin once hung ~100s on its own fetch; never fetch it twice.)
  const byBase = new Map();
  for (const u of embedUrls) {
    const base = u.split("?")[0];
    const cur = byBase.get(base);
    if (!cur || (cur.includes("?") && !u.includes("?")))
      byBase.set(base, u);
  }
  return [...byBase.values()];
}
// House row-format helpers (display-only; same streams, new name/title).
// Quality "Unknown" is the plug's own "not measured" placeholder — it is
// dropped, never shown. "4K" normalises to "2160p".
function houseQuality(q) {
  if (!q) return "";
  const s = String(q).trim();
  if (s === "Unknown") return "";
  if (s.toLowerCase() === "4k") return "2160p";
  return s;
}
function houseExtFromUrl(url) {
  const m = String(url || "").match(/\.(m3u8|mp4|mkv|webm)(?:[?#]|$)/i);
  return m ? m[1].toUpperCase() : "";
}
function houseRow(tmdbInfo, plugName, lang, url, rawQuality, headers) {
  const q = houseQuality(rawQuality);
  const ext = houseExtFromUrl(url);
  const t = (tmdbInfo && tmdbInfo.title) || "";
  const y = (tmdbInfo && tmdbInfo.year) || "";
  const name = (t + " " + y + " " + plugName + (q ? " " + q : "")).replace(/\s+/g, " ").trim() + ([lang, ext].filter(Boolean).length ? " | " + [lang, ext].filter(Boolean).join(" | ") : "");
  const parts = [];
  if (q) parts.push("📺 " + q);
  if (lang) parts.push("🌐 " + lang);
  if (ext) parts.push("🎞️ " + ext);
  const row = {
    name,
    title: parts.join("  |  "),
    url,
    headers: headers || {}
  };
  if (q) row.quality = q;
  if (lang) row.language = lang;
  return row;
}
function processEmbed(embedUrl, tmdbInfo) {
  return __async(this, null, function* () {
    const serverName = getServerName(embedUrl);
    const start = Date.now();
    try {
      const resolver = getResolver(embedUrl);
      if (!resolver) {
        console.log(`[${serverName}] Sin resolver`);
        return null;
      }
      const result = yield resolver(embedUrl);
      if (!(result == null ? void 0 : result.url)) {
        console.log(`[${serverName}] Sin URL final`);
        return null;
      }
      // Language is Spanish at source level: CineCalidad serves
      // Spanish audio; the plug records no per-row language tag.
      // No size and no file name exist for these embed rows.
      return houseRow(tmdbInfo, "CineCalidad", "Spanish", result.url, result.quality, result.headers);
    } catch (e) {
      return null;
    }
  });
}
function getStreams(tmdbId, mediaType, season, episode) {
  return __async(this, null, function* () {
    if (!tmdbId || !mediaType)
      return [];
    const startTime = Date.now();
    console.log(`[CineCalidad] Buscando: TMDB ${tmdbId} (${mediaType})${season ? ` S${season}E${episode}` : ""}`);
    if (mediaType === "tv") {
      console.log("[CineCalidad] Series no soportadas a\xFAn");
      return [];
    }
    try {
      const tmdbInfo = yield getTmdbData(tmdbId, mediaType);
      if (!tmdbInfo)
        return [];
      const slugs = [...new Set([
        tmdbInfo.title && buildSlug(tmdbInfo.title),
        tmdbInfo.titleEs && buildSlug(tmdbInfo.titleEs),
        tmdbInfo.originalTitle && buildSlug(tmdbInfo.originalTitle)
      ].filter(Boolean))];
      let selectedMovie = null;
      try {
        selectedMovie = yield Promise.any(
          slugs.map((s) => getMovieUrl(s, tmdbInfo.year).then((r) => {
            if (!r)
              throw new Error();
            return r;
          }))
        );
      } catch (e) {
      }
      if (!selectedMovie) {
        console.log("[CineCalidad] No encontrado por slug");
        return [];
      }
      const { directEmbeds, intermediateUrls } = extractEmbedLists(selectedMovie.html);
      if (directEmbeds.length === 0 && intermediateUrls.length === 0) {
        console.log("[CineCalidad] No se encontraron embeds");
        return [];
      }
      // Direct embeds resolve WHILE the intermediate pages are fetched
      // (independent work — they used to run one after the other).
      const runEmbed = (u) => processEmbed(u, tmdbInfo).then((st) => st ? __spreadValues(__spreadValues({}, st), { _embed: u }) : null);
      const [directSettled, midEmbeds] = yield Promise.all([
        Promise.allSettled(directEmbeds.map(runEmbed)),
        fetchIntermediateEmbeds(intermediateUrls)
      ]);
      const allEmbeds = dedupeEmbeds([...directEmbeds, ...midEmbeds]);
      const keepBase = new Set(allEmbeds.map((u) => u.split("?")[0]));
      const directStreams = directSettled.filter((r) => r.status === "fulfilled").map((r) => r.value).filter((st) => st && keepBase.has(st._embed.split("?")[0]));
      const directBases = new Set(directEmbeds.map((u) => u.split("?")[0]));
      const midUnique = allEmbeds.filter((u) => !directBases.has(u.split("?")[0]));
      const midStreams = (yield Promise.allSettled(
        midUnique.map((u) => processEmbed(u, tmdbInfo))
      )).filter((r) => r.status === "fulfilled").map((r) => r.value).filter(Boolean);
      const streams = [...directStreams, ...midStreams].map((st) => {
        const { _embed, ...rest } = st;
        return rest;
      });
      const elapsed = ((Date.now() - startTime) / 1e3).toFixed(2);
      console.log(`[CineCalidad] \u2713 ${streams.length} streams en ${elapsed}s`);
      return streams;
    } catch (e) {
      console.log(`[CineCalidad] Error: ${e.message}`);
      return [];
    }
  });
}

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// CineCalidad replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "CineCalidad";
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
