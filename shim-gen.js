(() => {
  'use strict';

  // Standard cycling cleat patterns (all dimensions in mm, origin centered, +Y = toe/front)
  const CLEAT_PRESETS = {
    '2bolt': {
      id: '2bolt',
      shortName: '2-Bolt SPD',
      displayName: '2-Bolt (SPD / MTB / Gravel)',
      boltLabel: 'M5',
      boltNominalMm: 5.0,
      stockBoltLenMm: 10,
      slotExtraWidthMm: 0.2,
      slotLenMm: 15.0,
      note: 'Standard 2-bolt SPD / Crankbrothers / Time ATAC pattern (14.0 mm side-by-side M5 centers, compact footprint to clear recessed MTB/gravel shoe lugs).',
      // Rounded rectangle built from 4 corner circles (CCW order)
      outerCircles(marginDelta) {
        const halfW = 18.0 + marginDelta;
        const halfL = 23.0 + marginDelta;
        const r = Math.max(4.0, 9.0 + marginDelta * 0.5);
        return [
          { x: -(halfW - r), y: -(halfL - r), r },
          { x:  (halfW - r), y: -(halfL - r), r },
          { x:  (halfW - r), y:  (halfL - r), r },
          { x: -(halfW - r), y:  (halfL - r), r },
        ];
      },
      holes: [
        { x: -7.0, y: 0.0, kind: 'bolt' },
        { x:  7.0, y: 0.0, kind: 'bolt' },
      ],
      dimSummary: '14.0 mm bolt centers',
    },

    '3bolt': {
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
    },

    '4bolt': {
      id: '4bolt',
      shortName: '4-Bolt Speedplay',
      displayName: '4-Bolt (Speedplay / Wahoo Direct)',
      boltLabel: 'M4',
      boltNominalMm: 4.0,
      stockBoltLenMm: 8,
      slotExtraWidthMm: 0.3,
      slotLenMm: 9.0,
      note: 'Native 4-bolt Speedplay / Wahoo direct-mount sole trapezoid (55.6 mm front-to-rear, 17.5 mm front / 23.8 mm rear M4 centers). Using a 3-bolt shoe with a Speedplay adapter plate? Select 3-Bolt (Road) instead.',
      // Sleek tapered 4-corner shield (strict CCW order)
      outerCircles(marginDelta) {
        const r = Math.max(7.0, 10.5 + marginDelta);
        return [
          { x: -14.5, y: -28.5, r },
          { x:  14.5, y: -28.5, r },
          { x:  11.5, y:  28.5, r },
          { x: -11.5, y:  28.5, r },
        ];
      },
      holes: [
        { x: -11.9,  y: -27.8, kind: 'bolt' },
        { x:  11.9,  y: -27.8, kind: 'bolt' },
        { x:   8.75, y:  27.8, kind: 'bolt' },
        { x:  -8.75, y:  27.8, kind: 'bolt' },
      ],
      dimSummary: '55.6 mm × 17.5/23.8 mm',
    },
  };

  function roundUpEven(mm) {
    return Math.ceil(mm / 2) * 2;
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
      // Outward normal angle to the right-hand (outer) tangent from a -> b in CCW traversal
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
    }
    return pts;
  }

  function makeCircleCW(cx, cy, diameter, segs = 28) {
    const r = diameter / 2;
    const pts = [];
    for (let i = 0; i < segs; i++) {
      // Negative angle sweep -> strict CW winding for inner holes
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
    // Top semicircle: from PI to 0 (clockwise)
    for (let i = 0; i <= arcSegs; i++) {
      const ang = Math.PI - (Math.PI * i) / arcSegs;
      pts.push([cx + r * Math.cos(ang), cy + halfStraight + r * Math.sin(ang)]);
    }
    // Bottom semicircle: from 0 to -PI (clockwise)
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
    const cleatType = CLEAT_PRESETS[params.cleatType] ? params.cleatType : '3bolt';
    const preset = CLEAT_PRESETS[cleatType];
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
      cleatType,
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

  // Splice a single CW hole into a CCW outer polygon via a visible horizontal bridge (Eberly).
  function spliceOneHole(outer, hole) {
    // 1. Rightmost vertex M of hole
    let mIdx = 0;
    for (let i = 1; i < hole.length; i++) {
      if (hole[i][0] > hole[mIdx][0] || (hole[i][0] === hole[mIdx][0] && hole[i][1] > hole[mIdx][1])) {
        mIdx = i;
      }
    }
    const M = hole[mIdx];

    // 2. Cast +X horizontal ray from M to find closest intersection with outer polygon
    const n = outer.length;
    let bestX = Infinity;
    let bestEdgeStart = -1;
    let exactVertexIdx = -1;

    for (let i = 0; i < n; i++) {
      const a = outer[i];
      const b = outer[(i + 1) % n];

      // Check exact vertex hit on ray y == M.y, x > M.x
      if (Math.abs(a[1] - M[1]) < 1e-9 && a[0] > M[0] + 1e-9) {
        // Verify this vertex bounds interior to the left of the ray
        const prev = outer[(i - 1 + n) % n];
        if ((prev[1] <= M[1] && b[1] >= M[1]) || (prev[1] >= M[1] && b[1] <= M[1])) {
          if (a[0] < bestX) {
            bestX = a[0];
            exactVertexIdx = i;
            bestEdgeStart = i;
          }
        }
        continue;
      }

      // Straddling edge (half-open in Y to avoid double counting vertices)
      if ((a[1] < M[1] && b[1] > M[1]) || (b[1] < M[1] && a[1] > M[1])) {
        const t = (M[1] - a[1]) / (b[1] - a[1]);
        const ix = a[0] + t * (b[0] - a[0]);
        if (ix > M[0] + 1e-9 && ix < bestX) {
          bestX = ix;
          bestEdgeStart = i;
          exactVertexIdx = -1;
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

      // Ensure triangle (M, I, P) contains no reflex vertices of outer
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
        if (cross2(prev, R, next) >= -1e-9) continue; // convex, not reflex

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

    // 3. Splice hole into outer at pIdx via zero-width bridge P -> M -> (hole) -> M -> P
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

        // Remove zero-area bridge turnarounds cleanly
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

  function buildShimTriangles(spec, overrideThicknessMm) {
    const h = overrideThicknessMm !== undefined ? overrideThicknessMm : spec.thicknessMm;
    // Sort holes by descending max X so each bridge ray never crosses an unspliced hole
    const sortedHoles = spec.holePolys
      .map((poly) => ({
        poly,
        maxX: Math.max(...poly.map((p) => p[0])),
      }))
      .sort((a, b) => b.maxX - a.maxX)
      .map((item) => item.poly);

    let merged = spec.outerPts.slice();
    for (const hole of sortedHoles) {
      merged = spliceOneHole(merged, hole);
    }

    const capTris = earClipSimpleCCW(merged);
    const out = [];

    // 1. Bottom cap (Z = 0, reversed winding -> normal (0, 0, -1))
    for (const [i, j, k] of capTris) {
      const a = merged[i], b = merged[j], c = merged[k];
      out.push([[a[0], a[1], 0], [c[0], c[1], 0], [b[0], b[1], 0]]);
    }
    // 2. Top cap (Z = h, CCW winding -> normal (0, 0, +1))
    for (const [i, j, k] of capTris) {
      const a = merged[i], b = merged[j], c = merged[k];
      out.push([[a[0], a[1], h], [b[0], b[1], h], [c[0], c[1], h]]);
    }
    // 3. Outer perimeter walls (CCW outer -> outward normals)
    const nOut = spec.outerPts.length;
    for (let i = 0; i < nOut; i++) {
      const a = spec.outerPts[i];
      const b = spec.outerPts[(i + 1) % nOut];
      out.push([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], h]]);
      out.push([[a[0], a[1], 0], [b[0], b[1], h], [a[0], a[1], h]]);
    }
    // 4. Inner hole walls (CW hole -> outward normals pointing into the hole cavity)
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
    const label = `SugarMag leg-length shim ${spec.cleatType} ${h.toFixed(1)}mm ${spec.holeStyle}`;
    return trianglesToBinarySTL(tris, label);
  }

  // ==========================================================================
  // Live Drafting Atelier SVG Renderer (Top Plan View + True 1:1 Side Profile)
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

    // -------- Left Panel: Top Plan View --------
    const p1x = 24, p1y = 42, p1w = 370, p1h = 334;
    const topScale = 2.75; // fixed px/mm so 2-bolt, 3-bolt, and 4-bolt show true relative sizes!
    const topCx = p1x + p1w * 0.51;
    const topCy = p1y + p1h * 0.51;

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
    const dimRightX = Math.min(p1x + p1w - 22, xMaxPx + 28);
    const dimLeftX = Math.max(p1x + 56, xMinPx - 18);

    // Center crosshairs on each bolt hole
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

    // Pattern-specific bolt spacing annotations
    let patternCallouts = '';
    if (spec.cleatType === '2bolt') {
      const bx1 = tx(-7.0), bx2 = tx(7.0), by = ty(-12.5);
      patternCallouts = `
        <line x1="${bx1.toFixed(1)}" y1="${by.toFixed(1)}" x2="${bx2.toFixed(1)}" y2="${by.toFixed(1)}" stroke="${PINK}" stroke-width="1.2"/>
        <text x="${topCx.toFixed(1)}" y="${(by + 14).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="9" font-weight="700">14.0 mm</text>
      `;
    } else if (spec.cleatType === '3bolt') {
      const rx1 = tx(-16.5), rx2 = tx(16.5), ry = ty(-15.5);
      const fy = ty(16.5);
      patternCallouts = `
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${rx2.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${PINK}" stroke-width="1.1" stroke-dasharray="3 2"/>
        <text x="${topCx.toFixed(1)}" y="${(ry + 15).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.8" font-weight="700">33.0 mm</text>
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${topCx.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${dimLeftX.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${dimLeftX.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="1.2"/>
        <text x="${(dimLeftX - 6).toFixed(1)}" y="${((ry + fy) / 2 + 3).toFixed(1)}" text-anchor="end" fill="${TEAL}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">32.0 mm</text>
      `;
    } else {
      const fx1 = tx(-8.75), fx2 = tx(8.75), fy = ty(27.8);
      const rx1 = tx(-11.9), rx2 = tx(11.9), ry = ty(-27.8);
      patternCallouts = `
        <line x1="${fx1.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${fx2.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${PINK}" stroke-width="1.05" stroke-dasharray="3 2"/>
        <text x="${topCx.toFixed(1)}" y="${(fy + 14).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.4" font-weight="700">17.5</text>
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${rx2.toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${PINK}" stroke-width="1.05" stroke-dasharray="3 2"/>
        <text x="${topCx.toFixed(1)}" y="${(ry - 8).toFixed(1)}" text-anchor="middle" fill="${PINK}" font-family="'IBM Plex Mono', monospace" font-size="8.4" font-weight="700">23.8</text>
        <line x1="${rx1.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${fx1.toFixed(1)}" y1="${fy.toFixed(1)}" x2="${(dimLeftX - 3).toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="0.85" stroke-dasharray="2 2" opacity="0.7"/>
        <line x1="${dimLeftX.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${dimLeftX.toFixed(1)}" y2="${fy.toFixed(1)}" stroke="${TEAL}" stroke-width="1.2"/>
        <text x="${(dimLeftX - 6).toFixed(1)}" y="${(topCy + 3).toFixed(1)}" text-anchor="end" fill="${TEAL}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">55.6 mm</text>
      `;
    }

    // -------- Right Panel: True 1:1 Scale Side Profile (X = fore-aft length, Z = thickness) --------
    const p2x = 434, p2y = 104, p2w = 462, p2h = 208;
    const profScale = 3.2; // exact 1:1 aspect ratio (px/mm in both X and Z)
    const profCx = p2x + p2w / 2;
    const profBaseY = p2y + p2h * 0.62;

    const px1 = profCx - (spec.lengthMm / 2) * profScale;
    const px2 = profCx + (spec.lengthMm / 2) * profScale;
    const pzTop = profBaseY - spec.thicknessMm * profScale;

    // 1:1 grid every 20 mm horizontally and 10 mm vertically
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

    // Project bolt hole channels onto the side profile (along Y = fore-aft axis)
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
      <text x="${p1x + p1w / 2}" y="26" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11.5" font-weight="700" letter-spacing="0.04em">TOP PLAN VIEW — ${spec.preset.shortName.toUpperCase()}</text>
      <rect x="${p1x}" y="${p1y}" width="${p1w}" height="${p1h}" fill="${BG}" stroke="${INK}" stroke-width="1.5"/>

      <!-- Centerlines -->
      <line x1="${topCx.toFixed(1)}" y1="${p1y + 14}" x2="${topCx.toFixed(1)}" y2="${p1y + p1h - 16}" stroke="${GRID}" stroke-width="1" stroke-dasharray="5 3"/>
      <line x1="${p1x + 14}" y1="${topCy.toFixed(1)}" x2="${p1x + p1w - 14}" y2="${topCy.toFixed(1)}" stroke="${GRID}" stroke-width="1" stroke-dasharray="5 3"/>

      <!-- Shim solid with real through-holes (evenodd fill rule) -->
      <path d="${outerD} ${allHolesD}" fill="${PLUM_LIGHT}" fill-rule="evenodd" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>

      <!-- Hole center marks & pattern dimensions -->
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
      <text x="${topCx.toFixed(1)}" y="${(p1y + p1h - 10).toFixed(1)}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.5" font-weight="600">${spec.preset.boltLabel} · ${holeDesc}</text>

      <!-- PANEL 2: TRUE 1:1 SCALE SIDE PROFILE -->
      <text x="${p2x + p2w / 2}" y="${p2y - 14}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="11.5" font-weight="700" letter-spacing="0.04em">TRUE 1:1 SIDE PROFILE — ${thickStr} MM SHIM</text>
      <rect x="${p2x}" y="${p2y}" width="${p2w}" height="${p2h}" fill="${BG}" stroke="${INK}" stroke-width="1.4"/>

      <!-- 1:1 Grid -->
      ${p2Grid.join('')}

      <!-- Flat baseline Z = 0 -->
      <line x1="${p2x}" y1="${profBaseY.toFixed(1)}" x2="${p2x + p2w}" y2="${profBaseY.toFixed(1)}" stroke="${INK}" stroke-width="1.6"/>

      <!-- True 1:1 Shim Side Profile + dashed bolt passages -->
      <rect x="${px1.toFixed(1)}" y="${pzTop.toFixed(1)}" width="${(px2 - px1).toFixed(1)}" height="${(profBaseY - pzTop).toFixed(1)}" fill="${INK}" stroke="${INK}" stroke-width="1"/>
      ${profileChannels.join('')}

      <!-- Thickness callout (right side of profile) -->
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
      <text x="${W / 2}" y="${H - 12}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.6">
        SUGARMAG LEG LENGTH SHIM // ${spec.preset.shortName.toUpperCase()} (${spec.preset.dimSummary}) · ${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} × ${thickStr} mm · ${spec.preset.boltLabel} HARDWARE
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

  // Expose core math & STL builder for automated verification
  window.SugarMagShimGen = {
    CLEAT_PRESETS,
    computeShimSpec,
    buildShimTriangles,
    generateSTLBuffer,
    polygonSignedArea,
  };

  function initUI() {
    const svgEl = document.getElementById('shimLiveSvg');
    if (!svgEl) return;

    const thickRange = document.getElementById('sgThickRange');
    const thickInput = document.getElementById('sgThickInput');
    const thickVal = document.getElementById('sgThickVal');
    const boltHint = document.getElementById('sgBoltHint');
    const holeStyleSel = document.getElementById('sgHoleStyle');
    const clearanceSel = document.getElementById('sgClearance');
    const sizePresetSel = document.getElementById('sgSizePreset');
    const patternNote = document.getElementById('sgPatternNote');
    const statusEl = document.getElementById('sgStatus');
    const barTitle = document.getElementById('sgBarTitle');
    const specPattern = document.getElementById('sgSpecPattern');
    const specThick = document.getElementById('sgSpecThick');
    const specFootprint = document.getElementById('sgSpecFootprint');
    const specBolts = document.getElementById('sgSpecBolts');

    let cleatType = '3bolt';

    const readParams = () => ({
      cleatType,
      thicknessMm: parseFloat(thickInput.value) || parseFloat(thickRange.value) || 3.0,
      holeStyle: holeStyleSel.value,
      clearanceMm: parseFloat(clearanceSel.value),
      sizePreset: sizePresetSel.value,
    });

    const update = () => {
      const spec = computeShimSpec(readParams());
      const tStr = spec.thicknessMm.toFixed(1);
      thickVal.textContent = `${tStr} mm`;
      boltHint.textContent = `Rec. ${spec.preset.boltLabel} × ${spec.minBoltLenMm} mm bolts`;
      patternNote.innerHTML = `<strong>${spec.preset.displayName}:</strong> ${spec.preset.note}`;

      specPattern.textContent = `${spec.preset.shortName} (${spec.preset.boltLabel})`;
      specThick.textContent = `${tStr} mm`;
      specFootprint.textContent = `${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm`;
      specBolts.textContent = `${spec.preset.boltLabel} × ${spec.minBoltLenMm} mm (+${tStr} mm)`;
      barTitle.textContent = `LIVE CAD // ${spec.preset.shortName.toUpperCase()} · ${tStr} MM SHIM`;

      renderLiveSVG(svgEl, spec);
      return spec;
    };

    document.querySelectorAll('[data-cleat-type]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cleatType = btn.dataset.cleatType;
        document.querySelectorAll('[data-cleat-type]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        update();
      });
    });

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
      el.addEventListener('change', update);
    });

    let statusTimer = null;
    const triggerDownload = (testSlice) => {
      const spec = update();
      const h = testSlice ? 0.4 : spec.thicknessMm;
      const buf = generateSTLBuffer(spec, h);
      const tTag = h.toFixed(1).replace('.', 'p');
      const suffix = testSlice ? '_TEST_0p4mm' : `_${tTag}mm`;
      const fname = `sugarmag_shim_${spec.cleatType}_${spec.holeStyle}${suffix}.stl`;
      downloadArrayBuffer(buf, fname);
      if (statusEl) {
        statusEl.hidden = false;
        statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, watertight manifold binary STL).`;
        if (statusTimer) clearTimeout(statusTimer);
        statusTimer = setTimeout(() => { statusEl.hidden = true; }, 4500);
      }
    };

    document.getElementById('sgDlShim')?.addEventListener('click', () => triggerDownload(false));
    document.getElementById('sgDlTest')?.addEventListener('click', () => triggerDownload(true));

    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})();
