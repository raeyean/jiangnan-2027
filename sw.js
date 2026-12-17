// 离线缓存：网页、资料和景点照片在安装时先存好；地图底图、酒店照片看过一次就存起来。
// 网页和资料先走网络（有网时拿到最新版本），没网时用缓存。改版后把 VERSION 加一。
// 只在网上版本运行：行程内容加密在 vault.json 里，由 gate.js 用密码解开（见 tools/build-site.mjs）。
const VERSION = "v4";
const CORE = `jiangnan-core-${VERSION}`, RUNTIME = "jiangnan-runtime";
const PRECACHE = [
  "./", "index.html", "app.css", "gate.js", "vault.json", "manifest.webmanifest",
  "lib/leaflet.css", "lib/leaflet.js", "images/credits.js",
  "icons/icon-180.png", "icons/icon-192.png", "icons/icon-512.png",
  ...["airport", "bund", "cuyu", "dongpo", "dongzha", "duanqiao", "hefang", "leifeng", "lingyin", "longjingcha", "longjingcun", "longjingxia",
    "louwailou", "muxin", "nanjinglu", "pingjiang", "qingtuan_sh", "qingtuan_sz", "santan", "shantang", "shengjian", "shmuseum_east", "sudi",
    "sumian", "szmuseum", "taiziwan", "wangshi", "wukang", "xiefen", "xizha", "yuyuan", "zhiwei", "zhuozheng"].map(k => `images/${k}.jpg`)
];
const CACHE_FIRST_HOSTS = /(^|\.)autonavi\.com$|(^|\.)tripcdn\.com$|(^|\.)agoda\.net$/;

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CORE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith("jiangnan-core-") && k !== CORE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

const networkFirst = async req => {
  try {
    const res = await fetch(req);
    if (res.ok) (await caches.open(CORE)).put(req, res.clone());
    return res;
  } catch (err) {
    return (await caches.match(req, {ignoreSearch: req.mode === "navigate"})) || (req.mode === "navigate" ? caches.match("index.html") : Promise.reject(err));
  }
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
    e.respondWith(/\.(jpg|png)$/.test(url.pathname) ? cacheFirst(req) : networkFirst(req));
  } else if (CACHE_FIRST_HOSTS.test(url.hostname)) {
    e.respondWith(cacheFirst(req));
  } else if (url.hostname === "api.open-meteo.com") {
    e.respondWith(fetch(req).then(async res => { if (res.ok) (await caches.open(RUNTIME)).put(req, res.clone()); return res; }, () => caches.match(req)));
  }
});
