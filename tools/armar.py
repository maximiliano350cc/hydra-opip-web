#!/usr/bin/env python3
"""Arma la versión para iPhone (site/) a partir de los archivos de la app de Android. Uso: armar.py /ruta/opip-android VERSION"""
import sys,pathlib,shutil,hashlib,json
A=pathlib.Path(sys.argv[1])/'app/src/main/assets'; V=sys.argv[2]; S=pathlib.Path(__file__).resolve().parent.parent/'site'
shutil.rmtree(S,ignore_errors=True); shutil.copytree(A/'app',S); shutil.copytree(A/'vendor',S/'vendor')
def R(f,*pares):
    s=(S/f).read_text()
    for a,b in pares:
        assert a in s,(f,a); s=s.replace(a,b)
    (S/f).write_text(s)
R('js/certpdf.js',("'../vendor/","'vendor/"))
R('js/datos.js',("'android-'","'iphone-'"))
R('js/app.js',("Guardias · Android","Guardias · iPhone"),("window.HydraAndroid ? esc(HydraAndroid.version()) : 'de prueba'","'"+V+"'"),("Hace falta una sola vez en este teléfono.","${navigator.standalone === false ? '<b>Primero agregá la app a la pantalla de inicio</b> (Compartir → Agregar a inicio) y conectala desde ahí. ' : ''}Hace falta una sola vez en este teléfono."))
R('index.html',('<meta name="viewport" content="width=device-width, initial-scale=1">','''<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="HYDRA OPIP">
<meta name="theme-color" content="#06182b">
<link rel="manifest" href="manifest.json">
<link rel="apple-touch-icon" href="icon-180.png">'''),
 ('padding:10px 16px;display:flex;align-items:center;gap:10px}','padding:calc(10px + env(safe-area-inset-top)) 16px 10px;display:flex;align-items:center;gap:10px}'),
 ('overflow-x:clip;padding-bottom:84px}','overflow-x:clip;padding-bottom:calc(84px + env(safe-area-inset-bottom));-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent}'),
 ('backdrop-filter:blur(8px)','-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)'),
 ('<script src="js/app.js"></script>','<script src="js/app.js"></script>\n<script src="js/web.js"></script>'))
(S/'js/web.js').write_text("""/* Uso sin internet y actualizaciones de la versión web */
'use strict';
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
  // versión nueva: se recarga sola si nadie está usando la app; si no, queda para la próxima vez que se abra
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !SESION && !document.querySelector('input:focus')) location.reload(); });
}
""")
from PIL import Image
im=Image.open(pathlib.Path(sys.argv[3])).convert('RGBA')
for n in (180,192,512):
    f=Image.new('RGB',(n,n),'#ffffff'); i=im.resize((n,n),Image.LANCZOS); f.paste(i,(0,0),i); f.save(S/f'icon-{n}.png')
(S/'manifest.json').write_text(json.dumps({'name':'HYDRA OPIP','short_name':'HYDRA OPIP','start_url':'./','scope':'./','display':'standalone','background_color':'#06182b','theme_color':'#06182b','lang':'es','icons':[{'src':f'icon-{n}.png','sizes':f'{n}x{n}','type':'image/png'} for n in (192,512)]},ensure_ascii=False))
fs=sorted(str(f.relative_to(S)) for f in S.rglob('*') if f.is_file() and f.name!='LICENSE')
h=hashlib.sha256(b''.join((S/f).read_bytes() for f in fs)).hexdigest()[:10]
(S/'sw.js').write_text("const C='opip-"+h+"';\nconst F="+json.dumps(['./']+['./'+f for f in fs])+""";
self.addEventListener('install',(e)=>e.waitUntil(caches.open(C).then((c)=>c.addAll(F.map((u)=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',(e)=>e.waitUntil(caches.keys().then((k)=>Promise.all(k.filter((x)=>x.startsWith('opip-')&&x!==C).map((x)=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',(e)=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
  e.respondWith(caches.open(C).then((c)=>c.match(e.request,{ignoreSearch:true}).then((r)=>r||fetch(e.request).then((n)=>{if(n.ok)c.put(e.request,n.clone());return n;}))));});
""")
print(h,len(fs),'archivos')
