// Tool 02 — isometric views drawn from the SAME plan JSON Claude returns (no image API).
// Claude decides the architecture (spaces, openings, volumetría); this file only projects
// it, like plan-svg.js does for the floor plan. Pure functions, no DOM: browser and Node.
//
// World coordinates (metres), same as the plan: x = 0 → frente (west → east),
// y = 0 → fondo (street/north → back/south), z up from the ground.

import { validarPlano } from './plan-svg.js';

/** Analogous palette: ochres and sands (yellow-orange → orange on the colour wheel). */
export const PALETA = [
  { nombre: 'Ocre profundo', hex: '#9C6127' },
  { nombre: 'Ocre', hex: '#C4873C' },
  { nombre: 'Ocre dorado', hex: '#D9A75E' },
  { nombre: 'Arena', hex: '#D9C4A0' },
  { nombre: 'Arena clara', hex: '#EEE2CB' },
];
const [OCRE_P, OCRE, OCRE_D, ARENA, ARENA_C] = PALETA.map((c) => c.hex);
const NIVEL = [ARENA, OCRE_D, OCRE];          // wall colour per level: contrast between floors
const BG = '#F5EEE2';
const LINE = '#6E4A22';
const GLASS = '#4B3F35';
const OLIVE = '#8C8752', OLIVE_L = '#AAA56E';  // vegetation, muted so the palette dominates
const DARK = '#4A3F36';
const OPEN = new Set(['patio', 'jardin']);

/**
 * Views. rot maps world (x, y) to view axes (u, v); the camera looks from +u +v, so the
 * faces facing +u and +v are the visible ones (`faces`). Every rotation keeps handedness.
 * phi = camera elevation in degrees: 35.26 = true isometric, higher = more aerial.
 */
const ISO = 35.264;
export const VISTAS = [
  { id: 'norte', nombre: 'Norte', rot: (x, y) => [-y, x], faces: ['N', 'E'], phi: ISO },
  { id: 'este', nombre: 'Este', rot: (x, y) => [x, y], faces: ['E', 'S'], phi: ISO },
  { id: 'sur', nombre: 'Sur', rot: (x, y) => [y, -x], faces: ['S', 'O'], phi: ISO },
  { id: 'oeste', nombre: 'Oeste', rot: (x, y) => [-x, -y], faces: ['O', 'N'], phi: ISO },
  { id: 'aerea', nombre: 'Aérea', rot: (x, y) => [x, y], faces: ['E', 'S'], phi: 58 },
];

const K = 24;                       // px per metre
const LUZ = { S: 1.0, E: 0.9, O: 0.72, N: 0.64, top: 1.07 };   // sun from the south-east
const SOMBRA = 0.45;                // ground shadow offset per metre of height (towards NW)
const CALLE = 6;                    // street + sidewalk depth in front of the lot

const LADO = { norte: 'N', sur: 'S', este: 'E', oeste: 'O' };

/** Render state for the view being drawn: realistic finish on/off + unique id suffix for <defs>. */
const RS = { on: false, id: '' };

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (f >= 1 ? c + (255 - c) * (f - 1) : c * f));
  return '#' + ch.map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('');
}
const pts = (arr) => arr.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
const poly = (arr, fill, extra = '') => `<polygon points="${pts(arr)}" fill="${fill}"${extra}/>`;

/** Corners of a box side, in world coordinates, as [x, y] pairs along the wall. */
function sideEdge(b, side) {
  switch (side) {
    case 'N': return [[b.x0, b.y0], [b.x1, b.y0]];
    case 'S': return [[b.x1, b.y1], [b.x0, b.y1]];
    case 'E': return [[b.x1, b.y0], [b.x1, b.y1]];
    default: return [[b.x0, b.y1], [b.x0, b.y0]];
  }
}

// ---------------------------------------------------------------- scene (view-independent)

function inside(e, x, y) { return x > e.x + 0.01 && x < e.x + e.w - 0.01 && y > e.y + 0.01 && y < e.y + e.h - 0.01; }

function construirEscena(plano) {
  const { frente: F, fondo: D } = plano.terreno;
  const vol = plano.volumetria || {};
  const H = Math.min(3.4, Math.max(2.6, Number(vol.altura_entrepiso) || 3.0));
  const items = [];   // sorted with the painter's algorithm
  const flats = [];   // drawn on the ground, before everything
  const shadows = []; // ground shadows: { box } or { tree }
  const add = (it) => { items.push(it); return it; };

  const niveles = plano.niveles;
  const cubiertos = niveles.map((nv) => nv.espacios.filter((e) => !OPEN.has(e.tipo)));
  const pb = niveles[0]?.espacios || [];

  // Ground: lot gravel, open areas, sidewalk and street.
  flats.push({ x0: 0, x1: F, y0: 0, y1: D, fill: '#E3D1AE' });
  flats.push({ x0: 0, x1: F, y0: -1.8, y1: 0, fill: '#ECE1CC', kind: 'banqueta' });
  flats.push({ x0: 0, x1: F, y0: -CALLE, y1: -1.8, fill: '#8F826D', kind: 'calle' });
  for (const e of pb.filter((s) => OPEN.has(s.tipo))) {
    flats.push({ x0: e.x, x1: e.x + e.w, y0: e.y, y1: e.y + e.h, fill: e.tipo === 'jardin' ? '#B9B07A' : '#EADCC1', kind: e.tipo });
  }

  // Openings of one space on one side, only where the wall is exterior.
  const aberturas = (li, e) => {
    const nv = niveles[li];
    const out = [];
    const exterior = (lado, t) => {
      const px = lado === 'este' ? e.x + e.w + 0.05 : lado === 'oeste' ? e.x - 0.05 : e.x + t * e.w;
      const py = lado === 'sur' ? e.y + e.h + 0.05 : lado === 'norte' ? e.y - 0.05 : e.y + t * e.h;
      return !cubiertos[li].some((o) => o !== e && inside(o, px, py));
    };
    for (const v of nv.ventanas.filter((a) => a.espacio === e.id)) {
      if (!LADO[v.lado] || !exterior(v.lado, v.posicion)) continue;
      const largo = Math.max(0.6, Math.min(Number(v.largo) || 1.2, 3.6));
      const grande = largo >= 2;
      out.push({ side: LADO[v.lado], t: v.posicion, largo, z0: grande ? 0.08 : 0.9, z1: grande ? 2.55 : 2.2, kind: 'ventana' });
    }
    for (const p of nv.puertas.filter((a) => a.espacio === e.id)) {
      if (!LADO[p.lado] || !exterior(p.lado, p.posicion)) continue;
      out.push({ side: LADO[p.lado], t: p.posicion, largo: p.acceso ? 1.1 : 1.6, z0: 0, z1: p.acceso ? 2.35 : 2.3, kind: p.acceso ? 'acceso' : 'puerta' });
    }
    return out;
  };

  // Building volumes, level by level.
  niveles.forEach((nv, li) => {
    const z0 = li * H, z1 = (li + 1) * H;
    const color = NIVEL[li % NIVEL.length];
    const arriba = cubiertos[li + 1] || [];
    for (const e of cubiertos[li]) {
      const b = { x0: e.x, x1: e.x + e.w, y0: e.y, y1: e.y + e.h, z0, z1 };
      if (e.tipo === 'cochera' && li === 0) {
        // Open carport: roof slab on posts, cars underneath.
        const slab = { ...b, z0: z1 - 0.32 };
        add({ box: slab, draw: (v, P) => drawBox(v, P, slab, ARENA_C, { roof: !arriba.some((o) => overlap(o, e)), inset: false }) });
        shadows.push({ box: slab });
        flats.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, fill: '#D3C19F' });
        for (const [px, py] of [[b.x0 + 0.05, b.y0 + 0.05], [b.x1 - 0.3, b.y0 + 0.05]]) {
          const post = { x0: px, x1: px + 0.25, y0: py, y1: py + 0.25, z0: 0, z1: slab.z0 };
          add({ box: post, draw: (v, P) => drawBox(v, P, post, OCRE_P, {}) });
        }
        const autos = e.w >= 5 ? 2 : 1;
        for (let k = 0; k < autos; k++) {
          const cx = b.x0 + (e.w / autos) * (k + 0.5);
          coche(add, cx, b.y0 + Math.min(e.h, 5.2) / 2 + 0.2, k);
        }
        continue;
      }
      const ops = aberturas(li, e);
      const techo = !arriba.some((o) => overlap(o, e));
      const edges = bordes(e, cubiertos[li], cubiertos[li].filter((o) => !arriba.some((a) => overlap(a, o))), techo);
      add({ box: b, draw: (v, P) => drawBox(v, P, b, color, { openings: ops, roof: techo, edges }) });
      shadows.push({ box: b });
    }
  });

  // Perimeter wall (east, west, south) where no building closes the lot.
  const pbCub = cubiertos[0] || [];
  const tramos = (len, ocupado) => {
    let libres = [[0, len]];
    for (const [a, b] of ocupado) {
      libres = libres.flatMap(([s, t]) => (b <= s || a >= t ? [[s, t]] : [[s, a], [b, t]].filter(([p, q]) => q - p > 0.3)));
    }
    return libres;
  };
  const bardas = [
    ...tramos(D, pbCub.filter((e) => e.tipo !== 'cochera' && e.x <= 0.05).map((e) => [e.y, e.y + e.h])).map(([a, b]) => ({ x0: 0, x1: 0.15, y0: a, y1: b })),
    ...tramos(D, pbCub.filter((e) => e.tipo !== 'cochera' && e.x + e.w >= F - 0.05).map((e) => [e.y, e.y + e.h])).map(([a, b]) => ({ x0: F - 0.15, x1: F, y0: a, y1: b })),
    ...tramos(F, pbCub.filter((e) => e.y + e.h >= D - 0.05).map((e) => [e.x, e.x + e.w])).map(([a, b]) => ({ x0: a, x1: b, y0: D - 0.15, y1: D })),
  ];
  for (const w of bardas) {
    const b = { ...w, z0: 0, z1: 2.2 };
    add({ box: b, draw: (v, P) => drawBox(v, P, b, ARENA_C, {}) });
    shadows.push({ box: b });
  }

  // Pergolas over the open areas Claude chose.
  for (const id of vol.pergolas || []) {
    const e = pb.find((s) => s.id === id && OPEN.has(s.tipo));
    if (!e) continue;
    const z0 = 2.6, z1 = 2.78;
    for (let x = e.x + 0.2; x < e.x + e.w - 0.1; x += 0.5) {
      const beam = { x0: x, x1: x + 0.09, y0: e.y + 0.1, y1: e.y + Math.min(e.h, 4.5) - 0.1, z0, z1 };
      add({ box: beam, draw: (v, P) => drawBox(v, P, beam, OCRE, {}) });
    }
    for (const [px, py] of [[e.x + 0.15, e.y + 0.15], [e.x + e.w - 0.35, e.y + 0.15], [e.x + 0.15, e.y + Math.min(e.h, 4.5) - 0.35], [e.x + e.w - 0.35, e.y + Math.min(e.h, 4.5) - 0.35]]) {
      const post = { x0: px, x1: px + 0.2, y0: py, y1: py + 0.2, z0: 0, z1: z0 };
      add({ box: post, draw: (v, P) => drawBox(v, P, post, OCRE_P, {}) });
    }
  }

  // Roof: solar panels and water tank on the highest level.
  const top = cubiertos.length - 1;
  const azotea = [...(cubiertos[top] || [])].filter((e) => !(top === 0 && e.tipo === 'cochera')).sort((a, b) => b.w * b.h - a.w * a.h);
  const zr = (top + 1) * H;
  if (azotea[0]) {
    const e = azotea[0];
    if (vol.paneles_solares !== false && e.w >= 2.8 && e.h >= 2.6) {
      const n = Math.min(4, Math.floor((e.w - 0.6) / 1.15));
      for (let k = 0; k < n; k++) {
        const pnl = { x0: e.x + 0.4 + k * 1.15, x1: e.x + 0.4 + k * 1.15 + 1.0, y0: e.y + e.h / 2 - 0.85, y1: e.y + e.h / 2 + 0.85, z0: zr + 0.2, z1: zr + 0.32 };
        add({ box: pnl, draw: (v, P) => drawBox(v, P, pnl, '#3E3732', { panel: true }) });
      }
    }
    const t = azotea[1] || e;
    const tk = { x0: t.x + t.w - 1.5, x1: t.x + t.w - 0.4, y0: t.y + t.h - 1.5, y1: t.y + t.h - 0.4, z0: zr, z1: zr + 1.3 };
    if (t.w >= 2 && t.h >= 2) add({ box: tk, draw: (v, P) => tinaco(v, P, tk) });
  }

  // Trees: Claude's positions, or one per open area.
  const libre = (x, y) => x > 0.6 && x < F - 0.6 && y > 0.6 && y < D - 0.6 && !pbCub.some((e) => inside(e, x, y));
  let arboles = (vol.arboles || []).filter((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y) && libre(p.x, p.y)).slice(0, 6);
  if (!arboles.length) {
    for (const e of pb.filter((s) => OPEN.has(s.tipo) && s.w * s.h >= 8)) {
      arboles.push({ x: e.x + e.w * 0.7, y: e.y + e.h * 0.55 });
      if (e.w * e.h > 25) arboles.push({ x: e.x + e.w * 0.25, y: e.y + e.h * 0.35 });
    }
    arboles = arboles.filter((p) => libre(p.x, p.y)).slice(0, 6);
  }
  for (const p of arboles) {
    const r = 1.35;
    add({ box: { x0: p.x - r, x1: p.x + r, y0: p.y - r, y1: p.y + r, z0: 0, z1: 4.6 }, draw: (v, P) => arbol(P, p.x, p.y, r) });
    shadows.push({ tree: { x: p.x, y: p.y, r } });
  }

  // Agaves along the open areas, and people for scale.
  for (const e of pb.filter((s) => OPEN.has(s.tipo))) {
    const n = Math.max(1, Math.min(4, Math.round(e.w / 1.8)));
    for (let k = 0; k < n; k++) {
      const x = e.x + (e.w / n) * (k + 0.5), y = e.y + 0.45;
      if (arboles.some((a) => Math.hypot(a.x - x, a.y - y) < 1.2)) continue;
      add({ box: { x0: x - 0.3, x1: x + 0.3, y0: y - 0.3, y1: y + 0.3, z0: 0, z1: 0.7 }, draw: (v, P) => agave(P, x, y) });
    }
  }
  const acceso = (niveles[0]?.puertas || []).find((p) => p.acceso);
  const ea = acceso && pb.find((s) => s.id === acceso.espacio);
  const gente = [{ x: ea ? Math.min(F - 0.6, Math.max(0.6, ea.x + acceso.posicion * ea.w + 1.2)) : F * 0.3, y: -0.9 }];
  const abierto = pb.filter((s) => OPEN.has(s.tipo)).sort((a, b) => b.w * b.h - a.w * a.h);
  if (abierto[0]) gente.push({ x: abierto[0].x + abierto[0].w * 0.4, y: abierto[0].y + abierto[0].h * 0.6 });
  if (abierto[1]) gente.push({ x: abierto[1].x + abierto[1].w * 0.5, y: abierto[1].y + abierto[1].h * 0.5 });
  gente.forEach((g, k) => {
    if (g.y > 0 && !libre(g.x, g.y)) return;
    add({ box: { x0: g.x - 0.2, x1: g.x + 0.2, y0: g.y - 0.2, y1: g.y + 0.2, z0: 0, z1: 1.75 }, draw: (v, P) => persona(P, g.x, g.y, k) });
  });

  const zMax = Math.max(zr + 1.4, 4.8);
  return { F, D, H, items, flats, shadows, zMax };
}

/**
 * Edges that belong to the outside of the building, so rooms of one level read as a single
 * volume: vertical lines only at real corners, roof (parapet) lines only where the roof ends.
 */
function bordes(e, mismos, techos, techo) {
  const otros = mismos.filter((o) => o !== e);
  const dentro = (x, y) => otros.some((o) => inside(o, x, y));
  const corners = [];
  for (const [cx, cy, dx, dy] of [[e.x, e.y, -1, -1], [e.x + e.w, e.y, 1, -1], [e.x + e.w, e.y + e.h, 1, 1], [e.x, e.y + e.h, -1, 1]]) {
    const d = 0.06;
    const diag = dentro(cx + dx * d, cy + dy * d), h = dentro(cx + dx * d, cy - dy * d), v = dentro(cx - dx * d, cy + dy * d);
    if (!diag && h === v) corners.push([cx, cy]);
  }
  const roofRuns = [];
  if (techo) {
    const otrosTechos = techos.filter((o) => o !== e);
    const fuera = (x, y) => !otrosTechos.some((o) => inside(o, x, y));
    const lados = [
      [[e.x, e.y], [e.x + e.w, e.y], [0, -1]], [[e.x + e.w, e.y], [e.x + e.w, e.y + e.h], [1, 0]],
      [[e.x + e.w, e.y + e.h], [e.x, e.y + e.h], [0, 1]], [[e.x, e.y + e.h], [e.x, e.y], [-1, 0]],
    ];
    for (const [[x1, y1], [x2, y2], [nx, ny]] of lados) {
      const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.ceil(L / 0.2));
      let start = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, x = x1 + (x2 - x1) * t, y = y1 + (y2 - y1) * t;
        const ext = k < n && fuera(x + (x2 - x1) / n / 2 + nx * 0.06, y + (y2 - y1) / n / 2 + ny * 0.06);
        if (ext && start === null) start = [x, y];
        if (!ext && start !== null) { roofRuns.push([start, [x, y]]); start = null; }
      }
    }
  }
  return { corners, roofRuns };
}

function overlap(a, b) {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.2 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.2;
}

function coche(add, cx, cy, k) {
  const color = k ? '#7C6A57' : '#E6DCCB';
  const body = { x0: cx - 0.9, x1: cx + 0.9, y0: cy - 2.2, y1: cy + 2.2, z0: 0.15, z1: 0.95 };
  const cab = { x0: cx - 0.78, x1: cx + 0.78, y0: cy - 1.0, y1: cy + 1.2, z0: 0.95, z1: 1.45 };
  add({ box: body, draw: (v, P) => drawBox(v, P, body, color, {}) });
  add({ box: cab, draw: (v, P) => drawBox(v, P, cab, GLASS, {}) });
}

// ---------------------------------------------------------------- drawing primitives

const seg = (p, q, stroke, w, extra = '') => `<line x1="${p[0].toFixed(1)}" y1="${p[1].toFixed(1)}" x2="${q[0].toFixed(1)}" y2="${q[1].toFixed(1)}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round"${extra}/>`;

/**
 * One box. With `edges` (building rooms) faces get no outline of their own — only the
 * building's real corners and roof edges are drawn — so neighbouring rooms merge visually.
 */
function drawBox(v, P, b, color, { openings = [], roof = true, panel = false, edges = null } = {}) {
  let s = '';
  const outline = (fill) => (edges ? ` stroke="${fill}" stroke-width=".8" stroke-linejoin="round"` : ` stroke="${LINE}" stroke-width=".6" stroke-linejoin="round"`);
  const visibles = [];
  for (const side of v.faces) {
    const [a, c] = sideEdge(b, side);
    visibles.push(a, c);
    const fill = shade(color, LUZ[side]);
    const face = [P(a[0], a[1], b.z0), P(c[0], c[1], b.z0), P(c[0], c[1], b.z1), P(a[0], a[1], b.z1)];
    s += poly(face, fill, outline(fill));
    // Realistic mode: light falloff + contact shadow at the foot of every wall.
    if (RS.on && b.z1 - b.z0 > 0.5) s += poly(face, `url(#ao-${RS.id})`);
    for (const o of openings.filter((op) => op.side === side)) s += abertura(P, b, side, o);
  }
  if (edges) {
    for (const [x, y] of edges.corners) {
      if (visibles.some(([px, py]) => Math.abs(px - x) < 1e-6 && Math.abs(py - y) < 1e-6)) s += seg(P(x, y, b.z0), P(x, y, b.z1), LINE, 0.8);
    }
  }
  const topFace = [P(b.x0, b.y0, b.z1), P(b.x1, b.y0, b.z1), P(b.x1, b.y1, b.z1), P(b.x0, b.y1, b.z1)];
  if (roof || panel) {
    const fill = shade(color, LUZ.top);
    s += poly(topFace, fill, outline(fill));
    if (edges) {
      for (const [p, q] of edges.roofRuns) {
        s += seg(P(p[0], p[1], b.z1), P(q[0], q[1], b.z1), LINE, 0.9);   // parapet top edge
        const ip = [p[0] + Math.sign((b.x0 + b.x1) / 2 - p[0]) * 0.22 * (Math.abs(p[1] - q[1]) > 1e-6), p[1] + Math.sign((b.y0 + b.y1) / 2 - p[1]) * 0.22 * (Math.abs(p[0] - q[0]) > 1e-6)];
        const iq = [q[0] + (ip[0] - p[0]), q[1] + (ip[1] - p[1])];
        s += seg(P(ip[0], ip[1], b.z1), P(iq[0], iq[1], b.z1), shade(color, 0.8), 0.7, ' stroke-opacity=".8"');  // parapet inner line
      }
    }
    if (panel) {
      for (let t = 1; t < 3; t++) {
        const y = b.y0 + ((b.y1 - b.y0) * t) / 3;
        s += `<line x1="${P(b.x0, y, b.z1)[0].toFixed(1)}" y1="${P(b.x0, y, b.z1)[1].toFixed(1)}" x2="${P(b.x1, y, b.z1)[0].toFixed(1)}" y2="${P(b.x1, y, b.z1)[1].toFixed(1)}" stroke="#7D6E5F" stroke-width=".6"/>`;
      }
    }
  }
  return s;
}

/** Window or door on a box side: rectangle on the wall plane. */
function abertura(P, b, side, o) {
  const horizontal = side === 'N' || side === 'S';
  const lo = horizontal ? b.x0 : b.y0, hi = horizontal ? b.x1 : b.y1;
  const c = lo + Math.min(Math.max(o.t, 0), 1) * (hi - lo);
  const a1 = Math.max(lo + 0.15, c - o.largo / 2), a2 = Math.min(hi - 0.15, c + o.largo / 2);
  if (a2 - a1 < 0.4) return '';
  const z0 = b.z0 + o.z0, z1 = b.z0 + Math.min(o.z1, b.z1 - b.z0 - 0.25);
  const wall = side === 'N' ? b.y0 : side === 'S' ? b.y1 : side === 'E' ? b.x1 : b.x0;
  const at = (a, z) => (horizontal ? P(a, wall, z) : P(wall, a, z));
  const quad = [at(a1, z0), at(a2, z0), at(a2, z1), at(a1, z1)];
  if (o.kind === 'acceso') {
    return poly(quad, OCRE_P, ` stroke="${LINE}" stroke-width=".8"`);
  }
  let s = poly(quad, RS.on ? `url(#vid-${RS.id})` : GLASS, ` stroke="${OCRE_P}" stroke-width="1.1"`);
  // mullion + reflection
  const m = (a1 + a2) / 2;
  s += `<line x1="${at(m, z0)[0].toFixed(1)}" y1="${at(m, z0)[1].toFixed(1)}" x2="${at(m, z1)[0].toFixed(1)}" y2="${at(m, z1)[1].toFixed(1)}" stroke="${OCRE_P}" stroke-width=".7"/>`;
  const r1 = at(a1 + (a2 - a1) * 0.15, z0 + (z1 - z0) * 0.2), r2 = at(a1 + (a2 - a1) * 0.4, z0 + (z1 - z0) * 0.85);
  s += `<line x1="${r1[0].toFixed(1)}" y1="${r1[1].toFixed(1)}" x2="${r2[0].toFixed(1)}" y2="${r2[1].toFixed(1)}" stroke="${ARENA_C}" stroke-opacity=".35" stroke-width="1.4"/>`;
  return s;
}

function tinaco(v, P, b) {
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = (b.x1 - b.x0) / 2;
  const [bx, by] = P(cx, cy, b.z0), [tx, ty] = P(cx, cy, b.z1);
  const rx = r * K, ry = rx * v.S;
  return `<path d="M${(bx - rx).toFixed(1)},${by.toFixed(1)} L${(tx - rx).toFixed(1)},${ty.toFixed(1)} L${(tx + rx).toFixed(1)},${ty.toFixed(1)} L${(bx + rx).toFixed(1)},${by.toFixed(1)} A${rx.toFixed(1)},${ry.toFixed(1)} 0 0 1 ${(bx - rx).toFixed(1)},${by.toFixed(1)}Z" fill="${DARK}" stroke="${LINE}" stroke-width=".6"/>`
    + `<ellipse cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="${shade(DARK, 1.25)}" stroke="${LINE}" stroke-width=".6"/>`;
}

function arbol(P, x, y, r) {
  const [gx, gy] = P(x, y, 0), [tx, ty] = P(x, y, 2.2), [cx, cy] = P(x, y, 3.3);
  const R = r * K;
  if (RS.on) {
    // Same tree, same place and size: canopy as a cluster of lit volumes.
    const lobes = [[0, 0, 1], [-0.45, 0.15, 0.62], [0.45, 0.1, 0.6], [0.05, -0.42, 0.62], [-0.25, -0.3, 0.5], [0.3, -0.28, 0.48]];
    return `<path d="M${gx.toFixed(1)},${gy.toFixed(1)} L${tx.toFixed(1)},${ty.toFixed(1)} M${tx.toFixed(1)},${(ty + 6).toFixed(1)} l-7,-9 M${tx.toFixed(1)},${(ty + 4).toFixed(1)} l6,-10" stroke="#5E3B1A" stroke-width="3" stroke-linecap="round" fill="none"/>`
      + lobes.map(([dx, dy, k]) => `<circle cx="${(cx + dx * R).toFixed(1)}" cy="${(cy + dy * R).toFixed(1)}" r="${(R * k * 0.72).toFixed(1)}" fill="url(#copa-${RS.id})"/>`).join('');
  }
  return `<line x1="${gx.toFixed(1)}" y1="${gy.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="${OCRE_P}" stroke-width="3" stroke-linecap="round"/>`
    + `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${R.toFixed(1)}" fill="${OLIVE}" fill-opacity=".93" stroke="${LINE}" stroke-width=".5" stroke-opacity=".5"/>`
    + `<circle cx="${(cx + R * 0.25).toFixed(1)}" cy="${(cy - R * 0.3).toFixed(1)}" r="${(R * 0.55).toFixed(1)}" fill="${OLIVE_L}" fill-opacity=".7"/>`;
}

function agave(P, x, y) {
  const [gx, gy] = P(x, y, 0);
  let s = '';
  for (let k = 0; k < 7; k++) {
    const a = Math.PI * (1.05 + (k / 6) * 0.9);
    s += `<line x1="${gx.toFixed(1)}" y1="${gy.toFixed(1)}" x2="${(gx + Math.cos(a) * 9).toFixed(1)}" y2="${(gy + Math.sin(a) * 9).toFixed(1)}" stroke="#77744A" stroke-width="2.2" stroke-linecap="round"/>`;
  }
  return s;
}

function persona(P, x, y, k) {
  const [gx, gy] = P(x, y, 0), [hx, hy] = P(x, y, 1.62);
  const w = 0.42 * K;
  const col = ['#5B4636', '#7A5A3A', '#4E3E33'][k % 3];
  return `<path d="M${(gx - w / 2).toFixed(1)},${gy.toFixed(1)} L${(gx - w / 2.4).toFixed(1)},${(hy + 6).toFixed(1)} Q${gx.toFixed(1)},${(hy + 1).toFixed(1)} ${(gx + w / 2.4).toFixed(1)},${(hy + 6).toFixed(1)} L${(gx + w / 2).toFixed(1)},${gy.toFixed(1)}Z" fill="${col}"/>`
    + `<circle cx="${hx.toFixed(1)}" cy="${(hy - 1).toFixed(1)}" r="${(0.13 * K).toFixed(1)}" fill="${col}"/>`;
}

// ---------------------------------------------------------------- shadows (ground plane)

function hull(points) {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [], upper = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower.at(-2), lower.at(-1), q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper.at(-2), upper.at(-1), q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

function sombras(P, scene) {
  let s = '';
  for (const sh of scene.shadows) {
    if (sh.box) {
      const b = sh.box, d = SOMBRA * b.z1, d0 = SOMBRA * b.z0;
      const base = [[b.x0 - d0, b.y0 - d0], [b.x1 - d0, b.y0 - d0], [b.x1 - d0, b.y1 - d0], [b.x0 - d0, b.y1 - d0]];
      const tops = [[b.x0 - d, b.y0 - d], [b.x1 - d, b.y0 - d], [b.x1 - d, b.y1 - d], [b.x0 - d, b.y1 - d]];
      s += `<polygon points="${pts(hull([...base, ...tops]).map(([x, y]) => P(x, y, 0)))}"/>`;
    } else {
      const { x, y, r } = sh.tree, d = SOMBRA * 3.3;
      const c = P(x - d, y - d, 0), e = P(x - d + r, y - d, 0);
      const rx = Math.hypot(e[0] - c[0], e[1] - c[1]) * 1.15;
      s += `<ellipse cx="${c[0].toFixed(1)}" cy="${c[1].toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(rx * 0.55).toFixed(1)}"/>`;
    }
  }
  return RS.on
    ? `<g fill="#3A2410" opacity=".3" filter="url(#suave-${RS.id})">${s}</g>`
    : `<g fill="#4A2F16" opacity=".17">${s}</g>`;
}

/** <defs> for the realistic finish: grain, soft shadows, glass, canopy and contact shadow. */
function defsRealistas(id) {
  return `<defs>
  <linearGradient id="cielo-${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#BFD3DE"/><stop offset=".55" stop-color="#E3E2D8"/><stop offset="1" stop-color="#F1E6D3"/>
  </linearGradient>
  <linearGradient id="ao-${id}" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#FFF8EC" stop-opacity=".10"/><stop offset=".7" stop-color="#3A2410" stop-opacity="0"/><stop offset="1" stop-color="#3A2410" stop-opacity=".28"/>
  </linearGradient>
  <linearGradient id="vid-${id}" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#9DB4BF"/><stop offset=".45" stop-color="#5A6A70"/><stop offset=".5" stop-color="#C9D6DA"/><stop offset=".56" stop-color="#4E5A5E"/><stop offset="1" stop-color="#2F2A26"/>
  </linearGradient>
  <radialGradient id="copa-${id}" cx=".38" cy=".32" r=".75">
    <stop offset="0" stop-color="#B7B27A"/><stop offset=".55" stop-color="#7F7B45"/><stop offset="1" stop-color="#4F4C29"/>
  </radialGradient>
  <filter id="suave-${id}" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3.2"/></filter>
  <filter id="grano-${id}" x="0" y="0" width="100%" height="100%">
    <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="7" result="n"/>
    <feColorMatrix in="n" type="matrix" values="0 0 0 0 .23  0 0 0 0 .14  0 0 0 0 .06  0 0 0 .55 -.18" result="g"/>
    <feComposite in="g" in2="SourceGraphic" operator="in" result="gi"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="gi"/></feMerge>
  </filter>
</defs>`;
}

// ---------------------------------------------------------------- painter's sort

function ordenar(items, v, P) {
  const n = items.length;
  const info = items.map((it) => {
    const b = it.box;
    const uv = [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]].map(([x, y]) => v.rot(x, y));
    const us = uv.map((p) => p[0]), vs = uv.map((p) => p[1]);
    const scr = [];
    for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]]) for (const z of [b.z0, b.z1]) scr.push(P(x, y, z));
    return {
      u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs), z0: b.z0, z1: b.z1,
      sx0: Math.min(...scr.map((p) => p[0])), sx1: Math.max(...scr.map((p) => p[0])),
      sy0: Math.min(...scr.map((p) => p[1])), sy1: Math.max(...scr.map((p) => p[1])),
    };
  });
  const E = 1e-3;
  // before(a, b): a is behind b → draw a first. null when undecided.
  const before = (a, b) => {
    if (a.u1 <= b.u0 + E) return true;
    if (b.u1 <= a.u0 + E) return false;
    if (a.v1 <= b.v0 + E) return true;
    if (b.v1 <= a.v0 + E) return false;
    if (a.z1 <= b.z0 + E) return true;
    if (b.z1 <= a.z0 + E) return false;
    return null;
  };
  const adj = Array.from({ length: n }, () => []);
  const indeg = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const a = info[i], b = info[j];
      if (a.sx1 < b.sx0 || b.sx1 < a.sx0 || a.sy1 < b.sy0 || b.sy1 < a.sy0) continue;
      const r = before(a, b);
      if (r === true) { adj[i].push(j); indeg[j]++; } else if (r === false) { adj[j].push(i); indeg[i]++; }
    }
  }
  const key = (i) => info[i].u0 + info[i].v0 + info[i].z0 * 0.01;
  const ready = [...Array(n).keys()].filter((i) => !indeg[i]).sort((a, b) => key(a) - key(b));
  const out = [], done = new Set();
  while (out.length < n) {
    if (!ready.length) { // cycle: take the farthest remaining item
      const rest = [...Array(n).keys()].filter((i) => !done.has(i)).sort((a, b) => key(a) - key(b));
      ready.push(rest[0]);
    }
    const i = ready.shift();
    if (done.has(i)) continue;
    done.add(i); out.push(items[i]);
    for (const j of adj[i]) if (!done.has(j) && --indeg[j] === 0) { ready.push(j); ready.sort((a, b) => key(a) - key(b)); }
  }
  return out;
}

// ---------------------------------------------------------------- public API

function vista(scene, v, realista = false) {
  RS.on = realista; RS.id = `${v.id}${realista ? '-r' : ''}`;
  // Axonometric camera: azimuth 45° between u and v, elevation phi.
  const sp = Math.sin((v.phi * Math.PI) / 180), cp = Math.cos((v.phi * Math.PI) / 180);
  v.S = sp; // ground-ellipse squash, used by round elements
  const P = (x, y, z) => { const [u, w] = v.rot(x, y); return [((u - w) / Math.SQRT2) * K, (((u + w) / Math.SQRT2) * sp - z * cp) * K]; };

  // Bounds: lot + street + tallest element.
  const { F, D, zMax } = scene;
  const corners = [];
  for (const x of [0, F]) for (const y of [-CALLE, D]) for (const z of [-0.9, zMax]) corners.push(P(x, y, z));
  const pad = 34;
  const minX = Math.min(...corners.map((p) => p[0])) - pad, maxX = Math.max(...corners.map((p) => p[0])) + pad;
  const minY = Math.min(...corners.map((p) => p[1])) - pad - 18, maxY = Math.max(...corners.map((p) => p[1])) + pad;
  const W = maxX - minX, Hh = maxY - minY;

  // Plinth: the lot (and street) cut out like a model, showing the soil.
  const plinto = { x0: 0, x1: F, y0: -CALLE, y1: D, z0: -0.9, z1: 0 };
  let body = drawBox(v, P, plinto, OCRE_P, { roof: false });
  for (const f of scene.flats) {
    body += poly([P(f.x0, f.y0, 0), P(f.x1, f.y0, 0), P(f.x1, f.y1, 0), P(f.x0, f.y1, 0)], f.fill, ` stroke="${LINE}" stroke-width=".35" stroke-opacity=".45"`);
    if (f.kind === 'calle') {
      const ym = (f.y0 + f.y1) / 2;
      for (let x = 0.4; x < F - 0.6; x += 1.6) {
        const a = P(x, ym, 0), b = P(Math.min(x + 0.8, F), ym, 0);
        body += `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${ARENA_C}" stroke-width="1.4"/>`;
      }
    }
  }
  body += sombras(P, scene);
  for (const it of ordenar(scene.items, v, P)) body += it.draw(v, P);
  if (realista) body = `<g filter="url(#grano-${RS.id})">${body}</g>`;

  // North arrow (the label stays outside the drawing area).
  const o = P(0, 0, 0), n = P(0, -1, 0);
  const dx = n[0] - o[0], dy = n[1] - o[1], L = Math.hypot(dx, dy) || 1;
  const ax = maxX - 34, ay = minY + 34, ux = dx / L, uy = dy / L;
  const flecha = `<g transform="translate(${ax.toFixed(1)},${ay.toFixed(1)})">
    <circle r="17" fill="none" stroke="${OCRE_P}" stroke-width="1"/>
    <path d="M${(ux * 14).toFixed(1)},${(uy * 14).toFixed(1)} L${(-uy * 5 - ux * 6).toFixed(1)},${(ux * 5 - uy * 6).toFixed(1)} L${(uy * 5 - ux * 6).toFixed(1)},${(-ux * 5 - uy * 6).toFixed(1)}Z" fill="${OCRE_P}"/>
    <text x="${(ux * 26).toFixed(1)}" y="${(uy * 26 + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="${OCRE_P}" font-family="'Space Mono',Menlo,monospace">N</text></g>`;
  const titulo = realista ? (v.id === 'aerea' ? 'RENDER · VISTA AÉREA' : `RENDER · ${v.nombre.toUpperCase()}`) : (v.id === 'aerea' ? 'VISTA AÉREA' : `ISOMÉTRICO ${v.nombre.toUpperCase()}`);
  const label = `<text x="${(minX + 18).toFixed(1)}" y="${(minY + 26).toFixed(1)}" font-size="13" font-weight="700" letter-spacing="1.6" fill="${OCRE_P}" font-family="'Space Mono',Menlo,monospace">${titulo}</text>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(1)} ${minY.toFixed(1)} ${W.toFixed(1)} ${Hh.toFixed(1)}" role="img" aria-label="${realista ? 'Render ' : ''}${v.id === 'aerea' ? 'vista aérea' : `isométrico ${v.nombre}`}">
${realista ? defsRealistas(RS.id) : ''}<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${W.toFixed(1)}" height="${Hh.toFixed(1)}" fill="${realista ? `url(#cielo-${RS.id})` : BG}"/>
${label}${flecha}
${body}
</svg>`;
}

/**
 * Draw every view of the project.
 * @param {object} plano  Plan JSON from Claude (same one plan-svg.js draws). Optional `volumetria`.
 * @returns {{id:string, nombre:string, svg:string}[]}
 */
export function dibujarIsometricos(plano) {
  const { plano: p } = validarPlano(plano);
  p.volumetria = plano.volumetria;
  const scene = construirEscena(p);
  const nombre = (v) => (v.id === 'aerea' ? 'Aérea' : v.nombre);
  const out = VISTAS.map((v) => ({ id: v.id, nombre: nombre(v), svg: vista(scene, v) }));
  RS.on = false;
  return out;
}

/**
 * Realistic renders of the SAME scene: identical volumes, openings, heights, trees, cars and
 * people; only the finish changes (sky, material grain, glass reflections, soft shadows,
 * contact shadows, lit canopies).
 * @returns {{id:string, nombre:string, svg:string}[]}
 */
export function dibujarRealistas(plano) {
  const { plano: p } = validarPlano(plano);
  p.volumetria = plano.volumetria;
  const scene = construirEscena(p);
  const out = VISTAS.map((v) => ({ id: v.id, nombre: v.id === 'aerea' ? 'Aérea' : v.nombre, svg: vista(scene, v, true) }));
  RS.on = false;
  return out;
}
