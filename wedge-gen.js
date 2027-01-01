(() => {
  'use strict';

  const REF_EU = 44.5;
  const REF_W = 93.35;
  const REF_L = 114.76;
  const QR_BASE_URL = 'HTTPS://SUGARMAGBIKE.COM/V#';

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

  // Compact angle for printed label & URL: 1.0 -> "1", 1.5 -> "1.5", 0.75 -> "0.75"
  function fmtCompactNum(val) {
    const r = Math.round(val * 100) / 100;
    return String(r);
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
    const widthFit = params.widthFit === 'narrow' || params.widthFit === 'wide' ? params.widthFit : 'standard';
    const widthMult = widthFit === 'narrow' ? 0.94 : widthFit === 'wide' ? 1.06 : 1.0;
    const autoWidthMm = (REF_W + (eu - REF_EU) * 1.80) * widthMult;
    const customW = Number(params.customWidthMm);
    const hasCustomWidth = customW > 40 && customW <= 140;
    const widthMm = hasCustomWidth ? customW : autoWidthMm;
    const minThickMm = Math.max(0.12, Math.min(1.5, Number(params.minThickMm) || 0.20));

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
      hasCustomWidth,
      customWidthMm: hasCustomWidth ? customW : 0,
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
  // Compact Uppercase QR URL Codec (HTTPS://SUGARMAGBIKE.COM/V#<ST><ang>-<eu>[-<w>[-<minT>]])
  // Uses QR Alphanumeric + 1-byte '#' mixed mode so every wedge fits in
  // QR Version 2 (25x25 modules, ~1.04 mm/module on EU 44.5).
  // ==========================================================================
  function encodeWedgeCode(spec, side) {
    const sideChar = side === 'left' ? 'L' : side === 'right' ? 'R' : 'B';
    const typeChar = spec.type === 'valgus' ? 'G' : 'V';
    const angStr = fmtCompactNum(spec.angleDeg);
    const euStr = fmtCompactNum(spec.eu);
    let widthCode = spec.widthFit === 'narrow' ? 'N' : spec.widthFit === 'wide' ? 'W' : 'S';
    if (spec.hasCustomWidth && Math.abs(spec.widthMm - spec.autoWidthMm) > 0.15) {
      widthCode = fmtCompactNum(Math.round(spec.widthMm * 10) / 10);
    }
    const hasCustomMinT = Math.abs(spec.minThickMm - 0.20) > 0.005;
    const parts = [`${sideChar}${typeChar}${angStr}`, euStr];
    if (widthCode !== 'S' || hasCustomMinT) {
      parts.push(widthCode);
    }
    if (hasCustomMinT) {
      parts.push(fmtCompactNum(spec.minThickMm));
    }
    return parts.join('-');
  }

  function decodeWedgeCode(raw) {
    if (!raw || typeof raw !== 'string') return null;
    let s = raw.trim();
    if (s.startsWith('#')) s = s.slice(1);
    if (s.startsWith('w=')) s = s.slice(2);
    try { s = decodeURIComponent(s); } catch (_) { /* keep raw */ }

    const parts = s.split('-').map((p) => p.trim());
    if (parts.length < 2 || parts[0].length < 3) return null;

    const sc = parts[0][0].toUpperCase();
    const side = sc === 'L' ? 'left' : sc === 'R' ? 'right' : sc === 'B' ? 'both' : null;
    if (!side) return null;

    const tc = parts[0][1].toUpperCase();
    const type = tc === 'G' ? 'valgus' : tc === 'V' ? 'varus' : null;
    if (!type) return null;

    const angleDeg = parseFloat(parts[0].slice(2));
    const eu = parseFloat(parts[1]);
    if (!Number.isFinite(angleDeg) || angleDeg < 0.2 || angleDeg > 5.0) return null;
    if (!Number.isFinite(eu) || eu < 35 || eu > 50) return null;

    let widthFit = 'standard';
    let customWidthMm = 0;
    const wt = String(parts[2] || 'S').toUpperCase();
    if (wt === 'N') widthFit = 'narrow';
    else if (wt === 'W') widthFit = 'wide';
    else if (wt === 'S' || wt === '') widthFit = 'standard';
    else {
      const cw = parseFloat(wt);
      if (Number.isFinite(cw) && cw > 40 && cw <= 140) {
        customWidthMm = cw;
      }
    }

    let minThickMm = 0.20;
    if (parts[3]) {
      const mt = parseFloat(parts[3]);
      if (Number.isFinite(mt) && mt >= 0.12 && mt <= 1.5) {
        minThickMm = mt;
      }
    }

    return {
      side,
      type,
      angleDeg,
      eu,
      widthFit,
      customWidthMm,
      minThickMm,
      code: s,
    };
  }

  function buildWedgeQrUrl(spec, side) {
    return QR_BASE_URL + encodeWedgeCode(spec, side);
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
  // Crisp Proportional 7-Row Pixel Font (designed for 0.4 mm FDM nozzle clarity)
  // ==========================================================================
  const FONT_7 = {
    ' ': ['00', '00', '00', '00', '00', '00', '00'],
    'A': ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
    'B': ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
    'C': ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
    'D': ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
    'E': ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
    'F': ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
    'G': ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
    'H': ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
    'I': ['111', '010', '010', '010', '010', '010', '111'],
    'L': ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
    'M': ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
    'N': ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
    'O': ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
    'P': ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
    'R': ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
    'S': ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
    'T': ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
    'U': ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
    'V': ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
    'W': ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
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
    '+': ['00000', '00100', '00100', '11111', '00100', '00100', '00000'],
    '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
    '.': ['00', '00', '00', '00', '00', '11', '11'],
    '°': ['010', '101', '010', '000', '000', '000', '000'],
  };

  function rasterizeTextLines(lines) {
    const lineBitmaps = lines.map((line) => {
      const upper = String(line).toUpperCase();
      const rows = Array.from({ length: 7 }, () => []);
      for (let i = 0; i < upper.length; i++) {
        const ch = upper[i];
        const glyph = FONT_7[ch] || FONT_7[' '];
        if (i > 0) {
          for (let r = 0; r < 7; r++) rows[r].push(0);
        }
        for (let r = 0; r < 7; r++) {
          for (let c = 0; c < glyph[r].length; c++) {
            rows[r].push(glyph[r][c] === '1' ? 1 : 0);
          }
        }
      }
      return { width: rows[0].length, rows };
    });

    const maxW = Math.max(1, ...lineBitmaps.map((b) => b.width));
    const gapRows = 3;
    const totalH = lineBitmaps.length * 7 + (lineBitmaps.length - 1) * gapRows;
    const grid = Array.from({ length: totalH }, () => new Uint8Array(maxW));

    let curR = 0;
    for (const lb of lineBitmaps) {
      const padLeft = Math.floor((maxW - lb.width) / 2);
      for (let r = 0; r < 7; r++) {
        for (let c = 0; c < lb.width; c++) {
          grid[curR + r][padLeft + c] = lb.rows[r][c];
        }
      }
      curR += 7 + gapRows;
    }
    return { rows: totalH, cols: maxW, grid };
  }

  // ==========================================================================
  // Exact Horizontal Span of Any Simple Polygon at Given Y (for Safe Pocket Fitting)
  // ==========================================================================
  function polygonXSpanAtY(pts, y) {
    const xs = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      if ((a[1] <= y && b[1] > y) || (b[1] <= y && a[1] > y)) {
        const t = (y - a[1]) / (b[1] - a[1]);
        xs.push(a[0] + t * (b[0] - a[0]));
      }
    }
    if (xs.length < 2) return null;
    xs.sort((u, v) => u - v);
    return [xs[0], xs[xs.length - 1]];
  }

  function polygonSafeXSpanInYRange(pts, y0, y1, margin) {
    let minRight = Infinity;
    let maxLeft = -Infinity;
    const samples = 12;
    for (let s = 0; s <= samples; s++) {
      const y = y0 + ((y1 - y0) * s) / samples;
      const span = polygonXSpanAtY(pts, y);
      if (!span) return null;
      if (span[0] > maxLeft) maxLeft = span[0];
      if (span[1] < minRight) minRight = span[1];
    }
    const left = maxLeft + margin;
    const right = minRight - margin;
    if (right <= left + 4) return null;
    return [left, right];
  }

  function zAtWorldX(spec, side, worldX, xShift) {
    const localX = side === 'right' ? (worldX - xShift) : -(worldX - xShift);
    if (spec.type === 'varus') {
      return Math.max(spec.minThickMm, spec.minThickMm + (spec.xMax - localX) * spec.tanA);
    }
    return Math.max(spec.minThickMm, spec.minThickMm + (localX - spec.xMin) * spec.tanA);
  }

  function getContour2D(spec, side, xShift = 0) {
    if (side === 'right') {
      return spec.rightPts.map(([x, y]) => [x + xShift, y]);
    }
    // Mirror X and reverse order to preserve strict CCW winding
    return spec.rightPts.slice().reverse().map(([x, y]) => [-x + xShift, y]);
  }

  function buildLabelTextLines(spec, side) {
    const sideWord = side === 'left' ? 'LEFT' : 'RIGHT';
    const sign = spec.type === 'varus' ? '+' : '-';
    const angStr = fmtCompactNum(spec.angleDeg);
    const typeWord = spec.type === 'varus' ? 'VARUS' : 'VALGUS';
    const euStr = fmtCompactNum(spec.eu);
    return [
      `${sideWord} ${sign}${angStr}°`,
      typeWord,
      `EU ${euStr}`,
    ];
  }

  // Compute safe world-space placement of the Text Pocket and QR Pocket on the thicker half
  function computeLabelLayout(spec, side, xShift = 0) {
    const qrMod = getQrEncoder();
    if (!qrMod) throw new Error('SugarMagQR encoder (qr.js) is required for labeled 3MF export.');

    const pts2d = getContour2D(spec, side, xShift);
    const url = buildWedgeQrUrl(spec, side);
    const qr = qrMod.encode(url);
    const textLines = buildLabelTextLines(spec, side);
    const textBmp = rasterizeTextLines(textLines);

    // Which world-X side is thicker for this (side, type)?
    // Right foot: varus = thick on -X (medial), valgus = thick on +X (lateral).
    // Left foot (mirrored X): varus = thick on +X (medial), valgus = thick on -X (lateral).
    const thickIsNegX = (side === 'right') ? (spec.type === 'varus') : (spec.type === 'valgus');

    const edgeMargin = 4.2; // mm from outer forefoot contour (also serves as QR quiet zone!)
    const pad = 0.7; // mm flat margin frame inside rectangular hole around grid

    // 1. Place QR Code Pocket in lower-mid wide zone (y ~ 28%..56% of length)
    const qrYCenter = spec.lengthMm * 0.415;
    const desiredQrSide = Math.min(26.5, Math.max(19.5, Math.min(spec.widthMm * 0.275, spec.lengthMm * 0.235)));
    const qrY0Init = qrYCenter - desiredQrSide / 2 - pad;
    const qrY1Init = qrYCenter + desiredQrSide / 2 + pad;
    const qrSpan = polygonSafeXSpanInYRange(pts2d, qrY0Init, qrY1Init, edgeMargin);
    if (!qrSpan) throw new Error('Forefoot contour too narrow for QR pocket.');

    // Constrain QR pocket into the thicker half (stopping near centerline so z stays plenty thick)
    const centerLimitX = xShift + (thickIsNegX ? spec.widthMm * 0.04 : -spec.widthMm * 0.04);
    const availQrW = thickIsNegX
      ? Math.max(18, Math.min(qrSpan[1], centerLimitX) - qrSpan[0])
      : Math.max(18, qrSpan[1] - Math.max(qrSpan[0], centerLimitX));
    const qrGridSide = Math.min(desiredQrSide, availQrW - 2 * pad);
    const qrCell = qrGridSide / qr.size;
    const qrHoleW = qrGridSide + 2 * pad;
    const qrHoleH = qrGridSide + 2 * pad;

    // Position QR close to the thick edge (with clean edgeMargin)
    const qrWx0 = thickIsNegX ? (qrSpan[0] + 1.0) : (qrSpan[1] - 1.0 - qrHoleW);
    const qrWx1 = qrWx0 + qrHoleW;
    const qrWy0 = qrYCenter - qrHoleH / 2;
    const qrWy1 = qrYCenter + qrHoleH / 2;

    // 2. Place Label Text Pocket cleanly ABOVE the QR pocket (gap >= 3.2 mm)
    const pocketGap = 3.2;
    const textMinY = qrWy1 + pocketGap;
    const textMaxY = spec.lengthMm * 0.85;
    const textAvailH = Math.max(12, textMaxY - textMinY);

    // Estimate target text box height to sample polygon span safely
    const probeSpan = polygonSafeXSpanInYRange(pts2d, textMinY, Math.min(textMaxY, textMinY + 20), edgeMargin);
    if (!probeSpan) throw new Error('Forefoot contour too narrow for text pocket.');

    const textCenterLimitX = xShift + (thickIsNegX ? spec.widthMm * 0.08 : -spec.widthMm * 0.08);
    const maxTextAvailW = thickIsNegX
      ? Math.max(16, Math.min(probeSpan[1], textCenterLimitX) - probeSpan[0])
      : Math.max(16, probeSpan[1] - Math.max(probeSpan[0], textCenterLimitX));

    // Target crisp stroke width ~0.58-0.72 mm, clamped to fit both width and height
    const maxPxByW = (maxTextAvailW - 2 * pad) / textBmp.cols;
    const maxPxByH = (Math.min(textAvailH, 21.5) - 2 * pad) / textBmp.rows;
    const textPx = Math.min(0.72, maxPxByW, maxPxByH);
    const textGridW = textPx * textBmp.cols;
    const textGridH = textPx * textBmp.rows;
    const textHoleW = textGridW + 2 * pad;
    const textHoleH = textGridH + 2 * pad;

    const textWy0 = textMinY;
    const textWy1 = textWy0 + textHoleH;

    // Re-sample exact span over [textWy0, textWy1] to guarantee zero clipping
    const exactTextSpan = polygonSafeXSpanInYRange(pts2d, textWy0, textWy1, edgeMargin) || probeSpan;
    let textWx0, textWx1;
    if (thickIsNegX) {
      // Align horizontally near the QR pocket center, clamped inside [exactTextSpan[0], exactTextSpan[1]]
      const qrCx = (qrWx0 + qrWx1) / 2;
      textWx0 = Math.max(exactTextSpan[0], Math.min(exactTextSpan[1] - textHoleW, qrCx - textHoleW / 2));
      textWx1 = textWx0 + textHoleW;
    } else {
      const qrCx = (qrWx0 + qrWx1) / 2;
      textWx1 = Math.min(exactTextSpan[1], Math.max(exactTextSpan[0] + textHoleW, qrCx + textHoleW / 2));
      textWx0 = textWx1 - textHoleW;
    }

    // 3. Compute safe flush inlay depth so it NEVER pokes through the sloped top face.
    // Target 0.20 mm (exact 1 layer on standard 0.20 mm initial layer height -> zero Layer-2 color swap!),
    // dynamically clamped to <= 48% of localMinZ (min 0.16 mm) on ultra-thin 0.5° wedges.
    const zCorners = [
      zAtWorldX(spec, side, qrWx0, xShift),
      zAtWorldX(spec, side, qrWx1, xShift),
      zAtWorldX(spec, side, textWx0, xShift),
      zAtWorldX(spec, side, textWx1, xShift),
    ];
    const localMinZ = Math.min(...zCorners);
    const maxSafeDepth = Math.floor((localMinZ * 0.48) / 0.04) * 0.04;
    const inlayDepth = Math.max(0.16, Math.min(0.20, Math.min(localMinZ * 0.55, maxSafeDepth || 0.16)));

    return {
      side,
      url,
      qr,
      textLines,
      textBmp,
      inlayDepth: Math.round(inlayDepth * 1000) / 1000,
      localMinZ,
      qrCellMm: qrCell,
      textPxMm: textPx,
      qrPocket: {
        wx0: qrWx0, wx1: qrWx1, wy0: qrWy0, wy1: qrWy1,
        gx0: qrWx0 + pad, gx1: qrWx1 - pad, gy0: qrWy0 + pad, gy1: qrWy1 - pad,
        rows: qr.size, cols: qr.size, readGrid: qr.modules,
      },
      textPocket: {
        wx0: textWx0, wx1: textWx1, wy0: textWy0, wy1: textWy1,
        gx0: textWx0 + pad, gx1: textWx1 - pad, gy0: textWy0 + pad, gy1: textWy1 - pad,
        rows: textBmp.rows, cols: textBmp.cols, readGrid: textBmp.grid,
      },
    };
  }

  // ==========================================================================
  // Exact 2D Ear-Clipping Triangulator (supports bridge-spliced polygons with holes)
  // ==========================================================================
  function cross2(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  }

  function samePt2(a, b) {
    return Math.abs(a[0] - b[0]) < 1e-7 && Math.abs(a[1] - b[1]) < 1e-7;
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
    let guard = n * n + 20;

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
          const pk = pts[k];
          // Skip bridge-duplicate vertices coincident with triangle corners
          if (samePt2(pk, a) || samePt2(pk, b) || samePt2(pk, c)) continue;
          if (pointInTriangle(pk, a, b, c)) {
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
      const [i0, i1, i2] = idx;
      if (cross2(pts[i0], pts[i1], pts[i2]) > 1e-12) {
        tris.push([i0, i1, i2]);
      }
    }
    return tris;
  }

  // Eberly's exact bridge-edge hole removal: splices CW holes into a CCW outer loop
  function spliceHolesIntoCCW(outerPts, cwHoles) {
    let poly = outerPts.slice();
    // Process holes from rightmost max-X to leftmost max-X
    const sorted = cwHoles.map((h) => {
      let maxIdx = 0;
      for (let i = 1; i < h.length; i++) {
        if (h[i][0] > h[maxIdx][0] || (h[i][0] === h[maxIdx][0] && h[i][1] > h[maxIdx][1])) {
          maxIdx = i;
        }
      }
      return { pts: h, maxIdx, maxX: h[maxIdx][0] };
    }).sort((a, b) => b.maxX - a.maxX);

    for (const hole of sorted) {
      const M = hole.pts[hole.maxIdx];
      const mx = M[0], my = M[1];
      const n = poly.length;

      // Cast +X ray from M to find closest visible edge intersection I = (ix, my)
      let bestIx = Infinity;
      let bestEdgeIdx = -1;
      for (let i = 0; i < n; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % n];
        // Only consider edges crossing y = my going upward (interior is to the left of CCW edge -> +X hits upward edge!)
        if (a[1] <= my && b[1] > my) {
          const t = (my - a[1]) / (b[1] - a[1]);
          const ix = a[0] + t * (b[0] - a[0]);
          if (ix > mx + 1e-9 && ix < bestIx) {
            bestIx = ix;
            bestEdgeIdx = i;
          }
        }
      }

      if (bestEdgeIdx < 0) {
        throw new Error('Failed to find visible bridge edge for pocket hole.');
      }

      const ea = poly[bestEdgeIdx];
      const eb = poly[(bestEdgeIdx + 1) % n];
      const I = [bestIx, my];
      // Pick endpoint with larger X (or exact vertex if hit directly)
      let pIdx = (ea[0] >= eb[0]) ? bestEdgeIdx : ((bestEdgeIdx + 1) % n);
      if (samePt2(ea, I)) pIdx = bestEdgeIdx;
      else if (samePt2(eb, I)) pIdx = (bestEdgeIdx + 1) % n;

      let P = poly[pIdx];
      // Check if any reflex vertex of poly lies strictly inside triangle (M, I, P)
      const triArea = cross2(M, I, P);
      if (Math.abs(triArea) > 1e-9) {
        const triA = triArea > 0 ? M : M;
        const triB = triArea > 0 ? I : P;
        const triC = triArea > 0 ? P : I;
        let bestAngle = Infinity;
        let bestDist = Infinity;
        let overrideIdx = -1;
        for (let i = 0; i < n; i++) {
          if (i === pIdx) continue;
          const vPrev = poly[(i - 1 + n) % n];
          const vCurr = poly[i];
          const vNext = poly[(i + 1) % n];
          if (samePt2(vCurr, M) || samePt2(vCurr, P)) continue;
          if (cross2(vPrev, vCurr, vNext) >= 0) continue; // only reflex vertices can obstruct
          if (pointInTriangle(vCurr, triA, triB, triC)) {
            const ang = Math.abs(Math.atan2(vCurr[1] - my, vCurr[0] - mx));
            const dist = Math.hypot(vCurr[0] - mx, vCurr[1] - my);
            if (ang < bestAngle - 1e-9 || (Math.abs(ang - bestAngle) <= 1e-9 && dist < bestDist)) {
              bestAngle = ang;
              bestDist = dist;
              overrideIdx = i;
            }
          }
        }
        if (overrideIdx >= 0) {
          pIdx = overrideIdx;
          P = poly[pIdx];
        }
      }

      // Rotate CW hole to start at M
      const hLen = hole.pts.length;
      const hRot = [];
      for (let k = 0; k < hLen; k++) {
        hRot.push(hole.pts[(hole.maxIdx + k) % hLen]);
      }

      // Splice: ... -> P -> M -> hRot[1..hLen-1] -> M -> P -> ...
      const nextPoly = [];
      for (let i = 0; i <= pIdx; i++) nextPoly.push(poly[i]);
      for (let k = 0; k < hLen; k++) nextPoly.push(hRot[k]);
      nextPoly.push(M);
      nextPoly.push(P);
      for (let i = pIdx + 1; i < n; i++) nextPoly.push(poly[i]);
      poly = nextPoly;
    }

    return poly;
  }

  // ==========================================================================
  // Exact Watertight 2-Manifold Pocket Mesh Builder (Zero Non-Manifold Edges!)
  // ==========================================================================
  function appendPocketMeshes(pocket, inlayDepth, bodyTris, inlayTris) {
    const { wx0, wx1, wy0, wy1, gx0, gx1, gy0, gy1, rows, cols, readGrid } = pocket;
    const cellW = (gx1 - gx0) / cols;
    const cellH = (gy1 - gy0) / rows;
    const delta = Math.min(cellW, cellH) * 0.03; // ~0.018-0.025 mm checkerboard micro-chamfer

    // Map reading-order bitmap (r=0 top, c=0 left in bottom view) to world-XY grid (j=0..rows-1 +Y, i=0..cols-1 +X).
    // Viewing Z=0 from -Z looking +Z (180° around Y axis): X' = -X, Y' = +Y -> c=0 maps to i=cols-1, r=0 maps to j=rows-1!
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

    // Helper: emit a convex CCW polygon cap at z with normal +Z (if flipCW=false) or -Z (if flipCW=true)
    const emitConvexCap = (out, poly2d, z, flipCW) => {
      const v0 = pt(poly2d[0][0], poly2d[0][1], z);
      for (let k = 1; k < poly2d.length - 1; k++) {
        const v1 = pt(poly2d[k][0], poly2d[k][1], z);
        const v2 = pt(poly2d[k + 1][0], poly2d[k + 1][1], z);
        if (flipCW) out.push([v0, v2, v1]);
        else out.push([v0, v1, v2]);
      }
    };

    // 1. Margin ring connecting 4-corner outer hole [wx0,wx1]x[wy0,wy1] to inner grid perimeter [gx0,gx1]x[gy0,gy1]
    // All at Z=0, normal -Z (CW winding), zero T-junctions!
    const cBL = [wx0, wy0], cBR = [wx1, wy0], cTR = [wx1, wy1], cTL = [wx0, wy1];
    const gx = (i) => gx0 + i * cellW;
    const gy = (j) => gy0 + j * cellH;

    // Bottom strip (cBL -> cBR to inner bottom edge j=0)
    const midI = Math.floor(cols / 2);
    for (let i = 0; i < midI; i++) {
      // CCW would be (cBL, [gx(i+1),gy0], [gx(i),gy0]) -> CW for -Z: (cBL, [gx(i),gy0], [gx(i+1),gy0])
      bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx(i), gy0, 0), pt(gx(i + 1), gy0, 0)]);
    }
    bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx(midI), gy0, 0), pt(cBR[0], cBR[1], 0)]);
    for (let i = midI; i < cols; i++) {
      bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx(i), gy0, 0), pt(gx(i + 1), gy0, 0)]);
    }

    // Top strip (cTL -> cTR to inner top edge j=rows)
    for (let i = 0; i < midI; i++) {
      bodyTris.push([pt(cTL[0], cTL[1], 0), pt(gx(i + 1), gy1, 0), pt(gx(i), gy1, 0)]);
    }
    bodyTris.push([pt(cTL[0], cTL[1], 0), pt(cTR[0], cTR[1], 0), pt(gx(midI), gy1, 0)]);
    for (let i = midI; i < cols; i++) {
      bodyTris.push([pt(cTR[0], cTR[1], 0), pt(gx(i + 1), gy1, 0), pt(gx(i), gy1, 0)]);
    }

    // Left strip (cBL -> cTL to inner left edge i=0)
    const midJ = Math.floor(rows / 2);
    for (let j = 0; j < midJ; j++) {
      bodyTris.push([pt(cBL[0], cBL[1], 0), pt(gx0, gy(j + 1), 0), pt(gx0, gy(j), 0)]);
    }
    bodyTris.push([pt(cBL[0], cBL[1], 0), pt(cTL[0], cTL[1], 0), pt(gx0, gy(midJ), 0)]);
    for (let j = midJ; j < rows; j++) {
      bodyTris.push([pt(cTL[0], cTL[1], 0), pt(gx0, gy(j + 1), 0), pt(gx0, gy(j), 0)]);
    }

    // Right strip (cBR -> cTR to inner right edge i=cols)
    for (let j = 0; j < midJ; j++) {
      bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx1, gy(j), 0), pt(gx1, gy(j + 1), 0)]);
    }
    bodyTris.push([pt(cBR[0], cBR[1], 0), pt(gx1, gy(midJ), 0), pt(cTR[0], cTR[1], 0)]);
    for (let j = midJ; j < rows; j++) {
      bodyTris.push([pt(cTR[0], cTR[1], 0), pt(gx1, gy(j), 0), pt(gx1, gy(j + 1), 0)]);
    }

    // 2. Detect interior checkerboard vertices (1..rows-1, 1..cols-1)
    const isChecker = Array.from({ length: rows + 1 }, () => new Uint8Array(cols + 1));
    for (let vj = 1; vj < rows; vj++) {
      for (let vi = 1; vi < cols; vi++) {
        const sw = grid[vj - 1][vi - 1];
        const se = grid[vj - 1][vi];
        const nw = grid[vj][vi - 1];
        const ne = grid[vj][vi];
        if ((sw && ne && !nw && !se) || (nw && se && !sw && !ne)) {
          isChecker[vj][vi] = 1;
          // Emit the micro-diamond at Z=0 on Wedge Body (normal -Z, CW)
          const vx = gx(vi), vy = gy(vj);
          const E = [vx + delta, vy];
          const N = [vx, vy + delta];
          const W = [vx - delta, vy];
          const S = [vx, vy - delta];
          emitConvexCap(bodyTris, [E, N, W, S], 0, true);
        }
      }
    }

    // 3. Emit every grid cell (with exact micro-chamfered corners at checkerboard vertices)
    const emitWall = (a, b) => {
      // Edge A->B is a CCW edge of a TRUE cell bordering FALSE.
      // Inlay outward normal = (B-A) x (+Z) -> tris (A0, B0, B1) and (A0, B1, A1).
      // Body cavity normal = opposite -> tris (A0, B1, B0) and (A0, A1, B1).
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

        // Build CCW polygon vertices of cell (j, i), splitting any checkerboard corner into 2 chamfer points
        const poly = [];
        // BL corner (vj=j, vi=i) -> NE cell of vertex (j, i) -> chamfer [N, E]
        const chkBL = isChecker[j][i] === 1;
        if (chkBL) poly.push([x0, y0 + delta], [x0 + delta, y0]);
        else poly.push([x0, y0]);

        // BR corner (vj=j, vi=i+1) -> NW cell of vertex (j, i+1) -> chamfer [W, N]
        const chkBR = isChecker[j][i + 1] === 1;
        if (chkBR) poly.push([x1 - delta, y0], [x1, y0 + delta]);
        else poly.push([x1, y0]);

        // TR corner (vj=j+1, vi=i+1) -> SW cell of vertex (j+1, i+1) -> chamfer [S, W]
        const chkTR = isChecker[j + 1][i + 1] === 1;
        if (chkTR) poly.push([x1, y1 - delta], [x1 - delta, y1]);
        else poly.push([x1, y1]);

        // TL corner (vj=j+1, vi=i) -> SE cell of vertex (j+1, i) -> chamfer [E, S]
        const chkTL = isChecker[j + 1][i] === 1;
        if (chkTL) poly.push([x0 + delta, y1], [x0, y1 - delta]);
        else poly.push([x0, y1]);

        if (!val) {
          // Flat FALSE cell at Z=0 on Wedge Body (normal -Z -> CW)
          emitConvexCap(bodyTris, poly, 0, true);
        } else {
          // TRUE cell:
          // - Wedge Body gets recessed ceiling at Z = inlayDepth (normal -Z -> CW)
          // - Inlay gets bottom at Z = 0 (normal -Z -> CW) and top at Z = inlayDepth (normal +Z -> CCW)
          emitConvexCap(bodyTris, poly, inlayDepth, true);
          emitConvexCap(inlayTris, poly, 0, true);
          emitConvexCap(inlayTris, poly, inlayDepth, false);

          // Vertical walls along all 4 cardinal sides bordering FALSE + any checkerboard chamfer edges!
          // Bottom edge (between BL-end and BR-start)
          const blEnd = chkBL ? [x0 + delta, y0] : [x0, y0];
          const brStart = chkBR ? [x1 - delta, y0] : [x1, y0];
          if (!isTrue(j - 1, i)) emitWall(blEnd, brStart);

          // BR chamfer wall (always borders FALSE diamond!)
          if (chkBR) emitWall([x1 - delta, y0], [x1, y0 + delta]);

          // Right edge
          const brEnd = chkBR ? [x1, y0 + delta] : [x1, y0];
          const trStart = chkTR ? [x1, y1 - delta] : [x1, y1];
          if (!isTrue(j, i + 1)) emitWall(brEnd, trStart);

          // TR chamfer wall
          if (chkTR) emitWall([x1, y1 - delta], [x1 - delta, y1]);

          // Top edge
          const trEnd = chkTR ? [x1 - delta, y1] : [x1, y1];
          const tlStart = chkTL ? [x0 + delta, y1] : [x0, y1];
          if (!isTrue(j + 1, i)) emitWall(trEnd, tlStart);

          // TL chamfer wall
          if (chkTL) emitWall([x0 + delta, y1], [x0, y1 - delta]);

          // Left edge
          const tlEnd = chkTL ? [x0, y1 - delta] : [x0, y1];
          const blStart = chkBL ? [x0, y0 + delta] : [x0, y0];
          if (!isTrue(j, i - 1)) emitWall(tlEnd, blStart);

          // BL chamfer wall
          if (chkBL) emitWall([x0, y0 + delta], [x0 + delta, y0]);
        }
      }
    }
  }

  // Build watertight 2-part labeled wedge meshes: { bodyTris, inlayTris, layout }
  function buildLabeledWedgeMeshes(spec, side, xShift = 0) {
    const pts2d = getContour2D(spec, side, xShift);
    const n = pts2d.length;
    const layout = computeLabelLayout(spec, side, xShift);

    const bot = new Array(n);
    const top = new Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = pts2d[i];
      const z = zAtWorldX(spec, side, x, xShift);
      bot[i] = [x, y, 0.0];
      top[i] = [x, y, z];
    }

    const bodyTris = [];
    const inlayTris = [];

    // 1. Sloped top cap (smooth, completely unmodified — CCW for +Z normal)
    const topCapTris = earClipCCW(pts2d);
    for (const [i, j, k] of topCapTris) {
      bodyTris.push([top[i], top[j], top[k]]);
    }

    // 2. Perimeter side walls (outward normals)
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      bodyTris.push([bot[i], bot[next], top[next]]);
      bodyTris.push([bot[i], top[next], top[i]]);
    }

    // 3. Outer bottom cap at Z=0 with TWO 4-corner CW rectangular holes cut out
    const makeCwRect = (p) => [
      [p.wx0, p.wy1],
      [p.wx1, p.wy1],
      [p.wx1, p.wy0],
      [p.wx0, p.wy0],
    ];
    const splicedBottom = spliceHolesIntoCCW(pts2d, [
      makeCwRect(layout.textPocket),
      makeCwRect(layout.qrPocket),
    ]);
    const botCapTris = earClipCCW(splicedBottom);
    for (const [i, j, k] of botCapTris) {
      const a = splicedBottom[i], b = splicedBottom[j], c = splicedBottom[k];
      // Reversed (CW) for outward normal (0, 0, -1)
      bodyTris.push([[a[0], a[1], 0], [c[0], c[1], 0], [b[0], b[1], 0]]);
    }

    // 4. Exact watertight grid + margin fans for both Text Pocket and QR Pocket
    appendPocketMeshes(layout.textPocket, layout.inlayDepth, bodyTris, inlayTris);
    appendPocketMeshes(layout.qrPocket, layout.inlayDepth, bodyTris, inlayTris);

    return { bodyTris, inlayTris, layout };
  }

  // ==========================================================================
  // Manifold Binary STL Builder (planar bottom Z=0 + sloped top + side walls)
  // ==========================================================================
  function buildSingleWedgeTriangles(spec, side, xShift = 0) {
    const pts2d = getContour2D(spec, side, xShift);
    const n = pts2d.length;
    const bot = new Array(n);
    const top = new Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = pts2d[i];
      const z = zAtWorldX(spec, side, x, xShift);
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

      // Local File Header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          // version needed
      lv.setUint16(6, 0x0800, true);      // UTF-8 flag
      lv.setUint16(8, 0, true);           // method 0 = STORE
      lv.setUint16(10, 0, true);          // mod time
      lv.setUint16(12, 0x5821, true);     // mod date
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      parts.push(lh, dataBytes);

      // Central Directory Header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);          // version made by
      cv.setUint16(6, 20, true);          // version needed
      cv.setUint16(8, 0x0800, true);      // UTF-8 flag
      cv.setUint16(10, 0, true);          // STORE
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

    // End of Central Directory Record (22 bytes)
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

    const totalLen = centralStart + centralSize + 22;
    const out = new Uint8Array(totalLen);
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
    // Deduplicate vertices at 0.0001 mm precision so every shared edge uses exact vertex indices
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

  function generate3MFBuffer(spec, side) {
    const objectXmls = [];
    const buildItems = [];
    let nextId = 2; // id=1 is <basematerials>

    const addWedgeAssembly = (footSide, xShift) => {
      const { bodyTris, inlayTris } = buildLabeledWedgeMeshes(spec, footSide, xShift);
      const footTitle = footSide === 'left' ? 'Left' : 'Right';
      const angStr = fmtCompactNum(spec.angleDeg);
      const euStr = fmtCompactNum(spec.eu);
      const typeTitle = spec.type === 'varus' ? 'Varus' : 'Valgus';

      const bodyId = nextId++;
      const inlayId = nextId++;
      const asmId = nextId++;

      objectXmls.push(serializeMeshObjectXml(bodyId, `${footTitle} Wedge Body`, 1, 0, bodyTris));
      objectXmls.push(serializeMeshObjectXml(inlayId, `${footTitle} Label & QR Inlay`, 1, 1, inlayTris));
      objectXmls.push([
        `  <object id="${asmId}" name="${escapeXml(`SugarMag ${footTitle} ${angStr}deg ${typeTitle} EU${euStr}`)}" type="model">`,
        '   <components>',
        `    <component objectid="${bodyId}"/>`,
        `    <component objectid="${inlayId}"/>`,
        '   </components>',
        '  </object>',
      ].join('\n'));
      buildItems.push(`  <item objectid="${asmId}"/>`);
    };

    if (side === 'both') {
      const shift = spec.widthMm / 2 + 6;
      addWedgeAssembly('left', -shift);
      addWedgeAssembly('right', shift);
    } else {
      addWedgeAssembly(side, 0);
    }

    const title = `SugarMag ${spec.type} Wedge EU ${fmtCompactNum(spec.eu)} ${fmtAngle(spec.angleDeg)}deg (${side})`;
    const modelXml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
      ` <metadata name="Title">${escapeXml(title)}</metadata>`,
      ' <metadata name="Application">SugarMag Bike Fit System</metadata>',
      ' <metadata name="Description">2-color flush bottom-face labeled forefoot wedge with scannable QR code. Assign Wedge Body to Filament 1 and Label &amp; QR Inlay to contrasting Filament 2.</metadata>',
      ' <resources>',
      '  <basematerials id="1">',
      '   <base name="Wedge Body" displaycolor="#38BDF8FF"/>',
      '   <base name="Label &amp; QR Inlay" displaycolor="#241229FF"/>',
      '  </basematerials>',
      ...objectXmls,
      ' </resources>',
      ' <build>',
      ...buildItems,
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
  // Live Drafting Atelier SVG Renderer (Top Plan View + True 1:1 Scale Profile)
  // ==========================================================================
  function renderLiveSVG(svgEl, spec, opts = {}) {
    const includeLabel = Boolean(opts.includeLabel);
    const previewSide = opts.previewSide === 'left' ? 'left' : 'right';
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
      contourLines.push(`<line x1="${sx.toFixed(1)}" y1="${p1y}" x2="${sx.toFixed(1)}" y2="${p1y + p1h}" stroke="${PINK}" stroke-width="1" stroke-dasharray="4 3" opacity="${includeLabel ? '0.35' : '0.65'}"/>`);
      if (!includeLabel && labelIdx % 2 === 0 && xc > spec.xMin + 10 && xc < spec.xMax - 10) {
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

    // Optional bottom-face flush inlay preview overlay (shown on right foot footprint)
    let inlayPreviewSvg = '';
    let inlayCaptionExtra = '';
    if (includeLabel) {
      try {
        const lay = computeLabelLayout(spec, 'right', 0);
        const qp = lay.qrPocket;
        const tp = lay.textPocket;
        const qrPathParts = [];
        const qModPx = ((qp.gx1 - qp.gx0) / qp.cols) * topScale;
        const qLeftPx = tx(qp.gx0);
        const qTopPx = ty(qp.gy1);
        for (let r = 0; r < qp.rows; r++) {
          for (let c = 0; c < qp.cols; c++) {
            if (qp.readGrid[r][c]) {
              // Draw readable upright preview in top plan view (noting bottom-face mirror in caption)
              const rx = qLeftPx + c * qModPx;
              const ry = qTopPx + r * qModPx;
              qrPathParts.push(`M${rx.toFixed(2)},${ry.toFixed(2)}h${qModPx.toFixed(2)}v${qModPx.toFixed(2)}h-${qModPx.toFixed(2)}z`);
            }
          }
        }

        const tBoxX = tx(tp.wx0), tBoxY = ty(tp.wy1);
        const tBoxW = (tp.wx1 - tp.wx0) * topScale;
        const tBoxH = (tp.wy1 - tp.wy0) * topScale;
        const qBoxX = tx(qp.wx0), qBoxY = ty(qp.wy1);
        const qBoxW = (qp.wx1 - qp.wx0) * topScale;
        const qBoxH = (qp.wy1 - qp.wy0) * topScale;

        // Show preview lines matching current foot side if scanned, or Right foot default
        const showLines = buildLabelTextLines(spec, previewSide === 'left' ? 'left' : 'right');
        const lineSpacing = tBoxH / 3.2;
        const tCx = tBoxX + tBoxW / 2;
        const tStartY = tBoxY + lineSpacing * 0.95;

        inlayPreviewSvg = `
          <g opacity="0.92">
            <rect x="${tBoxX.toFixed(1)}" y="${tBoxY.toFixed(1)}" width="${tBoxW.toFixed(1)}" height="${tBoxH.toFixed(1)}" rx="2" fill="#ffffff" fill-opacity="0.72" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2.5 2"/>
            <text x="${tCx.toFixed(1)}" y="${tStartY.toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.6" font-weight="700">${escapeXml(showLines[0])}</text>
            <text x="${tCx.toFixed(1)}" y="${(tStartY + lineSpacing).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.2" font-weight="700">${escapeXml(showLines[1])}</text>
            <text x="${tCx.toFixed(1)}" y="${(tStartY + lineSpacing * 2).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.2" font-weight="700">${escapeXml(showLines[2])}</text>

            <rect x="${qBoxX.toFixed(1)}" y="${qBoxY.toFixed(1)}" width="${qBoxW.toFixed(1)}" height="${qBoxH.toFixed(1)}" rx="2" fill="#ffffff" fill-opacity="0.88" stroke="${INK}" stroke-width="0.9" stroke-dasharray="2.5 2"/>
            <path d="${qrPathParts.join('')}" fill="${INK}"/>
          </g>
        `;
        inlayCaptionExtra = ` · BOTTOM INLAY ${lay.inlayDepth.toFixed(2)} MM (QR V${lay.qr.version})`;
      } catch (_) {
        // Ignore preview error if qr.js not loaded
      }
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
    const panel1Title = includeLabel
      ? 'PLAN VIEW + BOTTOM-FACE LABEL & QR (2-COLOR .3MF)'
      : 'TOP PLAN VIEW — RIGHT FOOT (AS WORN)';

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
      <text x="${p1x + p1w / 2}" y="26" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="10.8" font-weight="700" letter-spacing="0.03em">${panel1Title}</text>
      <rect x="${p1x}" y="${p1y}" width="${p1w}" height="${p1h}" fill="${BG}" stroke="${INK}" stroke-width="1.5"/>

      <!-- Footprint fill + clipped thickness contour lines -->
      <polygon points="${polyStr}" fill="${PLUM_LIGHT}" stroke="none"/>
      <g clip-path="url(#wedgeFootClip)">
        ${contourLines.join('')}
        ${inlayPreviewSvg}
      </g>
      <polygon points="${polyStr}" fill="none" stroke="${INK}" stroke-width="2.1" stroke-linejoin="round"/>

      <!-- Transverse widest section cut line -->
      <line x1="${(xMinPx - 10).toFixed(1)}" y1="${secYPx.toFixed(1)}" x2="${(xMaxPx + 10).toFixed(1)}" y2="${secYPx.toFixed(1)}" stroke="${RUST}" stroke-width="1.2" stroke-dasharray="6 3 2 3" opacity="${includeLabel ? '0.4' : '0.75'}"/>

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
      <text x="${topCx.toFixed(1)}" y="${(p1y + p1h - 10).toFixed(1)}" text-anchor="middle" fill="${INK}" font-family="'IBM Plex Mono', monospace" font-size="8.5" font-weight="700">${includeLabel ? 'Text &amp; QR flush on Z=0 underside (mirrored to read cleanly)' : 'Fits in front of arch support'}</text>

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
      <text x="${W / 2}" y="${H - 12}" text-anchor="middle" fill="${MUTED}" font-family="'IBM Plex Mono', monospace" font-size="8.4">
        SUGARMAG PARAMETRIC SPEC // EU ${euText} (${euToUsText(spec.eu)}) · ${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm · ${spec.minThickMm.toFixed(2)} → ${spec.maxThickMm.toFixed(2)} mm${inlayCaptionExtra}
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

  // Expose core math, STL & 3MF builders for testing / automation
  const api = {
    computeWedgeSpec,
    encodeWedgeCode,
    decodeWedgeCode,
    buildWedgeQrUrl,
    buildLabelTextLines,
    computeLabelLayout,
    earClipCCW,
    spliceHolesIntoCCW,
    buildSingleWedgeTriangles,
    buildLabeledWedgeMeshes,
    generateSTLBuffer,
    generate3MFBuffer,
    euToUsText,
  };

  if (typeof window !== 'undefined') {
    window.SugarMagWedgeGen = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }

  // ==========================================================================
  // Interactive UI + Scan-Back (#w=...) Landing Banner
  // ==========================================================================
  function initUI() {
    if (typeof document === 'undefined') return;
    const svgEl = document.getElementById('wedgeLiveSvg');
    if (!svgEl) return;

    const euRange = document.getElementById('wgEuRange');
    const euVal = document.getElementById('wgEuVal');
    const usVal = document.getElementById('wgUsVal');
    const angleInput = document.getElementById('wgAngleInput');
    const widthFitSel = document.getElementById('wgWidthFit');
    const customWidthInput = document.getElementById('wgCustomWidth');
    const minThickInput = document.getElementById('wgMinThick');
    const includeLabelChk = document.getElementById('wgIncludeLabel');
    const labelHintEl = document.getElementById('wgLabelHint');
    const dlPairBtn = document.getElementById('wgDlPair');
    const dlRightBtn = document.getElementById('wgDlRight');
    const dlLeftBtn = document.getElementById('wgDlLeft');
    const specAngle = document.getElementById('wgSpecAngle');
    const specThick = document.getElementById('wgSpecThick');
    const specFootprint = document.getElementById('wgSpecFootprint');
    const specLayers = document.getElementById('wgSpecLayers');
    const barTitle = document.getElementById('wgBarTitle');
    const statusEl = document.getElementById('wgStatus');

    // Scanned wedge banner elements (shown when loaded from printed QR -> V.html -> #w=...)
    const scannedBanner = document.getElementById('wgScannedBanner');
    const scannedTitle = document.getElementById('wgScannedTitle');
    const scannedMeta = document.getElementById('wgScannedMeta');
    const scannedPrintSame = document.getElementById('wgScanPrintSame');
    const scannedPrintOpp = document.getElementById('wgScanPrintOpp');
    const scannedPrintPair = document.getElementById('wgScanPrintPair');
    const scannedStepUp = document.getElementById('wgScanStepUp');
    const scannedStepDown = document.getElementById('wgScanStepDown');
    const scannedDismiss = document.getElementById('wgScanDismiss');

    let wedgeType = 'varus';
    let scannedSide = null; // 'left' | 'right' | 'both' | null
    let scannedSpec = null; // Immutable spec of the scanned wedge (never mutates when editing form below)

    const isLabeled = () => Boolean(includeLabelChk && includeLabelChk.checked);

    const syncAngleSelectOption = (deg) => {
      const target = String(deg);
      let matched = false;
      for (const opt of angleInput.options) {
        if (Math.abs(parseFloat(opt.value) - deg) < 1e-4) {
          angleInput.value = opt.value;
          matched = true;
          break;
        }
      }
      if (!matched) {
        const opt = document.createElement('option');
        opt.value = target;
        opt.textContent = `${fmtAngle(deg)}°`;
        angleInput.appendChild(opt);
        angleInput.value = target;
      }
    };

    const readParams = () => ({
      eu: parseFloat(euRange.value),
      angleDeg: parseFloat(angleInput.value),
      type: wedgeType,
      widthFit: widthFitSel.value,
      customWidthMm: customWidthInput.value.trim() === '' ? 0 : parseFloat(customWidthInput.value),
      minThickMm: parseFloat(minThickInput.value),
    });

    const syncDownloadButtons = () => {
      const labeled = isLabeled();
      const ext = labeled ? '.3mf' : '.stl';
      if (dlPairBtn) dlPairBtn.textContent = `Download Pair (${ext})`;
      if (dlRightBtn) dlRightBtn.textContent = `Right (${ext})`;
      if (dlLeftBtn) dlLeftBtn.textContent = `Left (${ext})`;
      if (labelHintEl) {
        labelHintEl.hidden = !labeled;
      }
    };

    const renderScannedBanner = (spec, side) => {
      if (!scannedBanner || !spec || !side) return;
      const sideLabel = side === 'left' ? 'Left Foot' : side === 'right' ? 'Right Foot' : 'Matched Pair';
      const oppLabel = side === 'left' ? 'Right' : 'Left';
      const sign = spec.type === 'varus' ? '+' : '−';
      const typeLabel = spec.type === 'varus' ? 'Varus (Big Toe Thick)' : 'Valgus (Little Toe Thick)';
      const euStr = fmtCompactNum(spec.eu);
      const widthLabel = spec.hasCustomWidth
        ? `${spec.widthMm.toFixed(1)} mm custom width`
        : `${spec.widthFit.charAt(0).toUpperCase() + spec.widthFit.slice(1)} width (${spec.widthMm.toFixed(1)} mm)`;

      if (scannedTitle) {
        scannedTitle.textContent = `${sideLabel} · ${sign}${fmtAngle(spec.angleDeg)}° ${typeLabel} · EU ${euStr}`;
      }
      if (scannedMeta) {
        scannedMeta.textContent = `${euToUsText(spec.eu)} · ${widthLabel} · Taper ${spec.minThickMm.toFixed(2)} → ${spec.maxThickMm.toFixed(2)} mm. Generator controls below started from this wedge—adjust freely to try a different size or angle.`;
      }
      if (scannedPrintSame) {
        scannedPrintSame.textContent = side === 'both'
          ? 'Print Another Pair (.3mf)'
          : `Print Another ${side === 'left' ? 'Left' : 'Right'} (.3mf)`;
      }
      if (scannedPrintOpp) {
        scannedPrintOpp.hidden = side === 'both';
        scannedPrintOpp.textContent = `Print Matching ${oppLabel} (.3mf)`;
      }
      const upAng = Math.round((spec.angleDeg + 0.5) * 4) / 4;
      const dnAng = Math.round((spec.angleDeg - 0.5) * 4) / 4;
      if (scannedStepUp) {
        scannedStepUp.disabled = upAng > 4.0;
        scannedStepUp.textContent = upAng <= 4.0 ? `Try ${fmtAngle(upAng)}° (+0.5°)` : 'Try +0.5°';
      }
      if (scannedStepDown) {
        scannedStepDown.disabled = dnAng < 0.5;
        scannedStepDown.textContent = dnAng >= 0.5 ? `Try ${fmtAngle(dnAng)}° (−0.5°)` : 'Try −0.5°';
      }
    };

    const update = () => {
      syncDownloadButtons();
      const spec = computeWedgeSpec(readParams());
      const euStr = Number.isInteger(spec.eu) ? String(spec.eu) : spec.eu.toFixed(1);
      euVal.textContent = `EU ${euStr}`;
      usVal.textContent = euToUsText(spec.eu);
      customWidthInput.placeholder = spec.autoWidthMm.toFixed(1);

      const recLayer = spec.minThickMm < 0.18 ? 0.06 : spec.minThickMm <= 0.30 ? 0.08 : 0.12;
      const firstLayerHint = spec.minThickMm >= 0.20 ? '0.20 mm 1st layer' : `${Math.max(1, Math.round(spec.minThickMm / recLayer))} min layers`;

      const angStr = fmtAngle(spec.angleDeg);
      const labeled = isLabeled();
      specAngle.textContent = `${angStr}° ${spec.type === 'varus' ? 'medial (varus)' : 'lateral (valgus)'}`;
      specThick.textContent = `${spec.minThickMm.toFixed(2)} → ${spec.maxThickMm.toFixed(2)} mm`;
      specFootprint.textContent = `${spec.widthMm.toFixed(1)} × ${spec.lengthMm.toFixed(1)} mm`;
      specLayers.textContent = `${recLayer.toFixed(2)} mm (${firstLayerHint})`;
      barTitle.textContent = `LIVE CAD // EU ${euStr} · ${angStr}° ${spec.type.toUpperCase()}${labeled ? ' · 2-COLOR 3MF' : ''}`;

      renderLiveSVG(svgEl, spec, { includeLabel: labeled, previewSide: scannedSide || 'right' });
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
      if (!inp) return;
      inp.addEventListener('input', update);
      inp.addEventListener('change', update);
    });

    if (includeLabelChk) {
      includeLabelChk.addEventListener('change', update);
    }

    let statusTimer = null;
    const triggerDownload = (side, force3mf = false, overrideSpec = null) => {
      const spec = overrideSpec || update();
      const use3mf = force3mf || isLabeled();
      const euTag = String(spec.eu).replace('.', 'p');
      const angTag = fmtAngle(spec.angleDeg).replace('.', 'p');
      const sideTag = side === 'both' ? 'PAIR' : side.toUpperCase();

      if (use3mf) {
        const buf = generate3MFBuffer(spec, side);
        const fname = `sugarmag_${spec.type}_EU${euTag}_${angTag}deg_${sideTag}_labeled.3mf`;
        downloadArrayBuffer(buf, fname, 'model/3mf');
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, 2-color watertight 3MF with flush bottom-face label & QR). Assign Wedge Body and Label & QR Inlay to two contrasting filaments in your slicer.`;
          if (statusTimer) clearTimeout(statusTimer);
          statusTimer = setTimeout(() => { statusEl.hidden = true; }, 7000);
        }
      } else {
        const buf = generateSTLBuffer(spec, side);
        const fname = `sugarmag_${spec.type}_EU${euTag}_${angTag}deg_${sideTag}.stl`;
        downloadArrayBuffer(buf, fname, 'application/octet-stream');
        if (statusEl) {
          statusEl.hidden = false;
          statusEl.textContent = `Downloaded ${fname} (${(buf.byteLength / 1024).toFixed(1)} KB, watertight manifold binary STL).`;
          if (statusTimer) clearTimeout(statusTimer);
          statusTimer = setTimeout(() => { statusEl.hidden = true; }, 4500);
        }
      }
    };

    dlRightBtn?.addEventListener('click', () => triggerDownload('right'));
    dlLeftBtn?.addEventListener('click', () => triggerDownload('left'));
    dlPairBtn?.addEventListener('click', () => triggerDownload('both'));

    // Scanned Wedge Quick Actions (always print the exact scanned wedge; Try buttons load into the form below)
    scannedPrintSame?.addEventListener('click', () => {
      triggerDownload(scannedSide || 'both', true, scannedSpec);
    });
    scannedPrintOpp?.addEventListener('click', () => {
      const opp = scannedSide === 'left' ? 'right' : 'left';
      triggerDownload(opp, true, scannedSpec);
    });
    scannedPrintPair?.addEventListener('click', () => {
      triggerDownload('both', true, scannedSpec);
    });
    const loadScannedAngleOffset = (delta) => {
      const base = scannedSpec ? scannedSpec.angleDeg : (parseFloat(angleInput.value) || 1.0);
      const next = Math.max(0.5, Math.min(4.0, Math.round((base + delta) * 4) / 4));
      syncAngleSelectOption(next);
      update();
    };
    scannedStepUp?.addEventListener('click', () => loadScannedAngleOffset(0.5));
    scannedStepDown?.addEventListener('click', () => loadScannedAngleOffset(-0.5));
    scannedDismiss?.addEventListener('click', () => {
      scannedSide = null;
      scannedSpec = null;
      if (scannedBanner) scannedBanner.hidden = true;
    });

    // Apply #w=... hash (from QR -> V.html redirect or direct link)
    const applyHashSpec = () => {
      const hash = window.location.hash || '';
      const match = hash.match(/w=([^&]+)/i);
      if (!match) return;
      const decoded = decodeWedgeCode(match[1]);
      if (!decoded) return;

      euRange.value = String(decoded.eu);
      syncAngleSelectOption(decoded.angleDeg);
      wedgeType = decoded.type;
      document.querySelectorAll('[data-wedge-type]').forEach((b) => {
        b.classList.toggle('active', b.dataset.wedgeType === wedgeType);
      });
      widthFitSel.value = decoded.widthFit;
      customWidthInput.value = decoded.customWidthMm > 0 ? String(decoded.customWidthMm) : '';
      minThickInput.value = String(decoded.minThickMm);
      if (includeLabelChk) includeLabelChk.checked = true;

      scannedSide = decoded.side;
      scannedSpec = computeWedgeSpec(decoded);
      renderScannedBanner(scannedSpec, scannedSide);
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
