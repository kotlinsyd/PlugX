// VidNest (promox.vidnest.fun API) — English/multi-audio HLS + direct MKV.
// Chain extracted from TJ-Plugins' MoviesHubHD/Cinezo plugs (TanveerForge),
// which are VidNest wrappers; this is the direct API, no site search.
// Previously declined 2026-12-15 (backend 530) — revived, freshly byte-checked.
// PlugX adaptation (Kotlinsyd): house row format, deduped rows (same URL with
// Bengali/Tamil/Telugu labels collapsed to one), only providers that answer
// (nextgencloudfabric/onehd/rpmvid/yflix returned 502 on every test title),
// __timeoutSignal (no setTimeout reliance), guarded exports.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var TMDB_API_KEYS = ["1865f43a0549ca50d341dd9ab8b29f49","439c478a771f35c05022f9feabcca01c","8265bd1679663a7ea12ac168da84d2e8"];
function resolveTmdb(id, isTv) {
  function tryKeys(i) {
    if (i >= TMDB_API_KEYS.length) return Promise.resolve({ title: "", year: "" });
    return fetch("https://api.tmdb.org/3/" + (isTv ? "tv" : "movie") + "/" + id + "?api_key=" + TMDB_API_KEYS[i],
      { headers: { Accept: "application/json", "User-Agent": UA }, signal: __timeoutSignal(12000) })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d) return tryKeys(i + 1);
        return { title: d.title || d.name || "", year: String(d.release_date || d.first_air_date || "").split("-")[0] };
      })
      .catch(function () { return tryKeys(i + 1); });
  }
  return tryKeys(0);
}

// --- VidNest API crypto (from TJ-Plugins) ---
let VN_API="https://promox.vidnest.fun",VN_ALPHA="RB0fpH8ZEyVLkv7c2i6MAJ5u3IKFDxlS1NTsnGaqmXYdUrtzjwObCgQP94hoeW+/",B64="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/",VN_RELAYS=["https://long-night-d802.streamed-5.workers.dev","https://blue-bush-5977.streamed-7.workers.dev","https://rapid-heart-03c8.streamed-4.workers.dev","https://super-flower-9c85.streamed-2.workers.dev","https://flat-sky-cf20.streamed-850.workers.dev","https://vidrift-cf.streamed-8.workers.dev"],VN_PROVIDERS=[{path:"allmovies",name:"Delta"},{path:"nextgencloudfabric",name:"Zeta"},{path:"onehd",name:"Alfa"},{path:"flixhq",name:"Beta"},{path:"rpmvid",name:"Prime"},{path:"vidzee",name:"Gama"},{path:"ophim",name:"Lamda"},{path:"yflix",name:"Catflix"},{path:"rogflix",name:"Filxer"}],VN_SECRET="K3p8vQ2mX9rL5wZ0fN7bG1sH4tJ6dC9_y8S3wM1nQ5pL2";function utf8Decode2(bytes){let out="",i=0;for(;i<bytes.length;){let c=bytes[i++];if(c<128)out+=String.fromCharCode(c);else if(c<224)out+=String.fromCharCode((c&31)<<6|bytes[i++]&63);else if(c<240)out+=String.fromCharCode((c&15)<<12|(bytes[i++]&63)<<6|bytes[i++]&63);else{let cp=(c&7)<<18|(bytes[i++]&63)<<12|(bytes[i++]&63)<<6|bytes[i++]&63;cp-=65536,out+=String.fromCharCode(55296+(cp>>10),56320+(cp&1023))}}return out}function vnDecode(data){let map={};for(let i=0;i<64;i++)map[VN_ALPHA[i]]=i;let bytes=[],buf=0,bits=0;for(let i=0;i<data.length;i++){let v=map[data[i]];v!==void 0&&(buf=buf<<6|v,bits+=6,bits>=8&&(bits-=8,bytes.push(buf>>bits&255)))}return utf8Decode2(bytes)}function utf8Bytes(str){let out=[];for(let i=0;i<str.length;i++){let c=str.charCodeAt(i);c>=55296&&c<56320&&i+1<str.length&&(c=65536+(c-55296<<10)+(str.charCodeAt(++i)-56320)),c<128?out.push(c):c<2048?out.push(192|c>>6,128|c&63):c<65536?out.push(224|c>>12,128|c>>6&63,128|c&63):out.push(240|c>>18,128|c>>12&63,128|c>>6&63,128|c&63)}return out}let SHA_K=[1116352408,1899447441,3049323471,3921009573,961987163,1508970993,2453635748,2870763221,3624381080,310598401,607225278,1426881987,1925078388,2162078206,2614888103,3248222580,3835390401,4022224774,264347078,604807628,770255983,1249150122,1555081692,1996064986,2554220882,2821834349,2952996808,3210313671,3336571891,3584528711,113926993,338241895,666307205,773529912,1294757372,1396182291,1695183700,1986661051,2177026350,2456956037,2730485921,2820302411,3259730800,3345764771,3516065817,3600352804,4094571909,275423344,430227734,506948616,659060556,883997877,958139571,1322822218,1537002063,1747873779,1955562222,2024104815,2227730452,2361852424,2428436474,2756734187,3204031479,3329325298];function sha256(bytes){let m=bytes.slice(),bl=bytes.length*8;for(m.push(128);m.length%64!==56;)m.push(0);for(let i=7;i>=0;i--)m.push(i>=4?0:bl>>>i*8&255);let H=[1779033703,3144134277,1013904242,2773480762,1359893119,2600822924,528734635,1541459225],W=new Array(64),R=function(x,n){return x>>>n|x<<32-n};for(let o=0;o<m.length;o+=64){for(let t=0;t<16;t++)W[t]=m[o+4*t]<<24|m[o+4*t+1]<<16|m[o+4*t+2]<<8|m[o+4*t+3];for(let t=16;t<64;t++){let s0=R(W[t-15],7)^R(W[t-15],18)^W[t-15]>>>3,s1=R(W[t-2],17)^R(W[t-2],19)^W[t-2]>>>10;W[t]=W[t-16]+s0+W[t-7]+s1|0}let a=H[0],b=H[1],c=H[2],d=H[3],e=H[4],f=H[5],g=H[6],h=H[7];for(let t=0;t<64;t++){let t1=h+(R(e,6)^R(e,11)^R(e,25))+(e&f^~e&g)+SHA_K[t]+W[t]|0,t2=(R(a,2)^R(a,13)^R(a,22))+(a&b^a&c^b&c)|0;h=g,g=f,f=e,e=d+t1|0,d=c,c=b,b=a,a=t1+t2|0}H[0]=H[0]+a|0,H[1]=H[1]+b|0,H[2]=H[2]+c|0,H[3]=H[3]+d|0,H[4]=H[4]+e|0,H[5]=H[5]+f|0,H[6]=H[6]+g|0,H[7]=H[7]+h|0}let out=[];for(let i=0;i<8;i++)out.push(H[i]>>>24&255,H[i]>>>16&255,H[i]>>>8&255,H[i]&255);return out}let AES_S=null;function aesSbox(){if(AES_S)return AES_S;let S=new Array(256),exp=new Array(256),log=new Array(256);for(let i=0,x=1;i<256;i++)exp[i]=x,log[x]=i,x^=x<<1^(x&128?283:0),x&=255;for(let i=0;i<256;i++){let b=i===0?0:exp[255-log[i]],r=b;for(let k=0;k<4;k++)b=(b<<1|b>>7)&255,r^=b;S[i]=r^99}return AES_S=S}function aesExpand(key){let S=aesSbox(),w=key.slice(),rcon=1;for(let i=32;i<240;i+=4){let t=w.slice(i-4,i);i%32===0?(t=[S[t[1]]^rcon,S[t[2]],S[t[3]],S[t[0]]],rcon=rcon<<1^(rcon&128?283:0)):i%32===16&&(t=[S[t[0]],S[t[1]],S[t[2]],S[t[3]]]);for(let k=0;k<4;k++)w.push(w[i-32+k]^t[k])}return w}function aesBlock(w,inp){let S=aesSbox(),x2=function(b){return(b<<1^(b&128?283:0))&255},s=inp.map(function(b,i){return b^w[i]});for(let r=1;r<=14;r++){let t=new Array(16);for(let c=0;c<4;c++)for(let row=0;row<4;row++)t[c*4+row]=S[s[(c+row)%4*4+row]];if(r<14)for(let c=0;c<4;c++){let a0=t[c*4],a1=t[c*4+1],a2=t[c*4+2],a3=t[c*4+3];t[c*4]=x2(a0)^x2(a1)^a1^a2^a3,t[c*4+1]=a0^x2(a1)^x2(a2)^a2^a3,t[c*4+2]=a0^a1^x2(a2)^x2(a3)^a3,t[c*4+3]=x2(a0)^a0^a1^a2^x2(a3)}s=t.map(function(b,i){return b^w[r*16+i]})}return s}function b64urlBytes(str){let map={};for(let i=0;i<64;i++)map[B64[i]]=i;map["-"]=62,map._=63;let out=[],buf=0,bits=0;for(let i=0;i<str.length;i++){let v=map[str[i]];v!==void 0&&(buf=(buf<<6|v)&16777215,bits+=6,bits>=8&&(bits-=8,out.push(buf>>bits&255)))}return out}function vnDecryptV2(d,n){let raw=b64urlBytes(String(d)),iv=raw.slice(0,12),ct=raw.slice(12,raw.length-16),w=aesExpand(sha256(utf8Bytes(String(n)+"|"+VN_SECRET))),out=new Array(ct.length);for(let o=0,ctr=2;o<ct.length;o+=16,ctr++){let ks=aesBlock(w,iv.concat([ctr>>>24&255,ctr>>>16&255,ctr>>>8&255,ctr&255]));for(let k=0;k<16&&o+k<ct.length;k++)out[o+k]=ct[o+k]^ks[k]}return utf8Decode2(out)}function vnNonce(){let s="";for(let i=0;i<22;i++)s+=B64.charAt(Math.floor(Math.random()*62));return s}

var VN_KEEP = { allmovies: 1, flixhq: 1, vidzee: 1, ophim: 1, rogflix: 1 };

function vnFetchProv(prov, type, id, sea, ep) {
  var path = type === "movie"
    ? "/" + prov.path + "/movie/" + id
    : "/" + prov.path + "/tv/" + id + "/" + sea + "/" + ep;
  return fetch(VN_API + path + "?_n=" + vnNonce(), {
    headers: { "User-Agent": UA, "Referer": "https://vidnest.fun/", "Origin": "https://vidnest.fun" },
    signal: __timeoutSignal(20000)
  }).then(function (r) { return r.ok ? r.text() : null; })
    .then(function (txt) {
      if (!txt) return null;
      var j;
      try { j = JSON.parse(txt); } catch (_) { return null; }
      try {
        if (Number(j.v) === 2 && typeof j.d === "string") j = JSON.parse(vnDecryptV2(j.d, j.n));
        else if (j.encrypted && typeof j.data === "string") j = JSON.parse(vnDecode(j.data));
      } catch (_) { return null; }
      return j && typeof j === "object" ? { prov: prov, j: j } : null;
    })
    .catch(function () { return null; });
}

function cleanHeaders(h) {
  var out = {};
  Object.keys(h || {}).forEach(function (k) {
    if (!/^(connection|accept|accept-encoding|host|content-length)$/i.test(k)) out[k] = String(h[k]);
  });
  if (!out["User-Agent"]) out["User-Agent"] = UA;
  return out;
}

function qualityLabel(q, url) {
  var t = String(q || "") + " " + String(url || "");
  if (/\b(2160p?|4k)\b/i.test(t)) return "2160p";
  var m = t.match(/\b(1080|720|480|360)p?\b/i);
  return m ? m[1] + "p" : "";
}

function getStreams(tmdbId, mediaType, season, episode) {
  var id = String(tmdbId || "").trim();
  if (!/^\d+$/.test(id)) return Promise.resolve([]);
  var type = mediaType === "tv" || mediaType === "series" ? "tv" : "movie";
  var sea = parseInt(season, 10) || 1;
  var ep = parseInt(episode, 10) || 1;
  var metaJob = resolveTmdb(id, type === "tv").catch(function () { return { title: "", year: "" }; });
  var provs = VN_PROVIDERS.filter(function (p) { return VN_KEEP[p.path]; });
  return Promise.all(provs.map(function (p) { return vnFetchProv(p, type, id, sea, ep); }))
    .then(function (answers) {
      return metaJob.then(function (meta) {
        var subs = [], seenSub = {}, rows = [], seenUrl = {};
        answers.forEach(function (a) {
          if (!a) return;
          (Array.isArray(a.j.subtitles) ? a.j.subtitles : []).forEach(function (s) {
            if (!s || !s.url) return;
            var label = String(s.lang || s.label || "Subtitle").replace(/\s+\d+$/, "").trim();
            if (seenSub[label]) return;
            seenSub[label] = 1;
            var su = String(s.url);
            if (!/^https?:/i.test(su)) su = VN_RELAYS[0] + (su.charAt(0) === "/" ? "" : "/") + su;
            subs.push({ url: su, language: label, name: label });
          });
          var streams = [];
          if (a.j.url) streams.push({ url: a.j.url, quality: a.j.quality, type: a.j.type, headers: a.j.headers });
          (Array.isArray(a.j.streams) ? a.j.streams : []).forEach(function (x) { streams.push(x); });
          (Array.isArray(a.j.sources) ? a.j.sources : []).forEach(function (x) { streams.push(x); });
          if (a.j.data && a.j.data.stream && a.j.data.stream.playlist)
            streams.push({ url: a.j.data.stream.playlist, type: "hls" });
          streams.slice(0, 6).forEach(function (x) {
            if (!x || !x.url) return;
            var u = String(x.url);
            if (/\/embed[\/.]|embed\.php/i.test(u)) return;
            if (!/^https?:/i.test(u)) u = VN_RELAYS[0] + (u.charAt(0) === "/" ? "" : "/") + u;
            // Same file, different lang label/token tail = one row.
            var dedupeKey = u;
            var arch = u.match(/^(https?:\/\/[^/]+\/stream2\/[^/]+\/[a-f0-9]{16,})/i);
            if (arch) dedupeKey = arch[1];
            if (seenUrl[dedupeKey]) return;
            seenUrl[dedupeKey] = 1;
            var isMp4 = /mp4|mkv/i.test(String(x.type || "")) || /\.(mp4|mkv)(\?|$)/i.test(u.split("?")[0]);
            var quality = qualityLabel(x.quality, u);
            var lang = String(x.language || "").replace(/^original( audio)?$/i, "").trim();
            // Delta returns the same multi-audio file labelled per language;
            // only keep a lang claim we can stand behind.
            if (!/^(english|hindi|urdu)$/i.test(lang)) lang = "";
            var seStr = type === "tv"
              ? " S" + String(sea).padStart(2, "0") + "E" + String(ep).padStart(2, "0") : "";
            var name = [meta.title || "Stream", meta.year || "", "VidNest", quality]
              .filter(Boolean).join(" ") + seStr + " | " + [isMp4 ? "MKV/MP4" : "HLS", a.prov.name, lang].filter(Boolean).join(" | ");
            var title = [quality, isMp4 ? "MKV/MP4" : "HLS", a.prov.name, lang]
              .filter(Boolean).join(" \u2022 ");
            var headers = cleanHeaders(x.headers || a.j.headers);
            rows.push({
              name: name,
              description: title,
              title: title,
              url: u,
              quality: quality || (isMp4 ? "MKV" : "HLS"),
              type: isMp4 ? "mp4" : "m3u8",
              headers: headers,
              behaviorHints: { proxyHeaders: { request: headers } },
              provider: "vidnest"
            });
          });
        });
        if (subs.length) {
          subs = subs.slice(0, 15);
          rows.forEach(function (r) { r.subtitles = subs; });
        }
        return rows;
      });
    })
    .catch(function () { return []; });
}

if (typeof module !== "undefined" && module.exports) { module.exports = { getStreams: getStreams }; }
if (typeof globalThis !== "undefined") { globalThis.getStreams = getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// VidNest replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "VidNest";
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
