/* Uso sin internet y actualizaciones de la versión web */
'use strict';
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  const habia = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') r.update().catch(() => {}); });
  }).catch(() => {});
  // versión nueva: se recarga sola si nadie está usando la app; si no, queda para la próxima vez que se abra
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (habia && !SESION && !document.querySelector('input:focus')) location.reload(); });
}
