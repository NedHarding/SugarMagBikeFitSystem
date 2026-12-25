(() => {
  'use strict';

  const REF_EU = 44.5;
  const REF_W = 93.35;
  const REF_L = 114.76;

  // Exact 80-point CCW forefoot contour extracted from the verified EU 44.5 right-foot STEP solid.
  // X: -46.67 (medial / big toe) to +46.68 (lateral / little toe), Y: 0.20 to 114.96.
  const BASE_RIGHT_CONTOUR = [
    [46.54, 37.64], [46.15, 41.97], [45.54, 46.28], [44.75, 50.57], [43.81, 54.82],
    [42.73, 59.04], [41.52, 63.22], [40.18, 67.37], [38.69, 71.46], [37.04, 75.49],
    [35.21, 79.44], [33.24, 83.33], [31.13, 87.14], [28.89, 90.87], [26.49, 94.50],
    [23.93, 98.03], [21.18, 101.40], [18.18, 104.56], [14.87, 107.39], [11.27, 109.82],
    [7.40, 111.83], [3.33, 113.37], [-0.89, 114.42], [-5.21, 114.96], [-9.56, 114.96],
    [-13.88, 114.40], [-18.08, 113.27], [-22.07, 111.54], [-25.76, 109.22], [-29.05, 106.38],
    [-31.86, 103.06], [-34.17, 99.37], [-36.07, 95.45], [-37.70, 91.41], [-39.17, 87.31],
    [-40.47, 83.16], [-41.62, 78.95], [-42.62, 74.72], [-43.48, 70.45], [-44.23, 66.16],
    [-44.88, 61.85], [-45.45, 57.53], [-45.93, 53.20], [-46.30, 48.86], [-46.55, 44.52],
    [-46.67, 40.16], [-46.66, 35.81], [-46.52, 31.45], [-46.22, 27.11], [-45.71, 22.78],
    [-44.98, 18.49], [-43.32, 14.50], [-39.45, 12.84], [-35.22, 13.70], [-31.34, 15.69],
    [-27.32, 17.32], [-23.03, 18.08], [-18.68, 18.28], [-14.33, 18.15], [-9.99, 17.74],
    [-5.69, 17.11], [-1.41, 16.27], [2.81, 15.19], [6.95, 13.85], [11.02, 12.31],
    [15.06, 10.69], [19.11, 9.07], [23.14, 7.42], [27.07, 5.54], [30.79, 3.29],
    [34.53, 1.07], [38.73, 0.20], [41.45, 3.48], [43.21, 7.46], [44.36, 11.66],
    [45.10, 15.95], [45.66, 20.26], [46.16, 24.59], [46.53, 28.93], [46.68, 33.28],
  ];

  // Format angle cleanly: 0.75 -> "0.75", 1.0 -> "1.0", 1.5 -> "1.5"
  function fmtAngle(deg) {
    const r = Math.round(deg * 100) / 100;
    const s2 = r.toFixed(2);
    return s2.endsWith('0') ? r.toFixed(1) : s2;
  }

  // Standard EU -> US cycling shoe size lookup (approx Men's / Women's equivalents)
  function euToUsText(eu) {
    const usM = Math.round((eu - 33.25) * 2) / 2;
    const usW = Math.round((eu - 31.75) * 2) / 2;
    const fmt = (v) => (Number.isInteger(v) ? String(v) : v.toFixed(1));
    return `US M ${fmt(usM)} / W ${fmt(usW)}`;
  }

  function computeWedgeSpec(params) {
    const eu = Math.max(35, Math.min(50, Number(params.eu) || REF_EU));
    const angleDeg = Math.max(0.2, Math.min(5.0, Number(params.angleDeg) || 1.0));
    const type = params.type === 'valgus' ? 'valgus' : 'varus';
    const widthFit = params.widthFit || 'standard';
    const widthMult = widthFit === 'narrow' ? 0.94 : widthFit === 'wide' ? 1.06 : 1.0;
    const autoWidthMm = (REF_W + (eu - REF_EU) * 1.80) * widthMult;
    const customW = Number(params.customWidthMm);
    const widthMm = customW > 40 && customW <= 140 ? customW : autoWidthMm;
    const minThickMm = Math.max(0.12, Math.min(1.5, Number(params.minThickMm) || 0.24));

    const sx = widthMm / REF_W;
    const sy = eu / REF_EU;
    const lengthMm = REF_L * sy;
    const tanA = Math.tan((angleDeg * Math.PI) / 180);
    const maxThickMm = minThickMm + widthMm * tanA;

    // Scaled right-foot CCW contour (x centered on 0, y shifted so min y = 0)
    const yOff = 0.20 * sy;
    const rightPts = BASE_RIGHT_CONTOUR.map(([x, y]) => [x * sx, y * sy - yOff]);
    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const [x, y] of rightPts) {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }

    return {
      eu,
      angleDeg,
      type,
      widthFit,
      autoWidthMm,
      widthMm,
      lengthMm,
      minThickMm,
      maxThickMm,
      tanA,
      sx,
      sy,
      xMin,
      xMax,
      yMin,
      yMax,
      rightPts,
    };
  }

  // ==========================================================================
  // Exact 2D Ear-Clipping Triangulator for simple CCW polygons (handles concave arch!)
  // ==========================================================================
  function cross2(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  function pointInTriangle(p, a, b, c) {
    const c1 = cross2(a, b, p);
    const c2 = cross2(b, c, p);
    const c3 = cross2(c, a, p);
    return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
  }

  function earClipCCW(pts) {
    const n = pts.length;
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    const tris = [];
    let guard = n * n;

    while (idx.length > 3 && guard-- > 0) {
      let clipped = false;
      const m = idx.length;
      for (let i = 0; i < m; i++) {
        const iPrev = idx[(i - 1 + m) % m];
        const iCurr = idx[i];
        const iNext = idx[(i + 1) % m];
        const a = pts[iPrev];
        const b = pts[iCurr];
        const c = pts[iNext];
        if (cross2(a, b, c) <= 1e-9) continue; // reflex or collinear

        let hasInside = false;
        for (let j = 0; j < m; j++) {
          const k = idx[j];
          if (k === iPrev || k === iCurr || k === iNext) continue;
          if (pointInTriangle(pts[k], a, b, c)) {
            hasInside = true;
            break;
          }
        }
        if (!hasInside) {
          tris.push([iPrev, iCurr, iNext]);
          idx.splice(i, 1);
          clipped = true;
          break;
        }
      }
      if (!clipped) break;
    }
    if (idx.length === 3) {
      tris.push([idx[0], idx[1], idx[2]]);
    }
    return tris;
  }

  // ==========================================================================
  // Manifold Binary STL Builder (planar bottom Z=0 + sloped top + side walls)
  // ==========================================================================
  function buildSingleWedgeTriangles(spec, side, xShift = 0) {
    // side: 'right' | 'left'
    // Start from CCW contour for the requested foot
    let pts2d;
    if (side === 'right') {
      pts2d = spec.rightPts.map(([x, y]) => [x + xShift, y]);
    } else {
      // Mirror X and reverse order to preserve strict CCW winding!
      pts2d = spec.rightPts.slice().reverse().map(([x, y]) => [-x + xShift, y]);
    }

    const n = pts2d.length;
    const xThinRight = spec.type === 'varus' ? spec.xMax : spec.xMin;
    const zOfLocalX = (localX) => {
      if (spec.type === 'varus') {
        return spec.minThickMm + (spec.xMax - localX) * spec.tanA;
      }
      return spec.minThickMm + (localX - spec.xMin) * spec.tanA;
    };

    const bot = new Array(n);
    const top = new Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = pts2d[i];
      const localX = side === 'right' ? (x - xShift) : -(x - xShift);
      const z = Math.max(spec.minThickMm, zOfLocalX(localX));
      bot[i] = [x, y, 0.0];
      top[i] = [x, y, z];
    }

    const capTris = earClipCCW(pts2d);
    const out = [];

    // 1. Bottom cap (Z = 0, reversed for outward normal (0, 0, -1))
    for (const [i, j, k] of capTris) {
      out.push([bot[i], bot[k], bot[j]]);
    }
    // 2. Top cap (sloped plane, CCW for outward normal +Z)
    for (const [i, j, k] of capTris) {
      out.push([top[i], top[j], top[k]]);
    }
    // 3. Perimeter side walls (outward normals)
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      out.push([bot[i], bot[next], top[next]]);
      out.push([bot[i], top[next], top[i]]);
    }

    return out;
  }

  function trianglesToBinarySTL(triangles, headerText) {
    const count = triangles.length;
    const buf = new ArrayBuffer(84 + count * 50);
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);

    // 80-byte ASCII header
    const hdr = (headerText || 'SugarMag Parametric Varus Wedge').slice(0, 79);
    for (let i = 0; i < hdr.length; i++) {
      bytes[i] = hdr.charCodeAt(i) & 0x7f;
    }
    view.setUint32(80, count, true);

    let off = 84;
    for (let t = 0; t < count; t++) {
      const [v0, v1, v2] = triangles[t];
      const ux = v1[0] - v0[0], uy = v1[1] - v0[1], uz = v1[2] - v0[2];
      const vx = v2[0] - v0[0], vy = v2[1] - v0[1], vz = v2[2] - v0[2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;

      view.setFloat32(off, nx, true); off += 4;
      view.setFloat32(off, ny, true); off += 4;
      view.setFloat32(off, nz, true); off += 4;

      view.setFloat32(off, v0[0], true); off += 4;
      view.setFloat32(off, v0[1], true); off += 4;
      view.setFloat32(off, v0[2], true); off += 4;

      view.setFloat32(off, v1[0], true); off += 4;
      view.setFloat32(off, v1[1], true); off += 4;
      view.setFloat32(off, v1[2], true); off += 4;

      view.setFloat32(off, v2[0], true); off += 4;
      view.setFloat32(off, v2[1], true); off += 4;
      view.setFloat32(off, v2[2], true); off += 4;

      view.setUint16(off, 0, true); off += 2;
    }
    return buf;
  }

  function generateSTLBuffer(spec, side) {
    let tris;
    if (side === 'both') {
      const shift = spec.widthMm / 2 + 6;
      const leftTris = buildSingleWedgeTriangles(spec, 'left', -shift);
      const rightTris = buildSingleWedgeTriangles(spec, 'right', shift);
      tris = leftTris.concat(rightTris);
    } else {
      tris = buildSingleWedgeTriangles(spec, side, 0);
    }
    const label = `SugarMag ${spec.type} wedge EU${spec.eu} ${fmtAngle(spec.angleDeg)}deg ${side}`;
    return trianglesToBinarySTL(tris, label);
  }

  // ==========================================================================
  // Live Drafting Atelier SVG Renderer (Top Plan View + True 1:1 Scale Profile)
  // ==========================================================================
  function renderLiveSVG(svgEl, spec) {
    const W = 920;
    const H = 410;
    svgEl.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const BG = '#faf6ee';
    const INK = '#241229';
    const PLUM_LIGHT = '#f0e2ec';
    const PINK = '#cf2e7e';
    const TEAL = '#146c5c';
    const RUST = '#c84718';
    const GRID = '#e3dacb';
    const MUTED = '#6b5a6e';

    const isVarus = spec.type === 'varus';
    const leftColor = isVarus ? PINK : TEAL;
    const rightColor = isVarus ? TEAL : PINK;
    const leftThick = isVarus ? spec.maxThickMm : spec.minThickMm;
    const rightThick = isVarus ? spec.minThickMm : spec.maxThickMm;
    const leftLabel = isVarus ? 'THICKEST' : 'THINNEST';
    const rightLabel = isVarus ? 'THINNEST' : 'THICKEST';

    // -------- Left Panel: Top Plan View (Right Foot, As Worn) --------
    const p1x = 24, p1y = 42, p1w = 360, p1h = 334;
    // Fixed visual scale based on EU 49 max so resizing shoe size visibly grows/shrinks the footprint!
    const topScale = 2.05; // px per mm
    const topCx = p1x + p1w * 0.455;
    const topBotY = p1y + p1h - 50;

    const tx = (x) => topCx + x * topScale;
    const ty = (y) => topBotY - y * topScale;

    const polyStr = spec.rightPts.map(([x, y]) => `${tx(x).toFixed(1)},${ty(y).toFixed(1)}`).join(' ');

    // Exact thickness contour vertical lines (clipped cleanly inside polygon via <clipPath>)
    const contourLines = [];
    const spanZ = spec.maxThickMm - spec.minThickMm;
    const stepZ = spanZ > 3.2 ? 0.8 : spanZ > 1.8 ? 0.4 : 0.2;
    const startZ = Math.ceil((spec.minThickMm + 0.08) / stepZ) * stepZ;
    let labelIdx = 0;
    for (let zv = startZ; zv < spec.maxThickMm - 0.08; zv += stepZ) {
      const distFromThin = (zv - spec.minThickMm) / spec.tanA;
      const xc = isVarus ? (spec.xMax - distFromThin) : (spec.xMin + distFromThin);
      const sx = tx(xc);
      contourLines.push(`<line x1="${sx.toFixed(1)}" y1="${p1y}" x2="${sx.toFixed(1)}" y2="${p1y + p1h}" stroke="${PINK}" stroke-width="1" stroke-dasharray="4 3" opacity="0.65"/>`);
      if (labelIdx % 2 === 0 && xc > spec.xMin + 10 && xc < spec.xMax - 10) {
        // Find top y along polygon near xc
        let maxYAtX = spec.yMax * 0.72;
        for (const [px, py] of spec.rightPts) {
          if (Math.abs(px - xc) < 5 && py > maxYAtX) maxYAtX = py;
        }
        const ly = ty(maxYAtX - 10);
        contourLines.push(`
          <rect x="${(sx - 13).toFixed(1)}" y="${(ly - 8).toFixed(1)}" width="26" height="13" rx="2" fill="${BG}" fill-opacity="0.88"/>
          <text x="${sx.toFixed(1)}" y="${(ly + 2).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.5" font-weight="700">${zv.toFixed(1)}</text>
        `);
      }
      labelIdx++;
    }

    const xMinPx = tx(spec.xMin);
    const xMaxPx = tx(spec.xMax);
    const yMinPx = ty(spec.yMin);
    const yMaxPx = ty(spec.yMax);
    const secYPx = ty(spec.lengthMm * 0.42);
    const dimTopY = Math.max(p1y + 22, yMaxPx - 18);
    const dimRightX = Math.min(p1x + p1w - 22, xMaxPx + 66);

    // -------- Right Panel: True 1:1 Scale Profile (EXACT 1:1 Aspect Ratio!) --------
    const p2x = 424, p2y = 114, p2w = 472, p2h = 198;
    const profScale = 2.75; // px per mm in BOTH X and Z -> guaranteed exact 1:1 true scale!
    const profCx = p2x + p2w / 2;
    const profBaseY = p2y + p2h * 0.56;

    const px1 = profCx - (spec.widthMm / 2) * profScale;
    const px2 = profCx + (spec.widthMm / 2) * profScale;
    const pzLeft = profBaseY - leftThick * profScale;
    const pzRight = profBaseY - rightThick * profScale;
    const pzMid = (pzLeft + pzRight) / 2;

    // Grid lines every 20 mm horizontally and 10 mm vertically (1:1 true scale)
    const p2Grid = [];
    for (let xm = -80; xm <= 80; xm += 20) {
      const gx = profCx + xm * profScale;
      if (gx > p2x + 4 && gx < p2x + p2w - 4) {
        p2Grid.push(`<line x1="${gx.toFixed(1)}" y1="${p2y}" x2="${gx.toFixed(1)}" y2="${p2y + p2h}" stroke="${GRID}" stroke-width="0.9"/>`);
        if (Math.abs(xm) <= 60) {
          p2Grid.push(`<text x="${gx.toFixed(1)}" y="${p2y + p2h + 13}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5">${xm}</text>`);
        }
      }
    }
    for (let zm = -20; zm <= 30; zm += 10) {
      const gy = profBaseY - zm * profScale;
      if (gy > p2y + 4 && gy < p2y + p2h - 4) {
        p2Grid.push(`<line x1="${p2x}" y1="${gy.toFixed(1)}" x2="${p2x + p2w}" y2="${gy.toFixed(1)}" stroke="${GRID}" stroke-width="0.9"/>`);
        p2Grid.push(`<text x="${p2x - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5">${zm}</text>`);
      }
    }

    const angStr = fmtAngle(spec.angleDeg);
    const slopeTitle = `${angStr}° ${spec.type.toUpperCase()} SLOPE`;
    const euText = Number.isInteger(spec.eu) ? String(spec.eu) : spec.eu.toFixed(1);

    svgEl.innerHTML = `
      <defs>
        <clipPath id="wedgeFootClip">
          <polygon points="${polyStr}"/>
        </clipPath>
        <marker id="arrInk" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0.5 L5.5,3 L0,5.5 Z" fill="${INK}"/>
        </marker>
        <marker id="arrPink" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0.5 L5.5,3 L0,5.5 Z" fill="${PINK}"/>
        </marker>
        <marker id="arrTeal" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0.5 L5.5,3 L0,5.5 Z" fill="${TEAL}"/>
        </marker>
      </defs>

      <rect width="${W}" height="${H}" fill="${BG}"/>

      <!-- PANEL 1: TOP PLAN VIEW -->
      <text x="${p1x + p1w / 2}" y="26" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11.5" font-weight="700" letter-spacing="0.04em">TOP PLAN VIEW — RIGHT FOOT (AS WORN)</text>
      <rect x="${p1x}" y="${p1y}" width="${p1w}" height="${p1h}" fill="${BG}" stroke="${INK}" stroke-width="1.5"/>

      <!-- Footprint fill + clipped thickness contour lines -->
      <polygon points="${polyStr}" fill="${PLUM_LIGHT}" stroke="none"/>
      <g clip-path="url(#wedgeFootClip)">
        ${contourLines.join('')}
      </g>
      <polygon points="${polyStr}" fill="none" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>

      <!-- Transverse widest section cut line -->
      <line x1="${(xMinPx - 10).toFixed(1)}" y1="${secYPx.toFixed(1)}" x2="${(xMaxPx + 10).toFixed(1)}" y2="${secYPx.toFixed(1)}" stroke="${RUST}" stroke-width="1.2" stroke-dasharray="6 3 2 3" opacity="0.75"/>

      <!-- Width dimension (top) -->
      <line x1="${xMinPx.toFixed(1)}" y1="${(secYPx - 16).toFixed(1)}" x2="${xMinPx.toFixed(1)}" y2="${(dimTopY - 3).toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${xMaxPx.toFixed(1)}" y1="${(secYPx - 16).toFixed(1)}" x2="${xMaxPx.toFixed(1)}" y2="${(dimTopY - 3).toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${xMinPx.toFixed(1)}" y1="${dimTopY.toFixed(1)}" x2="${xMaxPx.toFixed(1)}" y2="${dimTopY.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>
      <text x="${((xMinPx + xMaxPx) / 2).toFixed(1)}" y="${(dimTopY - 6).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="10" font-weight="700">${spec.widthMm.toFixed(1)} mm width</text>

      <!-- Length dimension (right) -->
      <line x1="${(xMaxPx - 18).toFixed(1)}" y1="${yMaxPx.toFixed(1)}" x2="${(dimRightX + 3).toFixed(1)}" y2="${yMaxPx.toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${(xMaxPx - 12).toFixed(1)}" y1="${yMinPx.toFixed(1)}" x2="${(dimRightX + 3).toFixed(1)}" y2="${yMinPx.toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${dimRightX.toFixed(1)}" y1="${yMinPx.toFixed(1)}" x2="${dimRightX.toFixed(1)}" y2="${yMaxPx.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>
      <text x="${(dimRightX + 12).toFixed(1)}" y="${((yMinPx + yMaxPx) / 2).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="10" font-weight="700" transform="rotate(-90 ${(dimRightX + 12).toFixed(1)} ${((yMinPx + yMaxPx) / 2).toFixed(1)})">${spec.lengthMm.toFixed(1)} mm</text>

      <!-- Medial / Lateral callouts -->
      <text x="${Math.max(p1x + 6, xMinPx - 8).toFixed(1)}" y="${(secYPx - 54).toFixed(1)}" text-anchor="end" fill="${leftColor}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">
        <tspan x="${(xMinPx - 8).toFixed(1)}" dy="0">MEDIAL</tspan>
        <tspan x="${(xMinPx - 8).toFixed(1)}" dy="12">(Big Toe)</tspan>
        <tspan x="${(xMinPx - 8).toFixed(1)}" dy="12">${leftLabel}</tspan>
      </text>
      <text x="${(xMaxPx + 7).toFixed(1)}" y="${(secYPx - 54).toFixed(1)}" text-anchor="start" fill="${rightColor}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">
        <tspan x="${(xMaxPx + 7).toFixed(1)}" dy="0">LATERAL</tspan>
        <tspan x="${(xMaxPx + 7).toFixed(1)}" dy="12">(Little Toe)</tspan>
        <tspan x="${(xMaxPx + 7).toFixed(1)}" dy="12">${rightLabel}</tspan>
      </text>

      <!-- Rear arch callout -->
      <line x1="${topCx.toFixed(1)}" y1="${(p1y + p1h - 24).toFixed(1)}" x2="${topCx.toFixed(1)}" y2="${(ty(spec.lengthMm * 0.16) + 5).toFixed(1)}" stroke="${INK}" stroke-width="1.2" marker-end="url(#arrInk)"/>
      <text x="${topCx.toFixed(1)}" y="${(p1y + p1h - 10).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.8" font-weight="700">Fits in front of arch support</text>

      <!-- PANEL 2: TRUE 1:1 SCALE PROFILE -->
      <text x="${p2x + p2w / 2}" y="${p2y - 14}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11.5" font-weight="700" letter-spacing="0.04em">TRUE 1:1 SCALE PROFILE — ${angStr}° ${spec.type.toUpperCase()} WEDGE</text>
      <rect x="${p2x}" y="${p2y}" width="${p2w}" height="${p2h}" fill="${BG}" stroke="${INK}" stroke-width="1.4"/>

      <!-- 1:1 Grid -->
      ${p2Grid.join('')}

      <!-- Flat floor baseline (Z = 0) -->
      <line x1="${p2x}" y1="${profBaseY.toFixed(1)}" x2="${p2x + p2w}" y2="${profBaseY.toFixed(1)}" stroke="${INK}" stroke-width="1.6"/>

      <!-- Exact 1:1 True-Scale Wedge Solid -->
      <polygon points="${px1.toFixed(1)},${profBaseY.toFixed(1)} ${px2.toFixed(1)},${profBaseY.toFixed(1)} ${px2.toFixed(1)},${pzRight.toFixed(1)} ${px1.toFixed(1)},${pzLeft.toFixed(1)}" fill="${INK}" stroke="${INK}" stroke-width="1"/>

      <!-- Left edge callout -->
      <path d="M ${(px1 - 24).toFixed(1)},${(profBaseY - 26).toFixed(1)} Q ${(px1 - 12).toFixed(1)},${(profBaseY - 16).toFixed(1)} ${(px1 - 4).toFixed(1)},${((profBaseY + pzLeft) / 2).toFixed(1)}" fill="none" stroke="${leftColor}" stroke-width="1.25" marker-end="url(#${isVarus ? 'arrPink' : 'arrTeal'})"/>
      <text text-anchor="end" fill="${leftColor}" font-family="'IBM Plex Mono', monospace" font-size="9.2" font-weight="700">
        <tspan x="${(px1 - 28).toFixed(1)}" y="${(profBaseY - 38).toFixed(1)}">${leftThick.toFixed(2)} mm</tspan>
        <tspan x="${(px1 - 28).toFixed(1)}" dy="12">Big Toe</tspan>
        <tspan x="${(px1 - 28).toFixed(1)}" dy="12">(Medial)</tspan>
      </text>

      <!-- Right edge callout -->
      <path d="M ${(px2 + 24).toFixed(1)},${(profBaseY - 26).toFixed(1)} Q ${(px2 + 12).toFixed(1)},${(profBaseY - 16).toFixed(1)} ${(px2 + 4).toFixed(1)},${((profBaseY + pzRight) / 2).toFixed(1)}" fill="none" stroke="${rightColor}" stroke-width="1.25" marker-end="url(#${isVarus ? 'arrTeal' : 'arrPink'})"/>
      <text text-anchor="start" fill="${rightColor}" font-family="'IBM Plex Mono', monospace" font-size="9.2" font-weight="700">
        <tspan x="${(px2 + 28).toFixed(1)}" y="${(profBaseY - 38).toFixed(1)}">${rightThick.toFixed(2)} mm</tspan>
        <tspan x="${(px2 + 28).toFixed(1)}" dy="12">Little Toe</tspan>
        <tspan x="${(px2 + 28).toFixed(1)}" dy="12">(Lateral)</tspan>
      </text>

      <!-- Slope annotation -->
      <text x="${profCx.toFixed(1)}" y="${(p2y + 24).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="9.5" font-weight="700">${slopeTitle}</text>
      <text x="${profCx.toFixed(1)}" y="${(p2y + 37).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="600">(sloped face contacts underside of insole)</text>
      <line x1="${profCx.toFixed(1)}" y1="${(p2y + 44).toFixed(1)}" x2="${profCx.toFixed(1)}" y2="${(pzMid - 5).toFixed(1)}" stroke="${PINK}" stroke-width="1.35" marker-end="url(#arrPink)"/>

      <!-- Width span below Z = 0 -->
      <line x1="${px1.toFixed(1)}" y1="${(profBaseY + 22).toFixed(1)}" x2="${px2.toFixed(1)}" y2="${(profBaseY + 22).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <line x1="${px1.toFixed(1)}" y1="${(profBaseY + 18).toFixed(1)}" x2="${px1.toFixed(1)}" y2="${(profBaseY + 26).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <line x1="${px2.toFixed(1)}" y1="${(profBaseY + 18).toFixed(1)}" x2="${px2.toFixed(1)}" y2="${(profBaseY + 26).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <text x="${profCx.toFixed(1)}" y="${(profBaseY + 37).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.6">${spec.widthMm.toFixed(1)} mm transverse width (true 1:1 aspect ratio)</text>
      <text x="${profCx.toFixed(1)}" y="${(profBaseY + 58).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">FLAT BOTTOM (Z = 0) — SITS ON SHOE FOOTBED / 3D PRINT BED</text>

      <!-- Axis labels -->
      <text x="${p2x - 28}" y="${p2y + p2h / 2}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.8" transform="rotate(-90 ${p2x - 28} ${p2y + p2h / 2})">mm (1:1)</text>
      <text x="${p2x + p2w / 2}" y="${p2y + p2h + 29}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.8">Transverse Width (mm)</text>

      <!-- Footer Spec Caption -->
      <text x="${W / 2}" y="${H - 12}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.6">
        SUGARMAG PARAMETRIC SPEC // EU ${euText} (${euToUsText(spec.eu)}) · ${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm · ${spec.minThickMm.toFixed(2)} → ${spec.maxThickMm.toFixed(2)} mm · CONTOURS IN MM
      </text>
    `;
  }

  function downloadArrayBuffer(buf, filename) {
    const blob = new Blob([buf], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Expose core math & STL builder for testing / automation
  window.SugarMagWedgeGen = {
    computeWedgeSpec,
    earClipCCW,
    buildSingleWedgeTriangles,
    generateSTLBuffer,
    euToUsText,
  };

  function initUI() {
    const svgEl = document.getElementById('wedgeLiveSvg');
    if (!svgEl) return;

    const euRange = document.getElementById('wgEuRange');
    const euVal = document.getElementById('wgEuVal');
    const usVal = document.getElementById('wgUsVal');
    const angleInput = document.getElementById('wgAngleInput');
    const widthFitSel = document.getElementById('wgWidthFit');
    const customWidthInput = document.getElementById('wgCustomWidth');
    const minThickInput = document.getElementById('wgMinThick');
    const specAngle = document.getElementById('wgSpecAngle');
    const specThick = document.getElementById('wgSpecThick');
    const specFootprint = document.getElementById('wgSpecFootprint');
    const specLayers = document.getElementById('wgSpecLayers');
    const barTitle = document.getElementById('wgBarTitle');
    const statusEl = document.getElementById('wgStatus');

    let wedgeType = 'varus';

    const readParams = () => ({
      eu: parseFloat(euRange.value),
      angleDeg: parseFloat(angleInput.value),
      type: wedgeType,
      widthFit: widthFitSel.value,
      customWidthMm: customWidthInput.value.trim() === '' ? 0 : parseFloat(customWidthInput.value),
      minThickMm: parseFloat(minThickInput.value),
    });

    const update = () => {
      const spec = computeWedgeSpec(readParams());
      const euStr = Number.isInteger(spec.eu) ? String(spec.eu) : spec.eu.toFixed(1);
      euVal.textContent = `EU ${euStr}`;
      usVal.textContent = euToUsText(spec.eu);
      customWidthInput.placeholder = spec.autoWidthMm.toFixed(1);

      const recLayer = spec.minThickMm <= 0.20 ? 0.06 : spec.minThickMm <= 0.30 ? 0.08 : 0.12;
      const minLayers = Math.max(1, Math.round(spec.minThickMm / recLayer));

      const angStr = fmtAngle(spec.angleDeg);
      specAngle.textContent = `${angStr}° ${spec.type === 'varus' ? 'medial (varus)' : 'lateral (valgus)'}`;
      specThick.textContent = `${spec.minThickMm.toFixed(2)} → ${spec.maxThickMm.toFixed(2)} mm`;
      specFootprint.textContent = `${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm`;
      specLayers.textContent = `${recLayer.toFixed(2)} mm (${minLayers} min layers)`;
      barTitle.textContent = `LIVE CAD // EU ${euStr} · ${angStr}° ${spec.type.toUpperCase()}`;

      renderLiveSVG(svgEl, spec);
      return spec;
    };

    document.querySelectorAll('[data-wedge-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        wedgeType = btn.dataset.wedgeType;
        document.querySelectorAll('[data-wedge-type]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        update();
      });
    });

    [euRange, angleInput, widthFitSel, customWidthInput, minThickInput].forEach((inp) => {
      inp.addEventListener('input', update);
      inp.addEventListener('change', update);
    });

    let statusTimer = null;
    const triggerDownload = (side) => {
      const spec = update();
      const buf = generateSTLBuffer(spec, side);
      const euTag = String(spec.eu).replace('.', 'p');
      const angTag = fmtAngle(spec.angleDeg).replace('.', 'p');
      const sideTag = side === 'both' ? 'PAIR' : side.toUpperCase();
      const fname = `sugarmag_${spec.type}_EU${euTag}_${angTag}deg_${sideTag}.stl`;
      downloadArrayBuffer(buf, fname);
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, watertight manifold binary STL).`;
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { statusEl.hidden = true; }, 4500);
      }
    };

    document.getElementById('wgDlRight')?.addEventListener('click', () => triggerDownload('right'));
    document.getElementById('wgDlLeft')?.addEventListener('click', () => triggerDownload('left'));
    document.getElementById('wgDlPair')?.addEventListener('click', () => triggerDownload('both'));

    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})();
