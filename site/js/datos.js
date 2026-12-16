/* Datos: Dropbox directo, usuarios del programa y cambios pendientes.
   Lee movil/datos_movil.json (lo arma la PC) y escribe movil/cambios_<equipo>.json, que cualquier PC incorpora sola. */
'use strict';
const COLS = ['terminales', 'opips', 'certTipos', 'certificados', 'guardias', 'servicios', 'licencias', 'alertas'];
const PCOLS = [...COLS, 'registro'];
const LS = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('ho_' + k)); localStorage.setItem('ho_' + k, JSON.stringify(v)); } catch (e) { return null; } return undefined; };
const CFG = Object.assign({ carpeta: '', equipo: 'iphone-' + Math.random().toString(36).slice(2, 8) }, LS('cfg') || {});
const guardarCfg = () => LS('cfg', CFG);
guardarCfg();

/* ---------- Dropbox (OAuth con PKCE: la app nunca ve la contraseña de Dropbox) ---------- */
const APP_KEY = 'usot2sia4tcj3ud'; // identificador público de la app de Dropbox que ya usa Hydra; no es un secreto
const error = (code, message) => Object.assign(new Error(message || code), { code });
const DBX = {
  tk: LS('tk') || {}, ver: LS('ver'),
  conectado() { return !!this.tk.refresh; },
  guardar() { LS('tk', this.tk); },
  autorizar() {
    const b64 = (u) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    this.ver = b64(crypto.getRandomValues(new Uint8Array(48))); LS('ver', this.ver); // se guarda: Android puede cerrar la app mientras está el navegador
    const ch = b64(HCrypto.sha256(new TextEncoder().encode(this.ver)));
    const u = 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: APP_KEY, response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', token_access_type: 'offline' });
    if (window.HydraAndroid) HydraAndroid.abrir(u); else window.open(u, '_blank');
  },
  async pedirToken(p) {
    let r;
    try { r = await fetch('https://api.dropboxapi.com/oauth2/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: APP_KEY, ...p }).toString() }); } catch (e) { throw error('red'); }
    if (!r.ok) throw error(r.status === 400 || r.status === 401 ? 'permiso' : 'servidor');
    const j = await r.json();
    if (j.refresh_token) this.tk.refresh = j.refresh_token;
    this.tk.access = j.access_token; this.tk.exp = Date.now() + (j.expires_in || 14400) * 1000; this.guardar();
  },
  async codigo(c) { await this.pedirToken({ code: c.trim(), grant_type: 'authorization_code', code_verifier: this.ver }); this.ver = null; LS('ver', null); },
  async llamar(url, opts, otra) {
    if (!this.conectado()) throw error('permiso');
    if (!this.tk.access || this.tk.exp < Date.now() + 60000) await this.pedirToken({ refresh_token: this.tk.refresh, grant_type: 'refresh_token' });
    let r;
    try { r = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: 'Bearer ' + this.tk.access } }); } catch (e) { throw error('red'); }
    if (r.status === 401 && !otra) { this.tk.access = ''; return this.llamar(url, opts, true); }
    if (r.status === 429 && !otra) { await new Promise((s) => setTimeout(s, Math.min(20, Number(r.headers.get('Retry-After')) || 3) * 1000)); return this.llamar(url, opts, true); }
    if (r.ok) return r;
    const t = await r.text();
    if (r.status === 401) throw error('permiso');
    if (r.status === 409) throw error(/not_found/.test(t) ? 'no_existe' : /conflict/.test(t) ? 'conflicto' : /insufficient_space/.test(t) ? 'espacio' : 'rechazado', t.slice(0, 160));
    throw error('servidor', String(r.status));
  },
  async api(ruta, body) { return (await this.llamar('https://api.dropboxapi.com/2/' + ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json(); },
  arg: (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0')),
  async bajar(path) {
    const r = await this.llamar('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': this.arg({ path }) } });
    try { return await r.json(); } catch (e) { throw error('formato'); }
  },
  async subir(path, datos, { modo = 'overwrite', rev, renombrar = false } = {}) {
    const mode = rev ? { '.tag': 'update', update: rev } : modo;
    return (await this.llamar('https://content.dropboxapi.com/2/files/upload', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'Dropbox-API-Arg': this.arg({ path, mode, autorename: renombrar, mute: true }) }, body: datos instanceof Blob ? datos : new Blob([datos]) })).json();
  },
  async lista(path) {
    let r = await this.api('files/list_folder', { path }), e = r.entries;
    while (r.has_more) { r = await this.api('files/list_folder/continue', { cursor: r.cursor }); e = e.concat(r.entries); }
    return e.filter((x) => x['.tag'] === 'file');
  },
  meta(path) { return this.api('files/get_metadata', { path }); },
  /** Carpetas que tienen la base del programa, la más reciente primero */
  async carpetas() {
    const r = await this.api('files/search_v2', { query: 'hydra_opip.json', options: { filename_only: true, max_results: 50 } });
    return (r.matches || []).map((m) => m.metadata && m.metadata.metadata).filter((m) => m && m['.tag'] === 'file' && m.name.toLowerCase() === 'hydra_opip.json')
      .sort((a, b) => String(b.server_modified).localeCompare(String(a.server_modified))).map((m) => ({ ruta: m.path_display.replace(/\/[^/]+$/, ''), fecha: m.server_modified }));
  },
};
const ERR = {
  red: 'Sin internet.', permiso: 'Hay que volver a conectar Dropbox.', servidor: 'Dropbox no responde. Probá de nuevo en un momento.',
  no_existe: 'No se encontró el archivo en Dropbox.', formato: 'El archivo de Dropbox no se puede leer. Puede estar a medio sincronizar.', espacio: 'Dropbox está lleno.',
  sin_movil: 'La PC todavía no preparó los datos para el celular. Abrí HYDRA OPIP en una PC.',
};
const errTxt = (e) => ERR[e && e.code] || 'Algo falló: ' + ((e && e.message) || e);

/* ---------- Usuarios: los mismos de la PC (hydra_usuarios.json) ---------- */
let SESION = null;
const USU = {
  norm: (s) => String(s || '').normalize('NFC').trim().toLowerCase(),
  hex: (u) => [...u].map((b) => b.toString(16).padStart(2, '0')).join(''),
  bytes: (h) => new Uint8Array((h.match(/../g) || []).map((x) => parseInt(x, 16))),
  async resumir(clave, sal) { return this.hex(await HCrypto.scryptAsync(new TextEncoder().encode(String(clave).normalize('NFC')), this.bytes(sal), { N: 32768, r: 8, p: 1, dkLen: 32, maxmem: 128 * 1024 * 1024 })); },
  async coincide(clave, c) {
    const a = await this.resumir(clave, (c && c.sal) || '00'.repeat(16)), b = (c && c.resumen) || '';
    let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0);
    return d === 0;
  },
  vivos: () => ((LS('usuarios') || {}).lista || []).filter((u) => !u.deleted),
  /** Trae la lista si cambió. Sin internet sirve la última bajada. */
  async traer() {
    const ruta = CFG.carpeta + '/hydra_usuarios.json', g = LS('usuarios') || {};
    let m;
    try { m = await DBX.meta(ruta); } catch (e) { if (e.code === 'no_existe') { LS('usuarios', { lista: [] }); return; } if (e.code === 'red' && g.lista) return; throw e; }
    if (m.rev === g.rev) return;
    const j = await DBX.bajar(ruta);
    if (!Array.isArray(j.usuarios)) throw error('formato');
    LS('usuarios', { rev: m.rev, lista: j.usuarios });
  },
  publico: (u) => ({ id: u.id, usuario: u.usuario, nombre: u.nombre, rol: u.rol }),
  async ingresar(usuario, clave) {
    const f = LS('fallos') || { n: 0, hasta: 0 }, s = Math.ceil((f.hasta - Date.now()) / 1000);
    if (s > 0) throw new Error(`Demasiados intentos. Esperá ${s} segundos.`);
    const c = this.vivos().filter((u) => this.norm(u.usuario) === this.norm(usuario));
    let ok = null;
    for (const u of c.length ? c : [null]) if (await this.coincide(clave, u && u.clave) && u) { ok = u; break; }
    if (!ok) {
      f.n++; if (f.n >= 5) f.hasta = Date.now() + Math.min(300, 30 * 2 ** (f.n - 5)) * 1000; LS('fallos', f);
      throw new Error('Usuario o contraseña incorrectos.');
    }
    LS('fallos', { n: 0, hasta: 0 });
    if (ok.activo === false) throw new Error('Este usuario está desactivado. Hablá con el administrador.');
    return ok;
  },
  validar(clave, usuario) {
    if (clave.length < 8) return 'La contraseña tiene que tener al menos 8 caracteres.';
    if (clave.length > 200) return 'La contraseña es demasiado larga.';
    return this.norm(clave) === this.norm(usuario) ? 'La contraseña no puede ser igual al usuario.' : null;
  },
  /** Cambia la contraseña sobre la última versión del archivo, sin pisar lo que otro haya cambiado */
  async cambiar(id, clave) {
    for (let i = 0; i < 3; i++) {
      LS('usuarios', { ...(LS('usuarios') || {}), rev: '' }); await this.traer();
      const g = LS('usuarios'), lista = g.lista, k = lista.findIndex((u) => u.id === id && !u.deleted);
      if (!g.rev) throw error('red');
      if (k < 0 || lista[k].activo === false) throw new Error('Este usuario ya no está activo.');
      const e = this.validar(clave, lista[k].usuario); if (e) throw new Error(e);
      if (await this.coincide(clave, lista[k].clave)) throw new Error('Elegí una contraseña distinta de la anterior.');
      const sal = this.hex(crypto.getRandomValues(new Uint8Array(16)));
      lista[k] = { ...lista[k], clave: { sal, resumen: await this.resumir(clave, sal) }, debeCambiar: false, updatedAt: Math.max(Date.now(), (lista[k].updatedAt || 0) + 1) };
      try {
        const r = await DBX.subir(CFG.carpeta + '/hydra_usuarios.json', JSON.stringify({ formato: 'hydra-usuarios-1', usuarios: lista }, null, 1), { rev: g.rev });
        LS('usuarios', { rev: r.rev, lista }); return lista[k];
      } catch (x) { if (x.code !== 'conflicto') throw x; }
    }
    throw new Error('Otro equipo está cambiando los usuarios. Probá de nuevo.');
  },
};

/* ---------- Datos y cambios ---------- */
let D = null, BASE = null;                    // D = resumen de la PC + cambios de todos los celulares
let OTROS = [];                               // cambios de otros celulares que ninguna PC incorporó todavía
let PEND = LS('pend') || {};                  // cambios de este celular: {col: {id: registro}}
const MIO = () => `cambios_${CFG.equipo}.json`;
const todosPend = () => PCOLS.flatMap((c) => Object.values(PEND[c] || {}));

function mezclar(db, col, recs) {
  const m = new Map((db[col] || []).map((r) => [r.id, r]));
  for (const r of recs) { if (!r || !r.id) continue; const c = m.get(r.id); if (!c || (r.updatedAt || 0) >= (c.updatedAt || 0)) m.set(r.id, r); }
  db[col] = [...m.values()];
}
function sumarCambios(db) {
  for (const c of PCOLS) { for (const o of OTROS) mezclar(db, c, o[c] || []); mezclar(db, c, Object.values(PEND[c] || {})); }
  return db;
}
function rearmar() { D = BASE ? sumarCambios({ ...BASE }) : null; }

/** Borra de pendientes lo que una PC ya incorporó. archivado = el archivo ya no está en "movil". */
function limpiarPend(archivado) {
  const sub = LS('sub');
  for (const c of PCOLS) for (const [id, r] of Object.entries(PEND[c] || {})) {
    const srv = (BASE[c] || []).find((x) => x.id === id);
    // el resumen no trae borrados, registro ni personal inactivo: esos se dan por incorporados si la PC se llevó el archivo y rehízo el resumen
    if (srv ? (srv.updatedAt || 0) >= (r.updatedAt || 0) : archivado && sub && r.updatedAt <= sub.hasta && BASE.generado > sub.t) delete PEND[c][id];
  }
  LS('pend', PEND);
}

let cargando = null;
const CAMBIOS = new Map(); // rev → contenido
function cargar() { if (!cargando) cargando = _cargar().finally(() => { cargando = null; }); return cargando; }
async function _cargar() {
  const d = CFG.carpeta + '/movil';
  let lista;
  try { lista = await DBX.lista(d); } catch (e) { throw e.code === 'no_existe' ? error('sin_movil') : e; }
  const dm = lista.find((f) => f.name === 'datos_movil.json'); if (!dm) throw error('sin_movil');
  if (!BASE || LS('rev') !== dm.rev) {
    const j = await DBX.bajar(dm.path_lower); if (j.formato !== 'hydra-movil-1') throw error('formato');
    BASE = j; LS('cache', j); LS('rev', dm.rev);
  }
  OTROS = [];
  for (const f of lista.filter((x) => /^cambios_.*\.json$/i.test(x.name) && x.name !== MIO())) {
    try { if (!CAMBIOS.has(f.rev)) CAMBIOS.set(f.rev, ((await DBX.bajar(f.path_lower)) || {}).cambios || {}); OTROS.push(CAMBIOS.get(f.rev)); } catch (e) { if (e.code === 'red') throw e; }
  }
  limpiarPend(!lista.some((x) => x.name === MIO()));
  // si una PC se llevó el archivo pero no guardó algo, se vuelve a mandar
  const sub = LS('sub');
  if (sub && !lista.some((x) => x.name === MIO()) && BASE.generado > sub.t + 60000 && todosPend().length) LS('sub', null);
  rearmar();
}
async function subirCambios() {
  const t = todosPend(), sub = LS('sub');
  const hasta = Math.max(0, ...t.map((r) => r.updatedAt || 0));
  if (!t.length || (sub && hasta <= sub.hasta)) return false;
  const cambios = {}; for (const c of PCOLS) cambios[c] = Object.values(PEND[c] || {});
  const ahora = Date.now();
  await DBX.subir(`${CFG.carpeta}/movil/${MIO()}`, JSON.stringify({ equipo: CFG.equipo, usuario: SESION ? SESION.nombre : '', enviado: ahora, cambios }));
  LS('sub', { hasta, t: ahora });
  return true;
}
function anotar(col, rec) { (PEND[col] = PEND[col] || {})[rec.id] = rec; }
function cambio(col, rec, accion) {
  rec.updatedAt = Date.now(); rec.updatedBy = SESION.nombre; anotar(col, rec);
  if (accion) anotar('registro', { id: 'lg_m' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), ts: Date.now(), updatedAt: Date.now(), usuario: SESION.nombre, accion: accion + ' (celular)' });
  LS('pend', PEND); rearmar();
}

/** Base completa (unos 4 MB): hace falta para cargar certificados y para calcular fracciones de vacaciones */
let REVC = null;
async function baseCompleta(fresca) {
  if (PC.S.db && !fresca) return PC.S.db;
  const m = await DBX.meta(CFG.carpeta + '/hydra_opip.json');
  if (!PC.S.db || m.rev !== REVC) { PC.S.db = await DBX.bajar(m.path_lower); REVC = m.rev; }
  PC.S.cfg = { userName: SESION.nombre };
  return sumarCambios(PC.S.db);
}
/** Pasa a pendientes todo lo que el núcleo de la PC tocó desde t0 */
function recogerCambios(t0) {
  let n = 0;
  for (const c of ['certificados', 'opips', 'terminales', 'registro']) for (const r of PC.S.db[c] || []) if ((r.updatedAt || 0) >= t0) { anotar(c, r); n++; }
  LS('pend', PEND); rearmar(); return n;
}
