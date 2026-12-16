/* HYDRA OPIP - núcleo del frontend: estado, utilidades, persistencia, modales */
'use strict';

const S = {
  db: null,
  cfg: null,
  info: null,
  view: 'dashboard',
  periodo: null, // {desde:'YYYY-MM-DD', hasta:'YYYY-MM-DD'}
  charts: [],
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let _n = 0;
const uid = (p) => `${p}_${Date.now().toString(36)}${(_n++).toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/* ---------- Fechas ---------- */
const pad = (n) => String(n).padStart(2, '0');
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDate = (s) => { if (!s) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const parseDT = (s) => { if (!s) return null; const d = new Date(s.length <= 10 ? s + 'T00:00' : s); return isNaN(d) ? null : d; };
const todayIso = () => isoDate(new Date());
const addDays = (iso, n) => { const d = parseDate(iso); d.setDate(d.getDate() + n); return isoDate(d); };
const fmtD = (s) => { if (!s) return '—'; const d = parseDate(s); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const fmtDT = (s) => { const d = parseDT(s); if (!d) return '—'; return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const DIAS = ['DOM', 'LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const daysBetween = (a, b) => Math.round((parseDate(b) - parseDate(a)) / 86400000);
const dateRange = (desde, hasta) => { const out = []; let d = desde; while (d <= hasta) { out.push(d); d = addDays(d, 1); } return out; };
const num = (v, dec = 1) => (v == null || isNaN(v) ? '—' : Number(v).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: dec }));

/** Período de guardia: del día "inicio" de un mes al día anterior del mes siguiente (ej. 26 al 25). */
function periodoDe(isoRef, inicio) {
  inicio = Number(inicio || 1);
  const d = parseDate(isoRef);
  let y = d.getFullYear(), m = d.getMonth();
  if (inicio > 1 && d.getDate() < inicio) { m -= 1; if (m < 0) { m = 11; y -= 1; } }
  const desde = new Date(y, m, inicio);
  const hasta = new Date(y, m + 1, inicio - 1 || 0);
  if (inicio === 1) hasta.setTime(new Date(y, m + 1, 0).getTime());
  return { desde: isoDate(desde), hasta: isoDate(hasta) };
}
function periodoLabel(p) {
  const a = parseDate(p.desde), b = parseDate(p.hasta);
  if (a.getMonth() === b.getMonth()) return `${MESES[a.getMonth()]} ${a.getFullYear()}`;
  return `${pad(a.getDate())} ${MESES[a.getMonth()].slice(0, 3)} – ${pad(b.getDate())} ${MESES[b.getMonth()].slice(0, 3)} ${b.getFullYear()}`;
}
function shiftPeriodo(p, dir) {
  const inicio = S.db.ajustes.inicioPeriodo || 1;
  const ref = parseDate(p.desde);
  ref.setMonth(ref.getMonth() + dir);
  return periodoDe(isoDate(ref), inicio);
}

/* ---------- Acceso a datos ---------- */
const live = (col) => (S.db[col] || []).filter((r) => !r.deleted);
const byId = (col, id) => (S.db[col] || []).find((r) => r.id === id && !r.deleted);
const terminales = (incluirInternos = true) => live('terminales').filter((t) => t.activo !== false && (incluirInternos || t.tipo !== 'interno')).sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99));
const terName = (id) => byId('terminales', id)?.codigo || '—';
const opName = (o) => (o ? `${o.apellido}${o.nombre ? ' ' + o.nombre : ''}` : '—');
const opShort = (o) => (o ? o.apellido + (live('opips').filter((x) => x.apellido === o.apellido).length > 1 && o.nombre ? ' ' + o.nombre[0] + '.' : '') : '—');
const opById = (id) => byId('opips', id);
const opipsActivos = () => live('opips').filter((o) => o.estado === 'Activo').sort((a, b) => opName(a).localeCompare(opName(b)));

function upsert(col, rec, accion) {
  rec.updatedAt = Date.now();
  rec.updatedBy = S.cfg?.userName || '';
  const arr = S.db[col] || (S.db[col] = []);
  const i = arr.findIndex((r) => r.id === rec.id);
  if (i >= 0) arr[i] = rec; else arr.push(rec);
  if (accion) log(accion);
  persist();
  return rec;
}
function softDelete(col, id, accion) {
  const r = (S.db[col] || []).find((x) => x.id === id);
  if (!r) return;
  r.deleted = true; r.updatedAt = Date.now(); r.updatedBy = S.cfg?.userName || '';
  if (accion) log(accion);
  persist();
}
function log(accion) {
  S.db.registro.push({ id: uid('lg'), ts: Date.now(), updatedAt: Date.now(), usuario: S.cfg?.userName || '', accion });
}

/** Fusión por registro (igual que en el proceso principal): gana el updatedAt más reciente. */
function mergeClient(a, b) {
  if (!a) return b; if (!b) return a;
  const out = { ...b };
  for (const c of ['terminales', 'opips', 'certTipos', 'certificados', 'guardias', 'servicios', 'dpms', 'licencias', 'alertas', 'registro']) {
    const m = new Map();
    for (const r of (b[c] || [])) m.set(r.id, r);
    for (const r of (a[c] || [])) { const cur = m.get(r.id); if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) m.set(r.id, r); }
    out[c] = [...m.values()];
  }
  out.ajustes = ((a.ajustes || {}).updatedAt || 0) > ((b.ajustes || {}).updatedAt || 0) ? a.ajustes : b.ajustes;
  return out;
}
let saveTimer = null;
function persist(immediate) {
  clearTimeout(saveTimer);
  setSync('warn', 'Guardando…');
  saveTimer = setTimeout(async () => {
    try {
      const r = await window.api.save(S.db);
      S.db = mergeClient(S.db, r.db);
      updateStatus(r.status);
      updateBadges();
    } catch (e) {
      setSync('bad', 'Error al guardar: ' + e.message);
    }
  }, immediate ? 0 : 400);
}
function setSync(cls, txt) { const el = $('#st-sync'); el.className = 'st-dot ' + cls; el.textContent = txt; }
function updateStatus(st) {
  if (!st) return;
  if (!st.sharedDir) setSync('warn', 'Guardado local · Dropbox no configurado');
  else if (st.lastError) setSync('bad', st.lastError);
  else setSync('ok', 'Sincronizado con Dropbox ' + (st.lastSyncOk ? new Date(st.lastSyncOk).toLocaleTimeString('es-AR') : ''));
  $('#st-backup').textContent = st.lastBackup ? 'Último respaldo: ' + new Date(st.lastBackup).toLocaleString('es-AR') : '';
}

/* ---------- Certificados: estado de vencimiento ---------- */
function certEstado(venc, diasAviso) {
  const aviso = Number(diasAviso || S.db.ajustes.diasAviso || 60);
  if (!venc) return { cls: 'none', label: 'Sin fecha', dias: null, ord: 3 };
  const dias = daysBetween(todayIso(), venc);
  if (dias < 0) return { cls: 'bad', label: `Vencido (${-dias} d)`, dias, ord: 0 };
  if (dias <= 30) return { cls: 'bad', label: `Vence en ${dias} d`, dias, ord: 1 };
  if (dias <= aviso) return { cls: 'warn', label: `Vence en ${dias} d`, dias, ord: 2 };
  return { cls: 'ok', label: 'Vigente', dias, ord: 4 };
}
const certTipo = (id) => byId('certTipos', id);
function certsDe(opipId) { return live('certificados').filter((c) => c.ambito === 'OPIP' && c.opipId === opipId); }

/** Evalúa si un OPIP puede cubrir una terminal en una fecha: habilitación + certificados obligatorios + licencias */
function aptitud(opipId, terminalId, fecha) {
  const o = opById(opipId);
  const probs = [];
  if (!o) return { ok: false, probs: ['OPIP inexistente'] };
  if (o.estado !== 'Activo') probs.push(`Estado: ${o.estado}`);
  const ter = byId('terminales', terminalId);
  if (ter && ter.tipo !== 'interno') {
    const h = (o.habilitaciones || {})[terminalId];
    if (!h || !h.habilitado) probs.push(`Sin habilitación en ${ter.codigo}`);
    else if (h.vence && h.vence < fecha) probs.push(`Habilitación ${ter.codigo} vencida`);
  }
  const certs = certsDe(opipId);
  for (const ct of live('certTipos').filter((c) => c.ambito === 'OPIP' && c.obligatorio)) {
    const list = certs.filter((c) => c.tipoId === ct.id && (!ct.porTerminal || c.terminalId === terminalId));
    if (ct.porTerminal && ter?.tipo === 'interno') continue;
    if (!list.length) continue; // si no está cargado no bloquea (se informa en Certificados)
    const best = list.map((c) => c.vencimiento).filter(Boolean).sort().pop();
    if (best && best < fecha) probs.push(`${ct.nombre} vencido`);
  }
  const lic = live('licencias').find((l) => l.opipId === opipId && l.desde <= fecha && (l.hasta || l.desde) >= fecha);
  if (lic) probs.push(`En licencia (${lic.tipo})`);
  return { ok: probs.length === 0, probs };
}

/* ---------- Horas ---------- */
function horasServicio(s, desde, hasta) {
  // horas de buque amarrado dentro del rango [desde 00:00, hasta 24:00]
  const a = parseDT(s.amarre); if (!a) return 0;
  let z = parseDT(s.zarpada) || new Date(Math.min(Date.now(), parseDate(hasta || todayIso()).getTime() + 86400000));
  let ini = a, fin = z;
  if (desde) { const d = parseDate(desde); if (ini < d) ini = d; }
  if (hasta) { const h = new Date(parseDate(hasta).getTime() + 86400000); if (fin > h) fin = h; }
  return Math.max(0, (fin - ini) / 3600000);
}
function serviciosEnRango(desde, hasta) {
  return live('servicios').filter((s) => {
    if (!s.amarre) return false; // sólo ETA: todavía no amarró
    const a = (s.amarre || '').slice(0, 10); const z = (s.zarpada || '9999').slice(0, 10);
    return a <= hasta && z >= desde;
  });
}
/* ---- Horas computables para el límite por período ---- */
const esMonotributo = (o) => /monotrib/i.test((o && o.contratacion) || '');
const minHorasMono = () => Number(S.db.ajustes.minHorasMonotributo ?? 6);
// Regla de 3: el mínimo del mes (180 h) se reparte en 30 días → cada día de licencia vale 180 / 30 = 6 h
const minHorasRD = () => Number(S.db.ajustes.minHorasRD ?? 180);
/** Mínimo de horas por período de un OPIP: el propio (o.horasMes) o el general */
const minHorasDe = (o) => (o && Number(o.horasMes) > 0 ? Number(o.horasMes) : minHorasRD());
/** Regla de 3: horas que vale un día de licencia = mínimo del período / 30 */
const horasLicDia = (o) => minHorasDe(o) / 30;
const horasVioleta = () => Number(S.db.ajustes.horasVioleta ?? 210);
const horasCeleste = () => Number(S.db.ajustes.horasCeleste ?? 155);
const horasAmarillo = () => Number(S.db.ajustes.horasAmarillo ?? 120);
/** Semáforo de horas del mes (guardias + licencias): verde desde 180, celeste desde 155, amarillo desde 120, rojo debajo */
const NIVELES = ['vio', 'ok', 'cel', 'warn', 'bad'];
function nivelHoras(total, o) {
  // con un mínimo propio (ej. 45 h) los cortes del semáforo se escalan en la misma proporción
  const k = minHorasDe(o) / (minHorasRD() || 1);
  if (total > horasVioleta() * k) return { cls: 'vio', color: '#b77cf7', xl: 'FFE6D4FB', label: 'Violeta' };
  if (total >= minHorasDe(o)) return { cls: 'ok', color: '#3ccf91', xl: 'FFC9F2DD', label: 'Verde' };
  if (total >= horasCeleste() * k) return { cls: 'cel', color: '#5ec8f2', xl: 'FFCDEFFC', label: 'Celeste' };
  if (total >= horasAmarillo() * k) return { cls: 'warn', color: '#ffb020', xl: 'FFFFE7B0', label: 'Amarillo' };
  return { cls: 'bad', color: '#ff6b6b', xl: 'FFFFC9C9', label: 'Rojo' };
}
const semaforoTxt = () => `Violeta: más de ${horasVioleta()} h · Verde: ${minHorasRD()} a ${horasVioleta()} h · Celeste: ${horasCeleste()} a ${minHorasRD() - 1} h · Amarillo: ${horasAmarillo()} a ${horasCeleste() - 1} h · Rojo: menos de ${horasAmarillo()} h (guardias + licencias)`;
const esRD = (o) => /dependencia/i.test((o && o.contratacion) || '');
/** Horas de una guardia que cuentan para el límite (las cargadas; el mínimo de monotributo se valida al cargar) */
function horasLiq(g) { return Number(g.horas || 0); }
const LIC_NO_COMPUTA = ['Franco compensatorio'];
const licComputa = (l) => (l.computa == null ? !LIC_NO_COMPUTA.includes(l.tipo) : !!l.computa);
/**
 * Vacaciones: fracción y año al que corresponden. Lo cargado a mano o en el cronograma manda; si falta se calcula:
 * 14 días o más = completas; si no, 1ª, 2ª… por orden de fecha dentro de las vacaciones de ese año.
 * "En curso" o "anterior" es respecto del año en que se toma la licencia.
 */
const anioVac = (l) => Number(l.anioVac) || Number(String(l.desde).slice(0, 4));
function fraccionVac(l, sinManual) {
  if (l.fraccion && !sinManual) return l.fraccion;
  if (licDias(l) >= 14) return 'completa';
  const f = live('licencias').filter((x) => x.id !== l.id && x.tipo === 'Vacaciones' && x.opipId === l.opipId && x.desde && anioVac(x) === anioVac(l) && x.desde < l.desde && x.fraccion !== 'no' && x.fraccion !== 'completa' && (x.fraccion || licDias(x) < 14));
  return String(f.length + 1);
}
const fraccionTxt = (f) => (f === 'completa' ? 'Completas' : f === 'no' ? '' : `${f}ª fracción`);
function vacTexto(l) {
  if (l.tipo !== 'Vacaciones' || !l.desde) return '';
  const a = anioVac(l), y = Number(l.desde.slice(0, 4));
  const f = fraccionTxt(fraccionVac(l));
  return f ? `${f} · ${a === y ? 'año en curso' : a < y ? 'año anterior' : 'año siguiente'} (${a})` : '';
}
const licObs = (l) => [vacTexto(l), l.obs === 'Cronograma de licencias de la planilla' ? '' : l.obs].filter(Boolean).join(' · ');
const licDias = (l) => daysBetween(l.desde, l.hasta || l.desde) + 1;
/** Horas totales de una licencia (las cargadas a mano o días × horas por día) */
function licHorasTot(l) {
  if (!licComputa(l)) return 0;
  return l.horas !== '' && l.horas != null ? Number(l.horas) : licDias(l) * horasLicDia(opById(l.opipId));
}
/** Horas de licencia de un OPIP dentro de un rango (prorrateadas por día) */
function horasLicencia(opipId, desde, hasta) {
  let t = 0;
  for (const l of live('licencias')) {
    if (l.opipId !== opipId || !l.desde) continue;
    const a = l.desde > desde ? l.desde : desde, z = (l.hasta || l.desde) < hasta ? (l.hasta || l.desde) : hasta;
    if (z < a) continue;
    t += licHorasTot(l) * (daysBetween(a, z) + 1) / licDias(l);
  }
  return t;
}
/** Días de licencia (que suman horas) de un OPIP dentro de un rango */
function diasLicencia(opipId, desde, hasta) {
  let t = 0;
  for (const l of live('licencias')) {
    if (l.opipId !== opipId || !l.desde || !licComputa(l)) continue;
    const a = l.desde > desde ? l.desde : desde, z = (l.hasta || l.desde) < hasta ? (l.hasta || l.desde) : hasta;
    if (z >= a) t += daysBetween(a, z) + 1;
  }
  return t;
}
/** Resumen de horas por OPIP en un rango: reales, computables, licencia y total para el límite */
function horasPorOpip(desde, hasta, gu) {
  gu = gu || guardiasEnRango(desde, hasta);
  const m = new Map();
  const get = (id) => m.get(id) || m.set(id, { o: opById(id), reales: 0, liq: 0, lic: 0, total: 0, guardias: 0 }).get(id);
  for (const g of gu) { const r = get(g.opipId); r.reales += Number(g.horas || 0); r.liq += horasLiq(g); r.guardias++; }
  for (const l of live('licencias')) if (l.opipId && l.desde <= hasta && (l.hasta || l.desde) >= desde) get(l.opipId);
  for (const r of m.values()) { r.lic = r.o ? horasLicencia(r.o.id, desde, hasta) : 0; r.total = r.liq + r.lic; }
  return [...m.values()].filter((r) => r.o);
}

function guardiasEnRango(desde, hasta) { return live('guardias').filter((g) => g.fecha >= desde && g.fecha <= hasta && g.opipId); }

/* ---------- UI helpers ---------- */
function toast(msg, err) {
  const d = document.createElement('div');
  d.textContent = msg; if (err) d.className = 'err';
  $('#toast').appendChild(d);
  setTimeout(() => d.remove(), err ? 6000 : 3200);
}
function modal({ title, body, wide, onSave, saveText = 'Guardar', extraButtons = '', onOpen }) {
  const root = $('#modal-root');
  const back = document.createElement('div');
  back.className = 'modal-back';
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><div class="modal-h"><h2>${esc(title)}</h2><button class="x" data-x>×</button></div>
    <div class="modal-b">${body}</div>
    <div class="modal-f">${extraButtons}<span style="flex:1"></span><button class="btn" data-x>Cancelar</button>${onSave ? `<button class="btn primary" data-save>${esc(saveText)}</button>` : ''}</div></div>`;
  root.appendChild(back);
  const close = () => back.remove();
  $$('[data-x]', back).forEach((b) => b.addEventListener('click', close));
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  if (onSave) $('[data-save]', back).addEventListener('click', async () => { const r = await onSave(back); if (r !== false) close(); });
  const first = $('input,select,textarea', back); if (first) setTimeout(() => first.focus(), 30);
  if (onOpen) onOpen(back, close);
  return { el: back, close };
}
function confirmBox(msg, onYes, yesText = 'Eliminar') {
  modal({ title: 'Confirmar', body: `<p>${esc(msg)}</p>`, onSave: () => { onYes(); }, saveText: yesText });
}
function formData(root) {
  const o = {};
  $$('[name]', root).forEach((el) => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value.trim ? el.value.trim() : el.value;
  });
  return o;
}
const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(sel) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
const optsTerminales = (sel, incluirInternos = false, vacio = true) => (vacio ? opt('', '— Terminal —', sel) : '') + terminales(incluirInternos).map((t) => opt(t.id, t.nombre, sel)).join('');
const optsOpips = (sel, lista) => opt('', '— OPIP —', sel) + (lista || live('opips').sort((a, b) => opName(a).localeCompare(opName(b)))).map((o) => opt(o.id, opName(o), sel)).join('');

function setActions(html) { $('#view-actions').innerHTML = html; }
function destroyCharts() { S.charts.forEach((c) => c.destroy()); S.charts = []; }

const PALETTE = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
function terColor(id) {
  const t = byId('terminales', id);
  if (t?.color) return t.color;
  const idx = terminales(true).findIndex((x) => x.id === id);
  return PALETTE[(idx < 0 ? 0 : idx) % PALETTE.length];
}
function chart(canvas, cfg) {
  const cs = getComputedStyle(document.documentElement);
  Chart.defaults.font.family = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  Chart.defaults.color = cs.getPropertyValue('--mist').trim() || '#9db3c7';
  Chart.defaults.borderColor = cs.getPropertyValue('--grid').trim() || 'rgba(157,179,199,.14)';
  const c = new Chart(canvas, cfg);
  S.charts.push(c);
  return c;
}
const barOpts = (horizontal, unidad = '', stacked = false) => ({
  responsive: true, maintainAspectRatio: false, indexAxis: horizontal ? 'y' : 'x',
  plugins: {
    legend: { display: stacked, position: 'bottom', labels: { boxWidth: 10 } },
    tooltip: { callbacks: { label: (ctx) => `${ctx.dataset.label ? ctx.dataset.label + ': ' : ''}${num(ctx.parsed[horizontal ? 'x' : 'y'])} ${unidad}` } },
  },
  scales: {
    x: { stacked, grid: { display: horizontal }, border: { display: false } },
    y: { stacked, grid: { display: !horizontal }, border: { display: false }, beginAtZero: true },
  },
  datasets: { bar: { borderRadius: 4, borderSkipped: 'start', maxBarThickness: 34, borderWidth: 0 } },
});

function download(name, content, type = 'text/plain') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ---------- Orden por columnas: clic en el encabezado (▲ / ▼) ---------- */
const ORDEN_TABLAS = {};
function valorCelda(td) {
  const t = (td ? td.innerText || td.textContent : '').trim();
  const f = t.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (f) return { n: Number(f[3] + f[2] + f[1]) };
  const n = t.replace(/\./g, '').replace(',', '.').match(/^-?\d+(\.\d+)?/);
  if (n) return { n: Number(n[0]) };
  return { s: t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase() };
}
function aplicarOrden(table, idx, dir) {
  const tb = table.tBodies[0]; if (!tb) return;
  const rows = [...tb.rows].filter((r) => !r.querySelector('.empty'));
  const k = dir === 'desc' ? -1 : 1;
  rows.sort((a, b) => {
    const x = valorCelda(a.cells[idx]), y = valorCelda(b.cells[idx]);
    if (x.n != null && y.n != null) return (x.n - y.n) * k;
    if (x.n != null) return -1; if (y.n != null) return 1;
    return (x.s || '').localeCompare(y.s || '') * k;
  });
  rows.forEach((r) => tb.appendChild(r));
  const ths = [...table.tHead.rows[0].cells];
  ths.forEach((th, i) => { th.dataset.orden = i === idx ? dir : ''; });
}
/** Hace ordenables las tablas de un contenedor y recuerda el orden elegido por tabla */
function tablasOrdenables(root) {
  $$('table.t', root).forEach((table) => {
    if (!table.tHead || !table.id) return;
    const ths = [...table.tHead.rows[0].cells];
    ths.forEach((th, i) => {
      if (!th.textContent.trim()) return;
      th.classList.add('ordenable');
      th.title = (th.title ? th.title + '\n' : '') + 'Clic para ordenar';
      th.onclick = () => {
        const cur = ORDEN_TABLAS[table.id];
        const dir = cur && cur.idx === i && cur.dir === 'asc' ? 'desc' : 'asc';
        ORDEN_TABLAS[table.id] = { idx: i, dir };
        aplicarOrden(table, i, dir);
      };
    });
    const o = ORDEN_TABLAS[table.id];
    if (o && o.idx < ths.length) aplicarOrden(table, o.idx, o.dir);
  });
}
