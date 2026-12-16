/* Planificación semanal en PDF, armada en el teléfono (sin librerías). Misma disposición que "Imprimir semana" de la PC. */
'use strict';
/** Escritor mínimo de PDF: rectángulos y texto en Helvetica. Medidas en puntos, desde arriba a la izquierda. */
function PdfHoja(ancho, alto) {
  const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const limpio = (t) => String(t ?? '').replace(/[–—]/g, '-').replace(/[^\x20-\x7e\xa1-\xff]/g, '');
  const base = (c) => c.normalize('NFD')[0];
  const hojas = []; let cur = null;
  const n = (v) => String(Math.round(v * 100) / 100);
  const rgb = (h) => [1, 3, 5].map((i) => n(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
  const api = {
    ancho, alto,
    hoja() { cur = []; hojas.push(cur); },
    medir(t, tam, negrita) { let s = 0; for (const c of limpio(t)) s += W[base(c).charCodeAt(0) - 32] ?? 556; return s * tam / 1000 * (negrita ? 1.07 : 1); },
    caja(x, y, w, h, fondo, borde) { cur.push(`${fondo ? rgb(fondo) + ' rg ' : ''}${borde ? rgb(borde) + ' RG .5 w ' : ''}${n(x)} ${n(alto - y - h)} ${n(w)} ${n(h)} re ${fondo && borde ? 'B' : fondo ? 'f' : 'S'}`); },
    texto(x, y, t, tam, color, negrita) { cur.push(`BT /F${negrita ? 2 : 1} ${n(tam)} Tf ${rgb(color)} rg ${n(x)} ${n(alto - y)} Td (${limpio(t).replace(/[\\()]/g, '\\$&')}) Tj ET`); },
    /** Parte un texto en renglones que entran en ese ancho */
    partir(t, w, tam, negrita) {
      const out = []; let l = '';
      for (let p of limpio(t).split(/\s+/).filter(Boolean)) {
        if (l && api.medir(l + ' ' + p, tam, negrita) <= w) { l += ' ' + p; continue; }
        if (l) out.push(l);
        while (p.length > 1 && api.medir(p, tam, negrita) > w) { let k = p.length - 1; while (k > 1 && api.medir(p.slice(0, k), tam, negrita) > w) k--; out.push(p.slice(0, k)); p = p.slice(k); }
        l = p;
      }
      if (l) out.push(l);
      return out;
    },
    bytes(titulo) {
      const obj = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Count ${hojas.length}/Kids[${hojas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}]>>`,
        '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>', '<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>', `<</Title(${limpio(titulo).replace(/[\\()]/g, '\\$&')})/Producer(HYDRA OPIP)>>`];
      hojas.forEach((h, i) => { const s = h.join('\n'); obj.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${ancho} ${alto}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${7 + i * 2} 0 R>>`, `<</Length ${s.length}>>stream\n${s}\nendstream`); });
      let r = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'; const pos = [];
      obj.forEach((o, i) => { pos.push(r.length); r += `${i + 1} 0 obj\n${o}\nendobj\n`; });
      const x = r.length; r += `xref\n0 ${obj.length + 1}\n0000000000 65535 f \n${pos.map((p) => String(p).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${obj.length + 1}/Root 1 0 R/Info 5 0 R>>\nstartxref\n${x}\n%%EOF`;
      return Uint8Array.from(r, (c) => c.charCodeAt(0) & 255);
    },
  };
  return api;
}

/**
 * d: { titulo, rango, pie, cols: [título], filas: [{ dia, turno: 'D'|'N', celdas: [{ t: nombre, b: [buque] }] }], buques: { cab: [], filas: [[]] } }
 */
function pdfSemana(d) {
  const P = PdfHoja(842, 595), M = 26, util = P.ancho - 2 * M, AZ = '#0b2540', LIN = '#9fb0c4';
  const w0 = 62, w1 = 34, wc = (util - w0 - w1) / d.cols.length;
  const sinCorte = (tam) => d.cols.every((c, j) => [c, ...d.filas.map((f) => f.celdas[j].t)].every((t) => String(t).split(/\s+/).every((p) => P.medir(p, tam, true) <= wc - 6)));
  let tam = 9; while (tam > 6 && !sinCorte(tam)) tam -= 0.25;
  const tb = Math.max(5.5, tam - 1.75), ip = tam * 1.2, ib = tb * 1.2;
  let y = 0, pag = 0;
  const pie = () => { P.texto(M, P.alto - 14, d.pie, 7, '#5a6f86'); const t = `Hoja ${pag}`; P.texto(P.ancho - M - P.medir(t, 7), P.alto - 14, t, 7, '#5a6f86'); };
  const nueva = () => { P.hoja(); pag++; y = M; pie(); };
  const cabeza = () => {
    const ts = d.cols.map((c) => P.partir(c, wc - 6, tam, true)), h = Math.max(...ts.map((t) => t.length)) * ip + 6;
    P.caja(M, y, w0, h, AZ, LIN); P.texto(M + 3, y + tam + 2, 'Fecha', tam, '#ffffff', true); P.caja(M + w0, y, w1, h, AZ, LIN); P.texto(M + w0 + 3, y + tam + 2, 'Turno', Math.min(tam, 8.5), '#ffffff', true);
    ts.forEach((t, j) => { const x = M + w0 + w1 + j * wc; P.caja(x, y, wc, h, AZ, LIN); t.forEach((l, k) => P.texto(x + 3, y + tam + 2 + k * ip, l, tam, '#ffffff', true)); });
    y += h;
  };
  nueva();
  P.texto(M, y + 12, d.titulo, 15, AZ, true); P.texto(M, y + 27, d.rango, 11, AZ);
  P.caja(P.ancho - M - 196, y + 18, 9, 9, '#ffffff', LIN); P.texto(P.ancho - M - 183, y + 26, 'Día 07 a 19', 9, AZ); P.caja(P.ancho - M - 100, y + 18, 9, 9, '#1d3350', LIN); P.texto(P.ancho - M - 87, y + 26, 'Noche 19 a 07', 9, AZ);
  y += 36; cabeza();
  const alto = (f) => Math.max(...f.ren.map((c) => Math.max(c.t.length, 1) * ip + c.b.length * ib)) + 6;
  const filas = d.filas.map((f) => ({ ...f, ren: f.celdas.map((c) => ({ t: P.partir(c.t, wc - 6, tam, true), b: c.b.flatMap((b) => P.partir(b, wc - 6, tb)) })) }));
  filas.forEach((f, i) => {
    const h = alto(f), junto = h + (f.turno === 'D' && filas[i + 1] ? alto(filas[i + 1]) : 0); // día y noche quedan en la misma hoja
    if (y + junto > P.alto - 24) { nueva(); cabeza(); }
    const n = f.turno === 'N', fo = n ? '#1d3350' : '#ffffff', ti = n ? '#ffffff' : AZ;
    P.caja(M, y, w0, h, fo, LIN); if (f.dia) P.texto(M + 3, y + tam + 2, f.dia, Math.min(tam, 8.5), ti, true);
    P.caja(M + w0, y, w1, h, fo, LIN); P.texto(M + w0 + 3, y + tam + 2, n ? 'Noche' : 'Día', Math.min(tam, 8.5), ti);
    f.ren.forEach((c, j) => { const x = M + w0 + w1 + j * wc; P.caja(x, y, wc, h, fo, LIN); if (!c.t.length) P.texto(x + wc / 2 - 1, y + tam + 2, '/', tam, n ? '#8fa6bf' : '#9fb0c4');
      c.t.forEach((l, k) => P.texto(x + 3, y + tam + 2 + k * ip, l, tam, ti, true)); c.b.forEach((l, k) => P.texto(x + 3, y + tam + 2 + Math.max(c.t.length, 1) * ip + k * ib, l, tb, n ? '#ffd2bf' : '#b43c0a')); });
    y += h;
  });
  if (d.buques.filas.length) {
    const ws = [0.13, 0.27, 0.17, 0.215, 0.215].map((x) => x * util), fila = (r, neg) => {
      const ls = r.map((t, j) => P.partir(t, ws[j] - 6, 8, neg)), h = Math.max(1, ...ls.map((l) => l.length)) * 9.6 + 5; let x = M;
      if (y + h > P.alto - 24) { nueva(); if (!neg) fila(d.buques.cab, true); }
      ls.forEach((l, j) => { P.caja(x, y, ws[j], h, neg ? AZ : '#ffffff', LIN); l.forEach((t, k) => P.texto(x + 3, y + 10 + k * 9.6, t, 8, neg ? '#ffffff' : AZ, neg)); x += ws[j]; }); y += h;
    };
    if (y + 60 > P.alto - 24) nueva(); else y += 14;
    P.texto(M, y + 10, 'Buques de la semana', 11, AZ, true); y += 16; fila(d.buques.cab, true); d.buques.filas.forEach((r) => fila(r, false));
  }
  return P.bytes(`${d.titulo} ${d.rango}`);
}
