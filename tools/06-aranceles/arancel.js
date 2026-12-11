// Tool 06 — DRO fee and CICEQ/CAEQ logbook (bitácora) calculations.
// Exact port of the workbook ARANCELES-DRO-CICQ-CAEQ (sheets «DRO V.04-2025» and
// «COSTO BITACORA CICEQ CAEQ 2025»). Pure functions, no DOM. Tables come from
// data/aranceles_dro_cicq_caeq.json (passed in as `T`).

/** Base CH: the captured value if it reaches the minimum, otherwise the minimum (H20). */
export function baseCH(ch, T) {
  const min = T.parametros.ch_minimo;
  return Number(ch) >= min ? Number(ch) : min;
}

/**
 * Section IV: fee per construction type.
 * @param {{tipo:number, area:number}[]} partidas
 * @returns {{filas, areaTotal, arancel, horas, parametrico, pesoM2Parametrico}}
 */
export function calcularArancel(partidas, { ch, b }, T) {
  const CH = baseCH(ch, T);
  const B = Number.isFinite(Number(b)) ? Number(b) : T.parametros.b;
  const tipoDe = (id) => T.tipos.find((t) => t.id === Number(id));
  const validas = partidas.filter((p) => tipoDe(p.tipo) && Number(p.area) > 0);
  // D34: total area of every row with a type selected (drives the scale factor A^-b).
  const areaTotal = validas.reduce((s, p) => s + Number(p.area), 0);
  const { fraccion, divisor_ch, minimo } = T.parametros.horas;
  const filas = validas.map((p) => {
    const t = tipoDe(p.tipo), area = Number(p.area);
    const importe = areaTotal ? areaTotal ** -B * CH * t.alfa * area : 0;                   // F
    const horas = Math.max((importe * fraccion) / (CH * divisor_ch), minimo);              // G
    const parametrico = area * t.alfa * CH * T.parametros.factor_parametrico;              // H
    return { tipo: t.id, nombre: t.nombre, alfa: t.alfa, area, importe, horas, parametrico };
  });
  const sum = (k) => filas.reduce((s, f) => s + f[k], 0);
  const parametrico = sum('parametrico');
  return {
    CH, b: B, filas, areaTotal,
    arancel: sum('importe'), horas: sum('horas'), parametrico,
    parametricoM2: areaTotal ? parametrico / areaTotal : 0,
    factorEscala: areaTotal ? areaTotal ** -B : 0,
  };
}

/** Piecewise logbook cost for an area (casa, comercial, industrial, desarrollos). */
export function costoBitacoraM2(tipoId, m2, T) {
  const t = T.bitacora.tipos.find((x) => x.id === tipoId);
  if (!t) return null;
  const A = Math.max(0, Number(m2) || 0);
  let costo, tarifa = null, tramo = 'mínimo';
  if (A <= t.hasta) costo = t.minimo;
  else {
    const tr = t.tramos.find((x) => A > x.de && A <= x.a);
    if (tr) {
      // Linear $/m² between the two ends of the band, as in the workbook.
      tarifa = ((tr.rate_a - tr.rate_de) / (tr.a - tr.de)) * (A - tr.de) + tr.rate_de;
      tramo = `${tr.de.toLocaleString('es-MX')} a ${tr.a.toLocaleString('es-MX')} m²`;
    } else {
      tarifa = t.rate_mayor;
      tramo = `más de ${t.tramos[t.tramos.length - 1].a.toLocaleString('es-MX')} m²`;
    }
    costo = Math.max(tarifa * A, t.minimo);
  }
  return totalBitacora({ id: t.id, nombre: t.nombre, m2: A, costo, tarifa, tramo, extra: t.cargo_extra }, T);
}

/** Public works: cost by contract amount. */
export function costoBitacoraObraPublica(monto, T) {
  const o = T.bitacora.obra_publica, M = Math.max(0, Number(monto) || 0);
  let costo, pct = null, tramo = 'mínimo';
  if (M <= o.hasta) costo = o.minimo;
  else if (M <= o.tramo.a) {
    pct = ((o.tramo.pct_a - o.tramo.pct_de) / (o.tramo.a - o.tramo.de)) * (M - o.tramo.de) + o.tramo.pct_de;
    costo = pct * M; tramo = '$2 a $10 millones';
  } else { pct = o.pct_mayor; costo = pct * M; tramo = 'más de $10 millones'; }
  return totalBitacora({ id: 'obra_publica', nombre: 'Obra pública', monto: M, costo, pct, tramo, extra: o.cargo_extra }, T);
}

function totalBitacora(r, T) {
  const { libro, cargo_extra } = T.bitacora;
  const extra = r.extra ? cargo_extra : 0;
  return { ...r, libroPublico: libro.publico, libroDro: libro.dro, cargoExtra: extra,
    totalPublico: r.costo + libro.publico + extra, totalDro: r.costo + libro.dro + extra };
}

/**
 * Section V: breakdown for billing.
 * @param {number} arancel  F34
 * @param {{conceptos:Object<string,boolean>, bitacora:{tipo:string|null, tarifa:'publico'|'dro', monto?:number}, adicionales:{monto:number, descripcion:string}[]}} sel
 */
export function desglose(arancel, areaTotal, parametrico, sel, T) {
  const filas = T.conceptos.map((c) => ({ id: c.id, nombre: c.nombre, pct: c.pct, importe: arancel * c.pct, activo: !!sel.conceptos[c.id] }));
  let bit = null;
  if (sel.bitacora?.tipo) {
    bit = sel.bitacora.tipo === 'obra_publica'
      ? costoBitacoraObraPublica(sel.bitacora.monto, T)
      : costoBitacoraM2(sel.bitacora.tipo, areaTotal, T);
    if (bit) filas.push({ id: 'bitacora', nombre: `Bitácora CICEQ / CAEQ · ${bit.nombre}`, pct: null, importe: sel.bitacora.tarifa === 'dro' ? bit.totalDro : bit.totalPublico, activo: true });
  }
  for (const a of sel.adicionales || []) {
    if (Number(a.monto) > 0) filas.push({ id: 'adicional', nombre: a.descripcion || 'Adicionales', pct: null, importe: Number(a.monto), activo: true });
  }
  const subtotal = filas.filter((f) => f.activo).reduce((s, f) => s + f.importe, 0);
  const iva = subtotal * T.parametros.iva;
  return {
    filas, bitacora: bit, subtotal, iva, total: subtotal + iva,
    porM2: areaTotal ? subtotal / areaTotal : 0,
    pctObra: parametrico ? subtotal / parametrico : 0,
  };
}

// ---------- amount in words (replaces the workbook's missing numletra() macro) ----------

const U = ['', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte', 'veintiún', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve'];
const D = ['', '', '', 'treinta', 'cuarenta', 'cincuenta', 'sesenta', 'setenta', 'ochenta', 'noventa'];
const C = ['', 'ciento', 'doscientos', 'trescientos', 'cuatrocientos', 'quinientos', 'seiscientos', 'setecientos', 'ochocientos', 'novecientos'];

function menorMil(n) {
  if (n === 0) return '';
  if (n === 100) return 'cien';
  const c = Math.floor(n / 100), r = n % 100;
  let s = C[c];
  if (r) s += (s ? ' ' : '') + (r < 30 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' y ' + U[r % 10] : ''));
  return s;
}

/** 63514.37 → "SESENTA Y TRES MIL QUINIENTOS CATORCE PESOS 37/100 M.N." */
export function importeConLetra(monto) {
  const v = Math.round((Number(monto) || 0) * 100) / 100;
  let n = Math.floor(v);
  const cent = String(Math.round((v - n) * 100)).padStart(2, '0');
  if (n === 0) return `CERO PESOS ${cent}/100 M.N.`;
  const partes = [];
  const mill = Math.floor(n / 1e6); n %= 1e6;
  const miles = Math.floor(n / 1000), resto = n % 1000;
  if (mill) partes.push(mill === 1 ? 'un millón' : `${palabras(mill)} millones`);
  if (miles) partes.push(miles === 1 ? 'mil' : `${menorMil(miles)} mil`);
  if (resto) partes.push(menorMil(resto));
  const de = !miles && !resto && mill ? ' de' : '';
  return `${partes.join(' ')}${de} pesos ${cent}/100 M.N.`.toUpperCase();
}
function palabras(n) {
  const miles = Math.floor(n / 1000), resto = n % 1000;
  return [miles ? (miles === 1 ? 'mil' : `${menorMil(miles)} mil`) : '', menorMil(resto)].filter(Boolean).join(' ');
}
