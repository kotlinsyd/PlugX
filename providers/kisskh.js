// KissKH (kisskh.ovh) — Asian drama HLS with subtitles.
// PlugX adaptation (Kotlinsyd): clean rewrite of the community KissKH chain
// (KhooLy / Michat88 plugs pointed at the dead kisskh.nl/.co hosts; the API
// is alive on kisskh.ovh). Strict title guard: exact title, exact+year, or
// exact+"Season N" only — no fuzzy fallback (the old plug matched
// "Squid Game: The Challenge" for Squid Game; this one returns honest 0).
// House row format, __timeoutSignal (no setTimeout reliance), guarded exports.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

var BASE_URL = "https://kisskh.ovh";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var HEADERS = { "User-Agent": UA, "Referer": BASE_URL + "/", "Accept": "application/json" };
var TMDB_API_KEYS = [
  "1865f43a0549ca50d341dd9ab8b29f49",
  "439c478a771f35c05022f9feabcca01c",
  "8265bd1679663a7ea12ac168da84d2e8"
];

function fetchJson(url, timeoutMs, tries) {
  return fetch(url, { headers: HEADERS, signal: __timeoutSignal(timeoutMs || 25000) })
    .then(function (r) { return r.ok ? r.json() : null; })
    .catch(function () { return null; })
    .then(function (d) {
      // Upstream flakes (522/timeout) — one retry on failure only.
      if (d === null && (tries || 0) < 1) return fetchJson(url, timeoutMs, (tries || 0) + 1);
      return d;
    });
}

function resolveTmdb(id, isTv) {
  var endpoint = isTv ? "tv" : "movie";
  var isImdb = typeof id === "string" && id.indexOf("tt") === 0;
  if (!isImdb && !/^\d+$/.test(String(id))) return Promise.resolve(null);
  // Keys raced in parallel: TMDB is slow/flaky from some seats and the title
  // is essential here (search), so first success wins.
  var jobs = TMDB_API_KEYS.map(function (key) {
    var url = isImdb
      ? "https://api.tmdb.org/3/find/" + id + "?api_key=" + key + "&external_source=imdb_id"
      : "https://api.tmdb.org/3/" + endpoint + "/" + id + "?api_key=" + key;
    return fetch(url, { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(12000) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return null;
        var item = d;
        if (isImdb) {
          var arr = isTv ? d.tv_results : d.movie_results;
          if (!arr || !arr.length) return null;
          item = arr[0];
        }
        if (!item.title && !item.name) return null;
        return {
          title: item.title || item.name || "",
          year: String(item.release_date || item.first_air_date || "").split("-")[0],
          seasons: item.seasons || null
        };
      })
      .catch(function () { return null; });
  });
  return new Promise(function (resolve) {
    var done = 0, settled = false;
    jobs.forEach(function (job) {
      job.then(function (meta) {
        if (settled) return;
        if (meta) { settled = true; resolve(meta); return; }
        if (++done === jobs.length) resolve(null);
      });
    });
  });
}

function norm(s) {
  return String(s || "").toLowerCase().replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ").replace(/\s+/g, " ").trim();
}

// Strict match only. Returns {item, absolute} or null.
function pickDrama(list, title, year, season) {
  var target = norm(title);
  if (!target || !Array.isArray(list)) return null;
  var exact = null, seasonMatch = null;
  for (var i = 0; i < list.length; i++) {
    var item = list[i];
    var t = norm(item && item.title);
    if (!t) continue;
    var yearInTitle = (String(item.title).match(/\((\d{4})\)/) || [])[1];
    if (yearInTitle && year && Math.abs(parseInt(yearInTitle, 10) - parseInt(year, 10)) > 1) continue;
    var bare = t.replace(/\s+\d{4}$/, "");
    if (bare === target) { if (!exact) exact = item; continue; }
    if (season > 1 && (bare === target + " season " + season || bare === target + " " + season)) {
      if (!seasonMatch) seasonMatch = item;
    }
  }
  if (season > 1 && seasonMatch) return { item: seasonMatch, absolute: false };
  if (exact) return { item: exact, absolute: season > 1 };
  return null;
}

function getStreams(tmdbId, mediaType, season, episode) {
  var isTv = mediaType === "tv" || mediaType === "series";
  if (!isTv) return Promise.resolve([]); // TV only — movie catalogue unproven
  var sNum = parseInt(season, 10) || 1;
  var epNum = parseInt(episode, 10) || 1;
  return resolveTmdb(tmdbId, true).then(function (meta) {
    if (!meta || !meta.title) return [];
    var searchUrl = BASE_URL + "/api/DramaList/Search?q=" + encodeURIComponent(meta.title) + "&type=0";
    return fetchJson(searchUrl).then(function (list) {
      var picked = pickDrama(list, meta.title, meta.year, sNum);
      if (!picked) return [];
      return fetchJson(BASE_URL + "/api/DramaList/Drama/" + picked.item.id + "?isq=false").then(function (drama) {
        if (!drama || !Array.isArray(drama.episodes) || !drama.episodes.length) return [];
        // Re-check the drama title itself (search can return neighbours).
        var recheck = pickDrama([{ id: picked.item.id, title: drama.title }], meta.title, meta.year, sNum);
        if (!recheck) return [];
        var wantEp = epNum;
        if (picked.absolute && meta.seasons) {
          var offset = 0;
          meta.seasons.forEach(function (s) {
            if (s.season_number > 0 && s.season_number < sNum) offset += s.episode_count || 0;
          });
          wantEp = offset + epNum;
        }
        var ep = null;
        for (var i = 0; i < drama.episodes.length; i++) {
          if (Math.round(drama.episodes[i].number || 0) === wantEp) { ep = drama.episodes[i]; break; }
        }
        if (!ep || !ep.id) return [];
        var epId = String(ep.id);
        var videoJob = fetchJson(BASE_URL + "/api/DramaList/Episode/" + epId + ".png?err=false&ts=&time=&kkey=" + generateKkey(epId, false));
        var subsJob = fetchJson(BASE_URL + "/api/Sub/" + epId + "?kkey=" + generateKkey(epId, true));
        return Promise.all([videoJob, subsJob]).then(function (res) {
          var data = res[0], subs = res[1];
          var url = data && (data.Video || data.Video_tmp);
          if (!url || typeof url !== "string" || url.indexOf("http") !== 0) return [];
          var subtitles = [];
          if (Array.isArray(subs)) {
            subs.forEach(function (s) {
              if (s && s.src && s.label) subtitles.push({ url: s.src, language: s.land || s.label, name: s.label });
            });
          }
          var seStr = "S" + String(sNum).padStart(2, "0") + "E" + String(epNum).padStart(2, "0");
          var name = [meta.title, meta.year || "", "KissKH"].filter(Boolean).join(" ") + " " + seStr;
          var title = ["HLS", subtitles.length ? subtitles.length + " subs" : ""].filter(Boolean).join(" \u2022 ");
          var streamHeaders = { "User-Agent": UA, "Referer": BASE_URL + "/", "Origin": BASE_URL };
          var row = {
            name: name + " | " + title,
            description: title,
            title: title,
            url: url,
            quality: "HLS",
            type: "m3u8",
            headers: streamHeaders,
            behaviorHints: { proxyHeaders: { request: streamHeaders } },
            provider: "kisskh"
          };
          if (subtitles.length) row.subtitles = subtitles;
          return [row];
        });
      });
    });
  }).catch(function () { return []; });
}

// --- kkey (episode/subtitle key) ---
function calculateHash(_0x22b07a){let _0x147792=0x0;for(let _0x1b34e8=0x0;_0x1b34e8<_0x22b07a['length'];_0x1b34e8++){_0x147792=(_0x147792<<0x5)-_0x147792+_0x22b07a.charCodeAt(_0x1b34e8);}return _0x147792;}function wordsToHex(_0x426b29){let _0x59e3bf='';for(let _0x3f7416=0x0;_0x3f7416<_0x426b29['length'];_0x3f7416++){let _0x2896a2=(_0x426b29[_0x3f7416]>>>0x0)['toString'](0x10);while(_0x2896a2['length']<0x8)_0x2896a2='0'+_0x2896a2;_0x59e3bf+=_0x2896a2;}return _0x59e3bf['toUpperCase']();}function encryptKkeyCustom(_0x59d24b){let _0x4bfa5d=_0x59d24b,_0x854f35=0x10-_0x59d24b['length']%0x10;for(let _0x2b146c=0x0;_0x2b146c<_0x854f35;_0x2b146c++){_0x4bfa5d+=String['fromCharCode'](_0x854f35);}let _0x294224=[];for(let _0x48a206=0x0;_0x48a206<_0x4bfa5d['length'];_0x48a206+=0x4){_0x294224['push'](_0x4bfa5d.charCodeAt(_0x48a206)<<0x18|_0x4bfa5d.charCodeAt(_0x48a206+0x1)<<0x10|_0x4bfa5d['charCodeAt'](_0x48a206+0x2)<<0x8|_0x4bfa5d['charCodeAt'](_0x48a206+0x3));}const _0x48f2d5=[[0x4f6bdaa3,-0x61d07350,0x7f5e722d,-0x61210cec,0x536620a8,-0x32b653e8,-0x4de821cb,0x2cc92d21,-0x73412227,0x41f771c1,-0xc1f500c,-0x20d67d2b,0x2dadde47,0x6c5aaf86,-0x6045ff8e,0x409382a7,-0x6417db2,-0x6a1bd238,0xa5e2dba,0x4acdaf1d,0x54c72698,-0x3edcf4b0,-0x3482d916,-0x7e4f7609,-0x6c9fb16c,0x524345c4,-0x66c19cd2,0x188eead9,-0x351884c7,-0x675bc103,0x19a5dd3,0x1914b70a,-0x4fb1e313,0x28ea2210,0x29707fc3,0x3064c8c9,-0x17593e17,-0x3fb31c07,-0x16c363c6,-0x26a7ab0d,-0x4b793324,0x74ca2f25,-0x62094ce1,0x44aee7ec]];var _0x42c3de=[],_0x545c9f=[],_0x310bd9=[],_0xc76051=[],_0x43db5a=[],_0x1d204f=[];for(let _0x384500=0x0;_0x384500<0x100;_0x384500++)_0x1d204f[_0x384500]=_0x384500<0x80?_0x384500<<0x1:_0x384500<<0x1^0x11b;var _0x1543d8=0x0,_0x123d3b=0x0;for(let _0x4869ad=0x0;_0x4869ad<0x100;_0x4869ad++){var _0x2e903d=_0x123d3b^_0x123d3b<<0x1^_0x123d3b<<0x2^_0x123d3b<<0x3^_0x123d3b<<0x4;_0x2e903d=_0x2e903d>>>0x8^0xff&_0x2e903d^0x63,_0x42c3de[_0x1543d8]=_0x2e903d;var _0x25c18a=_0x1d204f[_0x1543d8],_0x2c1a96=_0x1d204f[_0x1d204f[_0x25c18a]],_0x5bccaa=0x101*_0x1d204f[_0x2e903d]^0x1010100*_0x2e903d;_0x545c9f[_0x1543d8]=_0x5bccaa<<0x18|_0x5bccaa>>>0x8,_0x310bd9[_0x1543d8]=_0x5bccaa<<0x10|_0x5bccaa>>>0x10,_0xc76051[_0x1543d8]=_0x5bccaa<<0x8|_0x5bccaa>>>0x18,_0x43db5a[_0x1543d8]=_0x5bccaa,_0x1543d8?(_0x1543d8=_0x25c18a^_0x1d204f[_0x1d204f[_0x1d204f[_0x2c1a96^_0x25c18a]]],_0x123d3b^=_0x1d204f[_0x1d204f[_0x123d3b]]):_0x1543d8=_0x123d3b=0x1;}_0x48f2d5.push(_0x545c9f),_0x48f2d5.push(_0x310bd9),_0x48f2d5['push'](_0xc76051),_0x48f2d5['push'](_0x43db5a),_0x48f2d5.push(_0x42c3de);const [_0x40bdfc,_0x457201,_0x35bf7e,_0x9a9dc,_0x2de4bf,_0x45ae79]=_0x48f2d5,_0x1a2ddc=[0x1504af3,0x56e619cf,0x2e42bba6,-0x73c08f07];for(let _0x37f332=0x0;_0x37f332<_0x294224['length'];_0x37f332+=0x4){let _0x26e77a=_0x37f332===0x0?_0x1a2ddc:_0x294224.slice(_0x37f332-0x4,_0x37f332);for(let _0x7f6614=0x0;_0x7f6614<0x4;_0x7f6614++){_0x294224[_0x37f332+_0x7f6614]^=_0x26e77a[_0x7f6614];}let _0x2ccf00=_0x294224[_0x37f332]^_0x40bdfc[0x0],_0x574a2e=_0x294224[_0x37f332+0x1]^_0x40bdfc[0x1],_0x417cc2=_0x294224[_0x37f332+0x2]^_0x40bdfc[0x2],_0x295407=_0x294224[_0x37f332+0x3]^_0x40bdfc[0x3],_0x4ae57d=0x4;for(let _0xc525f2=0x1;_0xc525f2<0xa;_0xc525f2++){let _0x46a364=_0x457201[_0x2ccf00>>>0x18]^_0x35bf7e[_0x574a2e>>>0x10&0xff]^_0x9a9dc[_0x417cc2>>>0x8&0xff]^_0x2de4bf[0xff&_0x295407]^_0x40bdfc[_0x4ae57d++],_0xc7e5c0=_0x457201[_0x574a2e>>>0x18]^_0x35bf7e[_0x417cc2>>>0x10&0xff]^_0x9a9dc[_0x295407>>>0x8&0xff]^_0x2de4bf[0xff&_0x2ccf00]^_0x40bdfc[_0x4ae57d++],_0x396cca=_0x457201[_0x417cc2>>>0x18]^_0x35bf7e[_0x295407>>>0x10&0xff]^_0x9a9dc[_0x2ccf00>>>0x8&0xff]^_0x2de4bf[0xff&_0x574a2e]^_0x40bdfc[_0x4ae57d++];_0x295407=_0x457201[_0x295407>>>0x18]^_0x35bf7e[_0x2ccf00>>>0x10&0xff]^_0x9a9dc[_0x574a2e>>>0x8&0xff]^_0x2de4bf[0xff&_0x417cc2]^_0x40bdfc[_0x4ae57d++],_0x2ccf00=_0x46a364,_0x574a2e=_0xc7e5c0,_0x417cc2=_0x396cca;}let _0x21d8b1=(_0x45ae79[_0x2ccf00>>>0x18]<<0x18|_0x45ae79[_0x574a2e>>>0x10&0xff]<<0x10|_0x45ae79[_0x417cc2>>>0x8&0xff]<<0x8|_0x45ae79[0xff&_0x295407])^_0x40bdfc[_0x4ae57d++],_0x40ed53=(_0x45ae79[_0x574a2e>>>0x18]<<0x18|_0x45ae79[_0x417cc2>>>0x10&0xff]<<0x10|_0x45ae79[_0x295407>>>0x8&0xff]<<0x8|_0x45ae79[0xff&_0x2ccf00])^_0x40bdfc[_0x4ae57d++],_0x16c28a=(_0x45ae79[_0x417cc2>>>0x18]<<0x18|_0x45ae79[_0x295407>>>0x10&0xff]<<0x10|_0x45ae79[_0x2ccf00>>>0x8&0xff]<<0x8|_0x45ae79[0xff&_0x574a2e])^_0x40bdfc[_0x4ae57d++],_0x5bbf43=(_0x45ae79[_0x295407>>>0x18]<<0x18|_0x45ae79[_0x2ccf00>>>0x10&0xff]<<0x10|_0x45ae79[_0x574a2e>>>0x8&0xff]<<0x8|_0x45ae79[0xff&_0x417cc2])^_0x40bdfc[_0x4ae57d++];_0x294224[_0x37f332]=_0x21d8b1,_0x294224[_0x37f332+0x1]=_0x40ed53,_0x294224[_0x37f332+0x2]=_0x16c28a,_0x294224[_0x37f332+0x3]=_0x5bbf43;}return wordsToHex(_0x294224);}function generateKkey(_0x35d192,_0x3279a3=![]){const _0x1dedd1='2.8.10',_0x39ad75='4830201',_0x1b6079='kisskh',_0x1a52de='62f176f3bb1b5b8e70e39932ad34a0c7',_0x5d9822='VgV52sWhwvBSf8BsM3BRY9weWiiCbtGp';let _0x2ee56a=['',_0x35d192.toString(),'','mg3c3b04ba',_0x1dedd1,_0x3279a3?_0x5d9822:_0x1a52de,_0x39ad75,_0x1b6079,_0x1b6079,_0x1b6079,_0x1b6079,_0x1b6079,_0x1b6079,'00',''];const _0x535119=_0x2ee56a['join']('|'),_0x506ffe=calculateHash(_0x535119);_0x2ee56a['splice'](0x1,0x0,_0x506ffe.toString());const _0x3e8915=_0x2ee56a.join('|');return encryptKkeyCustom(_0x3e8915);}


if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams: getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// KissKH replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "KissKH";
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
