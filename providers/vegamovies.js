function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
// Audit fix 2026-12-16: every fetch gets a timeout (bare fetches hung
// 60-120s from a slow seat); existing shorter signals are kept.
function fetchT(url,opts){opts=opts||{};if(!opts.signal){var s=__timeoutSignal(20000);if(s)opts.signal=s;}return fetch(url,opts);}
var __defProp = Object.defineProperty;
var __defProps = Object.defineProperties;
var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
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
var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));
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
var __defProp2 = Object.defineProperty;
var __defProps2 = Object.defineProperties;
var __getOwnPropDescs2 = Object.getOwnPropertyDescriptors;
var __getOwnPropSymbols2 = Object.getOwnPropertySymbols;
var __hasOwnProp2 = Object.prototype.hasOwnProperty;
var __propIsEnum2 = Object.prototype.propertyIsEnumerable;
var __defNormalProp2 = (obj, key, value) => key in obj ? __defProp2(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __spreadValues2 = (a, b) => {
  for (var prop in b || (b = {}))
    if (__hasOwnProp2.call(b, prop))
      __defNormalProp2(a, prop, b[prop]);
  if (__getOwnPropSymbols2)
    for (var prop of __getOwnPropSymbols2(b)) {
      if (__propIsEnum2.call(b, prop))
        __defNormalProp2(a, prop, b[prop]);
    }
  return a;
};
var __spreadProps2 = (a, b) => __defProps2(a, __getOwnPropDescs2(b));
var __async2 = (__this, __arguments, generator) => {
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
if (typeof AbortSignal !== "undefined" && !AbortSignal.timeout) {
  AbortSignal.timeout = function(ms) {
    var controller = new AbortController();
    (typeof setTimeout === "function" ? setTimeout : function() {})(function() {
      try {
        controller.abort();
      } catch (_) {
      }
    }, ms);
    return controller.signal;
  };
}
var TMDB_API_KEY = "1865f43a0549ca50d341dd9ab8b29f49";
var TMDB_BASE_URL = "https://api.tmdb.org/3";
var DOMAINS_URL = "https://cdn.jsdelivr.net/gh/phisher98/TVVVV@main/domains.json";
var MAIN_URL = "https://vegamoviez.im";
var DOMAIN_CACHE_TTL = 4 * 60 * 60 * 1e3;
var domainCacheTimestamp = 0;
var HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Referer": `${MAIN_URL}/`
};
function fetchAndUpdateDomain() {
  return __async2(this, null, function* () {
    const now = Date.now();
    if (now - domainCacheTimestamp < DOMAIN_CACHE_TTL)
      return;
    try {
      const response = yield fetchT(DOMAINS_URL, {
        method: "GET",
        headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)" }
      });
      if (response.ok) {
        const data = yield response.json();
        if (data && data.vegamovies) {
          let candidate = data.vegamovies;
          try {
            const probe = yield fetchT(candidate, { method: "HEAD", headers: { "User-Agent": "Mozilla/5.0" }, signal: __timeoutSignal(2500) });
            if (!probe.ok && probe.status >= 400)
              throw new Error("unreachable");
            MAIN_URL = candidate;
          } catch (_) {
            MAIN_URL = "https://vegamoviez.im";
          }
          HEADERS.Referer = `${MAIN_URL}/`;
          domainCacheTimestamp = now;
        }
      }
    } catch (_) {
    }
  });
}
function getTMDBDetails(tmdbId, mediaType) {
  return __async2(this, null, function* () {
    var _a, _b;
    if (typeof tmdbId === "string" && tmdbId.startsWith("tt")) {
      try {
        const findUrl = `${TMDB_BASE_URL}/find/${tmdbId}?api_key=${TMDB_API_KEY}&external_source=imdb_id`;
        const res = yield fetchT(findUrl, { headers: { "Accept": "application/json" } });
        if (res.ok) {
          const findData = yield res.json();
          const results = mediaType === "tv" ? findData.tv_results : findData.movie_results;
          if (results && results.length > 0) {
            const item = results[0];
            return {
              title: mediaType === "tv" ? item.name : item.title,
              year: (_a = mediaType === "tv" ? item.first_air_date : item.release_date) == null ? void 0 : _a.split("-")[0]
            };
          }
        }
      } catch (e) {
      }
    }
    const endpoint = mediaType === "tv" ? "tv" : "movie";
    const url = `${TMDB_BASE_URL}/${endpoint}/${tmdbId}?api_key=${TMDB_API_KEY}`;
    const response = yield fetchT(url, { method: "GET", headers: { "Accept": "application/json" } });
    if (!response.ok)
      throw new Error(`TMDB error: ${response.status}`);
    const data = yield response.json();
    return {
      title: mediaType === "tv" ? data.name : data.title,
      year: (_b = mediaType === "tv" ? data.first_air_date : data.release_date) == null ? void 0 : _b.split("-")[0]
    };
  });
}
function searchVega(imdbId, title) {
  return __async2(this, null, function* () {
    yield fetchAndUpdateDomain();
    const queriesToTry = [];
    if (title)
      queriesToTry.push(title);
    if (imdbId && imdbId.startsWith("tt"))
      queriesToTry.push(imdbId);
    for (const q of queriesToTry) {
      let tsAnswered = false;
      try {
        const searchUrl = `${MAIN_URL}/ts-search.php?q=${encodeURIComponent(q)}&page=1`;
        const response = yield fetchT(searchUrl, {
          headers: __spreadProps(__spreadValues({}, HEADERS), {
            Referer: `${MAIN_URL}/search.html?q=${encodeURIComponent(q)}`
          })
        });
        if (response.ok) {
          tsAnswered = true;
          const data = yield response.json();
          if (data && data.hits && data.hits.length > 0) {
            return data.hits.map((hit) => {
              const doc = hit.document || {};
              let pUrl = doc.permalink || "";
              if (pUrl && !pUrl.startsWith("http")) {
                pUrl = `${MAIN_URL}${pUrl.startsWith("/") ? "" : "/"}${pUrl}`;
              }
              return {
                url: pUrl,
                title: doc.post_title || ""
              };
            }).filter((item) => item.url && item.title);
          }
        }
      } catch (e) {
      }
      // Audit fix 2026-12-16: ts-search already answered (0 hits =
      // not in catalogue); the DLE POST fallback only hung.
      if (tsAnswered)
        continue;
      try {
        const params = new URLSearchParams();
        params.append("do", "search");
        params.append("subaction", "search");
        params.append("story", q);
        const searchUrl = `${MAIN_URL}/index.php?do=search`;
        const response = yield fetchT(searchUrl, {
          method: "POST",
          headers: __spreadProps(__spreadValues({}, HEADERS), { "Content-Type": "application/x-www-form-urlencoded" }),
          body: params.toString()
        });
        if (!response.ok)
          continue;
        const html = yield response.text();
        const articleMatches = [...html.matchAll(/<a\s+[^>]*href=["']([^"']+\.html)["'][^>]*title=["']([^"']+)["']/gi)];
        if (articleMatches.length > 0) {
          const qWords = q.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2);
          const matched = articleMatches.filter((m) => {
            const t = (m[2] || "").toLowerCase();
            return qWords.some((w) => t.includes(w));
          });
          const chosen = matched.length > 0 ? matched : articleMatches;
          return chosen.map((m) => ({
            url: m[1].startsWith("http") ? m[1] : `${MAIN_URL}${m[1]}`,
            title: m[2]
          }));
        }
      } catch (e) {
      }
    }
    return [];
  });
}
function formatCholeCard(opt) {
  var raw = [opt.filename || "", opt.rawText || "", opt.server || "", opt.quality || "", opt.size || "", opt.title || ""].join(" ");
  var text = raw.trim();
  var cleanText = text.replace(/4khdhub/gi, "").replace(/hdhub4u/gi, "");
  var res = "";
  var qCheck = opt.quality ? String(opt.quality).trim() : "";
  if (/\b(?:2160p|4k|uhd)\b/i.test(qCheck) || /\b(?:2160p|4k|uhd)\b/i.test(cleanText))
    res = "4K UHD";
  else if (/\b(?:1080p|fhd)\b/i.test(qCheck) || /\b(?:1080p|fhd)\b/i.test(cleanText))
    res = "1080p FHD";
  else if (/\b(?:720p|hd)\b/i.test(qCheck) || /\b(?:720p|hd)\b/i.test(cleanText))
    res = "720p HD";
  else if (/\b(?:480p|sd)\b/i.test(qCheck) || /\b(?:480p|sd)\b/i.test(cleanText))
    res = "480p SD";
  else
    res = qCheck ? qCheck.toUpperCase() : "1080p FHD";
  var source = "WEB-DL";
  if (/\bremux\b/i.test(text))
    source = "REMUX";
  else if (/\b(?:bluray|bdrip|brrip)\b/i.test(text))
    source = "BluRay";
  else if (/\b(?:web-?dl|webrip|web)\b/i.test(text))
    source = "WEB-DL";
  else if (/\bhdtv\b/i.test(text))
    source = "HDTV";
  var codecs = [];
  if (/\b(?:hevc|x265|h\.?265)\b/i.test(text))
    codecs.push("HEVC");
  else if (/\b(?:x264|h\.?264|avc)\b/i.test(text))
    codecs.push("AVC");
  else
    codecs.push(res.includes("4K") ? "HEVC" : "AVC");
  var hdr = [];
  if (/\b(?:dolby\s*vision|dv)\b/i.test(text))
    hdr.push("Dolby Vision");
  if (/\bhdr10\+\b/i.test(text))
    hdr.push("HDR10+");
  else if (/\b(?:hdr10|hdr)\b/i.test(text))
    hdr.push("HDR");
  var audio = [];
  var hasAtmos = /\b(?:atmos|ddpa)\b/i.test(text);
  var hasTrueHD = /\btruehd\b/i.test(text);
  var hasDTSHD = /\bdts-?hd(?:\s*ma)?\b/i.test(text);
  var hasDTS = /\bdts\b/i.test(text);
  var hasDDP = /\b(?:ddp|dd\+|eac3)\b/i.test(text);
  var hasDD = /\b(?:dd|ac3)\b/i.test(text);
  var has71 = /7\.1/i.test(text);
  var has51 = /5\.1/i.test(text);
  if (hasAtmos)
    audio.push("Dolby Atmos" + (has71 ? " 7.1" : has51 ? " 5.1" : ""));
  else if (hasTrueHD)
    audio.push("TrueHD" + (has71 ? " 7.1" : has51 ? " 5.1" : ""));
  else if (hasDTSHD)
    audio.push("DTS-HD MA" + (has71 ? " 7.1" : has51 ? " 5.1" : ""));
  else if (hasDTS)
    audio.push("DTS" + (has51 ? " 5.1" : ""));
  else if (hasDDP)
    audio.push("DDP 5.1");
  else if (hasDD)
    audio.push("DD 5.1");
  else
    audio.push("AAC");
  var langs = [];
  if (/\b(?:hindi|hin)\b/i.test(text))
    langs.push("\u{1F1EE}\u{1F1F3} Hindi");
  if (/\b(?:tamil|tam)\b/i.test(text))
    langs.push("\u{1F1EE}\u{1F1F3} Tamil");
  if (/\b(?:telugu|tel)\b/i.test(text))
    langs.push("\u{1F1EE}\u{1F1F3} Telugu");
  if (/\b(?:english|eng)\b/i.test(text))
    langs.push("\u{1F1EC}\u{1F1E7} English");
  if (/\b(?:korean|kor)\b/i.test(text))
    langs.push("\u{1F1F0}\u{1F1F7} Korean");
  if (/\b(?:japanese|jap|jpn)\b/i.test(text))
    langs.push("\u{1F1EF}\u{1F1F5} Japanese");
  if (/\bdual[- ]?audio\b/i.test(text))
    langs.push("\u{1F310} Dual-Audio");
  if (/\bmulti[- ]?audio\b/i.test(text))
    langs.push("\u{1F310} Multi-Audio");
  if (langs.length === 0)
    langs.push(opt.defaultLang || "\u{1F310} Multi-Audio");
  var uniqueLangs = Array.from(new Set(langs));
  var sizeMatch = text.match(/(?:💾\s*|\[|\b)([0-9.]+\s*[GM]B)(?:\]|\b)/i);
  var rawSize = opt.size || (sizeMatch ? sizeMatch[1] : "");
  var size = rawSize ? rawSize.replace(/([0-9.]+)\s*([GM]B)/i, "$1 $2").toUpperCase() : "Direct";
  var server = opt.server || "VegaMovies";
  var provider = opt.provider || "VegaMovies";
  var baseTitle = (opt.title || "Video").replace(/[^a-zA-Z0-9]+/g, ".");
  var yr = opt.year ? "." + opt.year : "";
  var se = opt.season && opt.episode ? ".S" + String(opt.season).padStart(2, "0") + "E" + String(opt.episode).padStart(2, "0") : "";
  var r = res ? "." + res.replace(/\s+/g, ".") : "";
  var s = source ? "." + source : "";
  var c = codecs.length ? "." + codecs.join(".") : "";
  var a = audio.length ? "." + audio[0].replace(/[^a-zA-Z0-9]+/g, ".") : "";
  var g = "-" + provider;
  var filename = opt.filename && opt.filename.endsWith(".mkv") && !opt.filename.includes(" ") ? opt.filename : baseTitle + yr + se + r + s + c + a + g + ".mkv";
  var specTags = [res, source].concat(codecs).filter(Boolean);
  var seasonEp = opt.season && opt.episode ? " \u2022 S" + String(opt.season).padStart(2, "0") + "E" + String(opt.episode).padStart(2, "0") : "";
  var line1 = "\u{1F3AC} " + (opt.title || "Unknown") + (opt.year ? " (" + opt.year + ")" : "") + seasonEp + (specTags.length ? " [" + specTags.join(" \u2022 ") + "]" : "");
  var line2 = "\u{1F4C4} " + filename;
  var av = hdr.concat(audio);
  var line3 = av.length ? "\u{1F48E} " + av.join(" \u2022 ") : "";
  var line4 = uniqueLangs.length ? "\u{1F310} " + uniqueLangs.join(" \u2022 ") : "";
  var meta = [];
  if (size)
    meta.push("\u{1F4E6} " + size);
  if (opt.seeders !== void 0 && opt.seeders !== null && opt.seeders !== "")
    meta.push("\u{1F7E2} " + opt.seeders + " Seeders");
  if (server)
    meta.push("\u{1F3F7}\uFE0F " + server);
  meta.push("\u{1F517} " + provider);
  var line5 = meta.join(" \u2022 ");
  var body = [line1, line2, line3, line4, line5].filter(Boolean).join(" ");
  var qualitySlug = "1080p";
  if (res.indexOf("4K") !== -1 || res.indexOf("2160") !== -1)
    qualitySlug = "4k";
  else if (res.indexOf("1080") !== -1)
    qualitySlug = "1080p";
  else if (res.indexOf("720") !== -1)
    qualitySlug = "720p";
  else if (res.indexOf("480") !== -1)
    qualitySlug = "480p";
  var houseName = [(opt.title || "Unknown"), opt.year || "", seasonEp ? seasonEp.replace(" \u2022 ", "") : "", "VegaMovies", qualitySlug].filter(Boolean).join(" ");
  var houseTitle = [qualitySlug, size && size !== "Direct" ? size : "", uniqueLangs.join(" "), filename].filter(Boolean).join(" | ");
  var nameDetails = [size && size !== "Direct" ? size : "", uniqueLangs.join(" ").replace(/[\u{1F000}-\u{1FAFF}\u2600-\u27BF\uFE0F]/gu, "").replace(/\s+/g, " ").trim(), filename].filter(Boolean).join(" | ");
  return {
    name: houseName + (nameDetails ? " | " + nameDetails : ""),
    description: houseTitle,
    title: houseTitle,
    quality: qualitySlug,
    size: size || "Direct"
  };
}
function resolveVegaLink(linkUrl, referer) {
  return __async(this, null, function* () {
    try {
      // Audit fix 2026-12-16: vcloud/filebee/dgdrive mirrors were collected
    // but never resolved. Same page shapes (dl.php / var url / direct
    // file href); from this seat they answer a Cloudflare challenge,
    // so this lane is a phone-test candidate, not seat-proven.
    if (linkUrl.includes("fast-dl") || linkUrl.includes("fastdl") || linkUrl.includes("vcloud") || linkUrl.includes("v-cloud") || linkUrl.includes("filebee") || linkUrl.includes("filepress") || linkUrl.includes("dgdrive")) {
        const fr = yield fetchT(linkUrl, {
          headers: __spreadProps(__spreadValues({}, HEADERS), { Referer: referer }),
          signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? __timeoutSignal(5e3) : void 0
        });
        if (fr.ok) {
          const fh = yield fr.text();
          const dlBtnMatch = fh.match(/href=["'](dl\.php\?code=[^"']+)["']/i);
          if (dlBtnMatch) {
            const finalDlUrl = `${new URL(linkUrl).origin}/dl/${dlBtnMatch[1]}`;
            const finalRes = yield fetchT(finalDlUrl, {
              headers: __spreadProps(__spreadValues({}, HEADERS), { Referer: linkUrl }),
              redirect: "manual"
            });
            const loc = finalRes.headers.get("location");
            if (loc && loc.startsWith("http")) {
              return loc;
            }
          }
          const directFile = fh.match(/href=["'](https:\/\/[^"']+\.(?:mkv|mp4)(?:\?[^"']*)?)["']/i);
          if (directFile)
            return directFile[1];
          const m = fh.match(/var\s+(?:reurl|url)\s*=\s*["']([^"']+)["']/i);
          if (m) {
            let direct = m[1];
            if (direct.includes("link=")) {
              direct = direct.split("link=").pop();
            }
            direct = direct.replace(/^\(/, "").replace(/\)$/, "").trim();
            try {
              direct = decodeURIComponent(direct);
            } catch (_) {
            }
            if (direct.startsWith("http")) {
              return direct;
            }
          }
        }
      } else if (linkUrl.includes("pixeldrain.com/u/")) {
        const idMatch = linkUrl.match(/pixeldrain\.com\/u\/([a-zA-Z0-9_-]+)/);
        if (idMatch) {
          return `https://pixeldrain.com/api/file/${idMatch[1]}`;
        }
      } else if (linkUrl.includes("hubcloud")) {
        let currentUrl = linkUrl.replace(/hubcloud\.(ink|dad|cx|lol|top|rocks|site|buzz|ist)/gi, "hubcloud.mov");
        const hr = yield fetchT(currentUrl, {
          headers: __spreadProps(__spreadValues({}, HEADERS), { Referer: referer }),
          signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? __timeoutSignal(4e3) : void 0
        });
        if (hr.ok) {
          const hh = yield hr.text();
          const m = hh.match(/var\s+url\s*=\s*['"]([^'"]+)['']/i) || hh.match(/id=["']download["'][^>]*href=["']([^"']+)["']/i);
          if (m) {
            let nUrl = m[1];
            if (!nUrl.startsWith("http")) {
              const uObj = new URL(currentUrl);
              nUrl = `${uObj.protocol}//${uObj.hostname}/${nUrl.replace(/^\//, "")}`;
            }
            const r2 = yield fetchT(nUrl, {
              headers: __spreadProps(__spreadValues({}, HEADERS), { Referer: currentUrl }),
              signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? __timeoutSignal(4e3) : void 0
            });
            if (r2.ok) {
              const h2 = yield r2.text();
              const mDirect = [...h2.matchAll(/href=["']([^"']*(?:r2\.dev|workers\.dev|gpdl|pixeldrain)[^"']*)["']/gi)].map((x) => x[1]);
              if (mDirect.length > 0) {
                return mDirect[0];
              }
            }
          }
        }
      } else if (linkUrl.endsWith(".mkv") || linkUrl.endsWith(".mp4") || linkUrl.includes(".m3u8")) {
        return linkUrl;
      }
    } catch (_) {
    }
    return null;
  });
}
function getDownloadLinks(postUrl, postTitle, mediaInfo, mediaType, season, episode) {
  return __async(this, null, function* () {
    try {
      const response = yield fetchT(postUrl, { headers: HEADERS });
      if (!response.ok)
        return [];
      const html = yield response.text();
      const linkRegex = /href="([^"]*(?:nexdrive|hubcloud|fast-dl|v-cloud|pixeldrain|drive)[^"]*)"/gi;
      let match;
      const downloadBlocks = [];
      while ((match = linkRegex.exec(html)) !== null) {
        const link = match[1];
        const preText = html.slice(Math.max(0, match.index - 800), match.index);
        const headings = [...preText.matchAll(/<(?:h[1-6]|p)[^>]*>([\s\S]*?(?:480p|720p|1080p|2160p|4k)[\s\S]*?)<\/(?:h[1-6]|p)>/gi)];
        let bestHeading = postTitle;
        if (headings.length > 0) {
          const rawH = headings[headings.length - 1][1].replace(/<[^>]+>/g, "").replace(/&#x?[0-9a-f]+;|&[a-z]+;/gi, "").trim();
          const lines = rawH.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          const qualLine = lines.find((l) => /(?:480p|720p|1080p|2160p|4k)/i.test(l));
          bestHeading = qualLine || lines[lines.length - 1] || postTitle;
        }
        downloadBlocks.push({ url: link, heading: bestHeading });
      }
      const seen = /* @__PURE__ */ new Set();
      const uniqueBlocks = [];
      for (const b of downloadBlocks) {
        if (!seen.has(b.url)) {
          seen.add(b.url);
          uniqueBlocks.push(b);
        }
      }
      // Audit fix 2026-12-16: resolve blocks in parallel. Sequential
      // resolving (6 blocks x slow hosts) blew past 120s; parallel
      // keeps the same rows/order, bounded by the slowest block.
      const __blockResults = yield Promise.allSettled(uniqueBlocks.slice(0, 6).map((block) => __async(this, null, function* () {
        const streams = [];
        const link = block.url;
        const blockTitle = block.heading;
        const qMatch = blockTitle.match(/(2160p|4k|1080p|720p|480p)/i);
        const qStr = qMatch ? qMatch[1].toUpperCase() : "1080P";
        const sizeMatch = blockTitle.match(/\[([0-9.]+\s*(?:GB|MB))\]/i);
        const sizeStr = sizeMatch ? sizeMatch[1] : "";
        if (link.includes("nexdrive")) {
          try {
            const nexRes = yield fetchT(link, { headers: __spreadProps(__spreadValues({}, HEADERS), { Referer: postUrl }) });
            if (!nexRes.ok)
              return streams;
            const nexHtml = yield nexRes.text();
            const allLinks = [...nexHtml.matchAll(/href="([^"]*(?:fast-?dl|v-?cloud|filebee|dgdrive|hubcloud|pixeldrain)[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)];
            const finalLinks = allLinks.slice(0, 4); // audit 2026-12-16: fastdl copies are often deleted; try every mirror
            const resolvePromises = finalLinks.map((f) => __async(this, null, function* () {
              const rawTarget = f[1];
              const resolvedUrl = yield resolveVegaLink(rawTarget, link);
              if (!resolvedUrl)
                return null;
              const serverName = f[2].replace(/<[^>]+>/g, "").replace(/&#x?[0-9a-f]+;|&[a-z]+;/gi, "").replace(/\s+/g, " ").trim() || "Vega Server";
              const card = formatCholeCard({
                provider: "VegaMovies",
                title: mediaInfo && mediaInfo.title || postTitle,
                year: mediaInfo && mediaInfo.year || "",
                season: mediaType === "tv" ? season : null,
                episode: mediaType === "tv" ? episode : null,
                filename: blockTitle,
                server: serverName,
                quality: qStr,
                size: sizeStr,
                url: resolvedUrl
              });
              return __spreadProps(__spreadValues({}, card), {
                url: resolvedUrl,
                provider: "vegamovies"
              });
            }));
            const resolvedResults = yield Promise.allSettled(resolvePromises);
            for (const r of resolvedResults) {
              if (r.status === "fulfilled" && r.value) {
                streams.push(r.value);
              }
            }
          } catch (e) {
          }
        } else {
          const resolvedUrl = yield resolveVegaLink(link, postUrl);
          if (resolvedUrl) {
            const card = formatCholeCard({
              provider: "VegaMovies",
              title: mediaInfo && mediaInfo.title || postTitle,
              year: mediaInfo && mediaInfo.year || "",
              season: mediaType === "tv" ? season : null,
              episode: mediaType === "tv" ? episode : null,
              filename: blockTitle,
              server: "Direct",
              quality: qStr,
              size: sizeStr,
              url: resolvedUrl
            });
            streams.push(__spreadProps(__spreadValues({}, card), {
              url: resolvedUrl,
              provider: "vegamovies"
            }));
          }
        }
        return streams;
      })));
      const streams = [];
      for (const __br of __blockResults) {
        if (__br.status === "fulfilled" && __br.value)
          streams.push(...__br.value);
      }
      return streams;
    } catch (e) {
      return [];
    }
  });
}
function getStreams(tmdbId, mediaType = "movie", season = null, episode = null) {
  if (mediaType === "tv") return Promise.resolve([]); // TV held: S02E05 returned S01E01 URLs in 2026-12-15 test
  return __async2(this, null, function* () {
    try {
      let imdbId = typeof tmdbId === "string" && tmdbId.startsWith("tt") ? tmdbId : null;
      let mediaInfo = { title: "", year: "" };
      try {
        mediaInfo = yield getTMDBDetails(tmdbId, mediaType);
      } catch (e) {
      }
      const searchResults = yield searchVega(imdbId, mediaInfo.title);
      if (!searchResults || searchResults.length === 0)
        return [];
      // Audit fix 2026-12-16: title guard. The old code took
      // searchResults[0] unchecked (Dunkirk -> "Dunki", Animal ->
      // "The Animal (2001)"). Keep only candidates scoring >= 0.7
      // on title words with no wrong year, best first, and try the
      // next guarded candidate when one's links are all dead.
      var __qWords = String(mediaInfo.title || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter(function (w) { return w.length > 2; });
      var __guarded = searchResults.map(function (r) {
        var t = String(r.title || "").toLowerCase();
        var hit = __qWords.filter(function (w) { return t.indexOf(w) !== -1; }).length;
        var score = __qWords.length ? hit / __qWords.length : 0;
        var years = String(r.title || "").match(/\b(19|20)\d{2}\b/g) || [];
        if (mediaInfo.year && years.length && years.indexOf(String(mediaInfo.year)) === -1) score = 0;
        return { r: r, score: score };
      }).filter(function (x) { return x.score >= 0.7; })
        .sort(function (a, b) { return b.score - a.score; })
        .slice(0, 3);
      if (!__guarded.length)
        return [];
      for (var __gi = 0; __gi < __guarded.length; __gi++) {
        const bestMatch = __guarded[__gi].r;
        const streams = yield getDownloadLinks(bestMatch.url, bestMatch.title, mediaInfo, mediaType, season, episode);
        if (streams && streams.length)
          return streams.map((s) => Object.assign({}, s, { type: mediaType }));
      }
      return [];
    } catch (e) {
      console.error("[VegaMovies] Error in getStreams:", e.message);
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

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// VegaMovies replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "VegaMovies";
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
