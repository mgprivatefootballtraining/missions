/* Missions service worker — v5
   Strategy: never serve a stale app shell.
   - install: skipWaiting + precache (bypassing the HTTP cache)
   - activate: delete every older cache, claim open clients
   - page navigations: network-first, no-store, 4s timeout, cache fallback
   - version.json: network only
   - other assets: cache-first with a background refresh
*/
var VERSION = 'v5';
var CACHE = 'missions-' + VERSION;
var ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png',
              './icon-192.png', './icon-512.png', './icon-512-maskable.png'];

self.addEventListener('install', function(e){
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE).then(function(c){
      return Promise.all(ASSETS.map(function(u){
        return fetch(new Request(u, {cache:'reload'})).then(function(r){
          if(r && (r.ok || r.type === 'opaque')) return c.put(u, r);
        }).catch(function(){});
      }));
    }).catch(function(){})
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE; }).map(function(k){
        return caches.delete(k);
      }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('message', function(e){
  var d = e.data;
  if(d === 'skip-waiting' || (d && d.type === 'SKIP_WAITING')){ self.skipWaiting(); }
});

function offlinePage(){
  return new Response(
    '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Missions</title>' +
    '<style>body{font:16px/1.6 -apple-system,Tahoma,Arial,sans-serif;color:#251f21;padding:40px 24px;text-align:center}</style>' +
    '</head><body><h1>مفيش نت</h1><p>افتح التطبيق تاني لما النت يرجع.</p></body></html>',
    {status: 503, headers: {'Content-Type': 'text/html; charset=utf-8'}}
  );
}

function shellFallback(){
  return caches.match('./index.html').then(function(r){
    return r || caches.match('./');
  }).then(function(r){
    return r || offlinePage();
  });
}

function networkFirst(req){
  return new Promise(function(resolve){
    var settled = false;
    var timer = setTimeout(function(){
      if(settled) return;
      settled = true;
      shellFallback().then(resolve);
    }, 4000);

    fetch(req, {cache: 'no-store'}).then(function(res){
      if(settled) return;
      settled = true;
      clearTimeout(timer);
      if(res && res.ok){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put('./index.html', copy); }).catch(function(){});
      }
      resolve(res);
    }).catch(function(){
      if(settled) return;
      settled = true;
      clearTimeout(timer);
      shellFallback().then(resolve);
    });
  });
}

function cacheFirstUpdate(req){
  return caches.match(req).then(function(hit){
    var net = fetch(req).then(function(res){
      if(res && res.ok){
        var copy = res.clone();
        caches.open(CACHE).then(function(c){ c.put(req, copy); }).catch(function(){});
      }
      return res;
    });
    return hit || net.catch(function(){ return offlinePage(); });
  });
}

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;

  var url;
  try{ url = new URL(req.url); }catch(err){ return; }
  if(url.origin !== self.location.origin) return;

  if(/\/version\.json$/.test(url.pathname)){
    e.respondWith(
      fetch(req, {cache: 'no-store'}).catch(function(){
        return caches.match(req).then(function(r){ return r || new Response('{}', {status: 504, headers: {'Content-Type': 'application/json'}}); });
      })
    );
    return;
  }

  var accept = req.headers.get('accept') || '';
  if(req.mode === 'navigate' || accept.indexOf('text/html') >= 0){
    e.respondWith(networkFirst(req));
    return;
  }

  e.respondWith(cacheFirstUpdate(req));
});
