// Tool 02 — furniture for the floor plan. Deterministic: each room is furnished from its
// type and name (vivienda, guardería, oficina…), inside the room with clearance to the walls.
// Pure functions, no DOM. All geometry in metres; `S` converts to px, (ox, oy) is the lot origin.

const norm = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Which furniture set a room gets. */
export function usoMueble(e) {
  const n = norm(e.nombre), t = e.tipo;
  if (t === 'recepcion' || /recepcion|recibidor|sala de espera/.test(n)) return 'recepcion';
  if (t === 'escalera' || t === 'circulacion' || /pasillo|circulac|vestibulo|escalera/.test(n)) return null;
  if (t === 'cochera' || /cochera|estacionam/.test(n)) return 'cochera';
  if (/lactant|cuna|bebe/.test(n)) return 'cunas';
  if (t === 'descanso' || /descanso|siesta|dormitorio infantil|reposo/.test(n)) return 'colchonetas';
  if (t === 'bano' || /bano|sanitario|wc/.test(n)) return /nin|infantil|alumn/.test(n) ? 'banoInfantil' : 'bano';
  if (/lactario|lactancia/.test(n)) return 'lactario';
  if (t === 'enfermeria' || /enfermer|filtro|medic|primeros auxilios/.test(n)) return 'enfermeria';
  if (t === 'aula' || /aula|maternal|preescolar|actividad|salon|didact|grupo|taller|psicomotri|estimulac/.test(n)) return 'aula';
  if (t === 'cocina' || /cocina/.test(n)) return 'cocina';
  if (t === 'comedor' || /comedor/.test(n)) return (e.w * e.h > 22 || /nin|infantil/.test(n)) ? 'comedorGrande' : 'comedor';
  if (t === 'recamara' || /recamara|habitacion/.test(n)) return 'recamara';
  if (t === 'estancia' || /estancia|sala\b|sala de estar|living/.test(n)) return 'estancia';
  if (t === 'oficina' || t === 'estudio' || /direcc|oficina|estudio|administr|coordinac/.test(n)) return 'oficina';
  if (t === 'recepcion' || /recepcion|recibidor|espera|acceso/.test(n)) return 'recepcion';
  if (/juego|ludic|recreo/.test(n)) return 'juegos';
  if (t === 'bodega' || /bodega|almacen|guardado|blancos/.test(n)) return 'bodega';
  if (t === 'servicio' || /lavado|lavander|servicio|cuarto de maquinas/.test(n)) return 'servicio';
  if (t === 'local' || /local|tienda/.test(n)) return 'local';
  return null;
}

/**
 * SVG for the furniture of one room.
 * @param {object} e  room {x,y,w,h,tipo,nombre} in metres
 */
export function amueblar(e, S, ox, oy) {
  const uso = usoMueble(e);
  if (!uso) return '';
  const X = (x) => (ox + x * S).toFixed(1), Y = (y) => (oy + y * S).toFixed(1), L = (m) => (m * S).toFixed(1);
  const R = (x, y, w, h, c = 'f', rx = 0) => `<rect class="${c}" x="${X(x)}" y="${Y(y)}" width="${L(w)}" height="${L(h)}"${rx ? ` rx="${L(rx)}"` : ''}/>`;
  const C = (x, y, r, c = 'f') => `<circle class="${c}" cx="${X(x)}" cy="${Y(y)}" r="${L(r)}"/>`;
  const E = (x, y, rx, ry, c = 'f') => `<ellipse class="${c}" cx="${X(x)}" cy="${Y(y)}" rx="${L(rx)}" ry="${L(ry)}"/>`;
  const Ln = (x1, y1, x2, y2, c = 'f') => `<line class="${c}" x1="${X(x1)}" y1="${Y(y1)}" x2="${X(x2)}" y2="${Y(y2)}"/>`;

  const m = 0.35;                                  // clearance to walls
  const x0 = e.x + m, y0 = e.y + m, W = e.w - 2 * m, H = e.h - 2 * m;
  if (W < 0.7 || H < 0.7) return '';
  const horiz = W >= H;                            // long side along x?

  /** Lay out n×k copies of a footprint (fw×fh) with gaps, centred; draw(x, y) per copy. */
  const grid = (fw, fh, gx, gy, draw, max = 99) => {
    const nx = Math.max(0, Math.floor((W + gx) / (fw + gx))), ny = Math.max(0, Math.floor((H + gy) / (fh + gy)));
    const sx = x0 + (W - (nx * fw + (nx - 1) * gx)) / 2, sy = y0 + (H - (ny * fh + (ny - 1) * gy)) / 2;
    let s = '', c = 0;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (c++ >= max) return s; s += draw(sx + i * (fw + gx), sy + j * (fh + gy)); }
    return s;
  };
  const silla = (x, y) => R(x - 0.2, y - 0.2, 0.4, 0.4, 'f', 0.06);
  const wc = (x, y, k = 1) => R(x - 0.22 * k, y, 0.44 * k, 0.18 * k) + E(x, y + 0.42 * k, 0.19 * k, 0.26 * k);
  const lavabo = (x, y, k = 1) => R(x - 0.28 * k, y, 0.56 * k, 0.42 * k, 'f', 0.06) + E(x, y + 0.22 * k, 0.17 * k, 0.12 * k);
  const mesaRect = (x, y, w, h, sillas = true) => {
    let s = R(x, y, w, h);
    if (!sillas) return s;
    for (let t = 0.35; t < w - 0.2; t += 0.6) s += silla(x + t, y - 0.32) + silla(x + t, y + h + 0.32);
    return s;
  };

  let s = '';
  switch (uso) {
    case 'cochera': {
      const n = Math.max(1, Math.min(3, Math.floor((horiz ? W : H) / 2.6)));
      for (let i = 0; i < n; i++) {
        const cw = horiz ? 1.8 : Math.min(4.4, H), ch = horiz ? Math.min(4.4, H) : 1.8;
        const cx = horiz ? x0 + (W / n) * (i + 0.5) - 0.9 : x0 + (W - cw) / 2;
        const cy = horiz ? y0 + (H - ch) / 2 : y0 + (H / n) * (i + 0.5) - 0.9;
        s += R(cx, cy, cw, ch, 'f', 0.35) + (horiz ? R(cx + 0.2, cy + ch * 0.28, cw - 0.4, ch * 0.22, 'f2') : R(cx + cw * 0.28, cy + 0.2, cw * 0.22, ch - 0.4, 'f2'));
      }
      break;
    }
    case 'cunas':
      s = grid(0.7, 1.25, 0.5, 0.6, (x, y) => R(x, y, 0.7, 1.25, 'f', 0.05) + R(x + 0.08, y + 0.08, 0.54, 1.09, 'f2'));
      break;
    case 'colchonetas':
      s = grid(0.6, 1.2, 0.35, 0.45, (x, y) => R(x, y, 0.6, 1.2, 'f', 0.12) + R(x + 0.1, y + 0.06, 0.4, 0.22, 'f2', 0.08));
      break;
    case 'aula': {
      // Children's tables (1.2×0.6) with 4 small chairs, teacher desk and storage along one wall.
      s += horiz ? R(x0, y0, Math.min(W, 3), 0.4, 'f2') : R(x0, y0, 0.4, Math.min(H, 3), 'f2');
      const ix = horiz ? 0 : 0.6, iy = horiz ? 0.6 : 0;
      const mx = x0 + ix, my = y0 + iy, mW = W - ix, mH = H - iy;
      const nx = Math.max(1, Math.floor((mW + 0.7) / 1.9)), ny = Math.max(1, Math.floor((mH + 0.6) / 1.9));
      const sx = mx + (mW - (nx * 1.2 + (nx - 1) * 0.7)) / 2, sy = my + (mH - (ny * 1.3 + (ny - 1) * 0.6)) / 2 + 0.35;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const x = sx + i * 1.9, y = sy + j * 1.9;
        if (y + 0.95 > e.y + e.h - m + 0.05) continue;
        s += R(x, y, 1.2, 0.6, 'f', 0.05);
        for (const t of [0.3, 0.9]) s += C(x + t, y - 0.22, 0.14) + C(x + t, y + 0.82, 0.14);
      }
      break;
    }
    case 'comedorGrande':
      s = grid(2.0, 1.45, 0.8, 0.55, (x, y) => mesaRect(x, y + 0.37, 2.0, 0.7));
      break;
    case 'comedor': {
      const tw = Math.min(1.8, (horiz ? W : H) - 0.8), th = 0.9;
      if (tw < 0.9) break;
      const w = horiz ? tw : th, h = horiz ? th : tw;
      const x = x0 + (W - w) / 2, y = y0 + (H - h) / 2;
      s += R(x, y, w, h, 'f', 0.05);
      const n = Math.max(1, Math.round(tw / 0.6));
      for (let i = 0; i < n; i++) {
        const t = (tw / n) * (i + 0.5);
        s += horiz ? silla(x + t, y - 0.3) + silla(x + t, y + h + 0.3) : silla(x - 0.3, y + t) + silla(x + w + 0.3, y + t);
      }
      break;
    }
    case 'recamara': {
      const bw = W >= 2.6 && H >= 2.6 ? 1.6 : 1.0, bh = 2.0;
      if (W < bw || H < bh) break;
      const x = x0 + (W - bw) / 2;
      s += R(x, y0, bw, bh, 'f', 0.06) + R(x + 0.12, y0 + 0.1, bw - 0.24, 0.4, 'f2', 0.08) + Ln(x, y0 + 0.65, x + bw, y0 + 0.65, 'f2');
      if (x - 0.5 >= x0 - 0.05) s += R(x - 0.5, y0, 0.45, 0.45);
      if (x + bw + 0.5 <= x0 + W + 0.05) s += R(x + bw + 0.05, y0, 0.45, 0.45);
      if (H - bh > 1.3) s += R(x0, y0 + H - 0.6, Math.min(W, 2.4), 0.6, 'f2') + Ln(x0, y0 + H - 0.3, x0 + Math.min(W, 2.4), y0 + H - 0.3, 'f2'); // closet
      break;
    }
    case 'estancia': {
      const sw = Math.min(2.4, (horiz ? W : H) - 0.4);
      if (sw < 1.2) break;
      if (horiz) {
        s += R(x0 + (W - sw) / 2, y0 + H - 0.85, sw, 0.85, 'f', 0.12) + R(x0 + (W - sw) / 2 + 0.15, y0 + H - 0.85, sw - 0.3, 0.25, 'f2');
        s += R(x0 + (W - 1.1) / 2, y0 + H - 1.85, 1.1, 0.55, 'f', 0.05);
        if (H > 2.6) s += R(x0 + (W - 1.8) / 2, y0, 1.8, 0.4, 'f2');   // TV / mueble
      } else {
        s += R(x0 + W - 0.85, y0 + (H - sw) / 2, 0.85, sw, 'f', 0.12) + R(x0 + W - 0.25, y0 + (H - sw) / 2 + 0.15, 0.25, sw - 0.3, 'f2');
        s += R(x0 + W - 1.85, y0 + (H - 1.1) / 2, 0.55, 1.1, 'f', 0.05);
      }
      break;
    }
    case 'oficina': {
      const dw = Math.min(1.5, W - 0.2);
      if (dw < 0.9) break;
      s += R(x0 + (W - dw) / 2, y0 + 0.2, dw, 0.7, 'f', 0.04) + C(x0 + W / 2, y0 + 1.25, 0.24);
      if (H > 2.4) s += silla(x0 + W / 2 - 0.4, y0 + 0.2 - 0.0 + 1.9) + silla(x0 + W / 2 + 0.4, y0 + 1.9);
      s += R(x0, y0 + H - 0.4, Math.min(W, 2), 0.4, 'f2');
      break;
    }
    case 'enfermeria':
      s += R(x0, y0 + 0.1, 0.75, Math.min(1.9, H - 0.2), 'f', 0.08) + R(x0 + 0.1, y0 + 0.18, 0.55, 0.35, 'f2', 0.08);
      if (W > 1.8) s += lavabo(x0 + W - 0.35, y0) + R(x0 + W - 0.6, y0 + H - 0.5, 0.6, 0.5, 'f2');
      break;
    case 'lactario':
      s += R(x0, y0, 0.8, 0.8, 'f', 0.18) + R(x0 + 0.95, y0 + 0.2, 0.45, 0.45) + (W > 1.8 ? lavabo(x0 + W - 0.35, y0) : '');
      break;
    case 'recepcion': {
      const cw = Math.min(2.0, W - 0.2);
      if (cw > 0.9) s += R(x0 + (W - cw) / 2, y0 + H - 0.6, cw, 0.6, 'f', 0.05);
      if (H > 2.2) s += R(x0, y0, Math.min(W, 2.2), 0.45, 'f2', 0.06); // bench
      break;
    }
    case 'bano': {
      s += wc(x0 + 0.3, y0);
      if (W > 1.1) s += lavabo(x0 + Math.min(W - 0.3, 1.1), y0);
      if (H >= 1.9 && W >= 0.9) { const d = Math.min(0.9, W); s += R(x0 + W - d, y0 + H - 0.9, d, 0.9, 'f2') + Ln(x0 + W - d, y0 + H - 0.9, x0 + W, y0 + H, 'f2') + Ln(x0 + W, y0 + H - 0.9, x0 + W - d, y0 + H, 'f2'); }
      break;
    }
    case 'banoInfantil': {
      // Row of children's WCs (0.8 m spacing) on one wall, row of low sinks on the opposite one.
      const along = horiz ? W : H;
      const n = Math.max(1, Math.floor(along / 0.8)), k = 0.8;
      for (let i = 0; i < n; i++) {
        const t = (along / n) * (i + 0.5);
        if (horiz) {
          s += wc(x0 + t, y0, k);
          if (i > 0) s += Ln(x0 + (along / n) * i, y0, x0 + (along / n) * i, y0 + 0.75, 'f2');
          if (H > 1.8) s += lavabo(x0 + t, y0 + H - 0.4, k);
        } else {
          s += `<g transform="rotate(-90 ${X(x0)} ${Y(y0 + t)})">${wc(x0, y0 + t, k)}</g>`;
          if (W > 1.8) s += R(x0 + W - 0.35, y0 + t - 0.22, 0.35, 0.44, 'f', 0.06);
        }
      }
      break;
    }
    case 'cocina': {
      const d = 0.6;
      s += horiz ? R(x0, y0, W, d, 'f2') : R(x0, y0, d, H, 'f2');
      if (horiz && H > 2.4) s += R(x0, y0 + d, d, Math.min(H - d, 2), 'f2');
      if (!horiz && W > 2.4) s += R(x0 + d, y0, Math.min(W - d, 2), d, 'f2');
      const [sx, sy] = horiz ? [x0 + W * 0.3, y0 + 0.3] : [x0 + 0.3, y0 + H * 0.3];
      s += R(sx - 0.3, sy - 0.2, 0.6, 0.4, 'f', 0.04);
      const [px, py] = horiz ? [x0 + W * 0.7, y0 + 0.3] : [x0 + 0.3, y0 + H * 0.7];
      for (const [a, b] of [[-0.13, -0.13], [0.13, -0.13], [-0.13, 0.13], [0.13, 0.13]]) s += C(px + a, py + b, 0.09);
      if (e.w * e.h > 14 && W > 2.6 && H > 2.6) s += R(x0 + W / 2 - 0.6, y0 + H / 2 + 0.2, 1.2, 0.7, 'f', 0.04);  // isla / mesa de trabajo
      break;
    }
    case 'bodega':
    case 'local':
      s += horiz ? R(x0, y0, W, 0.45, 'f2') + (H > 1.8 ? R(x0, y0 + H - 0.45, W, 0.45, 'f2') : '') : R(x0, y0, 0.45, H, 'f2') + (W > 1.8 ? R(x0 + W - 0.45, y0, 0.45, H, 'f2') : '');
      if (uso === 'local' && W > 2 && H > 2) s += R(x0 + W / 2 - 0.9, y0 + H / 2, 1.8, 0.6, 'f', 0.04);
      break;
    case 'servicio':
      s += R(x0, y0, 0.65, 0.65, 'f', 0.04) + C(x0 + 0.325, y0 + 0.325, 0.22) + (W > 1.6 ? R(x0 + 0.8, y0, 0.65, 0.55, 'f', 0.04) : '');
      break;
    case 'juegos': {
      if (W < 2.5 || H < 2.5) break;
      s += C(x0 + 1.1, y0 + 1.1, 1.0, 'p') + C(x0 + 1.1, y0 + 1.1, 0.75, 'p2');                                   // arenero
      s += R(x0 + W - 0.9, y0 + 0.2, 0.6, 2.4, 'p', 0.1) + R(x0 + W - 1.0, y0 + 0.2, 0.8, 0.6, 'p');             // resbaladilla
      if (H > 5) {
        s += R(x0 + 0.2, y0 + H - 1.4, 2.6, 1.2, 'p2') + C(x0 + 0.9, y0 + H - 0.8, 0.2, 'p') + C(x0 + 2.1, y0 + H - 0.8, 0.2, 'p');  // columpios
      }
      if (W > 6) s += C(x0 + W / 2, y0 + H / 2, 0.9, 'p2');                                                          // área de pelotas / juego libre
      break;
    }
  }
  return s ? `<g class="mob">${s}</g>` : '';
}

/** CSS for the furniture classes (dark blueprint plan). */
export const MOB_CSS = '.mob .f{fill:#3a3a3a;stroke:#9c9c9c;stroke-width:.9}.mob .f2{fill:none;stroke:#8a8a8a;stroke-width:.8}.mob .p{fill:none;stroke:#5fcf94;stroke-width:1}.mob .p2{fill:none;stroke:#5fcf94;stroke-width:.8;stroke-dasharray:3 2}';
