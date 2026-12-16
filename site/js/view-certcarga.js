/* Carga automática de certificados PNA: lee los PDF, muestra qué va a cambiar y actualiza los vencimientos */
'use strict';

const ccTipoInst = () => certTipo('ct_4') || live('certTipos').find((t) => t.ambito === 'OPIP' && t.porTerminal && /instalaci/i.test(t.nombre));
const ccTipoReg = () => certTipo('ct_1') || live('certTipos').find((t) => t.ambito === 'OPIP' && !t.porTerminal && /registro/i.test(t.nombre));
const ccDig = (s) => String(s || '').replace(/\D/g, '');

/** Busca la persona: por DNI, por N° de registro y por nombre. Si hay duda devuelve '' y elige el usuario. */
function ccBuscarOpip(d) {
  const ops = live('opips');
  if (d.dni) { const x = ops.filter((o) => ccDig(o.dni) === d.dni); if (x.length === 1) return x[0].id; }
  const pal = cpNorm(d.persona).split(/[^A-Z]+/).filter(Boolean);
  const tiene = (w) => pal.some((p) => p === w || (w.length >= 3 && p.length >= 3 && (p.startsWith(w) || w.startsWith(p))));
  const c = ops.map((o) => {
    const ap = cpNorm(o.apellido).split(/[^A-Z]+/).filter(Boolean), no = cpNorm(o.nombre).split(/[^A-Z]+/).filter(Boolean);
    if (!ap.length || !ap.every((w) => pal.includes(w))) return null;
    if (d.dni && ccDig(o.dni) && ccDig(o.dni) !== d.dni) return null; // mismo nombre, otro DNI
    const n = no.filter(tiene).length;
    if (no.length && !n) return null;
    return { o, p: n * 2 + (d.rl && o.legajo === d.rl ? 5 : 0) + (o.estado === 'Baja' ? -1 : 0) };
  }).filter(Boolean).sort((a, b) => b.p - a.p);
  if (!c.length || (c[1] && c[1].p === c[0].p)) return '';
  return c[0].o.id;
}
function ccBuscarTerminal(inst) {
  const n = cpNorm(inst); if (!n) return '';
  const ts = live('terminales').filter((t) => t.tipo !== 'interno');
  const apr = ts.filter((t) => (t.instPna || []).includes(n)); if (apr.length === 1) return apr[0].id; // elegida a mano antes
  const cod = cpCodigo(inst);
  const t = cod && ts.filter((x) => x.codigo === cod).sort((a, b) => (b.activo !== false) - (a.activo !== false))[0];
  return t ? t.id : '';
}
/** Orden de emisión según el número GDE (año + correlativo) */
const ccOrden = (num) => { const m = /-(\d{4})-(\d+)-/.exec(num || ''); return m ? Number(m[1]) * 1e10 + Number(m[2]) : 0; };

function ccExistentes(f) {
  const tipo = f.d.clase === 'CE' ? ccTipoInst() : ccTipoReg();
  return live('certificados').filter((c) => c.ambito === 'OPIP' && !c.historico && c.opipId === f.opipId && c.tipoId === tipo.id && (f.d.clase === 'DI' || c.terminalId === f.terminalId))
    .sort((a, b) => (b.vencimiento || '').localeCompare(a.vencimiento || '') || ccOrden(b.numero) - ccOrden(a.numero));
}
/** Qué corresponde hacer con cada PDF */
function ccPlan(f, filas) {
  if (f.error) return { cls: 'bad', txt: f.error };
  if (!f.opipId) return { cls: 'warn', txt: 'Elegí el OPIP' };
  if (f.d.clase === 'CE' && !f.terminalId) return { cls: 'warn', txt: 'Elegí la terminal' };
  if (!f.vence) return { cls: 'warn', txt: 'Poné la fecha de vencimiento' };
  const clave = (x) => `${x.d.clase}|${x.opipId}|${x.terminalId || ''}`;
  const rival = filas.find((x) => x !== f && !x.error && x.vence && x.d.numero !== f.d.numero && clave(x) === clave(f) && (x.vence > f.vence || (x.vence === f.vence && ccOrden(x.d.numero) > ccOrden(f.d.numero))));
  if (filas.some((x) => x !== f && !x.error && x.d.numero === f.d.numero && filas.indexOf(x) < filas.indexOf(f))) return { cls: 'none', txt: 'Está repetido en esta carga' };
  if (rival) return { cls: 'none', txt: 'En esta carga hay uno más nuevo' };
  const ex = ccExistentes(f), a = ex[0];
  const rep = ex.length > 1 ? ` · une ${ex.length} registros repetidos` : '';
  if (!a) return { ok: true, cls: 'ok', txt: 'Nuevo' };
  const mismo = a.numero === f.d.numero || (ccDig(a.numero).length >= 8 && ccDig(f.d.numero).includes(ccDig(a.numero)));
  if (mismo || (!a.numero && a.vencimiento === f.vence)) {
    const falta = a.numero !== f.d.numero || a.vencimiento !== f.vence || a.emision !== f.d.emision || !a.archivo || ex.length > 1;
    return falta ? { ok: true, completa: true, cls: 'ok', txt: `Completa el que ya estaba${a.vencimiento !== f.vence ? ` (vencía ${fmtD(a.vencimiento)})` : ''}${rep}` } : { cls: 'none', txt: 'Ya está cargado' };
  }
  if ((a.vencimiento || '') > f.vence || (a.vencimiento === f.vence && ccOrden(a.numero) > ccOrden(f.d.numero))) return { cls: 'none', txt: `Es más viejo que el cargado (vence ${fmtD(a.vencimiento)})` };
  return { ok: true, cls: 'ok', txt: (a.vencimiento === f.vence ? 'Reemplaza al cargado, mismo vencimiento' : `Renueva: vencía ${fmtD(a.vencimiento)}`) + rep };
}
/** Certificados nuevos sin su Disposición: la inscripción en el registro vence el mismo día, hay que correrla también. */
function ccInscripciones(filas) {
  const out = [];
  for (const id of new Set(filas.filter((f) => f.usar && f.d.clase === 'CE').map((f) => f.opipId))) {
    const ce = filas.filter((f) => f.usar && f.d.clase === 'CE' && f.opipId === id).sort((a, b) => b.vence.localeCompare(a.vence))[0];
    const di = filas.filter((f) => f.usar && f.d.clase === 'DI' && f.opipId === id).map((f) => f.vence).sort().pop() || '';
    const act = ccExistentes({ d: { clase: 'DI' }, opipId: id })[0];
    if (ce.vence > di && ce.vence > ((act && act.vencimiento) || '')) out.push({ opipId: id, vence: ce.vence, rl: ce.d.rl, emision: ce.d.emision });
  }
  return out;
}
/** Instalaciones que autoriza la Disposición y que no tienen certificado con ese vencimiento */
function ccFaltanDe(di, filas) {
  return di.d.instalaciones.filter((i) => {
    const t = ccBuscarTerminal(i); if (!t) return true;
    return !filas.some((f) => f.usar && f.d.clase === 'CE' && f.opipId === di.opipId && f.terminalId === t && f.vence >= di.vence)
      && !ccExistentes({ d: { clase: 'CE' }, opipId: di.opipId, terminalId: t }).some((c) => (c.vencimiento || '') >= di.vence);
  });
}

async function elegirPdfs() { const r = await window.api.certElegir(); if (r.length) await cargarPdfs(r); }

async function cargarPdfs(rutas) {
  toast(`Leyendo ${rutas.length} PDF…`);
  const filas = [];
  for (const ruta of rutas) {
    const f = { ruta, nombre: ruta.split(/[\\/]/).pop(), d: {}, opipId: '', terminalId: '', vence: '' };
    try {
      const { texto, campos } = await certLeerPdf(await window.api.certLeer(ruta));
      f.d = certInterpretar(texto, campos);
      if (f.d.error) f.error = f.d.error;
      else if (!f.d.numero) f.error = 'No se encontró el número del certificado.';
      else { f.opipId = ccBuscarOpip(f.d); f.terminalId = f.d.clase === 'CE' ? ccBuscarTerminal(f.d.instalacion) : ''; f.terAuto = f.terminalId; f.vence = f.d.vencimiento; }
    } catch (e) { f.error = e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''); }
    filas.push(f);
  }
  return ccRevisar(filas);
}

function ccRevisar(filas) {
  filas.sort((a, b) => !!a.error - !!b.error || String(a.d.persona).localeCompare(String(b.d.persona)) || String(a.d.clase).localeCompare(String(b.d.clase)) || a.nombre.localeCompare(b.nombre));
  filas.forEach((f) => { f.usar = true; });
  const m = modal({
    title: `Cargar certificados PNA (${filas.length} PDF)`, wide: true, saveText: 'Actualizar',
    body: '<div id="cc-b"></div>',
    onSave: async () => {
      const sel = filas.filter((f) => f.usar);
      if (!sel.length) { toast('No hay nada para actualizar', true); return false; }
      const b = $('[data-save]', m.el); if (b.disabled) return false; b.disabled = true;
      const r = await ccAplicar(filas);
      CE_F.tab = 'OPIP'; rerender();
      toast(r.errores.length ? `Se actualizaron ${r.hechos}. No se pudieron: ${r.errores.join(', ')}` : `${r.hechos} ${r.hechos === 1 ? 'certificado actualizado' : 'certificados actualizados'}`, !!r.errores.length);
    },
  });
  const pintar = () => {
    for (const f of filas) { f.plan = ccPlan(f, filas); f.usar = !!f.plan.ok && f.quitar !== true; }
    const info = [];
    for (const x of ccInscripciones(filas)) info.push(`<b>${esc(opName(opById(x.opipId)))}</b>: la inscripción en el Registro OPIP también pasa a vencer el ${fmtD(x.vence)}. No está la Disposición en esta carga; podés subirla después.`);
    for (const f of filas.filter((x) => x.usar && x.d.clase === 'DI')) { const l = ccFaltanDe(f, filas); if (l.length) info.push(`<b>${esc(opName(opById(f.opipId)))}</b>: la Disposición autoriza instalaciones sin certificado nuevo: ${esc(l.join(' · '))}`); }
    $('#cc-b', m.el).innerHTML = `${info.length ? `<ul class="cc-info">${info.map((i) => `<li>${i}</li>`).join('')}</ul>` : ''}
      <div class="table-wrap" style="max-height:56vh"><table class="t" id="cc-t"><thead><tr><th></th><th>Archivo</th><th>OPIP</th><th>Terminal</th><th>N°</th><th>Registro</th><th>Vence</th><th>Qué hace</th></tr></thead><tbody>${filas.map((f, i) => {
    if (f.error) return `<tr><td></td><td class="cc-f small">${esc(f.nombre)}</td><td colspan="5"></td><td><span class="b bad" style="white-space:normal">${esc(f.error)}</span></td></tr>`;
    return `<tr data-i="${i}"><td><input type="checkbox" data-k="usar" ${f.usar ? 'checked' : ''} ${f.plan.ok ? '' : 'disabled'}></td><td class="cc-f small">${esc(f.nombre)}</td>
      <td><select data-k="opipId" title="${esc(f.d.persona)}">${optsOpips(f.opipId)}</select>${f.opipId ? '' : `<div class="small muted">Dice: ${esc(f.d.persona)}</div>`}</td>
      <td>${f.d.clase === 'DI' ? '<span class="muted">Disposición (registro)</span>' : `<select data-k="terminalId" title="${esc(f.d.instalacion)}">${opt('', '— Terminal —', f.terminalId)}${live('terminales').filter((t) => t.tipo !== 'interno').map((t) => opt(t.id, t.codigo, f.terminalId)).join('')}</select>${f.terAuto ? '' : `<div class="small muted">Dice: ${esc(f.d.instalacion)}</div>`}`}</td>
      <td class="small">${esc(f.d.numero.replace(/-APN.*/, ''))}</td><td>${fmtD(f.d.emision)}</td><td><input type="date" data-k="vence" value="${esc(f.vence)}"></td><td><span class="b ${f.plan.cls}" style="white-space:normal">${esc(f.plan.txt)}</span></td></tr>`;
  }).join('')}</tbody></table></div>`;
    $('[data-save]', m.el).textContent = `Actualizar ${filas.filter((f) => f.usar).length}`;
  };
  m.el.addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const f = filas[tr.dataset.i], k = e.target.dataset.k;
    if (k === 'usar') f.quitar = !e.target.checked; else f[k] = e.target.value;
    pintar();
  });
  pintar();
  return { filas, modal: m };
}

/** Datos que se guardan del certificado que se reemplaza */
const ccResumen = ({ numero, emision, vencimiento, archivo, archivoNombre, obs }) => ({ numero: numero || '', emision: emision || '', vencimiento: vencimiento || '', archivo: archivo || null, archivoNombre: archivoNombre || '', obs: obs || '' });

async function ccAplicar(filas) {
  const insc = ccInscripciones(filas);
  const errores = []; let hechos = 0; const ahora = Date.now();
  const guardar = (opipId, tipo, terminalId, completa, datos) => {
    const ex = ccExistentes({ d: { clase: terminalId ? 'CE' : 'DI' }, opipId, terminalId });
    const a = ex[0];
    const ant = [...((a && a.anteriores) || [])];
    if (a && !completa && (a.numero || a.vencimiento)) ant.unshift(ccResumen(a));
    for (const r of ex.slice(1)) { // repetidos del mismo OPIP y terminal: quedan en el historial del certificado
      if (!(completa && r.vencimiento === a.vencimiento && !r.archivo)) ant.push(ccResumen(r));
      ant.push(...(r.anteriores || []));
      r.deleted = true; r.updatedAt = ahora; r.updatedBy = S.cfg?.userName || '';
    }
    const rec = { ...(a || { id: uid('ce'), ambito: 'OPIP', opipId, tipoId: tipo.id, terminalId: terminalId || '', obs: '' }), ...datos, emisor: 'PNA', anteriores: ant };
    if (completa && a.archivo) { rec.archivo = a.archivo; rec.archivoNombre = a.archivoNombre; if (a.obs) rec.obs = a.obs; }
    upsert('certificados', rec, `Cargó desde PDF ${datos.numero} · ${opName(opById(opipId))}${terminalId ? ' · ' + terName(terminalId) : ' · Registro OPIP'} · vence ${fmtD(datos.vencimiento)}`);
  };
  for (const f of filas.filter((x) => x.usar)) {
    try {
      const o = opById(f.opipId), quien = opName(o), ce = f.d.clase === 'CE';
      const viejo = ccExistentes(f)[0];
      const adj = f.plan.completa && viejo && viejo.archivo ? null : await window.api.certAdjuntar({ ruta: f.ruta, subdir: `certificados/${quien}`, prefix: quien });
      const datos = { numero: f.d.numero, emision: f.d.emision, vencimiento: f.vence, obs: ce ? f.d.instalacion : `Registro ${f.d.rl}`, ...(adj ? { archivo: adj.rel, archivoNombre: adj.nombre } : {}) };
      guardar(f.opipId, ce ? ccTipoInst() : ccTipoReg(), ce ? f.terminalId : '', f.plan.completa, datos);
      const op = JSON.parse(JSON.stringify(opById(f.opipId)));
      if (!op.dni && f.d.dni) op.dni = f.d.dni;
      if (!op.legajo && f.d.rl) op.legajo = f.d.rl;
      if (ce) {
        op.habilitaciones = { ...(op.habilitaciones || {}) };
        const h = op.habilitaciones[f.terminalId] || {};
        op.habilitaciones[f.terminalId] = { ...h, habilitado: true, fecha: f.d.emision, vence: f.vence, obs: h.obs || '' };
        const n = cpNorm(f.d.instalacion);
        if (f.terminalId !== f.terAuto && n) { const t = { ...byId('terminales', f.terminalId) }; if (!(t.instPna || []).includes(n)) { t.instPna = [...(t.instPna || []), n]; upsert('terminales', t); } }
      }
      upsert('opips', op);
      hechos++;
    } catch (e) { errores.push(f.nombre); f.fallo = e.message; }
  }
  for (const x of insc) {
    if (!filas.some((f) => f.usar && !f.fallo && f.d.clase === 'CE' && f.opipId === x.opipId && f.vence === x.vence)) continue;
    guardar(x.opipId, ccTipoReg(), '', false, { numero: x.rl, emision: x.emision, vencimiento: x.vence, archivo: null, archivoNombre: '', obs: 'Vencimiento según los certificados por instalación' });
  }
  persist(true);
  return { hechos, errores };
}
