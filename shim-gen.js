(() => {
  'use strict';

  const QR_BASE_URL = 'HTTPS://SUGARMAGBIKE.COM/S#';

  // Standard 3-bolt road cycling cleat pattern (all dimensions in mm, origin centered, +Y = toe/front)
  const ROAD_3BOLT_PRESET = {
    id: '3bolt',
    shortName: '3-Bolt Road',
    displayName: '3-Bolt Road (SPD-SL / Look / Time)',
    boltLabel: 'M5',
    boltNominalMm: 5.0,
    stockBoltLenMm: 10,
    slotExtraWidthMm: 0.6,
    slotLenMm: 11.0,
    note: 'Standard 3-bolt road triangle (33.0 mm rear spread × 32.0 mm fore-aft height, M5 bolts) with a Ø6.5 mm center relief for Look Memory eyelets. Speedplay riders on 3-bolt shoes can mount this under the 3-to-4 adapter plate.',
    // Rounded triangular road cleat shield (3 corner circles in strict CCW order)
    outerCircles(marginDelta) {
      const rRear = Math.max(8.0, 12.5 + marginDelta);
      const rFront = Math.max(9.0, 13.5 + marginDelta);
      return [
        { x: -18.5, y: -18.5, r: rRear },
        { x:  18.5, y: -18.5, r: rRear },
        { x:   0.0, y:  20.0, r: rFront },
      ];
    },
    holes: [
      { x: -16.5, y: -15.5, kind: 'bolt' },
      { x:  16.5, y: -15.5, kind: 'bolt' },
      { x:   0.0, y:  16.5, kind: 'bolt' },
      { x:   0.0, y:  -2.5, kind: 'relief', diameter: 6.5 },
    ],
    dimSummary: '33.0 × 32.0 mm triangle',
  };

  function roundUpEven(mm) {
    return Math.ceil(mm / 2) * 2;
  }

  function fmtCompactNum(val) {
    const r = Math.round(val * 100) / 100;
    return String(r);
  }

  // ==========================================================================
  // Exact Smooth Outer Hull of N Circles (CCW) & Inner Holes (CW)
  // ==========================================================================
  function buildCircleHullCCW(circles, segsPerCircle = 36) {
    const n = circles.length;
    const tangents = [];
    for (let i = 0; i < n; i++) {
      const a = circles[i];
      const b = circles[(i + 1) % n];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const base = Math.atan2(dy, dx);
      const ratio = Math.max(-0.999, Math.min(0.999, (a.r - b.r) / dist));
      const theta = base - Math.acos(ratio);
      tangents.push(theta);
    }

    const pts = [];
    for (let i = 0; i < n; i++) {
      const c = circles[i];
      const startAng = tangents[(i - 1 + n) % n];
      let endAng = tangents[i];
      while (endAng <= startAng + 1e-6) endAng += Math.PI * 2;
      const sweep = endAng - startAng;
      const steps = Math.max(4, Math.round((sweep / (Math.PI * 2)) * segsPerCircle));
      for (let s = 0; s < steps; s++) {
        const ang = startAng + (sweep * s) / steps;
        pts.push([c.x + c.r * Math.cos(ang), c.y + c.r * Math.sin(ang)]);
      }
      // Subdivide straight tangent segment from end of arc i to start of arc i+1 (~4 mm spacing)
      const pEnd = [c.x + c.r * Math.cos(endAng), c.y + c.r * Math.sin(endAng)];
      const nextC = circles[(i + 1) % n];
      const pNext = [nextC.x + nextC.r * Math.cos(endAng), nextC.y + nextC.r * Math.sin(endAng)];
      const segLen = Math.hypot(pNext[0] - pEnd[0], pNext[1] - pEnd[1]);
      const subSteps = Math.max(1, Math.round(segLen / 4.0));
      for (let k = 0; k < subSteps; k++) {
        const t = k / subSteps;
        pts.push([pEnd[0] + t * (pNext[0] - pEnd[0]), pEnd[1] + t * (pNext[1] - pEnd[1])]);
      }
    }
    return pts;
  }

  function makeCircleCW(cx, cy, diameter, segs = 28) {
    const r = diameter / 2;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      const ang = -(i / segs) * Math.PI * 2;
      pts.push([cx + r * Math.cos(ang), cy + r * Math.sin(ang)]);
    }
    return pts;
  }

  function makeVerticalSlotCW(cx, cy, width, length, arcSegs = 12) {
    const r = width / 2;
    const halfStraight = Math.max(0, length / 2 - r);
    if (halfStraight < 0.05) {
      return makeCircleCW(cx, cy, width, arcSegs * 2);
    }
    const pts = [];
    for (let i = 0; i <= arcSegs; i++) {
      const ang = Math.PI - (Math.PI * i) / arcSegs;
      pts.push([cx + r * Math.cos(ang), cy + halfStraight + r * Math.sin(ang)]);
    }
    for (let i = 0; i <= arcSegs; i++) {
      const ang = -(Math.PI * i) / arcSegs;
      pts.push([cx + r * Math.cos(ang), cy - halfStraight + r * Math.sin(ang)]);
    }
    return pts;
  }

  function polygonSignedArea(pts) {
    let sum = 0;
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum * 0.5;
  }

  function computeShimSpec(params) {
    const preset = ROAD_3BOLT_PRESET;
    const thicknessMm = Math.max(0.4, Math.min(15.0, Number(params.thicknessMm) || 3.0));
    const holeStyle = params.holeStyle === 'round' ? 'round' : 'slotted';
    const clearanceMm = Math.max(0.1, Math.min(1.5, Number(params.clearanceMm) || 0.6));
    const sizePreset = params.sizePreset === 'compact' ? 'compact' : params.sizePreset === 'wide' ? 'wide' : 'standard';
    const marginDelta = sizePreset === 'compact' ? -2.0 : sizePreset === 'wide' ? 2.5 : 0.0;

    const outerPts = buildCircleHullCCW(preset.outerCircles(marginDelta), 48);

    const boltHoleWidth = preset.boltNominalMm + clearanceMm + (holeStyle === 'slotted' ? preset.slotExtraWidthMm : 0);
    const boltSlotLen = holeStyle === 'slotted' ? preset.slotLenMm : boltHoleWidth;

    const holePolys = [];
    const holeMeta = [];
    for (const h of preset.holes) {
      if (h.kind === 'relief') {
        holePolys.push(makeCircleCW(h.x, h.y, h.diameter, 24));
        holeMeta.push({ x: h.x, y: h.y, kind: 'relief', width: h.diameter, length: h.diameter });
      } else {
        const poly =
          holeStyle === 'slotted'
            ? makeVerticalSlotCW(h.x, h.y, boltHoleWidth, boltSlotLen, 12)
            : makeCircleCW(h.x, h.y, boltHoleWidth, 24);
        holePolys.push(poly);
        holeMeta.push({ x: h.x, y: h.y, kind: 'bolt', width: boltHoleWidth, length: boltSlotLen });
      }
    }

    let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
    for (const [x, y] of outerPts) {
      if (x < xMin) xMin = x;
      if (x > xMax) xMax = x;
      if (y < yMin) yMin = y;
      if (y > yMax) yMax = y;
    }

    const widthMm = xMax - xMin;
    const lengthMm = yMax - yMin;
    const minBoltLenMm = roundUpEven(preset.stockBoltLenMm + thicknessMm);

    const outerArea = polygonSignedArea(outerPts);
    const holesArea = holePolys.reduce((acc, poly) => acc + Math.abs(polygonSignedArea(poly)), 0);
    const netAreaMm2 = Math.max(0, outerArea - holesArea);

    return {
      cleatType: '3bolt',
      preset,
      thicknessMm,
      holeStyle,
      clearanceMm,
      sizePreset,
      marginDelta,
      boltHoleWidth,
      boltSlotLen,
      outerPts,
      holePolys,
      holeMeta,
      xMin,
      xMax,
      yMin,
      yMax,
      widthMm,
      lengthMm,
      minBoltLenMm,
      netAreaMm2,
    };
  }

  // ==========================================================================
  // Compact Uppercase QR URL Codec (HTTPS://SUGARMAGBIKE.COM/S#<thick>[-<H><C><Z>])
  // Fits every shim configuration into QR Version 2 (25x25 modules).
  // ==========================================================================
  function encodeShimCode(spec) {
    const tStr = fmtCompactNum(spec.thicknessMm);
    const hCode = spec.holeStyle === 'round' ? 'R' : 'S';
    const cCode = spec.clearanceMm <= 0.45 ? 'N' : spec.clearanceMm >= 0.8 ? 'L' : 'S';
    const zCode = spec.sizePreset === 'compact' ? 'C' : spec.sizePreset === 'wide' ? 'W' : 'S';
    if (hCode === 'S' && cCode === 'S' && zCode === 'S') {
      return tStr;
    }
    return `${tStr}-${hCode}${cCode}${zCode}`;
  }

  function decodeShimCode(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    if (s.startsWith('#')) s = s.slice(1);
    if (s.startsWith('s=')) s = s.slice(2);
    try { s = decodeURIComponent(s); } catch (_) { /* keep raw */ }

    const parts = s.split('-').map((p) => p.trim());
    const thicknessMm = parseFloat(parts[0]);
    if (!Number.isFinite(thicknessMm) || thicknessMm < 0.4 || thicknessMm > 15.0) return null;

    let holeStyle = 'slotted';
    let clearanceMm = 0.6;
    let sizePreset = 'standard';

    if (parts[1] && parts[1].length >= 3) {
      const flags = parts[1].toUpperCase();
      holeStyle = flags[0] === 'R' ? 'round' : 'slotted';
      clearanceMm = flags[1] === 'N' ? 0.3 : flags[1] === 'L' ? 1.0 : 0.6;
      sizePreset = flags[2] === 'C' ? 'compact' : flags[2] === 'W' ? 'wide' : 'standard';
    }

    return {
      cleatType: '3bolt',
      thicknessMm,
      holeStyle,
      clearanceMm,
      sizePreset,
      code: s,
    };
  }

  function buildShimQrUrl(spec) {
    return QR_BASE_URL + encodeShimCode(spec);
  }

  function getQrEncoder() {
    if (typeof window !== 'undefined' && window.SugarMagQR) return window.SugarMagQR;
    if (typeof globalThis !== 'undefined' && globalThis.SugarMagQR) return globalThis.SugarMagQR;
    if (typeof require === 'function') {
      try { return require('./qr.js'); } catch (_) { /* ignore */ }
    }
    return null;
  }

  // ==========================================================================
  // Crisp Proportional 7-Row Pixel Font (0.4 mm FDM nozzle legibility)
  // ==========================================================================
  const FONT_7 = {
    ' ': ['00', '00', '00', '00', '00', '00', '00'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'I': ['111', '010', '010', '010', '010', '010', '111'],
    '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
    '1': ['010', '110', '010', '010', '010', '010', '111'],
    '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
    '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
    '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
    '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
    '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
    '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
    '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
    '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
    '.': ['00', '00', '00', '00', '00', '11', '11'],
  };

  function rasterizeSingleLine(text) {
    const upper = String(text).toUpperCase();
    const rows = Array.from({ length: 7 }, () => []);
    for (let i = 0; i < upper.length; i++) {
      const glyph = FONT_7[upper[i]] || FONT_7[' '];
      if (i > 0) {
        for (let r = 0; r < 7; r++) rows[r].push(0);
      }
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < glyph[r].length; c++) {
          rows[r].push(glyph[r][c] === '1' ? 1 : 0);
        }
      }
    }
    const cols = Math.max(1, rows[0].length);
    const grid = rows.map((r) => Uint8Array.from(r));
    return { rows: 7, cols, grid };
  }

  function buildShimLabelText(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    return `${fmtCompactNum(h)}MM`;
  }

  // Compute guaranteed collision-free pockets on the 3-bolt shim bottom face (Z = 0):
  // - Text pocket centered between Look Memory relief (yMax=+0.75) and front slot (yMin=+11.0)
  // - QR pocket centered below Look Memory relief (yMin=-5.75) and between rear bolt slots (x=±13.2)
  function computeShimLabelLayout(spec, overrideThicknessMm) {
    const qrMod = getQrEncoder();
    if (!qrMod) throw new Error('SugarMagQR encoder (qr.js) is required for labeled 3MF export.');

    const effSpec = overrideThicknessMm !== undefined
      ? { ...spec, thicknessMm: overrideThicknessMm }
      : spec;
    const url = buildShimQrUrl(effSpec);
    const qr = qrMod.encode(url);
    const labelText = buildShimLabelText(effSpec);
    const textBmp = rasterizeSingleLine(labelText);

    const pad = 0.65;
    const inlayDepth = 0.20; // Exact 1-layer flush inlay on standard 0.20 mm initial layer height

    // 1. Text Pocket in golden band y in [+2.4, +9.2] (leaves >= 1.65 mm wall to center relief & >= 1.8 mm to front slot)
    const maxTextW = spec.sizePreset === 'compact' ? 23.0 : spec.sizePreset === 'wide' ? 28.0 : 25.5;
    const maxTextH = 5.3; // leaves 0.65 mm pad top & bottom inside 6.6 mm band
    const textPx = Math.min(0.75, maxTextW / textBmp.cols, maxTextH / textBmp.rows);
    const textGridW = textPx * textBmp.cols;
    const textGridH = textPx * textBmp.rows;
    const textHoleW = textGridW + 2 * pad;
    const textHoleH = textGridH + 2 * pad;
    const textCy = 5.85;
    const textPocket = {
      wx0: -textHoleW / 2, wx1: textHoleW / 2,
      wy0: textCy - textHoleH / 2, wy1: textCy + textHoleH / 2,
      gx0: -textGridW / 2, gx1: textGridW / 2,
      gy0: textCy - textGridH / 2, gy1: textCy + textGridH / 2,
      rows: textBmp.rows, cols: textBmp.cols, readGrid: textBmp.grid,
    };

    // 2. QR Pocket centered below center relief (yMin = -5.75) and between rear slots (x = ±13.2 worst-case)
    const qrGridSide = spec.sizePreset === 'compact' ? 17.6 : spec.sizePreset === 'wide' ? 20.0 : 18.8;
    const qrHoleSide = qrGridSide + 2 * pad;
    const qrWy1 = -7.65; // >= 1.90 mm solid bridge to Ø6.5 relief hole at y=-5.75
    const qrWy0 = qrWy1 - qrHoleSide;
    const qrPocket = {
      wx0: -qrHoleSide / 2, wx1: qrHoleSide / 2,
      wy0: qrWy0, wy1: qrWy1,
      gx0: -qrGridSide / 2, gx1: qrGridSide / 2,
      gy0: qrWy0 + pad, gy1: qrWy1 - pad,
      rows: qr.size, cols: qr.size, readGrid: qr.modules,
    };

    return {
      url,
      qr,
      labelText,
      textBmp,
      inlayDepth,
      qrCellMm: qrGridSide / qr.size,
      textPxMm: textPx,
      textPocket,
      qrPocket,
    };
  }

  // ==========================================================================
  // Exact Watertight Polygon-with-Holes Triangulator (Eberly Bridge + Ear-Clip)
  // ==========================================================================
  function cross2(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  function samePt(a, b) {
    return Math.abs(a[0] - b[0]) < 1e-8 && Math.abs(a[1] - b[1]) < 1e-8;
  }

  function pointInTriangleInclusive(p, a, b, c) {
    const c1 = cross2(a, b, p);
    const c2 = cross2(b, c, p);
    const c3 = cross2(c, a, p);
    return c1 >= -1e-9 && c2 >= -1e-9 && c3 >= -1e-9;
  }

  function spliceOneHole(outer, hole) {
    let mIdx = 0;
    for (let i = 1; i < hole.length; i++) {
      if (hole[i][0] > hole[mIdx][0] || (hole[i][0] === hole[mIdx][0] && hole[i][1] > hole[mIdx][1])) {
        mIdx = i;
      }
    }
    const M = hole[mIdx];

    const n = outer.length;
    let bestX = Infinity;
    let bestEdgeStart = -1;
    let exactVertexIdx = -1;

    for (let i = 0; i < n; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % n];

      // Upward-crossing edge only (interior is to the left of CCW edge -> +X ray exits on upward edge)
      if (a[1] <= M[1] && b[1] > M[1]) {
        const t = (M[1] - a[1]) / (b[1] - a[1]);
        const ix = a[0] + t * (b[0] - a[0]);
        if (ix > M[0] + 1e-9 && ix < bestX) {
          bestX = ix;
          bestEdgeStart = i;
          exactVertexIdx = Math.abs(a[1] - M[1]) < 1e-9 ? i : -1;
        }
      }
    }

    let pIdx = exactVertexIdx;
    if (pIdx < 0) {
      const a = outer[bestEdgeStart];
      const b = outer[(bestEdgeStart + 1) % n];
      const I = [bestX, M[1]];
      pIdx = a[0] >= b[0] ? bestEdgeStart : (bestEdgeStart + 1) % n;
      const P = outer[pIdx];

      const triCCW = cross2(M, I, P) >= 0;
      let bestReflex = -1;
      let bestAngle = Infinity;
      let bestDist = Infinity;

      for (let i = 0; i < n; i++) {
        if (i === pIdx) continue;
        const R = outer[i];
        if (samePt(R, P)) continue;
        const prev = outer[(i - 1 + n) % n];
        const next = outer[(i + 1) % n];
        if (cross2(prev, R, next) >= -1e-9) continue;

        const inside = triCCW
          ? pointInTriangleInclusive(R, M, I, P)
          : pointInTriangleInclusive(R, M, P, I);
        if (inside) {
          const ang = Math.abs(Math.atan2(R[1] - M[1], R[0] - M[0]));
          const d = Math.hypot(R[0] - M[0], R[1] - M[1]);
          if (ang < bestAngle - 1e-9 || (Math.abs(ang - bestAngle) <= 1e-9 && d < bestDist)) {
            bestAngle = ang;
            bestDist = d;
            bestReflex = i;
          }
        }
      }
      if (bestReflex >= 0) {
        pIdx = bestReflex;
      }
    }

    const merged = [];
    for (let i = 0; i <= pIdx; i++) merged.push(outer[i]);
    for (let i = 0; i < hole.length; i++) merged.push(hole[(mIdx + i) % hole.length]);
    merged.push(hole[mIdx]);
    merged.push(outer[pIdx]);
    for (let i = pIdx + 1; i < outer.length; i++) merged.push(outer[i]);
    return merged;
  }

  function earClipSimpleCCW(pts) {
    const n = pts.length;
    const idx = [];
    for (let i = 0; i < n; i++) idx.push(i);
    const tris = [];
    let guard = n * n * 2;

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

        if (samePt(a, c)) {
          idx.splice(i, 1);
          clipped = true;
          break;
        }
        if (cross2(a, b, c) <= 1e-9) continue;

        let hasInside = false;
        for (let j = 0; j < m; j++) {
          const k = idx[j];
          if (k === iPrev || k === iCurr || k === iNext) continue;
          const p = pts[k];
          if (samePt(p, a) || samePt(p, b) || samePt(p, c)) continue;
          if (pointInTriangleInclusive(p, a, b, c)) {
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
    if (idx.length === 3 && cross2(pts[idx[0]], pts[idx[1]], pts[idx[2]]) > 1e-9) {
      tris.push([idx[0], idx[1], idx[2]]);
    }
    return tris;
  }

  function spliceHolesSorted(outerPts, holes) {
    const sorted = holes
      .map((poly) => ({ poly, maxX: Math.max(...poly.map((p) => p[0])) }))
      .sort((a, b) => b.maxX - a.maxX)
      .map((item) => item.poly);
    let merged = outerPts.slice();
    for (const hole of sorted) {
      merged = spliceOneHole(merged, hole);
    }
    return merged;
  }

  // ==========================================================================
  // Exact Watertight 2-Manifold Pocket Mesh Builder (Zero Non-Manifold Edges!)
  // ==========================================================================
  function appendPocketMeshes(pocket, inlayDepth, bodyTris, inlayTris) {
    const { wx0, wx1, wy0, wy1, gx0, gx1, gy0, gy1, rows, cols, readGrid } = pocket;
    const cellW = (gx1 - gx0) / cols;
    const cellH = (gy1 - gy0) / rows;
    const delta = Math.min(cellW, cellH) * 0.03;

    // Mirror X for Z=0 bottom-face reading (viewed from -Z looking +Z: X'=-X, Y'=+Y)
    const grid = Array.from({ length: rows }, (_, j) => {
      const r = rows - 1 - j;
      const rowArr = new Uint8Array(cols);
      for (let i = 0; i < cols; i++) {
        const c = cols - 1 - i;
        rowArr[i] = readGrid[r][c] ? 1 : 0;
      }
      return rowArr;
    });

    const isTrue = (j, i) => (j >= 0 && j < rows && i >= 0 && i < cols && grid[j][i] === 1);
    const pt = (x, y, z) => [x, y, z];

    const emitConvexCap = (out, poly2d, z, flipCW) => {
      const v0 = pt(poly2d[0][0], poly2d[0][1], z);
      for (let k = 1; k < poly2d.length - 1; k++) {
        const v1 = pt(poly2d[k][0], poly2d[k][1], z);
        const v2 = pt(poly2d[k + 1][0], poly2d[k + 1][1], z);
        if (flipCW) out.push([v0, v2, v1]);
        else out.push([v0, v1, v2]);
      }
    };

    const cBL = [wx0, wy0], cBR = [wx1, wy0], cTR = [wx1, wy1], cTL = [wx0, wy1];
    const gx = (i) => gx0 + i * cellW;
    const gy = (j) => gy0 + j * cellH;

    // Margin fan strips connecting 4-corner hole to inner grid perimeter (zero T-junctions)
    const midI = Math.floor(cols / 2);
    for (let i = 0; i < midI; i++) {
      bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx(i), gy0, 0), pt(gx(i + 1), gy0, 0)]);
    }
    bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx(midI), gy0, 0), pt(cBR[0], cBR[1], 0)]);
    for (let i = midI; i < cols; i++) {
      bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx(i), gy0, 0), pt(gx(i + 1), gy0, 0)]);
    }

    for (let i = 0; i < midI; i++) {
      bodyTris.push([pt(cTL[0], cTL[1], 0), pt(gx(i + 1), gy1, 0), pt(gx(i), gy1, 0)]);
    }
    bodyTris.push([pt(cTL[0], cTL[1], 0), pt(cTR[0], cTR[1], 0), pt(gx(midI), gy1, 0)]);
    for (let i = midI; i < cols; i++) {
      bodyTris.push([pt(cTR[0], cTR[1], 0), pt(gx(i + 1), gy1, 0), pt(gx(i), gy1, 0)]);
    }

    const midJ = Math.floor(rows / 2);
    for (let j = 0; j < midJ; j++) {
      bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx0, gy(j + 1), 0), pt(gx0, gy(j), 0)]);
    }
    bodyTris.push([pt(cBL[0], cBL[1], 0), pt(cTL[0], cTL[1], 0), pt(gx0, gy(midJ), 0)]);
    for (let j = midJ; j < rows; j++) {
      bodyTris.push([pt(cTL[0], cTL[1], 0), pt(gx0, gy(j + 1), 0), pt(gx0, gy(j), 0)]);
    }

    for (let j = 0; j < midJ; j++) {
      bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx1, gy(j), 0), pt(gx1, gy(j + 1), 0)]);
    }
    bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx1, gy(midJ), 0), pt(cTR[0], cTR[1], 0)]);
    for (let j = midJ; j < rows; j++) {
      bodyTris.push([pt(cTR[0], cTR[1], 0), pt(gx1, gy(j), 0), pt(gx1, gy(j + 1), 0)]);
    }

    // Checkerboard micro-chamfers (guarantees 0 non-manifold edges)
    const isChecker = Array.from({ length: rows + 1 }, () => new Uint8Array(cols + 1));
    for (let vj = 1; vj < rows; vj++) {
      for (let vi = 1; vi < cols; vi++) {
        const sw = grid[vj - 1][vi - 1];
        const se = grid[vj - 1][vi];
        const nw = grid[vj][vi - 1];
        const ne = grid[vj][vi];
        if ((sw && ne && !nw && !se) || (nw && se && !sw && !ne)) {
          isChecker[vj][vi] = 1;
          const vx = gx(vi), vy = gy(vj);
          emitConvexCap(bodyTris, [[vx + delta, vy], [vx, vy + delta], [vx - delta, vy], [vx, vy - delta]], 0, true);
        }
      }
    }

    const emitWall = (a, b) => {
      const a0 = pt(a[0], a[1], 0), b0 = pt(b[0], b[1], 0);
      const a1 = pt(a[0], a[1], inlayDepth), b1 = pt(b[0], b[1], inlayDepth);
      inlayTris.push([a0, b0, b1], [a0, b1, a1]);
      bodyTris.push([a0, b1, b0], [a0, a1, b1]);
    };

    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const val = grid[j][i] === 1;
        const x0 = gx(i), x1 = gx(i + 1);
        const y0 = gy(j), y1 = gy(j + 1);

        const poly = [];
        const chkBL = isChecker[j][i] === 1;
        if (chkBL) poly.push([x0, y0 + delta], [x0 + delta, y0]);
        else poly.push([x0, y0]);

        const chkBR = isChecker[j][i + 1] === 1;
        if (chkBR) poly.push([x1 - delta, y0], [x1, y0 + delta]);
        else poly.push([x1, y0]);

        const chkTR = isChecker[j + 1][i + 1] === 1;
        if (chkTR) poly.push([x1, y1 - delta], [x1 - delta, y1]);
        else poly.push([x1, y1]);

        const chkTL = isChecker[j + 1][i] === 1;
        if (chkTL) poly.push([x0 + delta, y1], [x0, y1 - delta]);
        else poly.push([x0, y1]);

        if (!val) {
          emitConvexCap(bodyTris, poly, 0, true);
        } else {
          emitConvexCap(bodyTris, poly, inlayDepth, true);
          emitConvexCap(inlayTris, poly, 0, true);
          emitConvexCap(inlayTris, poly, inlayDepth, false);

          const blEnd = chkBL ? [x0 + delta, y0] : [x0, y0];
          const brStart = chkBR ? [x1 - delta, y0] : [x1, y0];
          if (!isTrue(j - 1, i)) emitWall(blEnd, brStart);
          if (chkBR) emitWall([x1 - delta, y0], [x1, y0 + delta]);

          const brEnd = chkBR ? [x1, y0 + delta] : [x1, y0];
          const trStart = chkTR ? [x1, y1 - delta] : [x1, y1];
          if (!isTrue(j, i + 1)) emitWall(brEnd, trStart);
          if (chkTR) emitWall([x1, y1 - delta], [x1 - delta, y1]);

          const trEnd = chkTR ? [x1 - delta, y1] : [x1, y1];
          const tlStart = chkTL ? [x0 + delta, y1] : [x0, y1];
          if (!isTrue(j + 1, i)) emitWall(trEnd, tlStart);
          if (chkTL) emitWall([x0 + delta, y1], [x0, y1 - delta]);

          const tlEnd = chkTL ? [x0, y1 - delta] : [x0, y1];
          const blStart = chkBL ? [x0, y0 + delta] : [x0, y0];
          if (!isTrue(j, i - 1)) emitWall(tlEnd, blStart);
          if (chkBL) emitWall([x0, y0 + delta], [x0 + delta, y0]);
        }
      }
    }
  }

  function buildLabeledShimMeshes(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    const layout = computeShimLabelLayout(spec, h);

    // 1. Top cap (Z = h, 4 through-holes only, smooth)
    const mergedTop = spliceHolesSorted(spec.outerPts, spec.holePolys);
    const topCapTris = earClipSimpleCCW(mergedTop);

    // 2. Bottom cap (Z = 0, 4 through-holes + 2 rectangular pockets)
    const makeCwRect = (p) => [
      [p.wx0, p.wy1],
      [p.wx1, p.wy1],
      [p.wx1, p.wy0],
      [p.wx0, p.wy0],
    ];
    const mergedBot = spliceHolesSorted(spec.outerPts, [
      ...spec.holePolys,
      makeCwRect(layout.textPocket),
      makeCwRect(layout.qrPocket),
    ]);
    const botCapTris = earClipSimpleCCW(mergedBot);

    const bodyTris = [];
    const inlayTris = [];

    for (const [i, j, k] of botCapTris) {
      const a = mergedBot[i], b = mergedBot[j], c = mergedBot[k];
      bodyTris.push([[a[0], a[1], 0], [c[0], c[1], 0], [b[0], b[1], 0]]);
    }
    for (const [i, j, k] of topCapTris) {
      const a = mergedTop[i], b = mergedTop[j], c = mergedTop[k];
      bodyTris.push([[a[0], a[1], h], [b[0], b[1], h], [c[0], c[1], h]]);
    }

    // 3. Outer perimeter walls
    const nOut = spec.outerPts.length;
    for (let i = 0; i < nOut; i++) {
      const a = spec.outerPts[i];
      const b = spec.outerPts[(i + 1) % nOut];
      bodyTris.push([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h]]);
      bodyTris.push([[a[0], a[1], 0], [b[0], b[1], h], [a[0], a[1], h]]);
    }

    // 4. Inner through-hole walls
    for (const hole of spec.holePolys) {
      const nh = hole.length;
      for (let i = 0; i < nh; i++) {
        const a = hole[i];
        const b = hole[(i + 1) % nh];
        bodyTris.push([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h]]);
        bodyTris.push([[a[0], a[1], 0], [b[0], b[1], h], [a[0], a[1], h]]);
      }
    }

    // 5. Flush bottom-face text & QR inlay pockets
    appendPocketMeshes(layout.textPocket, layout.inlayDepth, bodyTris, inlayTris);
    appendPocketMeshes(layout.qrPocket, layout.inlayDepth, bodyTris, inlayTris);

    return { bodyTris, inlayTris, layout };
  }

  function buildShimTriangles(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    const merged = spliceHolesSorted(spec.outerPts, spec.holePolys);
    const capTris = earClipSimpleCCW(merged);
    const out = [];

    for (const [i, j, k] of capTris) {
      const a = merged[i], b = merged[j], c = merged[k];
      out.push([[a[0], a[1], 0], [c[0], c[1], 0], [b[0], b[1], 0]]);
    }
    for (const [i, j, k] of capTris) {
      const a = merged[i], b = merged[j], c = merged[k];
      out.push([[a[0], a[1], h], [b[0], b[1], h], [c[0], c[1], h]]);
    }
    const nOut = spec.outerPts.length;
    for (let i = 0; i < nOut; i++) {
      const a = spec.outerPts[i];
      const b = spec.outerPts[(i + 1) % nOut];
      out.push([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h]]);
      out.push([[a[0], a[1], 0], [b[0], b[1], h], [a[0], a[1], h]]);
    }
    for (const hole of spec.holePolys) {
      const nh = hole.length;
      for (let i = 0; i < nh; i++) {
        const a = hole[i];
        const b = hole[(i + 1) % nh];
        out.push([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h]]);
        out.push([[a[0], a[1], 0], [b[0], b[1], h], [a[0], a[1], h]]);
      }
    }

    return out;
  }

  function trianglesToBinarySTL(triangles, headerText) {
    const count = triangles.length;
    const buf = new ArrayBuffer(84 + count * 50);
    const bytes = new Uint8Array(buf);
    const view = new DataView(buf);

    const hdr = (headerText || 'SugarMag Parametric Leg Length Shim').slice(0, 79);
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

  function generateSTLBuffer(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    const tris = buildShimTriangles(spec, h);
    const label = `SugarMag leg-length shim 3bolt ${h.toFixed(1)}mm ${spec.holeStyle}`;
    return trianglesToBinarySTL(tris, label);
  }

  // ==========================================================================
  // Pure-JS 2-Color 3MF Container Builder (Core Spec 1.2.3, Zero Dependencies)
  // ==========================================================================
  const CRC_TABLE = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[i] = c >>> 0;
  }

  function crc32(bytes) {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    }
    return (c ^ 0xffffffff) >>> 0;
  }

  function buildZipStore(entries) {
    const enc = new TextEncoder();
    const parts = [];
    const central = [];
    let offset = 0;

    for (const entry of entries) {
      const nameBytes = enc.encode(entry.name);
      const dataBytes = typeof entry.data === 'string' ? enc.encode(entry.data) : entry.data;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, 0, true);
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5821, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);
      parts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5821, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);
      central.push(ch);

      offset += lh.length + size;
    }

    const centralStart = offset;
    let centralSize = 0;
    for (const ch of central) centralSize += ch.length;

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, centralStart, true);
    ev.setUint16(20, 0, true);

    const out = new Uint8Array(centralStart + centralSize + 22);
    let pos = 0;
    for (const p of parts) { out.set(p, pos); pos += p.length; }
    for (const ch of central) { out.set(ch, pos); pos += ch.length; }
    out.set(eocd, pos);
    return out.buffer;
  }

  function escapeXml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function serializeMeshObjectXml(id, name, pid, pindex, triangles) {
    const vertMap = new Map();
    const vertLines = [];
    const triLines = [];

    const getVIdx = (v) => {
      const qx = Math.round(v[0] * 10000);
      const qy = Math.round(v[1] * 10000);
      const qz = Math.round(v[2] * 10000);
      const key = `${qx},${qy},${qz}`;
      let idx = vertMap.get(key);
      if (idx === undefined) {
        idx = vertMap.size;
        vertMap.set(key, idx);
        vertLines.push(`<vertex x="${(qx / 10000).toFixed(4)}" y="${(qy / 10000).toFixed(4)}" z="${(qz / 10000).toFixed(4)}"/>`);
      }
      return idx;
    };

    for (let t = 0; t < triangles.length; t++) {
      const [v0, v1, v2] = triangles[t];
      const i0 = getVIdx(v0);
      const i1 = getVIdx(v1);
      const i2 = getVIdx(v2);
      if (i0 === i1 || i1 === i2 || i2 === i0) continue;
      triLines.push(`<triangle v1="${i0}" v2="${i1}" v3="${i2}" pid="${pid}" p1="${pindex}"/>`);
    }

    return [
      `  <object id="${id}" name="${escapeXml(name)}" type="model" pid="${pid}" pindex="${pindex}">`,
      '   <mesh>',
      '    <vertices>',
      ...vertLines.map((l) => '     ' + l),
      '    </vertices>',
      '    <triangles>',
      ...triLines.map((l) => '     ' + l),
      '    </triangles>',
      '   </mesh>',
      '  </object>',
    ].join('\n');
  }

  function generate3MFBuffer(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    const { bodyTris, inlayTris } = buildLabeledShimMeshes(spec, h);
    const tStr = fmtCompactNum(h);

    const bodyXml = serializeMeshObjectXml(2, 'Shim Body', 1, 0, bodyTris);
    const inlayXml = serializeMeshObjectXml(3, 'Label & QR Inlay', 1, 1, inlayTris);
    const asmName = `SugarMag 3-Bolt ${tStr}mm Shim`;

    const modelXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
      ` <metadata name="Title">${escapeXml(asmName)}</metadata>`,
      ' <metadata name="Application">SugarMag Bike Fit System</metadata>',
      ' <metadata name="Description">2-color flush 0.20 mm bottom-face labeled 3-bolt road leg length shim with scannable QR code. Set 100% infill and print Shim Body before Label &amp; QR Inlay.</metadata>',
      ' <resources>',
      '  <basematerials id="1">',
      '   <base name="Shim Body" displaycolor="#38BDF8FF"/>',
      '   <base name="Label &amp; QR Inlay" displaycolor="#241229FF"/>',
      '  </basematerials>',
      bodyXml,
      inlayXml,
      `  <object id="4" name="${escapeXml(asmName)}" type="model">`,
      '   <components>',
      '    <component objectid="2"/>',
      '    <component objectid="3"/>',
      '   </components>',
      '  </object>',
      ' </resources>',
      ' <build>',
      '  <item objectid="4"/>',
      ' </build>',
      '</model>',
      '',
    ].join('\n');

    const contentTypesXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      ' <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      ' <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>',
      '</Types>',
      '',
    ].join('\n');

    const relsXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      ' <Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>',
      '</Relationships>',
      '',
    ].join('\n');

    return buildZipStore([
      { name: '[Content_Types].xml', data: contentTypesXml },
      { name: '_rels/.rels', data: relsXml },
      { name: '3D/3dmodel.model', data: modelXml },
    ]);
  }

  // ==========================================================================
  // Live Drafting Atelier SVG Renderer (Top Plan View + True 1:1 Side Profile)
  // ==========================================================================
  function renderLiveSVG(svgEl, spec, opts = {}) {
    const includeLabel = Boolean(opts.includeLabel);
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

    // -------- Left Panel: Top Plan View --------
    const p1x = 24, p1y = 42, p1w = 370, p1h = 334;
    const topScale = 3.15; // crisp scale for 3-bolt road triangle
    const topCx = p1x + p1w * 0.51;
    const topCy = p1y + p1h * 0.515;

    const tx = (x) => topCx + x * topScale;
    const ty = (y) => topCy - y * topScale;

    const ptsToPath = (pts) =>
      pts.map(([x, y], idx) => `${idx === 0 ? 'M' : 'L'}${tx(x).toFixed(1)},${ty(y).toFixed(1)}`).join(' ') + ' Z';

    const outerD = ptsToPath(spec.outerPts);
    const allHolesD = spec.holePolys.map(ptsToPath).join(' ');

    const xMinPx = tx(spec.xMin);
    const xMaxPx = tx(spec.xMax);
    const yMinPx = ty(spec.yMin);
    const yMaxPx = ty(spec.yMax);
    const dimTopY = Math.max(p1y + 22, yMaxPx - 18);
    const dimRightX = Math.min(p1x + p1w - 22, xMaxPx + 26);
    const dimLeftX = Math.max(p1x + 56, xMinPx - 16);

    const holeMarks = spec.holeMeta
      .map((h) => {
        const cx = tx(h.x);
        const cy = ty(h.y);
        const c = h.kind === 'relief' ? MUTED : PINK;
        return `
          <line x1="${(cx - 5).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(cx + 5).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${c}" stroke-width="0.95"/>
          <line x1="${cx.toFixed(1)}" y1="${(cy - 5).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${(cy + 5).toFixed(1)}" stroke="${c}" stroke-width="0.95"/>
        `;
      })
      .join('');

    const rx1 = tx(-16.5), rx2 = tx(16.5), ry = ty(-15.5);
    const fy = ty(16.5);
    const patternCallouts = includeLabel
      ? `
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${topCx.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${dimLeftX.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${dimLeftX.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="1.2"/>
        <text x="${(dimLeftX - 6).toFixed(1)}" y="${((ry + fy) / 2 + 3).toFixed(1)}" text-anchor="end" fill="${TEAL}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">32.0 mm</text>
      `
      : `
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${rx2.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${PINK}" stroke-width="1.1" stroke-dasharray="3 2"/>
        <text x="${topCx.toFixed(1)}" y="${(ry + 15).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.8" font-weight="700">33.0 mm</text>
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${topCx.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${dimLeftX.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${dimLeftX.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="1.2"/>
        <text x="${(dimLeftX - 6).toFixed(1)}" y="${((ry + fy) / 2 + 3).toFixed(1)}" text-anchor="end" fill="${TEAL}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">32.0 mm</text>
      `;

    // Optional bottom-face flush inlay preview
    let inlayPreviewSvg = '';
    let inlayCaptionExtra = '';
    if (includeLabel) {
      try {
        const lay = computeShimLabelLayout(spec);
        const qp = lay.qrPocket;
        const tp = lay.textPocket;
        const qModPx = ((qp.gx1 - qp.gx0) / qp.cols) * topScale;
        const qLeftPx = tx(qp.gx0);
        const qTopPx = ty(qp.gy1);
        const qrParts = [];
        for (let r = 0; r < qp.rows; r++) {
          for (let c = 0; c < qp.cols; c++) {
            if (qp.readGrid[r][c]) {
              const rx = qLeftPx + c * qModPx;
              const ry2 = qTopPx + r * qModPx;
              qrParts.push(`M${rx.toFixed(2)},${ry2.toFixed(2)}h${qModPx.toFixed(2)}v${qModPx.toFixed(2)}h-${qModPx.toFixed(2)}z`);
            }
          }
        }
        const tBoxX = tx(tp.wx0), tBoxY = ty(tp.wy1);
        const tBoxW = (tp.wx1 - tp.wx0) * topScale;
        const tBoxH = (tp.wy1 - tp.wy0) * topScale;
        const qBoxX = tx(qp.wx0), qBoxY = ty(qp.wy1);
        const qBoxW = (qp.wx1 - qp.wx0) * topScale;
        const qBoxH = (qp.wy1 - qp.wy0) * topScale;

        inlayPreviewSvg = `
          <g opacity="0.94">
            <rect x="${tBoxX.toFixed(1)}" y="${tBoxY.toFixed(1)}" width="${tBoxW.toFixed(1)}" height="${tBoxH.toFixed(1)}" rx="2" fill="#ffffff" fill-opacity="0.82" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2.5 2"/>
            <text x="${(tBoxX + tBoxW / 2).toFixed(1)}" y="${(tBoxY + tBoxH * 0.72).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11" font-weight="700">${escapeXml(lay.labelText)}</text>

            <rect x="${qBoxX.toFixed(1)}" y="${qBoxY.toFixed(1)}" width="${qBoxW.toFixed(1)}" height="${qBoxH.toFixed(1)}" rx="2" fill="#ffffff" fill-opacity="0.9" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2.5 2"/>
            <path d="${qrParts.join('')}" fill="${INK}"/>
          </g>
        `;
        inlayCaptionExtra = ` · BOTTOM INLAY ${lay.inlayDepth.toFixed(2)} MM (QR V${lay.qr.version})`;
      } catch (_) {
        // Ignore if qr.js not loaded
      }
    }

    // -------- Right Panel: True 1:1 Scale Side Profile --------
    const p2x = 434, p2y = 104, p2w = 462, p2h = 208;
    const profScale = 3.2;
    const profCx = p2x + p2w / 2;
    const profBaseY = p2y + p2h * 0.62;

    const px1 = profCx - (spec.lengthMm / 2) * profScale;
    const px2 = profCx + (spec.lengthMm / 2) * profScale;
    const pzTop = profBaseY - spec.thicknessMm * profScale;

    const p2Grid = [];
    for (let ym = -60; ym <= 60; ym += 20) {
      const gx = profCx + ym * profScale;
      if (gx > p2x + 4 && gx < p2x + p2w - 4) {
        p2Grid.push(`<line x1="${gx.toFixed(1)}" y1="${p2y}" x2="${gx.toFixed(1)}" y2="${p2y + p2h}" stroke="${GRID}" stroke-width="0.9"/>`);
        p2Grid.push(`<text x="${gx.toFixed(1)}" y="${p2y + p2h + 13}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5">${ym}</text>`);
      }
    }
    for (let zm = -10; zm <= 30; zm += 10) {
      const gy = profBaseY - zm * profScale;
      if (gy > p2y + 4 && gy < p2y + p2h - 4) {
        p2Grid.push(`<line x1="${p2x}" y1="${gy.toFixed(1)}" x2="${p2x + p2w}" y2="${gy.toFixed(1)}" stroke="${GRID}" stroke-width="0.9"/>`);
        p2Grid.push(`<text x="${p2x - 6}" y="${(gy + 3).toFixed(1)}" text-anchor="end" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5">${zm}</text>`);
      }
    }

    const seenY = new Set();
    const profileChannels = [];
    for (const h of spec.holeMeta) {
      if (h.kind !== 'bolt') continue;
      const key = h.y.toFixed(1);
      if (seenY.has(key)) continue;
      seenY.add(key);
      const hx1 = profCx + (h.y - h.length / 2) * profScale;
      const hx2 = profCx + (h.y + h.length / 2) * profScale;
      profileChannels.push(`
        <rect x="${hx1.toFixed(1)}" y="${pzTop.toFixed(1)}" width="${(hx2 - hx1).toFixed(1)}" height="${(profBaseY - pzTop).toFixed(1)}" fill="${BG}" fill-opacity="0.72" stroke="${PINK}" stroke-width="0.9" stroke-dasharray="2.5 1.5"/>
      `);
    }

    const thickStr = spec.thicknessMm.toFixed(1);
    const holeDesc = spec.holeStyle === 'slotted' ? `${spec.boltHoleWidth.toFixed(1)} × ${spec.boltSlotLen.toFixed(0)} mm slots` : `Ø${spec.boltHoleWidth.toFixed(1)} mm holes`;
    const panel1Title = includeLabel
      ? 'PLAN VIEW + BOTTOM-FACE LABEL & QR (2-COLOR .3MF)'
      : 'TOP PLAN VIEW — 3-BOLT ROAD';

    svgEl.innerHTML = `
      <defs>
        <marker id="arrInk" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0.5 L5.5,3 L0,5.5 Z" fill="${INK}"/>
        </marker>
        <marker id="arrPink" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
          <path d="M0,0.5 L5.5,3 L0,5.5 Z" fill="${PINK}"/>
        </marker>
      </defs>

      <rect width="${W}" height="${H}" fill="${BG}"/>

      <!-- PANEL 1: TOP PLAN VIEW -->
      <text x="${p1x + p1w / 2}" y="26" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="10.8" font-weight="700" letter-spacing="0.03em">${panel1Title}</text>
      <rect x="${p1x}" y="${p1y}" width="${p1w}" height="${p1h}" fill="${BG}" stroke="${INK}" stroke-width="1.5"/>

      <!-- Centerlines -->
      <line x1="${topCx.toFixed(1)}" y1="${p1y + 14}" x2="${topCx.toFixed(1)}" y2="${p1y + p1h - 16}" stroke="${GRID}" stroke-width="1" stroke-dasharray="5 3"/>
      <line x1="${p1x + 14}" y1="${topCy.toFixed(1)}" x2="${p1x + p1w - 14}" y2="${topCy.toFixed(1)}" stroke="${GRID}" stroke-width="1" stroke-dasharray="5 3"/>

      <!-- Shim solid with real through-holes -->
      <path d="${outerD} ${allHolesD}" fill="${PLUM_LIGHT}" fill-rule="evenodd" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>

      ${inlayPreviewSvg}
      ${holeMarks}
      ${patternCallouts}

      <!-- Width dimension (top) -->
      <line x1="${xMinPx.toFixed(1)}" y1="${(yMaxPx + 14).toFixed(1)}" x2="${xMinPx.toFixed(1)}" y2="${(dimTopY - 3).toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${xMaxPx.toFixed(1)}" y1="${(yMaxPx + 14).toFixed(1)}" x2="${xMaxPx.toFixed(1)}" y2="${(dimTopY - 3).toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${xMinPx.toFixed(1)}" y1="${dimTopY.toFixed(1)}" x2="${xMaxPx.toFixed(1)}" y2="${dimTopY.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>
      <text x="${((xMinPx + xMaxPx) / 2).toFixed(1)}" y="${(dimTopY - 6).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="9.6" font-weight="700">${spec.widthMm.toFixed(1)} mm width</text>

      <!-- Length dimension (right) -->
      <line x1="${(xMaxPx - 8).toFixed(1)}" y1="${yMaxPx.toFixed(1)}" x2="${(dimRightX + 3).toFixed(1)}" y2="${yMaxPx.toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${(xMaxPx - 8).toFixed(1)}" y1="${yMinPx.toFixed(1)}" x2="${(dimRightX + 3).toFixed(1)}" y2="${yMinPx.toFixed(1)}" stroke="${MUTED}" stroke-width="0.9" stroke-dasharray="2 2"/>
      <line x1="${dimRightX.toFixed(1)}" y1="${yMinPx.toFixed(1)}" x2="${dimRightX.toFixed(1)}" y2="${yMaxPx.toFixed(1)}" stroke="${INK}" stroke-width="1.2"/>
      <text x="${(dimRightX + 12).toFixed(1)}" y="${((yMinPx + yMaxPx) / 2).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="9.6" font-weight="700" transform="rotate(-90 ${(dimRightX + 12).toFixed(1)} ${((yMinPx + yMaxPx) / 2).toFixed(1)})">${spec.lengthMm.toFixed(1)} mm</text>

      <!-- Front (Toe) directional marker -->
      <text x="${p1x + 12}" y="${p1y + 18}" fill="${RUST}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">&uarr; FRONT (TOE)</text>
      <text x="${topCx.toFixed(1)}" y="${(p1y + p1h - 10).toFixed(1)}" text-anchor="middle" fill="${includeLabel ? INK : MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.4" font-weight="${includeLabel ? '700' : '600'}">${includeLabel ? 'Text &amp; QR flush on Z=0 underside (mirrored to read cleanly)' : `${spec.preset.boltLabel} · ${holeDesc}`}</text>

      <!-- PANEL 2: TRUE 1:1 SCALE SIDE PROFILE -->
      <text x="${p2x + p2w / 2}" y="${p2y - 14}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11.5" font-weight="700" letter-spacing="0.04em">TRUE 1:1 SIDE PROFILE — ${thickStr} MM SHIM</text>
      <rect x="${p2x}" y="${p2y}" width="${p2w}" height="${p2h}" fill="${BG}" stroke="${INK}" stroke-width="1.4"/>

      ${p2Grid.join('')}

      <line x1="${p2x}" y1="${profBaseY.toFixed(1)}" x2="${p2x + p2w}" y2="${profBaseY.toFixed(1)}" stroke="${INK}" stroke-width="1.6"/>
      <rect x="${px1.toFixed(1)}" y="${pzTop.toFixed(1)}" width="${(px2 - px1).toFixed(1)}" height="${(profBaseY - pzTop).toFixed(1)}" fill="${INK}" stroke="${INK}" stroke-width="1"/>
      ${profileChannels.join('')}

      <!-- Thickness callout -->
      <line x1="${(px2 + 10).toFixed(1)}" y1="${profBaseY.toFixed(1)}" x2="${(px2 + 24).toFixed(1)}" y2="${profBaseY.toFixed(1)}" stroke="${PINK}" stroke-width="1"/>
      <line x1="${(px2 + 10).toFixed(1)}" y1="${pzTop.toFixed(1)}" x2="${(px2 + 24).toFixed(1)}" y2="${pzTop.toFixed(1)}" stroke="${PINK}" stroke-width="1"/>
      <line x1="${(px2 + 18).toFixed(1)}" y1="${profBaseY.toFixed(1)}" x2="${(px2 + 18).toFixed(1)}" y2="${pzTop.toFixed(1)}" stroke="${PINK}" stroke-width="1.4"/>
      <text x="${(px2 + 28).toFixed(1)}" y="${((profBaseY + pzTop) / 2 + 3.5).toFixed(1)}" text-anchor="start" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="10" font-weight="700">${thickStr} mm</text>

      <!-- Top annotation -->
      <text x="${profCx.toFixed(1)}" y="${(p2y + 24).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="9.4" font-weight="700">USE ${spec.preset.boltLabel} × ${spec.minBoltLenMm} MM BOLTS (MIN.)</text>
      <text x="${profCx.toFixed(1)}" y="${(p2y + 37).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.4">dashed zones = through-bolt channels (no countersink needed)</text>
      <line x1="${profCx.toFixed(1)}" y1="${(p2y + 44).toFixed(1)}" x2="${profCx.toFixed(1)}" y2="${(pzTop - 5).toFixed(1)}" stroke="${PINK}" stroke-width="1.3" marker-end="url(#arrPink)"/>

      <!-- Fore-aft span below Z = 0 -->
      <line x1="${px1.toFixed(1)}" y1="${(profBaseY + 22).toFixed(1)}" x2="${px2.toFixed(1)}" y2="${(profBaseY + 22).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <line x1="${px1.toFixed(1)}" y1="${(profBaseY + 18).toFixed(1)}" x2="${px1.toFixed(1)}" y2="${(profBaseY + 26).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <line x1="${px2.toFixed(1)}" y1="${(profBaseY + 18).toFixed(1)}" x2="${px2.toFixed(1)}" y2="${(profBaseY + 26).toFixed(1)}" stroke="${MUTED}" stroke-width="1"/>
      <text x="${profCx.toFixed(1)}" y="${(profBaseY + 37).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5">${spec.lengthMm.toFixed(1)} mm fore-aft length (true 1:1 scale · heel ← → toe)</text>
      <text x="${profCx.toFixed(1)}" y="${(profBaseY + 58).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.5" font-weight="700">FLAT BOTTOM (Z = 0) — PRINTS FLAT WITH ZERO SUPPORTS</text>

      <!-- Axis labels -->
      <text x="${p2x - 28}" y="${p2y + p2h / 2}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.8" transform="rotate(-90 ${p2x - 28} ${p2y + p2h / 2})">mm (1:1)</text>
      <text x="${p2x + p2w / 2}" y="${p2y + p2h + 29}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.8">Fore-Aft Length (mm)</text>

      <!-- Footer Spec Caption -->
      <text x="${W / 2}" y="${H - 12}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.4">
        SUGARMAG LEG LENGTH SHIM // 3-BOLT ROAD (${spec.preset.dimSummary}) · ${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} × ${thickStr} mm${inlayCaptionExtra}
      </text>
    `;
  }

  function downloadArrayBuffer(buf, filename, mimeType) {
    const blob = new Blob([buf], { type: mimeType || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const api = {
    ROAD_3BOLT_PRESET,
    computeShimSpec,
    encodeShimCode,
    decodeShimCode,
    buildShimQrUrl,
    buildShimLabelText,
    computeShimLabelLayout,
    buildShimTriangles,
    buildLabeledShimMeshes,
    generateSTLBuffer,
    generate3MFBuffer,
    polygonSignedArea,
  };

  if (typeof window !== 'undefined') {
    window.SugarMagShimGen = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  // ==========================================================================
  // Interactive UI + Pinned Scanned Shim Banner (#s=...)
  // ==========================================================================
  function initUI() {
    if (typeof document === 'undefined') return;
    const svgEl = document.getElementById('shimLiveSvg');
    if (!svgEl) return;

    const thickRange = document.getElementById('sgThickRange');
    const thickInput = document.getElementById('sgThickInput');
    const thickVal = document.getElementById('sgThickVal');
    const boltHint = document.getElementById('sgBoltHint');
    const holeStyleSel = document.getElementById('sgHoleStyle');
    const clearanceSel = document.getElementById('sgClearance');
    const sizePresetSel = document.getElementById('sgSizePreset');
    const includeLabelChk = document.getElementById('sgIncludeLabel');
    const labelHintEl = document.getElementById('sgLabelHint');
    const dlShimBtn = document.getElementById('sgDlShim');
    const dlTestBtn = document.getElementById('sgDlTest');
    const patternNote = document.getElementById('sgPatternNote');
    const statusEl = document.getElementById('sgStatus');
    const barTitle = document.getElementById('sgBarTitle');
    const specPattern = document.getElementById('sgSpecPattern');
    const specThick = document.getElementById('sgSpecThick');
    const specFootprint = document.getElementById('sgSpecFootprint');
    const specBolts = document.getElementById('sgSpecBolts');

    const scannedBanner = document.getElementById('sgScannedBanner');
    const scannedTitle = document.getElementById('sgScannedTitle');
    const scannedMeta = document.getElementById('sgScannedMeta');
    const scannedPrintSame = document.getElementById('sgScanPrintSame');
    const scannedStepUp = document.getElementById('sgScanStepUp');
    const scannedStepDown = document.getElementById('sgScanStepDown');
    const scannedDismiss = document.getElementById('sgScanDismiss');

    let scannedSpec = null; // Immutable scanned shim spec (stays fixed as form changes)

    const isLabeled = () => Boolean(includeLabelChk && includeLabelChk.checked);

    const readParams = () => ({
      thicknessMm: parseFloat(thickInput.value) || parseFloat(thickRange.value) || 3.0,
      holeStyle: holeStyleSel.value,
      clearanceMm: parseFloat(clearanceSel.value),
      sizePreset: sizePresetSel.value,
    });

    const syncDownloadButtons = () => {
      const labeled = isLabeled();
      const ext = labeled ? '.3mf' : '.stl';
      if (dlShimBtn) dlShimBtn.textContent = `Download Shim (${ext})`;
      if (dlTestBtn) dlTestBtn.textContent = `Test Fit Slice (0.4 mm ${ext})`;
      if (labelHintEl) labelHintEl.hidden = !labeled;
    };

    const renderScannedBanner = (spec) => {
      if (!scannedBanner || !spec) return;
      const tStr = spec.thicknessMm.toFixed(1);
      const holeLabel = spec.holeStyle === 'round' ? 'Round holes' : 'Slotted holes';
      const clearLabel = spec.clearanceMm <= 0.45 ? 'Snug (+0.3 mm)' : spec.clearanceMm >= 0.8 ? 'Loose (+1.0 mm)' : 'Standard (+0.6 mm)';
      const sizeLabel = spec.sizePreset.charAt(0).toUpperCase() + spec.sizePreset.slice(1);

      if (scannedTitle) {
        scannedTitle.textContent = `${tStr} mm Leg Length Shim · 3-Bolt Road (M5)`;
      }
      if (scannedMeta) {
        scannedMeta.textContent = `Rec. M5 × ${spec.minBoltLenMm} mm bolts · ${holeLabel} · ${clearLabel} · ${sizeLabel} footprint (${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm). Generator controls below started from this shim—adjust freely to try a different thickness.`;
      }
      const upT = Math.round((spec.thicknessMm + 0.5) * 2) / 2;
      const dnT = Math.round((spec.thicknessMm - 0.5) * 2) / 2;
      if (scannedStepUp) {
        scannedStepUp.disabled = upT > 15.0;
        scannedStepUp.textContent = upT <= 15.0 ? `Try ${upT.toFixed(1)} mm (+0.5 mm)` : 'Try +0.5 mm';
      }
      if (scannedStepDown) {
        scannedStepDown.disabled = dnT < 0.5;
        scannedStepDown.textContent = dnT >= 0.5 ? `Try ${dnT.toFixed(1)} mm (−0.5 mm)` : 'Try −0.5 mm';
      }
    };

    const update = () => {
      syncDownloadButtons();
      const spec = computeShimSpec(readParams());
      const tStr = spec.thicknessMm.toFixed(1);
      const labeled = isLabeled();
      thickVal.textContent = `${tStr} mm`;
      boltHint.textContent = `Rec. ${spec.preset.boltLabel} × ${spec.minBoltLenMm} mm bolts`;
      patternNote.innerHTML = `<strong>${spec.preset.displayName}:</strong> ${spec.preset.note}`;

      specPattern.textContent = `${spec.preset.shortName} (${spec.preset.boltLabel})`;
      specThick.textContent = `${tStr} mm`;
      specFootprint.textContent = `${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm`;
      specBolts.textContent = `${spec.preset.boltLabel} × ${spec.minBoltLenMm} mm (+${tStr} mm)`;
      barTitle.textContent = `LIVE CAD // 3-BOLT ROAD · ${tStr} MM SHIM${labeled ? ' · 2-COLOR 3MF' : ''}`;

      renderLiveSVG(svgEl, spec, { includeLabel: labeled });
      return spec;
    };

    thickRange.addEventListener('input', () => {
      thickInput.value = parseFloat(thickRange.value).toFixed(1);
      update();
    });

    thickInput.addEventListener('input', () => {
      const v = parseFloat(thickInput.value);
      if (Number.isFinite(v)) {
        thickRange.value = String(Math.max(1.0, Math.min(10.0, v)));
      }
      update();
    });

    [holeStyleSel, clearanceSel, sizePresetSel].forEach((el) => {
      if (el) el.addEventListener('change', update);
    });
    if (includeLabelChk) {
      includeLabelChk.addEventListener('change', update);
    }

    let statusTimer = null;
    const triggerDownload = (testSlice, force3mf = false, overrideSpec = null) => {
      const spec = overrideSpec || update();
      const use3mf = force3mf || isLabeled();
      const h = testSlice ? 0.4 : spec.thicknessMm;
      const tTag = h.toFixed(1).replace('.', 'p');
      const suffix = testSlice ? '_TEST_0p4mm' : `_${tTag}mm`;

      if (use3mf) {
        const buf = generate3MFBuffer(spec, h);
        const fname = `sugarmag_shim_3bolt_${spec.holeStyle}${suffix}_labeled.3mf`;
        downloadArrayBuffer(buf, fname, 'model/3mf');
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, 2-color watertight 3MF with 0.20 mm flush label & QR). Set 100% infill and verify Shim Body prints before Label & QR Inlay on Layer 1.`;
          if (statusTimer) clearTimeout(statusTimer);
          statusTimer = setTimeout(() => { statusEl.hidden = true; }, 7000);
        }
      } else {
        const buf = generateSTLBuffer(spec, h);
        const fname = `sugarmag_shim_3bolt_${spec.holeStyle}${suffix}.stl`;
        downloadArrayBuffer(buf, fname, 'application/octet-stream');
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, watertight manifold binary STL).`;
          if (statusTimer) clearTimeout(statusTimer);
          statusTimer = setTimeout(() => { statusEl.hidden = true; }, 4500);
        }
      }
    };

    dlShimBtn?.addEventListener('click', () => triggerDownload(false));
    dlTestBtn?.addEventListener('click', () => triggerDownload(true));

    // Scanned Shim Quick Actions (print exact scanned shim; Try buttons adjust form below)
    scannedPrintSame?.addEventListener('click', () => {
      triggerDownload(false, true, scannedSpec);
    });
    const loadScannedThicknessOffset = (delta) => {
      const base = scannedSpec ? scannedSpec.thicknessMm : (parseFloat(thickInput.value) || 3.0);
      const next = Math.max(0.5, Math.min(15.0, Math.round((base + delta) * 2) / 2));
      thickInput.value = next.toFixed(1);
      thickRange.value = String(Math.max(1.0, Math.min(10.0, next)));
      update();
    };
    scannedStepUp?.addEventListener('click', () => loadScannedThicknessOffset(0.5));
    scannedStepDown?.addEventListener('click', () => loadScannedThicknessOffset(-0.5));
    scannedDismiss?.addEventListener('click', () => {
      scannedSpec = null;
      if (scannedBanner) scannedBanner.hidden = true;
    });

    const applyHashSpec = () => {
      const hash = window.location.hash || '';
      const match = hash.match(/s=([^&]+)/i);
      if (!match) return;
      const decoded = decodeShimCode(match[1]);
      if (!decoded) return;

      thickInput.value = decoded.thicknessMm.toFixed(1);
      thickRange.value = String(Math.max(1.0, Math.min(10.0, decoded.thicknessMm)));
      holeStyleSel.value = decoded.holeStyle;
      clearanceSel.value = String(decoded.clearanceMm);
      sizePresetSel.value = decoded.sizePreset;
      if (includeLabelChk) includeLabelChk.checked = true;

      scannedSpec = computeShimSpec(decoded);
      renderScannedBanner(scannedSpec);
      if (scannedBanner) {
        scannedBanner.hidden = false;
        scannedBanner.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
      update();
    };

    window.addEventListener('hashchange', applyHashSpec);
    update();
    applyHashSpec();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initUI);
    } else {
      initUI();
    }
  }
})();
