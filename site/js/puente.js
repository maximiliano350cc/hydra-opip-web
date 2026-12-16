/* Puente: el núcleo de la PC (core.js, view-certcarga.js) trabaja acá sobre la base completa bajada de Dropbox */
'use strict';
const PC = { S, live, byId, opById, opName, terName, opt, optsOpips, vacTexto, licObs, anioVac, fraccionVac };
function persist() {}                 // en el celular guarda datos.js
function toast(m, err) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), err ? 5000 : 2600); }
const ELEGIDOS = new Map();           // PDF elegidos: ruta inventada → File
window.api = {
  certLeer: async (ruta) => {
    const f = ELEGIDOS.get(ruta);
    if (f.size > 25 * 1024 * 1024) throw new Error('El archivo es demasiado grande');
    const b = new Uint8Array(await f.arrayBuffer());
    if (!new TextDecoder('latin1').decode(b.subarray(0, 1024)).includes('%PDF-')) throw new Error('El archivo no es un PDF');
    return b;
  },
  // mismo lugar y mismo nombre que usa la PC: adjuntos/certificados-PERSONA/PERSONA - fecha_archivo.pdf
  certAdjuntar: async ({ ruta, subdir, prefix }) => {
    const limpio = (s) => String(s).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
    const f = ELEGIDOS.get(ruta), d = new Date(), z = (n) => String(n).padStart(2, '0');
    const sello = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}_${z(d.getHours())}-${z(d.getMinutes())}-${z(d.getSeconds())}`;
    const ext = (/\.pdf$/i.exec(f.name) || ['.pdf'])[0], base = f.name.replace(/\.pdf$/i, '');
    const pedido = `${limpio(subdir)}/${limpio(`${prefix} - ${sello}_${base}${ext}`)}`;
    const raiz = `${CFG.carpeta}/adjuntos/`;
    const r = await DBX.subir(raiz + pedido, f, { modo: 'add', renombrar: true });
    return { rel: pedido.slice(0, pedido.lastIndexOf('/') + 1) + r.name, nombre: f.name };
  },
};
