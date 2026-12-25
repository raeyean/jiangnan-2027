// 离线缓存：网页、资料和景点照片在安装时先存好；地图底图、酒店照片看过一次就存起来。
// 网页和资料先走网络（有网时拿到最新版本），没网或网络太慢时用缓存。改版后把 VERSION 加一。
// 只在网上版本运行：行程内容加密在 vault.json 里，由 gate.js 用密码解开（见 tools/build-site.mjs）。
const VERSION = "v11";
const CORE = `jiangnan-core-${VERSION}`, RUNTIME = "jiangnan-runtime";
const PRECACHE = [
  "./", "index.html", "app.css", "gate.js", "vault.json", "manifest.webmanifest",
  "lib/leaflet.css", "lib/leaflet.js",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  ...["airport", "bund", "dongpo", "dongzha", "duanqiao", "hefang", "leifeng", "lingyin", "longjingcha", "longjingcun", "longjingxia",
    "muxin", "nanjinglu", "pingjiang", "qingtuan_sh", "qingtuan_sz", "santan", "shantang", "shmuseum_east",
    "sumian", "szmuseum", "taiziwan", "wangshi", "wukang", "xiefen", "xizha", "yuyuan", "zhiwei", "zhuozheng"].map(k => `images/${k}.jpg`)
];
const CACHE_FIRST_HOSTS = /(^|\.)autonavi\.com$|(^|\.)tripcdn\.com$|(^|\.)agoda\.net$/;

self.addEventListener("install", e => {
  // no-cache：向服务器核对过才存。GitHub Pages 会让浏览器把文件存 10 分钟，不核对就可能存到旧版
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE.map(u => new Request(u, {cache: "no-cache"})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("jiangnan-core-") && k !== CORE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

// 在中国连 GitHub 可能很慢：等 3 秒没回应就先用存好的，新的在背景继续下载，下次打开就是新的。
// 等过一次之后，一分钟内其他文件不再各等 3 秒；只要有一个文件连得上就恢复正常
const PATIENCE = 3000;
let slowUntil = 0;
const networkFirst = e => {
  const req = e.request, nav = req.mode === "navigate";
  const net = fetch(req.url, {cache: "no-cache"}).then(async res => {
    if (res.ok) await (await caches.open(CORE)).put(req, res.clone());
    return res;
  });
  e.waitUntil(net.then(() => { slowUntil = 0; }, () => {}));
  const giveUp = new Promise(r => setTimeout(r, Date.now() < slowUntil ? 0 : PATIENCE));
  return Promise.race([net, giveUp]).catch(() => {}).then(async res => {
    if (res) return res;
    const saved = (await caches.match(req, {ignoreSearch: nav})) || (nav && await caches.match("index.html"));
    if (saved) slowUntil = Date.now() + 60000;
    return saved || net;
  });
};
const cacheFirst = async req => {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") (await caches.open(RUNTIME)).put(req, res.clone());
  return res;
};

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    e.respondWith(/\.(jpg|png)$/.test(url.pathname) ? cacheFirst(req) : networkFirst(e));
  } else if (CACHE_FIRST_HOSTS.test(url.hostname)) {
    e.respondWith(cacheFirst(req));
  } else if (url.hostname === "api.open-meteo.com") {
    e.respondWith(fetch(req).then(async res => { if (res.ok) (await caches.open(RUNTIME)).put(req, res.clone()); return res; }, () => caches.match(req)));
  }
});
