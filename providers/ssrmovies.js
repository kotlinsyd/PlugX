// SSRmovies PlugX plug — authored by Kotlinsyd (2026-12-16)
// Chain: site7.ssrmovies.page search -> post -> LinksZilla view -> HubCloud drive
//        -> hubcloud.php generate page -> PixelServer redirect -> direct Google-hosted file.
// Title+year guard on the post, SxxExx heading guard for TV episodes. No setTimeout reliance.
function __timeoutSignal(ms){try{if(typeof AbortSignal!=="undefined"&&AbortSignal.timeout)return AbortSignal.timeout(ms);}catch(_){}return undefined;}

var BASE = "https://site7.ssrmovies.page";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/137.0.0.0 Safari/537.36";
var TMDB_KEYS = ["1865f43a0549ca50d341dd9ab8b29f49","439c478a771f35c05022f9feabcca01c","8265bd1679663a7ea12ac168da84d2e8"];

function decodeEntities(s){
  return String(s||"")
    .replace(/&#8211;|&#8212;/g,"-").replace(/&#8217;/g,"'").replace(/&amp;/g,"&")
    .replace(/&quot;/g,'"').replace(/&#0?39;/g,"'").replace(/&nbsp;/g," ");
}
function normWords(s){
  return decodeEntities(s).toLowerCase().replace(/[^a-z0-9]+/g," ").trim().split(/\s+/).filter(Boolean);
}
async function fetchText(url, referer, ms){
  try{
    var r = await fetch(url,{headers:{"User-Agent":UA,"Referer":referer||(BASE+"/"),"Accept":"text/html,application/xhtml+xml"},signal:__timeoutSignal(ms||20000),redirect:"follow"});
    if(!r.ok) return null;
    return {text: await r.text(), url: r.url || url};
  }catch(_){ return null; }
}
async function resolveMeta(id, isTv){
  var endpoint = isTv ? "tv" : "movie";
  var isImdb = typeof id === "string" && id.indexOf("tt") === 0;
  for(var i=0;i<TMDB_KEYS.length;i++){
    try{
      var url = isImdb
        ? "https://api.tmdb.org/3/find/"+id+"?api_key="+TMDB_KEYS[i]+"&external_source=imdb_id"
        : "https://api.tmdb.org/3/"+endpoint+"/"+id+"?api_key="+TMDB_KEYS[i];
      var r = await fetch(url,{headers:{"User-Agent":UA,"Accept":"application/json"},signal:__timeoutSignal(8000)});
      if(!r.ok) continue;
      var d = await r.json();
      var item = isImdb ? ((isTv?d.tv_results:d.movie_results)||[])[0] : d;
      if(item && (item.title||item.name)){
        return {title:item.title||item.name, year:String(item.release_date||item.first_air_date||"").slice(0,4)};
      }
    }catch(_){}
  }
  return null;
}
// Score a search-result post title against the wanted title/year/season. -1 = reject.
function scorePost(postTitle, meta, isTv, season){
  var words = normWords(postTitle);
  var want = normWords(meta.title).filter(function(w){return w!=="the"&&w!=="a"&&w!=="an";});
  if(!want.length) return -1;
  for(var i=0;i<want.length;i++){ if(words.indexOf(want[i])<0) return -1; }
  var joined = " "+words.join(" ")+" ";
  // title phrase must be contiguous and at the start (optional leading "the")
  var phrase = want.join(" ");
  var startWords = words[0]==="the" ? words.slice(1) : words;
  if(startWords.slice(0,want.length).join(" ")!==phrase) return -1;
  if(isTv){
    var sPad = String(season).padStart(2,"0");
    var seasonOk = joined.indexOf(" s"+sPad+" ")>=0 || joined.indexOf(" s"+season+" ")>=0 ||
                   joined.indexOf(" season "+season+" ")>=0 || joined.indexOf(" season "+sPad+" ")>=0;
    if(!seasonOk) return -1;
  }else{
    if(meta.year && words.indexOf(meta.year)<0) return -1;
    if(/\btrailer\b/i.test(postTitle)) return -1;
    // reject sequels: a bare number right after the title words that is not the year
    var idx = words.indexOf(want[want.length-1]);
    var next = words[idx+1];
    if(next && /^\d{1,2}$/.test(next) && want.indexOf(next)<0) return -1;
  }
  var score = 10;
  if(/hindi/i.test(postTitle)) score += 3;
  if(/dual audio/i.test(postTitle)) score += 2;
  if(/2160p|4k/i.test(postTitle)) score += 2;
  if(/1080p/i.test(postTitle)) score += 1;
  if(/tamil|telugu|malayalam|kannada/i.test(postTitle) && !/hindi/i.test(postTitle)) score -= 2;
  return score;
}
function parseSearch(html){
  var out=[], seen={}, re=/<a[^>]+href="(https:\/\/site7\.ssrmovies\.page\/[^"]+)"[^>]*title="([^"]+)"/g, m;
  while((m=re.exec(html))!==null){
    var url=m[1], title=decodeEntities(m[2]);
    if(seen[url]) continue; seen[url]=1;
    if(/\/category\/|\/tag\/|\/page\//.test(url)) continue;
    out.push({url:url,title:title});
  }
  return out;
}
// Quality links on a post. For TV, only links under the requested SxxExx heading.
function parsePostLinks(html, isTv, season, episode){
  var links=[];
  var re=/(S(\d{1,2})E(\d{1,3})\s+via Single Links)|href="(https:\/\/secure\.linkszilla\.top\/view\/[^"]+)"[^>]*>([^<]*)/gi, m;
  var curSeason=null, curEpisode=null, sawHeading=false;
  while((m=re.exec(html))!==null){
    if(m[1]){ sawHeading=true; curSeason=parseInt(m[2],10); curEpisode=parseInt(m[3],10); continue; }
    var label=decodeEntities(m[5]||"");
    var qm=label.match(/(2160p|1080p|720p|480p|360p)/i);
    if(!qm) continue;
    if(isTv){
      if(!sawHeading) continue;
      if(curSeason!==season||curEpisode!==episode) continue;
    }
    var sizeM=label.match(/-\s*([\d.]+\s*(?:GB|MB))/i);
    links.push({url:m[4],quality:qm[1].toLowerCase(),size:sizeM?sizeM[1].replace(/\s+/g,""):""});
  }
  // one link per quality, best first
  var order={"2160p":0,"1080p":1,"720p":2,"480p":3,"360p":4}, byQ={};
  links.forEach(function(l){ if(!byQ[l.quality]) byQ[l.quality]=l; });
  return Object.keys(byQ).map(function(q){return byQ[q];})
    .sort(function(a,b){return order[a.quality]-order[b.quality];}).slice(0,3);
}
async function resolveQuality(link){
  // LinksZilla view -> HubCloud drive link
  var z = await fetchText(link.url, BASE+"/", 25000);
  if(!z) return null;
  var hub = z.text.match(/href="(https:\/\/hubcloud\.[^"]+\/drive\/[^"]+)"/i);
  if(!hub){
    // Older posts: Direct-Cloud link instead of HubCloud
    var dc = z.text.match(/href="(https:\/\/dl\.direct-cloud\.[^"]+)"/i);
    if(!dc) return null;
    return resolveDirectCloud(decodeEntities(dc[1]), link);
  }
  // HubCloud drive page -> generate page (hubcloud.php)
  var h = await fetchText(decodeEntities(hub[1]), link.url, 25000);
  if(!h) return null;
  var gen = h.text.match(/href="(https:\/\/[^"]*hubcloud\.php[^"]*)"/i);
  if(!gen) return null;
  var fileNameM = h.text.match(/<title>([^<]+)<\/title>/i);
  var fileName = fileNameM ? decodeEntities(fileNameM[1]).trim() : "";
  // Generate page -> PixelServer link
  var g = await fetchText(decodeEntities(gen[1]), hub[1], 25000);
  if(!g) return null;
  var pix = g.text.match(/href="(https:\/\/pixel\.hubcloud\.[^"]+)"/i);
  if(!pix) return null;
  // PixelServer redirects to a landing page carrying the direct file in ?link=
  var p = await fetchText(decodeEntities(pix[1]), gen[1], 30000);
  if(!p) return null;
  var direct = null;
  var lm = p.url.match(/[?&]link=([^&]+)/);
  if(lm) direct = decodeURIComponent(lm[1]);
  if(!direct){
    var dm = p.text.match(/https:\/\/video-downloads\.googleusercontent\.com\/[^\s"'<>]+/);
    if(dm) direct = dm[0];
  }
  if(!direct || direct.indexOf("http")!==0) return null;
  return {url:direct, quality:link.quality, size:link.size, fileName:fileName};
}

async function resolveDirectCloud(dcUrl, link){
  var page = await fetchText(dcUrl, BASE+"/", 25000);
  if(!page) return null;
  var uidM = page.text.match(/data-uid="([^"]+)"/);
  var tokM = page.text.match(/data-token="([^"]+)"/);
  var fileNameM = page.text.match(/<title>([^<]+)<\/title>/i);
  if(!uidM || !tokM) return null;
  var origin = page.url.match(/^https:\/\/[^/]+/)[0];
  try{
    var r = await fetch(origin+"/action",{
      method:"POST",
      headers:{"User-Agent":UA,"Content-Type":"application/json; charset=UTF-8","X-Requested-With":"xmlhttprequest","Referer":page.url},
      body:JSON.stringify({type:"DOWNLOAD_GENERATE",payload:{uid:uidM[1],access_token:tokM[1]}}),
      signal:__timeoutSignal(25000)
    });
    if(!r.ok) return null;
    var d = await r.json();
    var direct = d && (d.download_url || (d.data && d.data.download_url));
    if(!direct || direct.indexOf("http")!==0) return null;
    return {url:direct, quality:link.quality, size:link.size, fileName:fileNameM?decodeEntities(fileNameM[1]).trim():""};
  }catch(_){ return null; }
}
async function getStreams(tmdbId, mediaType, season, episode){
  try{
    var isTv = mediaType==="tv"||mediaType==="series";
    var sNum = parseInt(season,10)||1, eNum = parseInt(episode,10)||1;
    var meta = await resolveMeta(tmdbId, isTv);
    if(!meta) return [];
    var search = await fetchText(BASE+"/?s="+encodeURIComponent(meta.title), BASE+"/", 20000);
    if(!search) return [];
    var posts = parseSearch(search.text)
      .map(function(p){ return {url:p.url,title:p.title,score:scorePost(p.title,meta,isTv,sNum)}; })
      .filter(function(p){ return p.score>=0; })
      .sort(function(a,b){ return b.score-a.score; });
    if(!posts.length) return [];
    var post = await fetchText(posts[0].url, BASE+"/", 20000);
    if(!post) return [];
    var links = parsePostLinks(post.text, isTv, sNum, eNum);
    if(!links.length) return [];
    var resolved = await Promise.all(links.map(function(l){ return resolveQuality(l); }));
    var seStr = isTv ? " S"+String(sNum).padStart(2,"0")+"E"+String(eNum).padStart(2,"0") : "";
    var rows=[];
    resolved.forEach(function(r){
      if(!r) return;
      var name=[meta.title,meta.year||"","SSRmovies",r.quality].filter(Boolean).join(" ")+seStr;
      var extM=r.fileName.match(/\.(mkv|mp4|avi)$/i);
      var title=[r.quality,"Hindi",r.size,extM?extM[1].toUpperCase():"",r.fileName].filter(Boolean).join(" \u2022 ");
      var nameDetails=["Hindi",r.size?r.size.replace(/([0-9.]+)\s*(GB|MB)/i,"$1 $2").toUpperCase():"",extM?extM[1].toUpperCase():"",r.fileName].filter(Boolean).join(" | ");
      if(nameDetails) name=name+" | "+nameDetails;
      rows.push({
        name:name, title:title, description:title, url:r.url, quality:r.quality,
        headers:{"User-Agent":UA},
        behaviorHints:{proxyHeaders:{request:{"User-Agent":UA}}},
        provider:"ssrmovies"
      });
    });
    return rows;
  }catch(_){ return []; }
}
if(typeof module!=="undefined"&&module.exports){ module.exports={getStreams:getStreams}; }
if(typeof globalThis!=="undefined"){ globalThis.getStreams=getStreams; }
if(typeof global!=="undefined"){ global.getStreams=getStreams; }

// PlugX emoji row format (PlavioHD style) — appended 2026-12-27
// PlugX emoji row format wrapper (PlavioHD style), appended per plug.
// SSRmovies replaced with manifest display name. Only real data already
// in name/title/row fields is used; missing lines are hidden.
;(function () {
  var PLUG = "SSRmovies";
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
