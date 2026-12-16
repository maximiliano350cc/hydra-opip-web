/* Reglas de guardias y buques por cubrir: cálculos de la PC. Se genera con tools/armar.py */
'use strict';
const guId = (fecha, turno, terId, slot) => `gu_${fecha}_${turno}_${terId}_${slot}`;
/** Reglas que rompe cada guardia del período: Map(id de la guardia -> [{ txt }]) */
function reglasDelPeriodo(desde, hasta) {
  const EV = apEvaluador(), porOp = new Map(), out = new Map();
  for (const g of live('guardias')) if (g.opipId && g.fecha >= addDays(desde, -45) && g.fecha <= addDays(hasta, 31)) (porOp.get(g.opipId) || porOp.set(g.opipId, []).get(g.opipId)).push(g);
  for (const [id, l] of porOp) {
    const o = opById(id); if (!o) continue;
    for (const g of l) if (g.fecha >= desde && g.fecha <= hasta) { const r = EV.roturas(o, g, l, 'grilla'); if (r.length) out.set(guId(g.fecha, g.turno, g.terminalId, g.slot || 1), r); }
  }
  return out;
}
/** Reglas que rompe una guardia que se acaba de cargar (o que se está por cargar) a mano */
function reglasDeGuardia(g) {
  const o = opById(g.opipId); if (!o) return [];
  return apEvaluador().roturas(o, g, live('guardias').filter((x) => x.opipId === g.opipId && x.fecha >= addDays(g.fecha, -62) && x.fecha <= addDays(g.fecha, 62)), 'agregar');
}
function alertasEnTurno(opipId, fecha, turno) {
  const ini = parseDate(fecha); ini.setHours(turno === 'D' ? 7 : 19); const fin = new Date(ini.getTime() + 12 * 3600000);
  return live('alertas').filter((a) => {
    if (a.opipId !== opipId) return false;
    const d = parseDate(a.fecha);
    const [h1, m1] = (a.horaDesde || '00:00').split(':').map(Number), [h2, m2] = (a.horaHasta || (a.horaDesde ? a.horaDesde : '23:59')).split(':').map(Number);
    const a0 = new Date(d); a0.setHours(h1, m1 || 0); let a1 = new Date(d); a1.setHours(h2, m2 || 0);
    if (!a.horaDesde) a1 = new Date(d.getTime() + 86400000);
    if (a1 <= a0) a1 = new Date(a0.getTime() + 3600000);
    return a0 < fin && a1 > ini;
  });
}

// Reglas base: valores editables en Configuración → Reglas para generar guardias (ajustes.reglasGuardia)
const AP_BASE = { maxHorasDia: 12, finesConsecutivos: true, maxSeguidas: 3, descansoMin: 18, prioridadRD: true, evitarLicencias: true, evitarAlertas: true, romperReglas: true, semanasSinRomper: 4, romperLicencias: false };
const apReglas = () => ({ ...AP_BASE, ...(S.db.ajustes.reglasGuardia || {}) });
// Reglas agregadas por el operador (ajustes.reglasExtra): { id, tipo, activa, opipId, contratacion, terminalId, turno, dias[], n, nota }
const AP_TIPOS = {
  maxGuardiasPeriodo: { label: 'Máximo de guardias por período', n: true, turno: true },
  maxHorasPeriodo: { label: 'Máximo de horas por período (guardias + licencias)', n: true },
  maxHorasSemana: { label: 'Máximo de horas en 7 días corridos', n: true },
  maxFinesPeriodo: { label: 'Máximo de fines de semana con guardia por período', n: true },
  maxDiasSeguidos: { label: 'Máximo de días seguidos con guardia (día o noche)', n: true },
  noTerminal: { label: 'No hace guardias en una terminal', terminal: true, puesto: true, turno: true },
  noDiasTurno: { label: 'No hace guardias ciertos días de la semana', dias: true, turno: true },
  soloTerminal: { label: 'Sólo hace guardias en una terminal (y puesto)', terminal: true, puesto: true },
  soloFemenino: { label: 'Puesto sólo para personal femenino', terminal: true, puesto: true, global: true },
  puestoReservado: { label: 'Puesto que sólo pueden cubrir ciertos OPIP', terminal: true, puesto: true, lista: true, global: true },
};
// Reglas que el generador no rompe nunca: quién puede cubrir Postas y Postas auxiliar
const AP_FIJAS = ['soloFemenino', 'puestoReservado'];
// Las 4 semanas sin repetir se cuentan con las guardias desde este día: lo anterior se armó antes de que existiera esta
// condición y sólo pesa para elegir primero a quien menos reglas rompió.
const AP_CUENTA_DESDE = '2026-12-19';
const DIAS_SEM = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const apExtras = () => (S.db.ajustes.reglasExtra || []).filter((r) => r.activa !== false && AP_TIPOS[r.tipo]);
const apTerCod = (id) => (terminales(true).find((x) => x.id === id) || (S.db.terminales || []).find((x) => x.id === id) || {}).codigo || id;
// misma terminal: por id o por código (por si quedó alguna base con ids distintos)
const apMismaTer = (a, b) => a === b || String(apTerCod(a)).toUpperCase() === String(apTerCod(b)).toUpperCase();
// puesto: '' = cualquiera, 'titular' = puesto 1, 'aux' = puestos auxiliares (2 en adelante)
const apPuestoOk = (r, g) => !r.puesto || (r.puesto === 'aux' ? Number(g.slot || 1) > 1 : Number(g.slot || 1) === 1);
const apPuestoTxt = (r) => (r.puesto === 'aux' ? ' (auxiliar)' : r.puesto === 'titular' ? ' (titular)' : '');
const esFemenino = (o) => (o && o.sexo) === 'F';
function apAplica(r, o) {
  if (AP_TIPOS[r.tipo] && AP_TIPOS[r.tipo].global) return true;
  if (r.opipId && r.opipId !== o.id) return false;
  if (r.contratacion === 'M' && !esMonotributo(o)) return false;
  if (r.contratacion === 'RD' && esMonotributo(o)) return false;
  return true;
}
function apReglaTexto(r) {
  const t = AP_TIPOS[r.tipo]; if (!t) return '?';
  const quien = AP_TIPOS[r.tipo].global ? 'Puesto' : r.opipId ? opShort(opById(r.opipId)) : r.contratacion === 'M' ? 'Monotributistas' : r.contratacion === 'RD' ? 'Relación de dependencia' : 'Todos';
  const tu = r.turno === 'D' ? ' de día' : r.turno === 'N' ? ' de noche' : '';
  const ter = r.terminalId ? ` ${terminales(true).find((x) => x.id === r.terminalId)?.codigo || '?'}` : '';
  let txt;
  switch (r.tipo) {
    case 'maxGuardiasPeriodo': txt = `máx. ${r.n} guardias${tu} por período`; break;
    case 'maxHorasPeriodo': txt = `máx. ${r.n} h por período`; break;
    case 'maxHorasSemana': txt = `máx. ${r.n} h en 7 días`; break;
    case 'maxFinesPeriodo': txt = `máx. ${r.n} fines de semana por período`; break;
    case 'maxDiasSeguidos': txt = `máx. ${r.n} días seguidos con guardia`; break;
    case 'noTerminal': txt = `no hace${tu} en${ter}${apPuestoTxt(r)}`; break;
    case 'soloTerminal': txt = `sólo hace en${ter}${apPuestoTxt(r)}`; break;
    case 'soloFemenino': txt = `${ter.trim()}${apPuestoTxt(r)} sólo personal femenino`; break;
    case 'puestoReservado': txt = `${ter.trim()}${apPuestoTxt(r)} sólo ${(r.opipIds || []).map((id) => opShort(opById(id))).join(', ') || '(nadie)'}`; break;
    case 'noDiasTurno': txt = `no hace${tu} los ${(r.dias || []).map((d) => DIAS_SEM[d]).join(', ')}`; break;
  }
  return `${quien}: ${txt}${r.nota ? ` (${r.nota})` : ''}`;
}

function apIni(g) { const d = parseDate(g.fecha); d.setHours(g.turno === 'N' ? 19 : 7); return d; }
function apFin(g) { return new Date(apIni(g).getTime() + Number(g.horas || 12) * 3600000); }
const apFinde = (f) => { const d = parseDate(f).getDay(); return d === 0 || d === 6; };
// sábado del fin de semana al que pertenece una fecha de sábado o domingo
const apSabado = (f) => (parseDate(f).getDay() === 0 ? addDays(f, -1) : f);

/* ---------- Evaluador de reglas (lo usan el generador, la grilla y la carga a mano) ---------- */
/**
 * roturas(o, g, guardiasDelOpip, modo) devuelve TODAS las reglas que rompe esa guardia: [{ k, txt, corto, fija, grave, peso }]
 *   'agregar': g todavía no está cargada (o se está por cambiar); los topes cuentan todo lo que ya tiene.
 *   'grilla' : g ya está cargada; descansos y rachas se miran para los dos lados, los topes marcan sólo las que se pasan.
 *   'hist'   : sólo contra lo anterior, para saber en qué fecha se rompió cada regla.
 * fija: regla que nunca se rompe al generar (puestos de Postas, superposición).
 */
function apEvaluador() {
  const R = apReglas(), EX = apExtras(), ini = S.db.ajustes.inicioPeriodo || 26, cache = new Map();
  const lic = live('licencias');
  const licPer = (id, p) => { if (!cache.has(p.desde)) cache.set(p.desde, new Map(horasPorOpip(p.desde, p.hasta, []).map((r) => [r.o.id, r.lic]))); return cache.get(p.desde).get(id) || 0; };
  const hs = (x) => Number(x.horas || 12), claves = new WeakMap();
  const clave = (x) => claves.get(x) || (claves.set(x, x.fecha + (x.turno === 'N' ? 'N' : 'D') + (x.terminalId || '') + '_' + (x.slot || 1)), claves.get(x));
  const cual = (x) => `${fmtD(x.fecha).slice(0, 5)} ${x.turno === 'N' ? 'noche' : 'día'}${apTerCod(x.terminalId) ? ' ' + apTerCod(x.terminalId) : ''}`;

  function roturas(o, g, lista, modo) {
    const out = [], k0 = clave(g);
    const otras = lista.filter((x) => clave(x) !== k0), previas = otras.filter((x) => clave(x) < k0);
    const T = modo === 'hist' ? previas : otras, C = modo === 'agregar' ? otras : previas;
    const H = hs(g);
    const va = (k, txt, mas) => out.push({ k, txt, corto: txt, ...(mas || {}) });
    // 1. máximo de horas por día
    if (R.maxHorasDia > 0) {
      const t = C.filter((x) => x.fecha === g.fecha).reduce((s, x) => s + hs(x), 0) + H;
      if (t > R.maxHorasDia) va('maxHorasDia', `${num(t)} h en el día (máximo ${R.maxHorasDia} h)`, { corto: `más de ${R.maxHorasDia} h en el día`, peso: t / R.maxHorasDia, grave: t > 12 });
    }
    // 4. descanso entre guardias (y nunca superpuestas)
    const i0 = apIni(g), f0 = apFin(g);
    let peor = null;
    for (const x of T) {
      const a = apIni(x), z = apFin(x);
      if (a < f0 && z > i0) { if (!out.some((r) => r.k === 'superpuesta')) va('superpuesta', `se superpone con ${cual(x)}`, { corto: 'se superpone con otra guardia', fija: true }); continue; }
      const gap = a >= f0 ? (a - f0) / 3600000 : (i0 - z) / 3600000;
      if (gap < R.descansoMin && (!peor || gap < peor.gap)) peor = { gap, x };
    }
    if (peor) va('descansoMin', peor.gap <= 0 ? `sin descanso: guardia pegada a ${cual(peor.x)} (mínimo ${R.descansoMin} h)` : `${num(peor.gap)} h de descanso con ${cual(peor.x)} (mínimo ${R.descansoMin} h)`, { corto: `menos de ${R.descansoMin} h de descanso`, peso: 1 + (R.descansoMin - peor.gap) / R.descansoMin, grave: peor.gap < Math.min(12, R.descansoMin) });
    // 2. fines de semana seguidos
    if (R.finesConsecutivos && apFinde(g.fecha)) {
      const sab = apSabado(g.fecha), v = [addDays(sab, -7), addDays(sab, 7)];
      const x = T.find((y) => apFinde(y.fecha) && v.includes(apSabado(y.fecha)));
      if (x) va('finesConsecutivos', `dos fines de semana seguidos (${cual(x)})`, { corto: 'fin de semana consecutivo', peso: 1 });
    }
    // 3. no más de N seguidas del mismo turno
    if (R.maxSeguidas > 0) {
      const hay = (n) => T.some((x) => x.turno === g.turno && x.fecha === addDays(g.fecha, n));
      let c = 1; for (let n = 1; n < 40 && hay(-n); n++) c++; for (let n = 1; n < 40 && hay(n); n++) c++;
      if (c > R.maxSeguidas) va('maxSeguidas', `${c} ${g.turno === 'N' ? 'noches seguidas' : 'días seguidos'} (máximo ${R.maxSeguidas})`, { corto: `más de ${R.maxSeguidas} ${g.turno === 'N' ? 'noches seguidas' : 'días seguidos'}`, peso: c / R.maxSeguidas });
    }
    // licencia (también el día siguiente si es de noche) y alertas que coinciden
    const finF = g.turno === 'N' ? addDays(g.fecha, 1) : g.fecha;
    const l = R.evitarLicencias && lic.find((x) => x.opipId === o.id && x.desde <= finF && (x.hasta || x.desde) >= g.fecha);
    if (l) va('evitarLicencias', `está de licencia (${l.tipo || 'licencia'})`, { corto: 'de licencia', grave: true, peso: 5 });
    if (R.evitarAlertas && typeof alertasEnTurno === 'function' && alertasEnTurno(o.id, g.fecha, g.turno).length) va('evitarAlertas', 'tiene una alerta en ese turno', { grave: true, peso: 3 });
    // reglas agregadas por el operador
    const dow = parseDate(g.fecha).getDay();
    for (const r of EX) {
      if (!apAplica(r, o)) continue;
      const n = Number(r.n || 0), tuOk = !r.turno || r.turno === g.turno;
      const aca = () => apMismaTer(r.terminalId, g.terminalId) && apPuestoOk(r, g);
      let rompe = false, det = '';
      switch (r.tipo) {
        case 'noTerminal': rompe = aca() && tuOk; break;
        case 'soloTerminal': rompe = !!r.terminalId && !aca(); break;
        case 'soloFemenino': rompe = aca() && !esFemenino(o); break;
        case 'puestoReservado': rompe = aca() && !(r.opipIds || []).includes(o.id); break;
        case 'noDiasTurno': rompe = (r.dias || []).map(Number).includes(dow) && tuOk; break;
        case 'maxGuardiasPeriodo': {
          if (!tuOk) break;
          const p = periodoDe(g.fecha, ini), c = C.filter((x) => x.fecha >= p.desde && x.fecha <= p.hasta && (!r.turno || x.turno === r.turno)).length + 1;
          rompe = c > n; det = `: con esta van ${c}`; break;
        }
        case 'maxHorasPeriodo': {
          const p = periodoDe(g.fecha, ini), t = C.filter((x) => x.fecha >= p.desde && x.fecha <= p.hasta).reduce((s, x) => s + hs(x), 0) + licPer(o.id, p) + H;
          rompe = t > n; det = `: con esta llega a ${num(t)} h`; break;
        }
        case 'maxHorasSemana': {
          let m = 0;
          for (let k = -6; k <= 0; k++) { const a = addDays(g.fecha, k), z = addDays(g.fecha, k + 6); m = Math.max(m, C.filter((x) => x.fecha >= a && x.fecha <= z).reduce((s, x) => s + hs(x), 0) + H); }
          rompe = m > n; det = `: con esta llega a ${num(m)} h`; break;
        }
        case 'maxFinesPeriodo': {
          if (!apFinde(g.fecha)) break;
          const p = periodoDe(g.fecha, ini), fs = new Set(C.filter((x) => apFinde(x.fecha) && x.fecha >= p.desde && x.fecha <= p.hasta).map((x) => apSabado(x.fecha)));
          fs.add(apSabado(g.fecha)); rompe = fs.size > n; break;
        }
        case 'maxDiasSeguidos': {
          const tiene = (d) => T.some((x) => x.fecha === d);
          let c = 1; for (let k = 1; k < 60 && tiene(addDays(g.fecha, -k)); k++) c++; for (let k = 1; k < 60 && tiene(addDays(g.fecha, k)); k++) c++;
          rompe = c > n; det = `: serían ${c}`; break;
        }
      }
      if (rompe) va(r.id, apReglaTexto(r) + det, { corto: apReglaTexto(r), peso: 1, fija: AP_FIJAS.includes(r.tipo) });
    }
    return out;
  }
  /** Reglas que ya rompió un OPIP con lo que tiene cargado (no cuenta el historial importado) */
  const historial = (o, lista) => (o ? lista.filter((g) => !g.historico).flatMap((g) => roturas(o, g, lista, 'hist').filter((r) => !r.fija).map((r) => ({ k: r.k, fecha: g.fecha, g: clave(g) }))) : []);
  return { roturas, historial };
}

const PTO = { mov: null, emitido: '', error: '', cargando: false, hora: 0, nuevos: new Set() };
const PTO_CADA = 10 * 60000;
const PTO_TER = [[/^POSTA/, 'POSTAS'], [/\bTBB\b|TERMINAL BAHIA BLANCA/, 'TBB'], [/CARGILL/, 'CARGILL'], [/\bSITIO 20\b/, 'SITIO 20'], [/\bSITIO 5\b/, 'SITIO 5'], [/PATAGONIA/, 'PATAGONIA'], [/\bMEGA\b/, 'MEGA'], [/\bLDC\b|DREYFUS/, 'LDC'],
  [/\bADM\b|TOEPFER/, 'ADM'], [/BUNGE/, 'BUNGE'], [/VITERRA|\bOMHSA\b/, 'VITERRA'], [/^OTA\b|\bOTE\b|OILTANKING|OTAMERICA/, 'OTE']];

/** items: [{ x, y, s }] de una hoja. Devuelve los renglones de la tabla, o null si no tiene los títulos esperados. */
function ptoHoja(items) {
  const n = (s) => cpNorm(s), cab = items.find((i) => n(i.s) === 'MOVIMIENTO'); if (!cab) return null;
  const tit = items.filter((i) => Math.abs(i.y - cab.y) < 4).sort((a, b) => a.x - b.x);
  const cols = tit.map((i) => ({ x: i.x, k: { BUQUE: 'buque', 'HORA PRACTICO': 'practico', ESLORA: 'eslora', MANGA: 'manga', TERMINAL: 'terminal', MOVIMIENTO: 'mov', 'HORA REMOLQUES': 'remolque', AGENCIA: 'agencia' }[n(i.s)] || 'x' + i.x }));
  if (!['buque', 'practico', 'terminal', 'mov', 'remolque'].every((k) => cols.some((c) => c.k === k))) return null;
  const col = (x) => { let r = cols[0]; for (const c of cols) if (c.x <= x + 5) r = c; return r.k; };
  const FH = /^(\d\d)\/(\d\d)\/(\d\d) (\d\d):(\d\d)$/;
  const cuerpo = items.filter((i) => i.y < cab.y - 4).map((i) => ({ ...i, k: col(i.x), f: FH.exec(i.s.trim()) }));
  const anclas = [...new Set(cuerpo.filter((i) => i.f).map((i) => Math.round(i.y)))].filter((y, i, l) => !l.some((z, j) => j < i && Math.abs(z - y) < 4));
  const filas = anclas.map((y) => ({ y, c: {} }));
  for (const i of cuerpo.sort((a, b) => b.y - a.y || a.x - b.x)) { // los nombres largos se parten en dos renglones: van con la fila más cercana
    const f = filas.slice().sort((a, b) => Math.abs(a.y - i.y) - Math.abs(b.y - i.y))[0]; if (!f || Math.abs(f.y - i.y) > 12) continue;
    f.c[i.k] = ((f.c[i.k] || '') + ' ' + i.s.trim()).trim();
  }
  const iso = (s) => { const m = FH.exec(s || ''); return m ? `20${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}` : ''; };
  return filas.map(({ c }) => ({ buque: cpNorm(c.buque), mov: n(c.mov), lugar: c.terminal || '', practico: iso(c.practico), remolque: iso(c.remolque), agencia: c.agencia || '' })).filter((m) => m.buque && m.mov && (m.practico || m.remolque));
}
async function ptoLeer(bytes) {
  const lib = await abrirPdfjs(), tarea = lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, verbosity: 0 });
  try {
    const doc = await tarea.promise, mov = []; let emitido = '', ok = false;
    for (let i = 1; i <= Math.min(doc.numPages, 10); i++) {
      const it = (await (await doc.getPage(i)).getTextContent()).items.filter((x) => x.str && x.str.trim()).map((x) => ({ x: x.transform[4], y: x.transform[5], s: x.str }));
      const h = ptoHoja(it); if (h) { ok = true; mov.push(...h); }
      const e = it.map((x) => /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d:\d\d)/.exec(x.s.trim())).find(Boolean); if (e) emitido = `${e[3]}-${e[2]}-${e[1]}T${e[4]}`;
    }
    if (!ok) throw new Error('El puerto cambió el formato del PDF y no lo puedo leer. Abrilo con «Ver el PDF».');
    return { mov: mov.sort((a, b) => ptoHora(a).localeCompare(ptoHora(b))), emitido };
  } finally { tarea.destroy(); }
}
/** Hora que importa para la terminal: la de remolques (llegada o salida del muelle). Si falta, la del práctico. */
const ptoHora = (m) => m.remolque || m.practico;
const ptoClave = (m) => `${m.buque}|${m.mov}|${cpNorm(m.lugar)}|${ptoHora(m)}`;
function ptoTerminal(m) {
  const x = PTO_TER.find(([r]) => r.test(cpNorm(m.lugar))); if (!x) return null;
  return live('terminales').filter((t) => t.codigo === x[1]).sort((a, b) => (b.activo !== false) - (a.activo !== false))[0] || null;
}
/** Turno en que cae: los movimientos de 0 a 7 h son de la noche del día anterior */
function ptoTurno(h) { const hh = Number(h.slice(11, 13)), f = h.slice(0, 10); return hh >= 7 && hh < 19 ? { f, t: 'D' } : { f: hh < 7 ? addDays(f, -1) : f, t: 'N' }; }
const ptoBuque = (s) => cpNorm(s).replace(/[^A-Z0-9]/g, '');
const ptoServicio = (m, ter) => live('servicios').filter((s) => ptoBuque(s.buque) === ptoBuque(m.buque) && s.terminalId === ter.id && !s.zarpada && (s.amarre || s.eta || '') >= addDays(ptoHora(m).slice(0, 10), -30)).sort((a, b) => (b.amarre || b.eta || '').localeCompare(a.amarre || a.eta || ''))[0];

/* ---------- Guardias por cubrir según los buques (cargados en el programa + anunciados por el puerto) ---------- */
const PTO_MARGEN = 30 * 60000; // un buque que llega o se va a menos de media hora del cambio de turno no pide ese turno
const PTO_SIN_SALIDA = 10; // días: un amarre más viejo sin zarpada cargada se toma como olvidado
/** Estadías por terminal activa: [{ ter, buque, ini, fin, anunciada }]. Sin zarpada conocida, llega hasta el final de mañana. */
function ptoEstadias() {
  const act = new Map(live('terminales').filter((t) => t.activo !== false && t.tipo !== 'interno').map((t) => [t.id, t]));
  const ahora = new Date(), tope = parseDate(addDays(todayIso(), 2)); tope.setHours(7);
  const l = new Map(), k = (ter, b) => ter + '|' + ptoBuque(b);
  for (const s of live('servicios')) {
    if (!act.has(s.terminalId) || s.fechaAprox) continue;
    const ini = parseDT(s.amarre) || parseDT(s.eta), fin = parseDT(s.zarpada); if (!ini || (fin && fin < ahora)) continue;
    if (!fin && (ahora - ini) / 86400000 > (s.amarre ? PTO_SIN_SALIDA : 1)) continue;
    const x = l.get(k(s.terminalId, s.buque)); if (x && x.ini >= ini) continue;
    l.set(k(s.terminalId, s.buque), { ter: s.terminalId, buque: s.buque, ini, fin, amarrado: !!s.amarre });
  }
  for (const m of PTO.mov || []) {
    const t = ptoTerminal(m); if (!t || !act.has(t.id)) continue;
    const h = parseDT(ptoHora(m)), x = l.get(k(t.id, m.buque));
    if (/ENTRADA/.test(m.mov)) { if (!x) l.set(k(t.id, m.buque), { ter: t.id, buque: m.buque, ini: h, fin: null, amarrado: false }); else if (!x.amarrado) x.ini = h; }
    else if (/ZARPADA|SALIDA/.test(m.mov)) { if (x) { if (h > x.ini) x.fin = h; } else l.set(k(t.id, m.buque), { ter: t.id, buque: m.buque, ini: new Date(Math.min(ahora, h - 3600000)), fin: h, amarrado: true }); }
  }
  return [...l.values()].map((x) => ({ ...x, sinSalida: !x.fin, hasta: x.fin || tope })).filter((x) => x.hasta > ahora);
}
/** Celdas vacías que habría que cubrir, del turno en curso en adelante: Map(id de guardia -> texto) */
function ptoPorCubrir() {
  const out = new Map(), ahora = Date.now(), est = ptoEstadias(); if (!est.length) return out;
  const ocup = new Set(live('guardias').filter((g) => g.opipId).map((g) => guId(g.fecha, g.turno, g.terminalId, g.slot || 1)));
  for (const x of est) {
    const t = byId('terminales', x.ter);
    for (let f = addDays(todayIso(), -1); f <= addDays(todayIso(), 45) && parseDate(f) <= x.hasta; f = addDays(f, 1)) for (const tu of ['D', 'N']) {
      const a = parseDate(f); a.setHours(tu === 'D' ? 7 : 19); const z = new Date(a.getTime() + 12 * 3600000);
      if (z <= ahora || Math.min(z, x.hasta) - Math.max(a, x.ini) <= PTO_MARGEN) continue;
      const hh = (d) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
      const txt = `${x.buque} (${x.amarrado ? 'desde' : 'llega'} ${hh(x.ini)}, ${x.sinSalida ? 'sin zarpada anunciada' : 'zarpa ' + hh(x.hasta)})`;
      for (let s = 1; s <= Number(t.puestos || 1); s++) { const id = guId(f, tu, x.ter, s); if (!ocup.has(id)) out.set(id, (out.get(id) ? out.get(id) + ' · ' : '') + txt); }
    }
  }
  return out;
}

