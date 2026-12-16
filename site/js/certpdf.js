/* Lector de certificados y disposiciones OPIP de PNA (PDF de GDE). Todo se lee en esta PC, sin internet. */
'use strict';

const cpNorm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
const CP_MESES = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8, SEPTIEMBRE: 9, SETIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };
function cpIso(y, m, d) {
  y = Number(y); m = Number(m); d = Number(d);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : '';
}
/** "27 de Octubre de 2026" o "10 de junio del 2028" */
function cpFechaLarga(s) {
  const m = /(\d{1,2})\s*(?:°|º)?\s+DE\s+([A-Z]+)\s+DEL?\s+(\d{4})/.exec(cpNorm(s));
  return m && CP_MESES[m[2]] ? cpIso(m[3], CP_MESES[m[2]], m[1]) : '';
}
function cpMasAnios(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return cpIso(y + n, m, d) || cpIso(y + n, m, d - 1); // 29 de febrero
}
/** Número GDE, aunque el renglón lo haya cortado */
function cpNumero(txt, tipos) {
  const m = new RegExp(`\\b(${tipos})\\s*-\\s*(\\d{4})\\s*-\\s*(\\d+)\\s*-\\s*APN\\s*-\\s*([A-Z]+)\\s*[#%]\\s*PNA`, 'i').exec(txt || '');
  return m ? `${m[1].toUpperCase()}-${m[2]}-${m[3]}-APN-${m[4].toUpperCase()}#PNA` : '';
}

/** Regla → código de terminal. Se mira sólo el nombre de la instalación, nunca el domicilio. */
const CP_TERMINALES = [
  [/CARRANZA|SITIO N?[°º]? ?20\b/, 'SITIO 20'],
  [/POSTAS? DE INFLAMABLES?|POSTAS? (N[°º]? ?)?1/, 'POSTAS'],
  [/SITIOS? N?[°º]? ?5\b/, 'SITIO 5'],
  [/PATAGONIA NORTE/, 'PATAGONIA'],
  [/TERMINAL BAHIA BLANCA/, 'TBB'],
  [/\bCARGILL\b/, 'CARGILL'],
  [/\bBUNGE\b/, 'BUNGE'],
  [/\bMEGA\b/, 'MEGA'],
  [/\bLDC\b|DREYFUS/, 'LDC'],
  [/\bADM\b/, 'ADM'],
  [/VITERRA/, 'VITERRA'],
  [/OILTANKING|EBYTEM/, 'OTE'],
];
function cpCodigo(inst) {
  const t = cpNorm(inst); const c = [...new Set(CP_TERMINALES.filter(([r]) => r.test(t)).map(([, k]) => k))];
  return c.length === 1 ? c[0] : ''; // si coincide con dos, que lo decida la persona
}

/**
 * Interpreta el texto. campos = datos del encabezado GDE (numero_documento, fecha).
 * Devuelve {clase:'CE'|'DI', numero, rl, persona, dni, emision, vencimiento, instalacion, cuit, instalaciones[]} o {error}
 */
function certInterpretar(texto, campos = {}) {
  const t = String(texto || '').replace(/[ \s]+/g, ' ').trim();
  if (t.length < 80) return { error: 'No tiene texto: parece un PDF escaneado. Cargalo con "Nuevo certificado".' };
  const n = cpNorm(t);
  const rl = cpNumero(t, 'RL');
  const doc = campos.numero_documento || '';
  const fechaDoc = cpFechaLarga(campos.fecha) || cpFechaLarga((/N[uú]mero:[\s\S]*?Referencia:/i.exec(t) || [''])[0]);
  const dniDe = (s) => { const m = /DNI\s*\.?\s*(?:N\s*[°º.]*)?\s*([\d.\s]{7,12}\d)/i.exec(s || ''); return m ? m[1].replace(/\D/g, '') : ''; };

  if (/CERT\. OFICIALES DE PROTECCION DE INST/.test(n) || /SE CERTIFICA QUE HA SIDO INSCRIPTO.{0,40}OFICIALES DE PROTECCION/.test(n)) {
    const per = /Nombre del Oficial de Protecci[oó]n de la Instalaci[oó]n Portuaria:\s*(.+?)\s*Domicilio legal:/i.exec(t);
    const ins = /Domicilio legal:.*?Instalaci[oó]n Portuaria:\s*(.+?)\s*Se certifica/i.exec(t);
    const reg = /Fecha de registro:\s*(\d{1,2})\s*\/\s*(\d{1,2})\s*\/\s*(\d{4})/i.exec(t);
    const emision = reg ? cpIso(reg[3], reg[2], reg[1]) : '';
    const plazo = /PLAZO DE (UN|DOS|TRES|CUATRO|CINCO) (?:\(\d+\) )?ANOS? DESDE LA FECHA DE REGISTRO/.exec(n);
    const anios = plazo ? { UN: 1, DOS: 2, TRES: 3, CUATRO: 4, CINCO: 5 }[plazo[1]] : 0;
    const cu = ins ? /^(.*?)[\s,]*\b(\d{2}-?\d{8}-?\d)\b/.exec(ins[1]) : null;
    let instalacion = (cu ? cu[1] : ins ? ins[1] : '').replace(/[\s,]+$/, '');
    if (/^.{0,2}$|[^.\s].\.$/.test(instalacion) && !/\.[A-Z]\.$/.test(instalacion)) instalacion = instalacion.replace(/\.$/, ''); // "y 7." pero no "S.A."
    return {
      clase: 'CE', numero: cpNumero(doc, 'CE') || cpNumero(t, 'CE'), rl, emision, fechaDoc,
      persona: per ? per[1].split(/,?\s*DNI/i)[0].replace(/[\s,.]+$/, '') : '', dni: per ? dniDe(per[1]) : '',
      vencimiento: emision && anios ? cpMasAnios(emision, anios) : '', instalacion, cuit: cu ? cu[2].replace(/\D/g, '') : '',
    };
  }
  if (/DISPOSICION FIRMA CONJUNTA/.test(n) && /OFICIAL(ES)? DE PROTECCION/.test(n) && /ARTICULO 1/.test(n) && !/ORGANIZACION DE PROTECCION RECONOCIDA/.test(n)) {
    const a1 = (/Art[ií]culo 1\s*[°º]?\s*:(.*?)Art[ií]culo 2/i.exec(t) || [, ''])[1];
    const a2 = (/Art[ií]culo 2\s*[°º]?\s*:(.*?)Art[ií]culo 3/i.exec(t) || [, ''])[1];
    const per = /(?:al |del )?se[ñn]ora?\s+(.+?),?\s*DNI/i.exec(a1) || /(?:al |del )?se[ñn]ora?\s+(.+?),?\s*DNI/i.exec(t);
    const v = /fecha de vencimiento\s+(?:el\s+)?(?:d[ií]a\s+)?(.{8,40})/i.exec(a1);
    const lista = (/instalaci[oó]n(?:es)? portuarias?:\s*(.*)$/i.exec(a2) || [, ''])[1];
    return {
      clase: 'DI', numero: cpNumero(doc, 'DISFC|DI') || cpNumero(t, 'DISFC'), rl: cpNumero(a1, 'RL') || rl, emision: fechaDoc, fechaDoc,
      persona: per ? per[1].trim() : '', dni: dniDe(a1) || dniDe(t), vencimiento: v ? cpFechaLarga(v[1]) : '',
      instalacion: '', cuit: '', instalaciones: lista.split(/[•·;]/).map((x) => x.trim()).filter((x) => x.length > 2),
    };
  }
  return { error: 'No es un certificado OPIP ni una disposición de inscripción OPIP de PNA.' };
}

let _pdfjs = null;
async function abrirPdfjs() {
  if (!_pdfjs) {
    globalThis.pdfjsWorker = await import(new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href);
    _pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href);
  }
  return _pdfjs;
}
async function certLeerPdf(bytes) {
  const lib = await abrirPdfjs();
  const tarea = lib.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, enableXfa: false, verbosity: 0 });
  try {
    const doc = await tarea.promise;
    let texto = ''; const campos = {};
    for (let i = 1; i <= Math.min(doc.numPages, 12); i++) {
      const pg = await doc.getPage(i);
      const tc = await pg.getTextContent();
      texto += tc.items.map((x) => (x.str || '') + (x.hasEOL ? '\n' : '')).join('') + '\n';
      for (const a of await pg.getAnnotations()) if (a.fieldName && a.fieldValue && !campos[a.fieldName]) campos[a.fieldName] = String(a.fieldValue);
    }
    return { texto, campos };
  } catch (e) {
    throw new Error(e && e.name === 'PasswordException' ? 'El PDF tiene contraseña' : 'El PDF está dañado o no se puede leer');
  } finally { tarea.destroy(); }
}
if (typeof module !== 'undefined') module.exports = { certInterpretar, cpCodigo, cpMasAnios };
