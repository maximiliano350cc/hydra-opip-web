/* Interfaz del celular. Se genera con tools/armar.py a partir de movil/src.html del programa de PC. */
'use strict';
{
const S = { tab: 'hoy', dia: null, q: '' };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const pad = (n) => String(n).padStart(2, '0');
const isoL = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hoyIso = () => isoL(new Date());
const pd = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const addD = (s, n) => { const d = pd(s); d.setDate(d.getDate() + n); return isoL(d); };
const fmtD = (s) => s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—';
const dias = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
const num = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString('es-AR');
const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];

function toast(m) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
function status(cls, txt) { const s = $('#st'); s.className = 'st ' + cls; s.lastElementChild.textContent = txt; }

const live = (c) => (D?.[c] || []).filter((r) => !r.deleted);
const byId = (c, id) => (D?.[c] || []).find((r) => r.id === id);
const opName = (o) => o ? `${o.apellido} ${o.nombre || ''}`.trim() : '—';
const opShort = (o) => o ? o.apellido + (live('opips').filter((x) => x.apellido === o.apellido).length > 1 ? ' ' + (o.nombre || '').charAt(0) + '.' : '') : '—';
const terName = (id) => byId('terminales', id)?.codigo || '';
const terms = () => live('terminales').filter((t) => t.activo !== false).sort((a, b) => (a.orden ?? 0) - (b.orden ?? 0));
const ajuste = (k, d) => Number(D?.ajustes?.[k] ?? d);
const esMono = (o) => /monotrib/i.test(o?.contratacion || '');

/* ===== Cálculos (mismos criterios que la versión de escritorio) ===== */
function periodoDe(f) {
  const ini = ajuste('inicioPeriodo', 26); const d = pd(f);
  let a = new Date(d.getFullYear(), d.getMonth(), ini); if (d < a) a = new Date(d.getFullYear(), d.getMonth() - 1, ini);
  const z = new Date(a.getFullYear(), a.getMonth() + 1, ini - 1);
  return { desde: isoL(a), hasta: isoL(z) };
}
const licComputa = (l) => (l.computa == null ? l.tipo !== 'Franco compensatorio' : !!l.computa);
const licDias = (l) => dias(l.desde, l.hasta || l.desde) + 1;
// mínimo de horas propio del OPIP (ej. 45 h) o el general
const minDe = (id) => { const o = (D.opips || []).find((x) => x.id === id); return o && Number(o.horasMes) > 0 ? Number(o.horasMes) : ajuste('minHorasRD', 180); };
const licTot = (l) => !licComputa(l) ? 0 : (l.horas !== '' && l.horas != null ? Number(l.horas) : licDias(l) * minDe(l.opipId) / 30);
// Semáforo de horas del mes (guardias + licencias)
function nivel(t, id) {
  const m = id ? minDe(id) : ajuste('minHorasRD', 180), k = m / ajuste('minHorasRD', 180);
  if (t > ajuste('horasVioleta', 210) * k) return { c: 'vio', col: 'var(--vio)' };
  if (t >= m) return { c: 'ok', col: 'var(--ok)' };
  if (t >= ajuste('horasCeleste', 155) * k) return { c: 'cel', col: 'var(--cel)' };
  if (t >= ajuste('horasAmarillo', 120) * k) return { c: 'warn', col: 'var(--warn)' };
  return { c: 'bad', col: 'var(--bad)' };
}
function horasPer(p) {
  const m = new Map(); const get = (id) => m.get(id) || m.set(id, { o: byId('opips', id), g: 0, h: 0, lic: 0 }).get(id);
  for (const g of live('guardias')) if (g.opipId && g.fecha >= p.desde && g.fecha <= p.hasta) { const r = get(g.opipId); r.g++; r.h += Number(g.horas || 0); }
  for (const l of live('licencias')) {
    if (!l.opipId || !l.desde) continue;
    const a = l.desde > p.desde ? l.desde : p.desde, z = (l.hasta || l.desde) < p.hasta ? (l.hasta || l.desde) : p.hasta;
    if (z >= a) get(l.opipId).lic += licTot(l) * (dias(a, z) + 1) / licDias(l);
  }
  return [...m.values()].filter((r) => r.o).map((r) => ({ ...r, tot: r.h + r.lic })).sort((a, b) => b.tot - a.tot);
}
function certEstado(v, aviso) {
  if (!v) return { cls: 'm', label: 'Sin fecha', ord: 3, d: 99999 };
  const d = dias(hoyIso(), v);
  if (d < 0) return { cls: 'bad', label: `Vencido hace ${-d} d`, ord: 0, d };
  if (d <= 30) return { cls: 'bad', label: `Vence en ${d} d`, ord: 1, d };
  if (d <= (aviso || ajuste('diasAviso', 60))) return { cls: 'warn', label: `Vence en ${d} d`, ord: 2, d };
  return { cls: 'ok', label: 'Vigente', ord: 4, d };
}
const enLic = (opId, f) => live('licencias').find((l) => l.opipId === opId && l.desde <= f && (l.hasta || l.desde) >= f);
const gid = (f, t, ter, s) => `gu_${f}_${t}_${ter}_${s}`;
const guardia = (f, t, ter, s) => live('guardias').find((g) => g.id === gid(f, t, ter, s));

/* ===== Vistas ===== */
function slotsDia(f, turno, editable) {
  return terms().flatMap((t) => Array.from({ length: t.puestos || 1 }, (_, i) => {
    const g = guardia(f, turno, t.id, i + 1); const o = g && byId('opips', g.opipId);
    const id = gid(f, turno, t.id, i + 1), falta = !o && PTC.get(id), rg = o && RGL.get(id);
    if (!editable && !o && !falta) return '';
    const sub = (t.puestos || 1) > 1 ? (i ? ' aux.' : '') : '';
    return `<div class="row ${editable ? 'tap' : ''}" data-slot="${esc(f)}|${turno}|${esc(t.id)}|${i + 1}"><span class="ter">${esc(t.codigo)}${sub}</span><span class="who">${o ? esc(opShort(o)) : (falta ? `<span class="cub">⚓ cubrir</span><br><small class="muted">${esc(falta)}</small>` : '<span class="empty-slot">sin asignar</span>')}${rg ? `<br><small class="rgl">⛔ ${esc(rg.map((x) => x.txt).join(' · '))}</small>` : ''}</span>${g && o ? `<span class="h">${num(g.horas)} h</span>` : ''}</div>`;
  })).join('') || '<p class="muted small">Sin guardias cargadas</p>';
}
function vHoy() {
  const f = hoyIso(), p = periodoDe(f), lim = ajuste('horasAmarillo', 120);
  const hp = horasPer(p), exc = hp.filter((r) => nivel(r.tot, r.o.id).c === 'bad').length;
  const al = live('alertas').filter((a) => a.fecha >= f && a.fecha <= addD(f, 7) && byId('opips', a.opipId)).sort((a, b) => (a.fecha + (a.horaDesde || '')).localeCompare(b.fecha + (b.horaDesde || '')));
  const certs = live('certificados').filter((c) => c.ambito === 'EMPRESA' || byId('opips', c.opipId)?.estado === 'Activo').map((c) => certEstado(c.vencimiento)).filter((e) => e.cls === 'bad').length;
  const amarr = live('servicios').filter((s) => s.amarre && s.amarre.slice(0, 10) <= f && (!s.zarpada || s.zarpada.slice(0, 10) >= f) && !s.fechaAprox);
  const h = new Date().getHours();
  return `<div class="kpis"><div><small>Buques hoy</small><b>${amarr.length}</b></div><div class="${exc ? 'bad' : ''}"><small>Menos de ${lim} h</small><b>${exc}</b></div><div class="${certs ? 'bad' : ''}"><small>Vencidos</small><b>${certs}</b></div></div>
  <div class="card"><h2><span>Guardia de hoy</span><small class="muted small">${esc(DIAS[pd(f).getDay()])} ${fmtD(f)}</small></h2>
    <div class="turno">☀ Día 07–19${h >= 7 && h < 19 ? ' · en curso' : ''}</div>${slotsDia(f, 'D', false)}
    <div class="turno">☾ Noche 19–07${h >= 19 || h < 7 ? ' · en curso' : ''}</div>${slotsDia(f, 'N', false)}
    <div style="margin-top:10px"><button class="btn sm" data-go="semana">Editar en Semana</button></div></div>
  ${al.length ? `<div class="card"><h2><span>🔔 Alertas del personal · 7 días</span></h2>${al.map((a) => `<div class="row"><span class="ter">${fmtD(a.fecha)}<br><small class="muted">${a.horaDesde ? esc(a.horaDesde.replace(':', '')) + (a.horaHasta ? '–' + esc(a.horaHasta.replace(':', '')) : '') : 'todo el día'}</small></span><span class="who">${esc(opShort(byId('opips', a.opipId)))}<br><small class="muted">${esc(a.tipo)}${a.terminalId ? ' ' + esc(terName(a.terminalId)) : a.lugar ? ' · ' + esc(a.lugar) : ''}${a.obs ? ' · ' + esc(a.obs) : ''}</small></span></div>`).join('')}</div>` : ''}
  ${cardPuerto()}
  <div class="card"><h2><span>Buques amarrados</span></h2>${amarr.map((s) => `<div class="row"><span class="ter">${esc(terName(s.terminalId))}</span><span class="who">${esc(s.buque)}</span><span class="h">desde ${fmtD(s.amarre)}</span></div>`).join('') || '<p class="muted small">Ninguno cargado</p>'}</div>`;
}
function vSemana() {
  const f0 = S.dia || hoyIso(); S.dia = f0;
  const base = addD(hoyIso(), -3);
  const ds = Array.from({ length: 21 }, (_, i) => addD(base, i));
  return `<div class="days" id="days">${ds.map((d) => `<button data-dia="${d}" class="${d === f0 ? 'on' : ''} ${d === hoyIso() ? 'hoy' : ''}"><small>${DIAS[pd(d).getDay()]}</small><b>${d.slice(8)}</b></button>`).join('')}</div>
  <div class="card"><h2><span>${esc(DIAS[pd(f0).getDay()])} ${fmtD(f0)}</span></h2><p class="small muted" style="margin:0 0 4px">Tocá un turno para asignar OPIP, horas y buque.</p>
    <button class="btn sm" id="sem-imp" style="display:block;margin:8px 0 2px">🖨 Imprimir semana</button>
    <div class="turno">☀ Día 07–19</div>${slotsDia(f0, 'D', true)}<div class="turno">☾ Noche 19–07</div>${slotsDia(f0, 'N', true)}</div>`;
}
function vHoras() {
  const p = periodoDe(S.dia || hoyIso()), lim = ajuste('limiteHorasMes', 180);
  const rows = horasPer(p), max = Math.max(lim, ...rows.map((r) => r.tot));
  const lic = live('licencias').filter((l) => l.desde <= p.hasta && (l.hasta || l.desde) >= p.desde);
  return `<div class="card"><h2><span>Horas del período</span></h2><p class="small muted" style="margin:0 0 6px">${fmtD(p.desde)} al ${fmtD(p.hasta)} · guardias + licencias (rayado). Violeta +${ajuste('horasVioleta', 210)} · verde ${ajuste('minHorasRD', 180)}+ · celeste ${ajuste('horasCeleste', 155)}+ · amarillo ${ajuste('horasAmarillo', 120)}+ · rojo menos. M = monotributista.</p>
    ${rows.map((r) => `<div class="hb" data-op="${esc(r.o.id)}"><span>${esc(opShort(r.o))}${esMono(r.o) ? ' <small class="muted">M</small>' : ''}</span><span class="bar"><i class="n-${nivel(r.tot, r.o.id).c}" style="width:${(r.h / max) * 100}%"></i>${r.lic ? `<i class="l" style="width:${(r.lic / max) * 100}%"></i>` : ''}</span><span class="v" style="color:${nivel(r.tot, r.o.id).col}">${num(r.tot, 0)}</span></div>`).join('') || '<p class="muted small">Sin horas en el período</p>'}</div>
  <div class="card"><h2><span>Licencias</span><button class="btn sm" id="lic-new">＋ Nueva</button></h2>${lic.map((l) => `<div class="row tap" data-lic="${esc(l.id)}"><span class="who">${esc(opShort(byId('opips', l.opipId)))}<br><small class="muted">${esc(l.tipo)} · ${fmtD(l.desde)} a ${fmtD(l.hasta)}${licTexto(l) ? '<br>' + esc(licTexto(l)) : ''}</small></span><span class="h">${licComputa(l) ? num(licTot(l)) + ' h' : 'no suma'}</span></div>`).join('') || '<p class="muted small">Sin licencias en el período</p>'}</div>`;
}
function vBuques() {
  const q = S.q.toLowerCase(), f = hoyIso();
  const list = live('servicios').filter((s) => !s.fechaAprox && (!q || s.buque.toLowerCase().includes(q) || terName(s.terminalId).toLowerCase().includes(q))).sort((a, b) => (b.amarre || '').localeCompare(a.amarre || '')).slice(0, 80);
  return `<input class="search" type="search" id="q" placeholder="Buscar buque o terminal" value="${esc(S.q)}"><div class="card"><h2><span>Buques</span><button class="btn sm" id="sv-new">＋ Nuevo</button></h2>
  ${list.map((s) => { const am = !s.zarpada || s.zarpada.slice(0, 10) >= f; return `<div class="row tap" data-sv="${esc(s.id)}"><span class="ter">${esc(terName(s.terminalId))}</span><span class="who">${esc(s.buque)}<br><small class="muted">${fmtD(s.amarre)} ${esc((s.amarre || '').slice(11, 16))} → ${s.zarpada ? fmtD(s.zarpada) + ' ' + esc(s.zarpada.slice(11, 16)) : '—'}</small></span>${am && s.amarre.slice(0, 10) <= f ? '<span class="b ok">Amarrado</span>' : ''}</div>`; }).join('') || '<p class="muted small">Sin buques</p>'}</div>`;
}
const VIEWS = { hoy: vHoy, semana: vSemana, horas: vHoras, venc: vVenc, buques: vBuques };
function render() {
  if (!VIEWS[S.tab]) S.tab = 'hoy';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === S.tab));
  if (D) { const p = periodoDe(S.dia || hoyIso()); $('#per').textContent = `${fmtD(p.desde).slice(0, 5)} al ${fmtD(p.hasta).slice(0, 5)}`; }
  if (!D || !SESION) return;
  recalcular();
  $('#main').innerHTML = VIEWS[S.tab]();
  if (S.tab === 'semana' && D) { const on = $('#days .on'); if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' }); }
}

/* ===== Hojas de edición ===== */
function sheet(title, body, onSave, extra = '') {
  const bg = document.createElement('div'); bg.className = 'sheet-bg';
  bg.innerHTML = `<div class="sheet" role="dialog" aria-label="${esc(title)}"><h3>${esc(title)}</h3><form>${body}<div class="err"></div><div class="acts">${extra}<span class="sp"></span><button type="button" class="btn" data-x>Cancelar</button><button class="btn pri">Guardar</button></div></form></div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-x]')) close(); });
  bg.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const fd = Object.fromEntries(new FormData(e.target)); const err = onSave(fd, bg); if (err) bg.querySelector('.err').innerHTML = `<div class="alert">${esc(err)}</div>`; else close(); });
  return bg;
}
const optOps = (sel, f) => '<option value="">— Sin asignar —</option>' + live('opips').filter((o) => o.estado !== 'Baja').sort((a, b) => opName(a).localeCompare(opName(b))).map((o) => { const l = f && enLic(o.id, f); return `<option value="${esc(o.id)}" ${o.id === sel ? 'selected' : ''}>${esc(opName(o))}${esMono(o) ? ' (M)' : ''}${l ? ' · en licencia' : ''}</option>`; }).join('');
function editSlot(key) {
  const [f, turno, ter, slot] = key.split('|'); const id = gid(f, turno, ter, slot);
  const g = byId('guardias', id) || {};
  const cur = g.deleted ? {} : g;
  sheet(`${DIAS[pd(f).getDay()]} ${fmtD(f)} · ${turno === 'D' ? 'Día 07–19' : 'Noche 19–07'} · ${terName(ter)}`,
    `<label class="f">OPIP<select name="op">${optOps(cur.opipId, f)}</select></label><label class="f">Horas cubiertas<input name="h" type="number" step="0.5" min="0" max="24" inputmode="decimal" value="${esc(cur.horas ?? 12)}"></label><label class="f">Buque<input name="b" value="${esc(cur.buque || '')}" autocapitalize="characters"></label><label class="f">Observaciones<input name="obs" value="${esc(cur.obs || '')}"></label>`,
    (fd) => {
      if (!fd.op) { if (cur.id) upsert('guardias', { ...cur, deleted: true }, `Quitó la guardia ${fmtD(f)} ${turno === 'D' ? 'día' : 'noche'} ${terName(ter)}`); return; }
      const o = byId('opips', fd.op), h = Number(fd.h || 0), min = ajuste('minHorasMonotributo', 6);
      if (esMono(o) && h < min) return `${opName(o)} es monotributista: el mínimo por guardia es ${min} h.`;
      upsert('guardias', { ...cur, id, fecha: f, turno, terminalId: ter, slot: Number(slot), opipId: fd.op, horas: h, buque: (fd.b || '').toUpperCase(), obs: fd.obs || '', deleted: false }, `Guardia ${fmtD(f)} ${turno === 'D' ? 'día' : 'noche'} ${terName(ter)}: ${opName(o)}`);
    });
}
function editSv(s) {
  s = s ? { ...s } : { id: 'sv_m' + Date.now().toString(36), terminalId: '', buque: '', amarre: hoyIso() + 'T08:00', zarpada: '', obs: '', imo: '', bandera: '', actividad: '', producto: '', cantidad: '', posta: '', nivel: '1', partes: [] };
  sheet(s.buque ? 'Editar buque' : 'Nuevo buque', `<label class="f">Terminal<select name="t" required>${terms().filter((t) => t.tipo !== 'interno').map((t) => `<option value="${esc(t.id)}" ${t.id === s.terminalId ? 'selected' : ''}>${esc(t.codigo)}</option>`).join('')}</select></label><label class="f">Buque<input name="b" required value="${esc(s.buque)}" autocapitalize="characters"></label><label class="f">Amarre<input type="datetime-local" name="a" value="${esc((s.amarre || '').slice(0, 16))}"></label><label class="f">Zarpada (vacío si sigue amarrado)<input type="datetime-local" name="z" value="${esc((s.zarpada || '').slice(0, 16))}"></label><label class="f">Observaciones<input name="obs" value="${esc(s.obs || '')}"></label>`,
    (fd) => { if (!fd.b) return 'Falta el nombre del buque'; upsert('servicios', { ...s, terminalId: fd.t, buque: fd.b.toUpperCase().trim(), amarre: fd.a, zarpada: fd.z || '', obs: fd.obs, deleted: false }, `Buque ${fd.b.toUpperCase().trim()} en ${terName(fd.t)}`); });
}

/* ===== Eventos ===== */
document.addEventListener('click', (e) => {
  const t = e.target.closest('#tabs button, [data-go]'); if (t) { S.tab = t.dataset.t || t.dataset.go; render(); window.scrollTo(0, 0); return; }
  const d = e.target.closest('[data-dia]'); if (d) { S.dia = d.dataset.dia; render(); return; }
  const sl = e.target.closest('.row.tap[data-slot]'); if (sl) { editSlot(sl.dataset.slot); avisoRegla(sl.dataset.slot); return; }
  const lc = e.target.closest('[data-lic]'); if (lc) { editLic(byId('licencias', lc.dataset.lic)); return; }
  const sv = e.target.closest('[data-sv]'); if (sv) { editSv(byId('servicios', sv.dataset.sv)); return; }
  if (e.target.closest('#lic-new')) { editLic(null); return; }
  if (e.target.closest('#sv-new')) { editSv(null); return; }
});
document.addEventListener('input', (e) => { if (e.target.id === 'q' || e.target.id === 'qv') { const id = e.target.id; if (id === 'q') S.q = e.target.value; else S.qv = e.target.value; const pos = e.target.selectionStart; render(); const q = $('#' + id); q.focus(); q.setSelectionRange(pos, pos); } });


/* ===== Sincronización ===== */
let tSubir = null;
async function sincronizar(avisar) {
  if (!SESION) return;
  status('busy', 'Sincronizando…');
  try {
    await USU.traer();
    const u = USU.vivos().find((x) => x.id === SESION.id);
    if (!u || u.activo === false) { toast('Tu usuario ya no está activo.', true); salir(); return; }
    await subirCambios(); await cargar(); await subirCambios();
    const n = pendientes();
    status('ok', n ? `${n} por incorporar` : horaDatos());
    if (avisar) toast('Datos actualizados');
  } catch (e) {
    if (e.code === 'permiso') { SESION = null; DBX.tk = {}; DBX.guardar(); pConectar(); toast('Dropbox pide conectar de nuevo. Los cambios sin subir no se pierden.', true); return; }
    if (!D && LS('cache')) { BASE = LS('cache'); rearmar(); }
    const n = pendientes();
    status('bad', e.code === 'red' ? (n ? `Sin internet · ${n} sin subir` : 'Sin internet') : 'Sin sincronizar');
    if (!D) { aviso('No se pudieron traer los datos', errTxt(e)); return; }
    if (avisar || e.code !== 'red') toast(errTxt(e), true);
  }
  render();
}
const horaDatos = () => { const d = new Date(BASE.generado), h = `${pad(d.getHours())}:${pad(d.getMinutes())}`; return isoL(d) === hoyIso() ? h : `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${h}`; };
const pendientes = () => COLS.reduce((s, c) => s + Object.keys(PEND[c] || {}).length, 0);
function upsert(col, rec, accion) {
  cambio(col, rec, accion);
  if (PC.S.db) sumarCambios(PC.S.db);
  render();
  clearTimeout(tSubir); tSubir = setTimeout(() => sincronizar(), 900);
}

/* ===== Licencias: fracción y año de las vacaciones, igual que en la PC ===== */
const LIC_T = ['Vacaciones', 'Licencia médica', 'Licencia especial', 'Franco compensatorio', 'Capacitación', 'Otra'];
let pidiendo = false;
function licTexto(l) {
  if (l.tipo !== 'Vacaciones') return '';
  if (l.fraccion || licDias(l) >= 14 || PC.S.db) return PC.vacTexto(l);
  if (!pidiendo) { pidiendo = true; baseCompleta().then(() => { if (S.tab === 'horas' && !$('.sheet-bg')) render(); }).catch(() => {}).finally(() => { pidiendo = false; }); } // la 1ª o 2ª depende de licencias viejas
  return '';
}
function editLic(l) {
  const nuevo = !l;
  l = l ? { ...l } : { id: 'li_m' + Date.now().toString(36), opipId: '', tipo: 'Vacaciones', desde: hoyIso(), hasta: hoyIso(), obs: '' };
  const op = (v, t, s) => `<option value="${v}" ${String(s || '') === v ? 'selected' : ''}>${t}</option>`;
  const ant = l.tipo === 'Vacaciones' && PC.anioVac(l) < Number(l.desde.slice(0, 4));
  const bg = sheet(nuevo ? 'Nueva licencia' : 'Editar licencia', `<label class="f">OPIP<select name="op" required>${optOps(l.opipId)}</select></label><label class="f">Motivo<select name="tipo">${LIC_T.map((t) => `<option ${t === l.tipo ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <div data-vac><label class="f">Fracción<select name="fr">${op('', 'Automática', l.fraccion)}${op('1', '1ª fracción', l.fraccion)}${op('2', '2ª fracción', l.fraccion)}${op('completa', 'Completas', l.fraccion)}${op('no', 'No es una fracción', l.fraccion)}</select></label><label class="f">Corresponden al<select name="an">${op('0', '', ant ? '1' : '0')}${op('1', '', ant ? '1' : '0')}</select></label></div>
    <label class="f">Desde<input type="date" name="desde" value="${esc(l.desde)}" required></label><label class="f">Hasta<input type="date" name="hasta" value="${esc(l.hasta || l.desde)}"></label><label class="f">Horas (vacío = automático)<input type="number" step="0.5" min="0" inputmode="decimal" name="horas" value="${esc(l.horas ?? '')}"></label><label class="f">Observaciones<input name="obs" value="${esc(l.obs || '')}"></label><label class="f" style="display:flex;gap:10px;align-items:center"><input type="checkbox" name="computa" style="width:22px;min-height:22px;margin:0" ${licComputa(l) ? 'checked' : ''}>Suma a las horas del mes</label>`,
  (fd) => {
    if (!fd.op) return 'Elegí el OPIP';
    if (!fd.desde) return 'Falta la fecha';
    if (fd.hasta && fd.hasta < fd.desde) return '"Hasta" es anterior a "Desde"';
    const vac = fd.tipo === 'Vacaciones';
    upsert('licencias', { ...l, opipId: fd.op, tipo: fd.tipo, desde: fd.desde, hasta: fd.hasta || fd.desde, obs: fd.obs, horas: fd.horas === '' ? null : Number(fd.horas), computa: !!fd.computa, fraccion: vac ? fd.fr : '', anioVac: vac ? Number(fd.desde.slice(0, 4)) - Number(fd.an) : '', deleted: false }, `Licencia ${fd.tipo} ${opName(byId('opips', fd.op))} ${fmtD(fd.desde)}-${fmtD(fd.hasta || fd.desde)}`);
    return undefined;
  }, nuevo ? '' : '<button type="button" class="btn" data-del style="color:var(--bad)">Eliminar</button>');
  const f = bg.querySelector('form');
  const ver = () => { bg.querySelector('[data-vac]').hidden = f.tipo.value !== 'Vacaciones'; const y = Number((f.desde.value || hoyIso()).slice(0, 4)); f.an.options[0].textContent = `Año en curso (${y})`; f.an.options[1].textContent = `Año anterior (${y - 1})`; };
  f.addEventListener('input', ver); f.tipo.addEventListener('change', () => { f.computa.checked = f.tipo.value !== 'Franco compensatorio'; }); ver();
  const d = bg.querySelector('[data-del]');
  if (d) d.onclick = () => { if (!d.dataset.ok) { d.dataset.ok = 1; d.textContent = 'Tocá otra vez para eliminar'; return; } bg.remove(); upsert('licencias', { ...l, deleted: true }, `Eliminó licencia ${opName(byId('opips', l.opipId))} ${fmtD(l.desde)}`); };
}

/* ===== Vencimientos y carga de certificados ===== */
function vVenc() {
  const q = cpNorm(S.qv || '');
  const rows = live('certificados').filter((c) => !c.historico && (c.ambito === 'EMPRESA' || byId('opips', c.opipId)?.estado === 'Activo')).map((c) => ({ c, t: byId('certTipos', c.tipoId), quien: c.ambito === 'EMPRESA' ? 'EMPRESA (OPR)' : opName(byId('opips', c.opipId)), e: certEstado(c.vencimiento, byId('certTipos', c.tipoId)?.diasAviso) }))
    .filter((r) => (q ? cpNorm(`${r.quien} ${terName(r.c.terminalId)} ${r.c.numero}`).includes(q) : r.e.cls !== 'ok' || r.c.ambito === 'EMPRESA')).sort((a, b) => a.e.ord - b.e.ord || a.e.d - b.e.d);
  return `<button class="btn pri" id="pdf" style="width:100%;margin-bottom:12px">Cargar PDF de PNA</button><input id="pdf-f" type="file" accept="application/pdf" multiple hidden>
  <input class="search" type="search" id="qv" placeholder="Buscar persona o terminal" value="${esc(S.qv || '')}">
  <div class="card"><h2><span>${q ? 'Certificados' : 'Vencimientos'}</span></h2><p class="small muted" style="margin:0 0 4px">${q ? `${rows.length} encontrados` : 'Vencidos y por vencer, más los de la empresa. Buscá para ver también los vigentes.'}</p>${rows.slice(0, 120).map((r) => `<div class="cert"><b>${esc(r.quien)}</b><span class="small">${esc(r.t?.nombre || '')}${r.c.terminalId ? ' · ' + esc(terName(r.c.terminalId)) : ''}</span><div style="display:flex;justify-content:space-between;margin-top:4px"><span class="small muted">${fmtD(r.c.vencimiento)}</span><span class="b ${r.e.cls}">${esc(r.e.label)}</span></div></div>`).join('') || `<p class="muted small">${q ? 'No hay certificados con ese texto' : 'Nada por vencer'}</p>`}</div>`;
}
async function elegidos(files) {
  if (!files.length) return;
  toast('Leyendo los PDF…');
  try { await baseCompleta(true); } catch (e) { toast('Para cargar certificados hace falta internet. ' + errTxt(e), true); return; }
  ELEGIDOS.clear();
  const rutas = files.map((f, i) => { const r = `${i}/${f.name}`; ELEGIDOS.set(r, f); return r; });
  await cargarPdfs(rutas);
}
// misma revisión que en la PC, con una tarjeta por certificado
window.ccRevisar = (filas) => {
  filas.sort((a, b) => !!a.error - !!b.error || String(a.d.persona).localeCompare(String(b.d.persona)) || String(a.d.clase).localeCompare(String(b.d.clase)) || a.nombre.localeCompare(b.nombre));
  filas.forEach((f) => { f.usar = true; if (f.error) f.error = f.error.replace('Cargalo con "Nuevo certificado".', 'Cargalo a mano desde la PC.'); });
  let listo = false;
  const bg = sheet(`Certificados (${filas.length} PDF)`, '<div id="cc-b"></div>', () => {
    if (!filas.some((f) => f.usar)) return 'No hay nada para actualizar';
    if (listo) return undefined; listo = true;
    const b = bg.querySelector('.btn.pri'); b.disabled = true; b.textContent = 'Subiendo…';
    const t0 = Date.now();
    ccAplicar(filas).then((r) => {
      recogerCambios(t0); bg.remove(); render(); sincronizar();
      toast(r.errores.length ? `Se actualizaron ${r.hechos}. No se pudieron: ${r.errores.join(', ')}` : `${r.hechos} ${r.hechos === 1 ? 'certificado actualizado' : 'certificados actualizados'}`, !!r.errores.length);
    }).catch((e) => { recogerCambios(t0); bg.remove(); render(); toast(errTxt(e), true); });
    return 'Subiendo los PDF. No cierres la app.';
  });
  const ters = PC.live('terminales').filter((t) => t.tipo !== 'interno').sort((a, b) => (a.orden ?? 99) - (b.orden ?? 99));
  const pintar = () => {
    for (const f of filas) { f.plan = ccPlan(f, filas); f.usar = !!f.plan.ok && f.quitar !== true; }
    const info = ccInscripciones(filas).map((x) => `<b>${esc(PC.opName(PC.opById(x.opipId)))}</b>: la inscripción en el Registro también pasa a vencer el ${fmtD(x.vence)}. Falta la Disposición; podés subirla después.`);
    for (const f of filas.filter((x) => x.usar && x.d.clase === 'DI')) { const l = ccFaltanDe(f, filas); if (l.length) info.push(`<b>${esc(PC.opName(PC.opById(f.opipId)))}</b>: la Disposición autoriza instalaciones sin certificado nuevo: ${esc(l.join(' · '))}`); }
    $('#cc-b', bg).innerHTML = info.map((i) => `<p class="info">${i}</p>`).join('') + filas.map((f, i) => {
      if (f.error) return `<div class="cc"><h4>${esc(f.nombre)}</h4><span class="b bad">${esc(f.error)}</span></div>`;
      const di = f.d.clase === 'DI', ok = f.opipId && (di || f.terminalId);
      return `<div class="cc" data-i="${i}"><h4>${ok ? esc(PC.opName(PC.opById(f.opipId))) + ' · ' + (di ? 'Disposición' : esc(PC.terName(f.terminalId))) : esc(f.nombre)}</h4><span class="small muted">${esc(f.d.numero.replace(/-APN.*/, ''))} · registro ${fmtD(f.d.emision)}</span>
        ${f.opAuto && !f.abrir ? '' : `<label class="f">OPIP${f.opipId ? '' : ` (dice: ${esc(f.d.persona)})`}<select data-k="opipId">${PC.optsOpips(f.opipId)}</select></label>`}
        ${di || (f.terAuto && !f.abrir) ? '' : `<label class="f">Terminal${f.terAuto ? '' : ` (dice: ${esc(f.d.instalacion)})`}<select data-k="terminalId">${PC.opt('', '— Terminal —', f.terminalId)}${ters.map((t) => PC.opt(t.id, t.codigo, f.terminalId)).join('')}</select></label>`}
        ${f.abrir || !f.d.vencimiento ? `<label class="f">Vence<input type="date" data-k="vence" value="${esc(f.vence)}"></label>` : `<div class="small">Vence <b>${fmtD(f.vence)}</b></div>`}
        <span class="b ${f.plan.cls === 'none' ? 'm' : f.plan.cls}">${esc(f.plan.txt)}</span>
        <div style="display:flex;gap:10px;align-items:center;margin-top:8px"><label class="small" style="flex:1;display:flex;gap:8px;align-items:center;min-height:36px"><input type="checkbox" data-k="usar" style="width:22px;min-height:22px" ${f.usar ? 'checked' : ''} ${f.plan.ok ? '' : 'disabled'}>Cargar</label>${f.abrir ? '' : '<button type="button" class="btn sm" data-ed>Corregir</button>'}</div></div>`;
    }).join('');
    const n = filas.filter((f) => f.usar).length, b = bg.querySelector('.btn.pri'); b.textContent = `Actualizar ${n}`; b.disabled = !n;
  };
  filas.forEach((f) => { f.opAuto = !!f.opipId; });
  $('#cc-b', bg).addEventListener('change', (e) => { const c = e.target.closest('[data-i]'); if (!c || listo) return; const f = filas[c.dataset.i], k = e.target.dataset.k; if (k === 'usar') f.quitar = !e.target.checked; else f[k] = e.target.value; pintar(); });
  $('#cc-b', bg).addEventListener('click', (e) => { if (e.target.closest('[data-ed]') && !listo) { filas[e.target.closest('[data-i]').dataset.i].abrir = true; pintar(); } });
  pintar();
  return { filas };
};

/* ===== Entrada: Dropbox, carpeta, usuario ===== */
function fuera(html) {
  document.body.classList.add('fuera'); $('#per').textContent = 'Guardias · iPhone';
  document.querySelectorAll('.sheet-bg').forEach((x) => x.remove());
  $('#main').innerHTML = `<div class="setup"><img alt="" src="icon.png">${html}</div>`;
  return $('#main form');
}
/** Formulario con error a la vista. fn devuelve o tira un Error */
function form(html, fn) {
  const f = fuera(`<form class="form" novalidate>${html}<div class="err" role="alert"></div></form>`);
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); const b = f.querySelector('.btn.pri'), t = b.textContent, er = f.querySelector('.err');
    er.innerHTML = ''; b.disabled = true; b.textContent = 'Un momento…';
    try { await new Promise((s) => setTimeout(s, 30)); await fn(f); } catch (x) { b.disabled = false; b.textContent = t; er.innerHTML = `<div class="alert" style="margin:12px 0 0">${esc(x.code ? errTxt(x) : x.message)}</div>`; f.querySelectorAll('[type=password]').forEach((i) => { i.value = ''; }); }
  });
  return f;
}
const campo = (n, t, a = '') => `<label class="f">${t}<input name="${n}" ${a}></label>`;
const CLAVE2 = campo('c1', 'Contraseña nueva (mínimo 8 caracteres)', 'type="password" autocomplete="new-password"') + campo('c2', 'Repetir contraseña', 'type="password" autocomplete="new-password"');
const leerClave2 = (f) => { if (f.c1.value !== f.c2.value) throw new Error('Las dos contraseñas no son iguales.'); return f.c1.value; };

function aviso(titulo, texto) {
  const f = form(`<h2>${esc(titulo)}</h2><p class="muted">${esc(texto)}</p><button class="btn pri">Probar de nuevo</button><button type="button" class="lnk" data-rec>Cambiar la conexión con Dropbox</button>`, () => (SESION ? entrar(SESION) : empezar()));
  f.querySelector('[data-rec]').onclick = pConectar;
}
function pConectar() {
  status('', '');
  const f = form(`<h2>Conectar Dropbox</h2><p class="muted">${navigator.standalone === false ? '<b>Primero agregá la app a la pantalla de inicio</b> (Compartir → Agregar a inicio) y conectala desde ahí. ' : ''}Hace falta una sola vez en este teléfono. La cuenta de Dropbox tiene que tener acceso a la carpeta de HYDRA OPIP.</p>
    <button type="button" class="btn" data-a>1. Abrir Dropbox y tocar Permitir</button><div style="height:14px"></div>${campo('cod', '2. Pegá acá el código que te muestra', 'autocomplete="off" autocapitalize="off" spellcheck="false"')}<button class="btn pri">Conectar</button>`, async (x) => {
    if (!DBX.ver) throw new Error('Primero tocá el botón 1.');
    if (!x.cod.value.trim()) throw new Error('Falta el código.');
    try { await DBX.codigo(x.cod.value); } catch (e) { throw e.code === 'permiso' ? new Error('El código no sirve o ya venció. Tocá el botón 1 para pedir otro.') : e; }
    CFG.carpeta = ''; guardarCfg(); await empezar();
  });
  f.querySelector('[data-a]').onclick = () => DBX.autorizar();
}
async function pCarpeta() {
  const l = await DBX.carpetas();
  const ok = async (r) => { if (r !== CFG.carpeta) { CFG.carpeta = r; guardarCfg(); for (const k of ['cache', 'rev', 'usuarios']) LS(k, null); BASE = null; D = null; PC.S.db = null; } await empezar(); };
  if (l.length === 1) return ok(l[0].ruta);
  const f = form(`<h2>Carpeta de HYDRA OPIP</h2>${l.length ? '<p class="muted">Hay más de una. La primera es la que se usó más recientemente.</p>' : '<p class="muted">No se encontró la base del programa en esta cuenta de Dropbox. Pedí que te compartan la carpeta, aceptala y probá de nuevo. También podés escribir la ruta.</p>'}
    ${l.map((x) => `<button type="button" class="btn" style="margin-bottom:10px;height:auto;padding:10px 16px" data-r="${esc(x.ruta)}">${esc(x.ruta)}<br><small class="muted">${new Date(x.fecha).toLocaleString('es-AR')}</small></button>`).join('')}
    ${l.length ? '' : campo('ruta', 'Ruta en Dropbox', 'placeholder="/HYDRA OPIP MANAGER" autocapitalize="off"')}<button class="btn pri">${l.length ? 'Buscar de nuevo' : 'Probar de nuevo'}</button><button type="button" class="lnk" data-otra>Usar otra cuenta de Dropbox</button>`, async (x) => {
    const r = x.ruta && x.ruta.value.trim().replace(/\/+$/, ''); if (!r) { await pCarpeta(); return; }
    await DBX.meta((r.startsWith('/') ? r : '/' + r) + '/hydra_opip.json'); await ok(r.startsWith('/') ? r : '/' + r);
  });
  f.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) ok(b.dataset.r); });
  f.querySelector('[data-otra]').onclick = pConectar;
  return undefined;
}
async function empezar() {
  SESION = null;
  if (!DBX.conectado()) { pConectar(); return; }
  try {
    if (!CFG.carpeta) { fuera('<p class="muted">Buscando la carpeta de HYDRA OPIP…</p>'); await pCarpeta(); return; }
    if (!USU.vivos().length) { fuera('<p class="muted">Leyendo los usuarios…</p>'); await USU.traer(); } else USU.traer().catch(() => {});
  } catch (e) { if (e.code === 'permiso') { DBX.tk = {}; DBX.guardar(); pConectar(); toast(errTxt(e), true); } else aviso('No se pudo conectar', errTxt(e)); return; }
  if (!USU.vivos().length) { aviso('Todavía no hay usuarios', 'Abrí HYDRA OPIP 2.2.0 o más nuevo en una PC y creá el administrador. Cuando Dropbox sincronice, entrás acá con el mismo usuario.'); return; }
  pIngreso();
}
function pIngreso() {
  status('', '');
  form(`<h2>HYDRA OPIP</h2><p class="muted">Entrá con el mismo usuario de la PC.</p>${campo('u', 'Usuario', `autocomplete="username" autocapitalize="off" spellcheck="false" value="${esc(LS('ult') || '')}"`)}${campo('c', 'Contraseña', 'type="password" autocomplete="current-password"')}<button class="btn pri">Ingresar</button><p class="small muted">Si te la olvidaste, un administrador te pone una nueva desde la PC.</p>`, async (f) => {
    try { await USU.traer(); } catch (e) { if (e.code !== 'red') throw e; }
    const u = await USU.ingresar(f.u.value, f.c.value); LS('ult', u.usuario);
    if (u.debeCambiar) pPrimera(u); else await entrar(u);
  });
}
function pPrimera(u) {
  form(`<h2>Elegí tu contraseña</h2><p class="muted">La que te dieron era provisoria. La nueva sirve también en la PC.</p>${CLAVE2}<button class="btn pri">Guardar y entrar</button>`, async (f) => { await entrar(await USU.cambiar(u.id, leerClave2(f))); });
}
async function entrar(u) {
  SESION = USU.publico(u);
  BASE = BASE || LS('cache'); rearmar();
  if (D) { document.body.classList.remove('fuera'); S.tab = 'hoy'; render(); } else fuera('<p class="muted">Trayendo los datos…</p>');
  await sincronizar();
  if (D && SESION) { document.body.classList.remove('fuera'); render(); }
  traerPuerto();
}
function salir() { SESION = null; D = null; PC.S.db = null; S.q = S.qv = ''; S.dia = null; empezar(); }

function pAjustes() {
  const n = pendientes();
  const bg = sheet('Ajustes', `<p style="margin:0 0 4px"><b>${esc(SESION.nombre)}</b> · ${SESION.rol === 'admin' ? 'administrador' : 'usuario'}</p><p class="small muted" style="margin:0 0 14px">Carpeta: ${esc(CFG.carpeta)}<br>Este teléfono: ${esc(CFG.equipo)}<br>${n ? `${n} cambio(s) esperan que una PC los incorpore` : 'Sin cambios pendientes'}<br>Versión ${'1.2.0'}</p>
    ${[['sinc', 'Sincronizar ahora'], ['clave', 'Cambiar mi contraseña'], ['tema', 'Tema claro / oscuro'], ['carp', 'Cambiar la carpeta de Dropbox'], ['desc', 'Desconectar Dropbox'], ['salir', 'Cerrar sesión']].map(([k, t]) => `<button type="button" class="btn" style="width:100%;margin-bottom:10px" data-k="${k}">${t}</button>`).join('')}`, () => {});
  bg.querySelector('.btn.pri').remove(); bg.querySelector('[data-x]').textContent = 'Cerrar';
  bg.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]'); if (!b) return; const k = b.dataset.k;
    if (k === 'tema') { tema(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); return; }
    if ((k === 'desc' || k === 'carp') && todosPend().length && !b.dataset.ok) { b.dataset.ok = 1; b.textContent = 'Hay cambios sin incorporar y se pierden. Tocá otra vez'; return; }
    bg.remove();
    if (k === 'sinc') sincronizar(true);
    if (k === 'salir') salir();
    if (k === 'clave') pClave();
    if (k === 'desc' || k === 'carp') {
      for (const x of ['cache', 'rev', 'usuarios', 'pend', 'sub']) LS(x, null);
      PEND = {}; BASE = null; D = null; OTROS = []; PC.S.db = null; CFG.carpeta = ''; guardarCfg();
      if (k === 'desc') { DBX.api('auth/token/revoke', null).catch(() => {}); DBX.tk = {}; DBX.guardar(); }
      empezar();
    }
  });
}
function pClave() {
  let fin = false;
  const bg = sheet('Cambiar mi contraseña', campo('c0', 'Contraseña actual', 'type="password" autocomplete="current-password"') + CLAVE2, (fd) => {
    if (fin) return undefined;
    if (fd.c1 !== fd.c2) return 'Las dos contraseñas no son iguales.';
    const b = bg.querySelector('.btn.pri'); b.disabled = true;
    (async () => {
      try { await USU.ingresar(SESION.usuario, fd.c0).catch((e) => { throw new Error(/incorrectos/.test(e.message) ? 'La contraseña actual no es correcta.' : e.message); }); await USU.cambiar(SESION.id, fd.c1); fin = true; bg.remove(); toast('Contraseña cambiada. Sirve también en la PC.'); } catch (e) { b.disabled = false; bg.querySelector('.err').innerHTML = `<div class="alert">${esc(e.code ? errTxt(e) : e.message)}</div>`; }
    })();
    return 'Un momento…';
  });
}
function tema(t) { document.documentElement.dataset.theme = t; LS('tema', t); if (window.HydraAndroid) HydraAndroid.tema(t === 'light'); }

/* ===== Reglas de guardias y situación operativa (los cálculos son los de la PC, en reglas.js) ===== */
let RGL = new Map(), PTC = new Map(); // id de guardia → reglas que rompe / buque que hay que cubrir
/** Corre un cálculo de la PC sobre los datos del celular */
function conD(fn) { const v = PC.S.db; PC.S.db = D; try { return fn(); } finally { PC.S.db = v; } }
function recalcular() {
  try {
    const f = S.tab === 'semana' ? (S.dia || hoyIso()) : hoyIso();
    conD(() => { RGL = reglasDelPeriodo(f, f); PTC = ptoPorCubrir(); });
  } catch (e) { RGL = new Map(); PTC = new Map(); }
}
/** En la hoja de la guardia: avisa qué regla se rompe mientras se elige el OPIP o las horas */
function avisoRegla(key) {
  const bg = [...document.querySelectorAll('.sheet-bg')].pop(), [f, turno, ter, slot] = key.split('|'); if (!bg) return;
  const p = document.createElement('p'); p.className = 'alert'; p.setAttribute('role', 'status'); p.hidden = true; bg.querySelector('.err').before(p);
  const ver = () => {
    const op = bg.querySelector('[name=op]').value, h = Number(bg.querySelector('[name=h]').value || 12);
    const r = op ? conD(() => reglasDeGuardia({ id: gid(f, turno, ter, slot), fecha: f, turno, terminalId: ter, slot: Number(slot), opipId: op, horas: h })) : [];
    p.hidden = !r.length; p.textContent = r.length ? `⛔ Rompe ${r.length > 1 ? r.length + ' reglas' : 'una regla'}: ${r.map((x) => x.txt).join(' · ')}. Podés guardarla igual.` : '';
  };
  bg.querySelector('[name=op]').addEventListener('change', ver); bg.querySelector('[name=h]').addEventListener('input', ver); ver();
}

const PUERTO_PDF = 'https://puertobahiablanca.com/vts/movimientos.pdf';
/** Baja el PDF del puerto. Android lo pide directo; la página del iPhone no puede y se lo pide a Dropbox, que lo deja un momento en "movil". */
async function bajarPuerto() {
  if (window.HydraAndroid) { const r = await fetch('/puerto.pdf'); if (!r.ok) throw new Error('No se pudo consultar la página del puerto.'); return r.arrayBuffer(); }
  const path = `${CFG.carpeta}/movil/puerto_${CFG.equipo}_${Date.now().toString(36)}.pdf`, pausa = (ms) => new Promise((s) => setTimeout(s, ms));
  try {
    let r = await DBX.api('files/save_url', { path, url: PUERTO_PDF });
    for (let i = 0; r['.tag'] !== 'complete'; i++) {
      if (r['.tag'] === 'failed' || i > 25) throw new Error('No se pudo consultar la página del puerto.');
      const id = r.async_job_id || r.job; await pausa(1200); r = { ...(await DBX.api('files/save_url/check_job_status', { async_job_id: id })), job: id };
    }
    return await (await DBX.llamar('https://content.dropboxapi.com/2/files/download', { method: 'POST', headers: { 'Dropbox-API-Arg': DBX.arg({ path }) } })).arrayBuffer();
  } finally { DBX.api('files/delete_v2', { path }).catch(() => {}); }
}
async function traerPuerto(aMano) {
  if (!SESION || PTO.cargando || (!aMano && Date.now() - PTO.hora < 10 * 60000)) return;
  PTO.cargando = true; PTO.hora = Date.now(); if (aMano) render();
  try {
    const l = await ptoLeer(await bajarPuerto()); Object.assign(PTO, l, { error: '' });
    const antes = LS('puerto'), nuevos = antes ? l.mov.filter((m) => !antes.includes(ptoClave(m))) : [];
    nuevos.forEach((m) => PTO.nuevos.add(ptoClave(m))); LS('puerto', l.mov.map(ptoClave));
    const n = D ? conD(() => nuevos.filter((m) => { const t = ptoTerminal(m); return t && t.activo !== false; })) : [];
    if (n.length) toast(`⚓ ${n[0].buque} ${n[0].mov.toLowerCase()} ${n[0].lugar} ${fmtDT(ptoHora(n[0]))}${n.length > 1 ? ` y ${n.length - 1} más` : ''}`); else if (aMano) toast('Situación operativa actualizada');
  } catch (e) { PTO.error = e.code ? errTxt(e) : e.message; if (aMano) toast(PTO.error); }
  PTO.cargando = false; if (SESION && D && !$('.sheet-bg') && !(document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName))) render();
}
function cardPuerto() {
  const ahora = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const filas = conD(() => (PTO.mov || []).map((m) => {
    const h = ptoHora(m), t = ptoTerminal(m), nuestra = t && t.activo !== false, tu = ptoTurno(h);
    const gs = nuestra ? live('guardias').filter((g) => g.opipId && g.fecha === tu.f && g.turno === tu.t && g.terminalId === t.id) : [];
    const op = !nuestra ? '' : gs.length ? `<br><small class="muted">OPIP: ${gs.map((g) => esc(opShort(byId('opips', g.opipId)))).join(' / ')}</small>` : '<br><small class="rgl">Sin OPIP en ese turno</small>';
    return `<div class="row"${h < ahora || !nuestra ? ' style="opacity:.65"' : ''}><span class="ter">${fmtDT(h)}</span><span class="who">${esc(m.buque)}${PTO.nuevos.has(ptoClave(m)) ? ' <span class="b warn">Nuevo</span>' : ''}${op}</span><span class="h" style="text-align:right">${/ENTRADA/.test(m.mov) ? '↘ Entra' : /ZARPADA|SALIDA/.test(m.mov) ? '↗ Zarpa' : esc(m.mov)}<br>${esc(m.lugar)}</span></div>`;
  }));
  const faltan = [...PTC].map(([id, txt]) => { const m = /^gu_(\d{4}-\d\d-\d\d)_([DN])_(.+)_(\d+)$/.exec(id); return { f: m[1], t: m[2], ter: m[3], s: Number(m[4]), txt }; }).sort((a, b) => (a.f + (a.t === 'N' ? 'N' : 'D')).localeCompare(b.f + (b.t === 'N' ? 'N' : 'D')));
  return `${faltan.length ? `<div class="card"><h2><span>⚓ Guardias por cubrir (${faltan.length})</span></h2>${faltan.map((x) => `<div class="row tap" data-slot="${esc(x.f)}|${x.t}|${esc(x.ter)}|${x.s}"><span class="ter">${fmtD(x.f).slice(0, 5)}<br><small class="muted">${x.t === 'D' ? '☀ día' : '☾ noche'}</small></span><span class="who">${esc(terName(x.ter))}${x.s > 1 ? ' aux.' : ''}<br><small class="muted">${esc(x.txt)}</small></span></div>`).join('')}</div>` : ''}
  <div class="card"><h2><span>⚓ Situación operativa</span><button class="btn sm" id="pto" ${PTO.cargando ? 'disabled' : ''}>${PTO.cargando ? 'Actualizando…' : 'Actualizar'}</button></h2>
    ${PTO.error ? `<p class="small rgl">${esc(PTO.error)}</p>` : ''}${filas.join('') || (PTO.mov ? '<p class="muted small">El puerto no tiene movimientos anunciados</p>' : PTO.error ? '' : '<p class="muted small">Consultando al puerto…</p>')}
    ${PTO.emitido ? `<p class="small muted" style="margin:8px 0 0">Informe del puerto del ${fmtDT(PTO.emitido)}. Hora de remolques. En gris, los que ya pasaron o no son de nuestras terminales.</p>` : ''}</div>`;
}

/* ===== Semana en PDF: imprimir o compartir ===== */
const aDT = (s) => (s ? new Date(s.length > 10 ? s : s + 'T00:00') : null);
const fmtDT = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}${s.length > 10 ? ' ' + s.slice(11, 16) : ''}` : '');
/** Buques en una terminal durante un turno, con el mismo criterio que la planificación de la PC */
function buquesTurno(ter, f, t) {
  const ini = pd(f); ini.setHours(t === 'D' ? 7 : 19); const fin = new Date(ini.getTime() + 12 * 3600000);
  return live('servicios').filter((s) => s.terminalId === ter).map((s) => {
    const ll = aDT(s.eta) || aDT(s.amarre), z = aDT(s.zarpada);
    if (!ll || !(ll < fin && (!z || z > ini)) || (!s.amarre && ll < ini)) return '';
    return s.buque + (s.posta ? ' · ' + s.posta : '') + (ll >= ini ? ` ${s.eta ? 'ETA' : 'Amarre'} ${pad(ll.getHours())}:${pad(ll.getMinutes())}` : '');
  }).filter(Boolean);
}
function datosSemana(desde) {
  const cols = terms().flatMap((t) => Array.from({ length: t.puestos || 1 }, (_, i) => ({ t, s: i + 1 })));
  const ds = Array.from({ length: 7 }, (_, i) => addD(desde, i)), hasta = ds[6];
  const filas = ds.flatMap((f) => ['D', 'N'].map((turno) => ({ dia: turno === 'D' ? `${DIAS[pd(f).getDay()]} ${fmtDT(f)}` : '', turno,
    celdas: cols.map((c) => { const g = guardia(f, turno, c.t.id, c.s), o = g && byId('opips', g.opipId); return { t: o ? opShort(o) + (Number(g.horas) !== 12 ? ` (${num(g.horas)}h)` : '') : '', b: c.s === 1 ? buquesTurno(c.t.id, f, turno) : [] }; }) })));
  const bq = live('servicios').filter((s) => { const a = (s.eta || s.amarre || '').slice(0, 10); return a && a <= hasta && (s.zarpada || '9999').slice(0, 10) >= desde; }).sort((a, b) => String(a.eta || a.amarre).localeCompare(String(b.eta || b.amarre)));
  return { titulo: 'Planificación semanal de guardias OPIP', rango: `${fmtD(desde)} al ${fmtD(hasta)}`, pie: `HYDRA OPIP · ${SESION.nombre} · ${new Date().toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' })}`,
    cols: cols.map((c) => c.t.codigo + (c.s > 1 ? ' aux.' : '')), filas,
    buques: { cab: ['Terminal', 'Buque', 'Posta / sitio', 'Llegada', 'Zarpada'], filas: bq.map((s) => [terName(s.terminalId), s.buque, s.posta || '', s.amarre ? 'Amarre ' + fmtDT(s.amarre) : 'ETA ' + fmtDT(s.eta), fmtDT(s.zarpada) || '-']) } };
}
function pSemana() {
  const f = S.dia || hoyIso(), lunes = addD(f, -((pd(f).getDay() + 6) % 7)), and = !!window.HydraAndroid;
  const salida = (desde, imprimir) => {
    if (!desde) return 'Elegí desde qué día.';
    if ((D.desde && desde < D.desde) || (D.hasta && addD(desde, 6) > D.hasta)) return `En el celular hay guardias del ${fmtD(D.desde)} al ${fmtD(D.hasta)}. Para esa semana usá la PC.`;
    const d = datosSemana(desde), u = pdfSemana(d), nombre = `Guardias semana ${d.rango.replace(/\//g, '-')}.pdf`;
    if (and) { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); HydraAndroid.pdf(nombre, btoa(s), imprimir); return ''; }
    const a = new File([u], nombre, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [a] })) navigator.share({ files: [a] }).catch((e) => { if (e.name !== 'AbortError') toast('No se pudo abrir el menú para compartir'); });
    else { const l = document.createElement('a'); l.href = URL.createObjectURL(a); l.download = nombre; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 60000); }
    return '';
  };
  const bg = sheet('Imprimir la semana', `<label class="f">Desde<input type="date" name="desde" required value="${lunes}"></label><p class="small muted" style="margin:0 0 14px">Siete días, hasta el <b data-h></b>. Arma un PDF apaisado con todas las terminales, día y noche.${and ? '' : ' Se abre el menú del teléfono: elegí Imprimir, WhatsApp o Guardar.'}</p>`, (fd) => salida(fd.desde, false), and ? '<button type="button" class="btn" data-imp>Imprimir</button>' : '');
  const i = bg.querySelector('[name=desde]'), h = () => { bg.querySelector('[data-h]').textContent = i.value ? fmtD(addD(i.value, 6)) : '—'; }; i.oninput = h; h();
  bg.querySelector('.btn.pri').textContent = and ? 'Compartir' : 'Imprimir o compartir';
  const b = bg.querySelector('[data-imp]'); if (b) b.onclick = () => { const e = salida(i.value, true); if (e) bg.querySelector('.err').innerHTML = `<div class="alert">${esc(e)}</div>`; else bg.remove(); };
}

/* ===== Arranque ===== */
document.addEventListener('click', (e) => {
  if (e.target.closest('#aj')) pAjustes();
  if (e.target.closest('#pdf')) $('#pdf-f').click();
  if (e.target.closest('#sem-imp')) pSemana();
  if (e.target.closest('#pto')) traerPuerto(true);
});
document.addEventListener('change', (e) => { if (e.target.id === 'pdf-f') { const l = [...e.target.files]; e.target.value = ''; elegidos(l); } });
let visto = Date.now();
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') { visto = Date.now(); return; }
  if (!SESION) return;
  if (Date.now() - visto > 30 * 60000) { toast('Pasaron más de 30 minutos. Volvé a ingresar.'); salir(); return; }
  if (!$('.sheet-bg')) { sincronizar(); traerPuerto(); }
});
setInterval(() => { if (SESION && document.visibilityState === 'visible' && !$('.sheet-bg')) { sincronizar(); traerPuerto(); } }, 180000);
/** Botón Atrás de Android: cierra la hoja, vuelve a Hoy o deja salir */
window.hydraAtras = () => {
  const h = [...document.querySelectorAll('.sheet-bg')].pop();
  if (h) { const x = h.querySelector('.btn.pri'); if (!(x && x.disabled && /Subiendo/.test(x.textContent))) h.remove(); return true; }
  if (SESION && S.tab !== 'hoy') { S.tab = 'hoy'; render(); return true; }
  return false;
};
tema(LS('tema') || 'dark');
empezar();
}
