const C='opip-c8eb04fd66';
const F=["./", "./archivo-latin-800-normal.woff2", "./ibm-plex-sans-latin-400-normal.woff2", "./ibm-plex-sans-latin-600-normal.woff2", "./icon-180.png", "./icon-192.png", "./icon-512.png", "./icon.png", "./index.html", "./js/app.js", "./js/certpdf.js", "./js/core.js", "./js/datos.js", "./js/hcrypto.js", "./js/puente.js", "./js/reglas.js", "./js/semana.js", "./js/view-certcarga.js", "./js/web.js", "./manifest.json", "./vendor/pdfjs/pdf.min.mjs", "./vendor/pdfjs/pdf.worker.min.mjs"];
self.addEventListener('install',(e)=>e.waitUntil(caches.open(C).then((c)=>c.addAll(F.map((u)=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((k)=>Promise.all(k.filter((x)=>x.startsWith('opip-')&&x!==C).map((x)=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',(e)=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(caches.open(C).then((c)=>c.match(e.request,{ignoreSearch:true}).then((r)=>r||fetch(e.request).then((n)=>{if(n.ok)c.put(e.request,n.clone());return n;}))));});
