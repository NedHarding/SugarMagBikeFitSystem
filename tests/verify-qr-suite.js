#!/usr/bin/env node
/**
 * ============================================================================
 *  SugarMag End-to-End QR Scanner & Compression Regression Test Suite
 * ============================================================================
 *
 *  Run after ANY change to `fit-tables.js`, `fit-codec.js`, or `qr.js`:
 *    node tests/verify-qr-suite.js
 *
 *  What this suite verifies:
 *  1. Runs `fit-codec.js` built-in `selfTest()` (table bounds, Kraft equality).
 *  2. Asserts 100% coverage of `NOTE_KEY_DICT`, `NOTE_UNITS`, and `BIKE_TERM_DICT`
 *     across the 100 golden fixtures.
 *  3. Reads ALL 100 saved QR code SVG files (`tests/qr-codes/001.svg`..`100.svg`),
 *     reconstructs each 2D QR pixel matrix directly from the SVG `<path>`,
 *     locates the finder patterns, validates format BCH + version Golay bits,
 *     unmasks & de-interleaves codewords, validates Reed-Solomon ZERO syndromes
 *     on every block, decodes the URL string straight from the QR pixels, passes
 *     it through `fit-codec.js`'s `decodeFitHash()`, and asserts EXACT equality
 *     with the known original bike fit configuration.
 *  4. Re-encodes each original input with the current `fit-codec.js` + `qr.js`,
 *     re-scans the freshly generated QR SVG, and asserts exact round-trip fidelity.
 * ============================================================================
 */
'use strict';

const fs = require('fs');
const path = require('path');
const TABLES = require('../fit-tables.js');
const CODEC = require('../fit-codec.js');
const QR = require('../qr.js');

const FIXTURES_PATH = path.join(__dirname, 'golden-fixtures.json');

// ---------- Independent ISO/IEC 18004 QR SVG Scanner / Decoder ----------
const ALIGN_POS = [
  null,
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58],
  [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74],
  [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
];

const VERSION_L = [
  null,
  [1, 19, 7, 1, 19, 0, 0], [2, 34, 10, 1, 34, 0, 0], [3, 55, 15, 1, 55, 0, 0],
  [4, 80, 20, 1, 80, 0, 0], [5, 108, 26, 1, 108, 0, 0], [6, 136, 18, 2, 68, 0, 0],
  [7, 156, 20, 2, 78, 0, 0], [8, 194, 24, 2, 97, 0, 0], [9, 232, 30, 2, 116, 0, 0],
  [10, 274, 18, 2, 68, 2, 69], [11, 324, 20, 4, 81, 0, 0], [12, 370, 24, 2, 92, 2, 93],
  [13, 428, 26, 4, 107, 0, 0], [14, 461, 30, 3, 115, 1, 116], [15, 523, 22, 5, 87, 1, 88],
  [16, 589, 24, 5, 98, 1, 99], [17, 647, 28, 1, 107, 5, 108], [18, 721, 30, 5, 120, 1, 121],
  [19, 795, 28, 3, 113, 4, 114], [20, 861, 28, 3, 107, 5, 108],
];

const EXPECTED_FMT_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
}

function expectedVersionBits(v) {
  let rem = v << 12;
  for (let i = 17; i >= 12; i -= 1) {
    if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
  }
  return (v << 12) | rem;
}

function scanQrSvg(svgMarkup) {
  const vbMatch = svgMarkup.match(/viewBox="0 0 (\d+) (\d+)"/);
  if (!vbMatch || vbMatch[1] !== vbMatch[2]) {
    throw new Error('Invalid or non-square SVG viewBox');
  }
  const dim = Number(vbMatch[1]);
  const pathMatch = svgMarkup.match(/<path d="([^"]+)"/);
  if (!pathMatch) throw new Error('Missing QR <path> in SVG');

  // Rasterize SVG <path> rectangles into full image grid (including quiet zone)
  const grid = Array.from({ length: dim }, () => new Uint8Array(dim));
  const cmdRe = /M(\d+),(\d+)h(\d+)v1h-\d+z/g;
  let m;
  while ((m = cmdRe.exec(pathMatch[1])) !== null) {
    const x = Number(m[1]);
    const y = Number(m[2]);
    const w = Number(m[3]);
    for (let dx = 0; dx < w; dx += 1) grid[y][x + dx] = 1;
  }

  // Locate top-left dark module to detect quiet zone automatically
  let minR = dim;
  let maxR = -1;
  let minC = dim;
  let maxC = -1;
  for (let r = 0; r < dim; r += 1) {
    for (let c = 0; c < dim; c += 1) {
      if (grid[r][c]) {
        if (r < minR) minR = r;
        if (r > maxR) maxR = r;
        if (c < minC) minC = c;
        if (c > maxC) maxC = c;
      }
    }
  }
  const size = maxR - minR + 1;
  if (size !== maxC - minC + 1 || (size - 17) % 4 !== 0) {
    throw new Error(`Invalid detected QR matrix size ${size}x${maxC - minC + 1}`);
  }
  const version = (size - 17) / 4;
  if (version < 1 || version >= VERSION_L.length) {
    throw new Error(`Unsupported QR version ${version}`);
  }

  const modules = Array.from({ length: size }, (_, r) => grid[minR + r].slice(minC, minC + size));

  // Verify 3 finder patterns (7x7 bullseyes)
  for (const [tr, lc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = 0; dr < 7; dr += 1) {
      for (let dc = 0; dc < 7; dc += 1) {
        const exp = dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) ? 1 : 0;
        if (modules[tr + dr][lc + dc] !== exp) {
          throw new Error(`Corrupt finder pattern at (${tr},${lc})`);
        }
      }
    }
  }

  // Verify dark module
  if (modules[size - 8][8] !== 1) throw new Error('Missing dark module');

  // Read & validate BOTH copies of 15-bit Format Information
  const fCoords1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const fCoords2 = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  let fmt1 = 0;
  let fmt2 = 0;
  for (let i = 0; i < 15; i += 1) {
    if (modules[fCoords1[i][0]][fCoords1[i][1]]) fmt1 |= 1 << (14 - i);
    if (modules[fCoords2[i][0]][fCoords2[i][1]]) fmt2 |= 1 << (14 - i);
  }
  const mask = EXPECTED_FMT_L.indexOf(fmt1);
  if (mask < 0 || fmt1 !== fmt2) {
    throw new Error(`Invalid/mismatched format bits: 0x${fmt1.toString(16)} vs 0x${fmt2.toString(16)}`);
  }

  // Validate BOTH copies of 18-bit Version Information for Versions >= 7
  if (version >= 7) {
    const expV = expectedVersionBits(version);
    let v1 = 0;
    let v2 = 0;
    for (let i = 0; i < 18; i += 1) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      if (modules[a][b]) v1 |= 1 << i;
      if (modules[b][a]) v2 |= 1 << i;
    }
    if (v1 !== expV || v2 !== expV) {
      throw new Error(`Version ${version} info mismatch: 0x${v1.toString(16)} / 0x${v2.toString(16)} != 0x${expV.toString(16)}`);
    }
  }

  // Mark function modules to extract data bits cleanly
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));
  const mark = (r, c) => { if (r >= 0 && r < size && c >= 0 && c < size) isFunc[r][c] = 1; };
  for (const [tr, lc] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr += 1) for (let dc = -1; dc <= 7; dc += 1) mark(tr + dr, lc + dc);
  }
  for (let i = 8; i < size - 8; i += 1) { mark(6, i); mark(i, 6); }
  const centers = ALIGN_POS[version];
  const nC = centers.length;
  for (let i = 0; i < nC; i += 1) {
    for (let j = 0; j < nC; j += 1) {
      if ((i === 0 && j === 0) || (i === 0 && j === nC - 1) || (i === nC - 1 && j === 0)) continue;
      for (let dr = -2; dr <= 2; dr += 1) for (let dc = -2; dc <= 2; dc += 1) mark(centers[i] + dr, centers[j] + dc);
    }
  }
  for (let i = 0; i < 9; i += 1) { mark(8, i); mark(i, 8); }
  for (let i = 0; i < 8; i += 1) { mark(8, size - 1 - i); mark(size - 1 - i, 8); }
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      mark(a, b);
      mark(b, a);
    }
  }

  const maskFn = (mIdx, r, c) => [
    ((r + c) & 1) === 0,
    (r & 1) === 0,
    c % 3 === 0,
    (r + c) % 3 === 0,
    (((r >>> 1) + Math.floor(c / 3)) & 1) === 0,
    ((r * c) % 2) + ((r * c) % 3) === 0,
    ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0,
    ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0,
  ][mIdx];

  const bits = [];
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const r = upward ? size - 1 - step : step;
      for (let dx = 0; dx < 2; dx += 1) {
        const c = right - dx;
        if (isFunc[r][c]) continue;
        bits.push(modules[r][c] ^ (maskFn(mask, r, c) ? 1 : 0));
      }
    }
    upward = !upward;
  }

  const cw = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
    cw.push(b);
  }

  const [, , ecLen, g1B, g1D, g2B, g2D] = VERSION_L[version];
  const blocks = [...Array(g1B).fill(0).map(() => []), ...Array(g2B).fill(0).map(() => [])];
  const lens = [...Array(g1B).fill(g1D), ...Array(g2B).fill(g2D)];
  let idx = 0;
  for (let col = 0; col < Math.max(g1D, g2D); col += 1) {
    for (let b = 0; b < blocks.length; b += 1) {
      if (col < lens[b]) blocks[b].push(cw[idx++]);
    }
  }
  const ecBlocks = blocks.map(() => []);
  for (let col = 0; col < ecLen; col += 1) {
    for (let b = 0; b < blocks.length; b += 1) ecBlocks[b].push(cw[idx++]);
  }

  // Verify Reed-Solomon syndromes == 0 for every block
  for (let b = 0; b < blocks.length; b += 1) {
    const full = [...blocks[b], ...ecBlocks[b]];
    for (let r = 0; r < ecLen; r += 1) {
      let s = 0;
      const root = GF_EXP[r];
      for (const byte of full) {
        s = (s === 0 ? 0 : GF_EXP[GF_LOG[s] + GF_LOG[root]]) ^ byte;
      }
      if (s !== 0) {
        throw new Error(`Non-zero Reed-Solomon syndrome on block ${b}, root ${r}`);
      }
    }
  }

  // Decode Byte-mode payload
  const flat = blocks.flat();
  const dbits = [];
  for (const byte of flat) for (let i = 7; i >= 0; i -= 1) dbits.push((byte >>> i) & 1);
  let pos = 0;
  const readN = (k) => {
    let v = 0;
    for (let i = 0; i < k; i += 1) v = (v << 1) | dbits[pos++];
    return v;
  };
  const mode = readN(4);
  if (mode !== 0b0100) throw new Error(`Expected Byte mode (4), got ${mode}`);
  const len = readN(version <= 9 ? 8 : 16);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) out[i] = readN(8);
  return {
    version,
    size,
    mask,
    text: new TextDecoder().decode(out),
  };
}

// ---------- Deep Comparison Helper ----------
function assertDecodedMatches(label, actual, expected) {
  if (!actual) throw new Error(`${label}: decodeFitHash returned null`);
  if (actual.unit !== expected.unit) {
    throw new Error(`${label}: unit mismatch (${actual.unit} !== ${expected.unit})`);
  }
  if (actual.hasB !== expected.hasB) {
    throw new Error(`${label}: hasB mismatch (${actual.hasB} !== ${expected.hasB})`);
  }
  const fields = [
    'bikeAName', 'bikeBName',
    'dCS', 'hC', 'hS', 'dSL', 'hL', 'diagonalA', 'barW', 'measuredDCL', 'crankLenA',
    'b_dCS', 'b_hC', 'b_hS', 'b_dSL', 'b_hL', 'diagonalB', 'b_barW', 'measuredDCL_B', 'b_crankLen',
    'b_stemLen', 'b_stemAngle', 'b_headAngle', 'crankAdapt',
  ];
  for (const f of fields) {
    if (actual.state[f] !== expected.state[f]) {
      throw new Error(`${label}: field "${f}" mismatch (${JSON.stringify(actual.state[f])} !== ${JSON.stringify(expected.state[f])})`);
    }
  }
  const nA = JSON.stringify(actual.state.notesA || []);
  const eA = JSON.stringify(expected.state.notesA || []);
  if (nA !== eA) throw new Error(`${label}: notesA mismatch\n  got: ${nA}\n  exp: ${eA}`);
  const nB = JSON.stringify(actual.state.notesB || []);
  const eB = JSON.stringify(expected.state.notesB || []);
  if (nB !== eB) throw new Error(`${label}: notesB mismatch\n  got: ${nB}\n  exp: ${eB}`);
}

// ---------- Main Test Runner ----------
function main() {
  console.log('1) Running fit-codec.js built-in selfTest()...');
  CODEC.selfTest();
  console.log('   OK');

  if (!fs.existsSync(FIXTURES_PATH)) {
    throw new Error(`Missing ${FIXTURES_PATH}. Run node tests/generate-golden-suite.js first.`);
  }
  const suite = JSON.parse(fs.readFileSync(FIXTURES_PATH, 'utf8'));
  const fixtures = suite.fixtures;
  if (!Array.isArray(fixtures) || fixtures.length !== 100) {
    throw new Error(`Expected 100 golden fixtures, found ${fixtures ? fixtures.length : 0}`);
  }

  // Coverage trackers across all 100 fixtures
  const seenKeys = new Set();
  const seenUnits = new Set();
  const seenTerms = new Set();
  const versionHist = {};
  let passed = 0;

  console.log(`2) Scanning & decoding all ${fixtures.length} saved QR SVG files + live round-trips...`);
  for (const fx of fixtures) {
    const svgPath = path.join(__dirname, fx.qrFile);
    if (!fs.existsSync(svgPath)) {
      throw new Error(`Fixture #${fx.id}: missing saved QR file ${svgPath}`);
    }

    // A) Scan the SAVED golden QR SVG (backwards-compatibility gate!)
    const savedSvg = fs.readFileSync(svgPath, 'utf8');
    const scanned = scanQrSvg(savedSvg);
    if (scanned.text !== fx.url) {
      throw new Error(`Fixture #${fx.id}: scanned SVG URL mismatch\n  got: ${scanned.text}\n  exp: ${fx.url}`);
    }
    const decodedFromSavedQr = CODEC.decodeFitHash(scanned.text);
    assertDecodedMatches(`Fixture #${fx.id} [Saved QR -> Decode] (${fx.description})`, decodedFromSavedQr, fx.expected);

    // B) Re-encode from original input with current codec + QR generator and scan again!
    const freshHash = CODEC.encodeFitHash(fx.input);
    const freshUrl = `${suite.publicUrl}${freshHash}`;
    const freshQr = QR.renderSvg(freshUrl, { fg: '#241229', bg: '#ffffff', quiet: 4 });
    const rescanned = scanQrSvg(freshQr.svg);
    if (rescanned.text !== freshUrl) {
      throw new Error(`Fixture #${fx.id}: freshly generated QR scan mismatch`);
    }
    const decodedFresh = CODEC.decodeFitHash(rescanned.text);
    assertDecodedMatches(`Fixture #${fx.id} [Fresh Encode -> QR -> Decode] (${fx.description})`, decodedFresh, fx.expected);

    // Track dictionary coverage from decoded notes
    const allNotes = [...(decodedFromSavedQr.state.notesA || []), ...(decodedFromSavedQr.state.notesB || [])];
    for (const n of allNotes) {
      const kLower = (n.k || '').toLowerCase();
      for (const preset of TABLES.NOTE_KEY_DICT) {
        if (preset.toLowerCase() === kLower) seenKeys.add(preset);
      }
      for (const u of TABLES.NOTE_UNITS) {
        if (u === '' && /^[+-]?\d+(?:\.\d)?$/.test(n.v)) seenUnits.add(u);
        else if (u !== '' && n.v.endsWith(u)) seenUnits.add(u);
      }
      const combined = `${n.k} ${n.v}`;
      for (const term of TABLES.BIKE_TERM_DICT) {
        if (combined.includes(term)) seenTerms.add(term);
      }
    }

    versionHist[scanned.version] = (versionHist[scanned.version] || 0) + 1;
    passed += 1;
  }

  // Assert 100% coverage of all lookup tables
  const missingKeys = TABLES.NOTE_KEY_DICT.filter((k) => !seenKeys.has(k));
  const missingUnits = TABLES.NOTE_UNITS.filter((u) => !seenUnits.has(u));
  const missingTerms = TABLES.BIKE_TERM_DICT.filter((t) => !seenTerms.has(t));

  console.log(`   Scanned & verified: ${passed}/${fixtures.length} saved QR SVGs + ${passed}/${fixtures.length} fresh round-trips`);
  console.log(`   Table coverage -> NOTE_KEY_DICT: ${seenKeys.size}/${TABLES.NOTE_KEY_DICT.length}, NOTE_UNITS: ${seenUnits.size}/${TABLES.NOTE_UNITS.length}, BIKE_TERM_DICT: ${seenTerms.size}/${TABLES.BIKE_TERM_DICT.length}`);
  console.log('   QR version distribution:', versionHist);

  if (missingKeys.length > 0) throw new Error(`Uncovered NOTE_KEY_DICT entries: ${missingKeys.join(', ')}`);
  if (missingUnits.length > 0) throw new Error(`Uncovered NOTE_UNITS entries: ${missingUnits.map((u) => JSON.stringify(u)).join(', ')}`);
  if (missingTerms.length > 0) throw new Error(`Uncovered BIKE_TERM_DICT entries: ${missingTerms.join(', ')}`);

  console.log('ALL 100 QR CODES SCANNED, VERIFIED, AND MATCHED KNOWN ANSWERS 100%!');
}

main();
