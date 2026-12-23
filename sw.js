/* أكوافينا طنطا — عرض تنبيهات المتصفح بس، من غير تخزين مؤقت للصفحات */
self.addEventListener("install", function(e){ self.skipWaiting(); });
self.addEventListener("activate", function(e){ e.waitUntil(self.clients.claim()); });
self.addEventListener("notificationclick", function(e){
  e.notification.close();
  e.waitUntil(clients.matchAll({ type:"window", includeUncontrolled:true }).then(function(list){
    for(var i=0;i<list.length;i++){ if("focus" in list[i]) return list[i].focus(); }
    if(clients.openWindow) return clients.openWindow("./");
  }));
});
