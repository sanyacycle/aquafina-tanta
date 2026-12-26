/* أكوافينا طنطا — PWA: كاش أوفلاين لهيكل التطبيق + تنبيهات المتصفح */
var CACHE = "aquafina-tanta-2026-12-26-19";
var SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.svg", "./icon-512.svg", "./icon-180.svg", "./favicon.svg"];
self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});
self.addEventListener("fetch", function(e){
  var req = e.request;
  if(req.method !== "GET") return;
  var url = new URL(req.url);
  if(url.origin !== self.location.origin) return; /* الباك إند والخطوط من الشبكة دايمًا */
  if(url.pathname.endsWith("/version.json")) return; /* فحص النسخة من الشبكة دايمًا */
  if(req.mode === "navigate"){
    /* الشبكة أولًا عشان أحدث نسخة، والكاش لو النت قطع */
    e.respondWith(fetch(req).then(function(res){
      var copy = res.clone();
      caches.open(CACHE).then(function(c){ c.put("./index.html", copy); });
      return res;
    }).catch(function(){ return caches.match("./index.html"); }));
    return;
  }
  e.respondWith(caches.match(req).then(function(hit){
    var net = fetch(req).then(function(res){
      if(res && res.ok){ var copy = res.clone(); caches.open(CACHE).then(function(c){ c.put(req, copy); }); }
      return res;
    }).catch(function(){ return hit; });
    return hit || net;
  }));
});
self.addEventListener("notificationclick", function(e){
  e.notification.close();
  e.waitUntil(clients.matchAll({ type:"window", includeUncontrolled:true }).then(function(list){
    for(var i=0;i<list.length;i++){ if("focus" in list[i]) return list[i].focus(); }
    if(clients.openWindow) return clients.openWindow("./");
  }));
});

/* Web Push من الباك إند (من غير حمولة): نجيب آخر عطل ونعرضه،
   فالتنبيه يوصل والموبايل مقفول والتطبيق مش مفتوح خالص. */
var PUSH_BACKEND = "https://script.google.com/macros/s/AKfycbyMCDy9HwnAzw2CunQrRSGze_6c8hdyfb0ZT2-7d0CXM0YIKfVyIgH7Qct9uXqLdBAZ/exec";
self.addEventListener("push", function(e){
  e.waitUntil(
    fetch(PUSH_BACKEND, { method:"POST", headers:{ "Content-Type":"text/plain;charset=utf-8" },
      body: JSON.stringify({ action:"list", limit:5, actorName:"مراقب التنبيهات", actorRole:"مراقب سيستم" }) })
    .then(function(r){ return r.json(); })
    .then(function(d){
      var items = (d && (d.items || d.records)) || [];
      var f = items[0] || {};
      var title = f.open ? ("عطل جديد — " + (f.line || "")) : ("اشتغلنا — " + (f.line || ""));
      var body = ((f.machine || "") + " — " + (f.fault || "")).trim();
      return self.registration.showNotification(title || "أكوافينا طنطا", {
        body: body || "فيه عطل جديد، افتح التطبيق",
        tag: "aquafina-fault-" + (f.id || Date.now()), renotify: true,
        icon: "./icon-192.svg", badge: "./icon-192.svg", vibrate: [400,150,400,150,600]
      });
    })
    .catch(function(){
      return self.registration.showNotification("أكوافينا طنطا — عطل جديد", {
        body: "فيه عطل جديد، افتح التطبيق", tag: "aquafina-fault", renotify: true,
        icon: "./icon-192.svg", vibrate: [400,150,400,150,600]
      });
    })
  );
});
