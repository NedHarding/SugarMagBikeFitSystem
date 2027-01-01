(() => {
  'use strict';

  /**
   * Minimal, self-contained ISO/IEC 18004 QR Code encoder (Byte mode, ECC Level L, Versions 1-20).
   * Zero dependencies, offline-capable, renders crisp SVG.
   */

  // GF(256) log/exp tables with primitive polynomial 0x11d (x^8 + x^4 + x^3 + x^2 + 1)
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
    for (let i = 255; i < 512; i += 1) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  }

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeRemainder(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i += 1) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < ecLen - 1; j += 1) {
        rem[j] = rem[j + 1];
      }
      rem[ecLen - 1] = 0;
      if (factor !== 0) {
        for (let j = 0; j < ecLen; j += 1) {
          rem[j] ^= gfMul(gen[j + 1], factor);
        }
      }
    }
    return rem;
  }

  // ISO/IEC 18004 Table 9 — ECC Level L parameters for Versions 1..20
  // [version, totalDataCodewords, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data]
  const VERSION_L = [
    null,
    [1, 19, 7, 1, 19, 0, 0],
    [2, 34, 10, 1, 34, 0, 0],
    [3, 55, 15, 1, 55, 0, 0],
    [4, 80, 20, 1, 80, 0, 0],
    [5, 108, 26, 1, 108, 0, 0],
    [6, 136, 18, 2, 68, 0, 0],
    [7, 156, 20, 2, 78, 0, 0],
    [8, 194, 24, 2, 97, 0, 0],
    [9, 232, 30, 2, 116, 0, 0],
    [10, 274, 18, 2, 68, 2, 69],
    [11, 324, 20, 4, 81, 0, 0],
    [12, 370, 24, 2, 92, 2, 93],
    [13, 428, 26, 4, 107, 0, 0],
    [14, 461, 30, 3, 115, 1, 116],
    [15, 523, 22, 5, 87, 1, 88],
    [16, 589, 24, 5, 98, 1, 99],
    [17, 647, 28, 1, 107, 5, 108],
    [18, 721, 30, 5, 120, 1, 121],
    [19, 795, 28, 3, 113, 4, 114],
    [20, 861, 28, 3, 107, 5, 108],
  ];

  // ISO/IEC 18004 Annex E — Alignment pattern center coordinates for Versions 1..20
  const ALIGN_POS = [
    null,
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50],
    [6, 30, 54],
    [6, 32, 58],
    [6, 34, 62],
    [6, 26, 46, 66],
    [6, 26, 48, 70],
    [6, 26, 50, 74],
    [6, 30, 54, 78],
    [6, 30, 56, 82],
    [6, 30, 58, 86],
    [6, 34, 62, 90],
  ];

  // 15-bit format information for ECC Level L (indicator 01) and mask 0..7
  // Generator: 0x537, XOR mask: 0x5412
  function computeFormatBits(mask) {
    const data = (0b01 << 3) | (mask & 0b111); // Level L = 01
    let rem = data << 10;
    for (let i = 14; i >= 10; i -= 1) {
      if ((rem >>> i) & 1) rem ^= 0x537 << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  // 18-bit version information for Versions >= 7 (generator: 0x1f25)
  function computeVersionBits(version) {
    let rem = version << 12;
    for (let i = 17; i >= 12; i -= 1) {
      if ((rem >>> i) & 1) rem ^= 0x1f25 << (i - 12);
    }
    return (version << 12) | rem;
  }

  const ALNUM_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  const ALNUM_MAP = new Int8Array(128).fill(-1);
  for (let i = 0; i < ALNUM_CHARS.length; i += 1) {
    ALNUM_MAP[ALNUM_CHARS.charCodeAt(i)] = i;
  }

  function isAlnumByte(b) {
    return b < 128 && ALNUM_MAP[b] >= 0;
  }

  function alnumDataBits(len) {
    return Math.floor(len / 2) * 11 + (len % 2) * 6;
  }

  // Exact optimal DP segmentation choosing Alphanumeric (0010) vs Byte (0100) runs
  function buildOptimalSegments(bytes, smallVer) {
    const n = bytes.length;
    if (n === 0) return [{ mode: 'byte', start: 0, end: 0 }];
    const byteHdr = 4 + (smallVer ? 8 : 16);
    const alnumHdr = 4 + (smallVer ? 9 : 11);

    // Group into maximal contiguous alnum / non-alnum runs
    const runs = [];
    let i = 0;
    while (i < n) {
      const a = isAlnumByte(bytes[i]);
      const start = i;
      while (i < n && isAlnumByte(bytes[i]) === a) i += 1;
      runs.push({ start, end: i, isAlnum: a });
    }

    // DP over runs: dpByte[k] = min bits encoding runs[0..k-1] ending in Byte mode
    //               dpAlnum[k] = min bits encoding runs[0..k-1] ending in Alnum mode
    const R = runs.length;
    const dpByte = new Array(R + 1).fill(Infinity);
    const dpAlnum = new Array(R + 1).fill(Infinity);
    const prevByte = new Array(R + 1).fill(null);
    const prevAlnum = new Array(R + 1).fill(null);
    dpByte[0] = 0;
    dpAlnum[0] = 0;

    for (let k = 0; k < R; k += 1) {
      const len = runs[k].end - runs[k].start;
      // Transition into Byte mode for run k
      const fromByteContinue = dpByte[k] + (k === 0 ? byteHdr : 0) + len * 8;
      const fromAlnumSwitch = dpAlnum[k] + byteHdr + len * 8;
      if (fromByteContinue <= fromAlnumSwitch) {
        dpByte[k + 1] = fromByteContinue;
        prevByte[k + 1] = { mode: 'byte', merge: k > 0 };
      } else {
        dpByte[k + 1] = fromAlnumSwitch;
        prevByte[k + 1] = { mode: 'alnum', merge: false };
      }

      // Transition into Alphanumeric mode for run k (only if run k is all alnum)
      if (runs[k].isAlnum) {
        // Note: adjacent runs alternate isAlnum, so previous run is always non-alnum if k > 0
        const startAlnum = dpByte[k] + alnumHdr + alnumDataBits(len);
        dpAlnum[k + 1] = startAlnum;
        prevAlnum[k + 1] = { mode: 'byte', merge: false };
      }
    }

    // Reconstruct optimal segments
    let curMode = dpAlnum[R] < dpByte[R] ? 'alnum' : 'byte';
    const chosen = [];
    for (let k = R; k >= 1; k -= 1) {
      const run = runs[k - 1];
      const step = curMode === 'alnum' ? prevAlnum[k] : prevByte[k];
      chosen.push({ mode: curMode, start: run.start, end: run.end });
      curMode = step.mode;
    }
    chosen.reverse();

    // Merge consecutive segments with identical mode
    const merged = [];
    for (const seg of chosen) {
      const last = merged[merged.length - 1];
      if (last && last.mode === seg.mode) {
        last.end = seg.end;
      } else {
        merged.push({ ...seg });
      }
    }
    return merged;
  }

  function segmentsBitLength(segments, version) {
    const smallVer = version <= 9;
    let total = 0;
    for (const seg of segments) {
      const len = seg.end - seg.start;
      if (seg.mode === 'alnum') {
        total += 4 + (smallVer ? 9 : 11) + alnumDataBits(len);
      } else {
        total += 4 + (smallVer ? 8 : 16) + len * 8;
      }
    }
    return total;
  }

  function pickVersionAndSegments(bytes) {
    const segsSmall = buildOptimalSegments(bytes, true);
    for (let v = 1; v <= 9; v += 1) {
      const capBits = VERSION_L[v][1] * 8;
      if (segmentsBitLength(segsSmall, v) <= capBits) {
        return { version: v, segments: segsSmall };
      }
    }
    const segsLarge = buildOptimalSegments(bytes, false);
    for (let v = 10; v < VERSION_L.length; v += 1) {
      const capBits = VERSION_L[v][1] * 8;
      if (segmentsBitLength(segsLarge, v) <= capBits) {
        return { version: v, segments: segsLarge };
      }
    }
    throw new Error(`QR payload too long (${bytes.length} bytes)`);
  }

  function buildCodewords(bytes, version, segments) {
    const [, totalData, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] = VERSION_L[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i -= 1) {
        bits.push((val >>> i) & 1);
      }
    };

    const smallVer = version <= 9;
    for (const seg of segments) {
      const len = seg.end - seg.start;
      if (seg.mode === 'alnum') {
        pushBits(0b0010, 4);
        pushBits(len, smallVer ? 9 : 11);
        for (let i = seg.start; i < seg.end; i += 2) {
          if (i + 1 < seg.end) {
            pushBits(ALNUM_MAP[bytes[i]] * 45 + ALNUM_MAP[bytes[i + 1]], 11);
          } else {
            pushBits(ALNUM_MAP[bytes[i]], 6);
          }
        }
      } else {
        pushBits(0b0100, 4);
        pushBits(len, smallVer ? 8 : 16);
        for (let i = seg.start; i < seg.end; i += 1) {
          pushBits(bytes[i], 8);
        }
      }
    }

    // Terminator (up to 4 zero bits)
    const maxBits = totalData * 8;
    const termLen = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < termLen; i += 1) bits.push(0);

    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    // Pack into data codewords and pad with 0xEC / 0x11
    const dataCw = new Uint8Array(totalData);
    const byteCount = bits.length / 8;
    for (let i = 0; i < byteCount; i += 1) {
      let b = 0;
      for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i * 8 + j];
      dataCw[i] = b;
    }
    const padBytes = [0xec, 0x11];
    for (let i = byteCount; i < totalData; i += 1) {
      dataCw[i] = padBytes[(i - byteCount) & 1];
    }

    // Split into RS blocks
    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < g1Blocks; i += 1) {
      const blk = dataCw.slice(offset, offset + g1Data);
      offset += g1Data;
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeRemainder(blk, ecPerBlock));
    }
    for (let i = 0; i < g2Blocks; i += 1) {
      const blk = dataCw.slice(offset, offset + g2Data);
      offset += g2Data;
      dataBlocks.push(blk);
      ecBlocks.push(rsComputeRemainder(blk, ecPerBlock));
    }

    // Interleave data codewords, then EC codewords
    const out = [];
    const maxBlockLen = Math.max(g1Data, g2Data);
    for (let col = 0; col < maxBlockLen; col += 1) {
      for (let b = 0; b < dataBlocks.length; b += 1) {
        if (col < dataBlocks[b].length) out.push(dataBlocks[b][col]);
      }
    }
    for (let col = 0; col < ecPerBlock; col += 1) {
      for (let b = 0; b < ecBlocks.length; b += 1) {
        out.push(ecBlocks[b][col]);
      }
    }
    return out;
  }

  function createMatrix(version) {
    const size = version * 4 + 17;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      modules[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    // Finder patterns + 1-module white separators
    const drawFinder = (topR, leftC) => {
      for (let dr = -1; dr <= 7; dr += 1) {
        for (let dc = -1; dc <= 7; dc += 1) {
          const r = topR + dr;
          const c = leftC + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
          const dark =
            inOuter &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setFunc(r, c, dark);
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i += 1) {
      setFunc(6, i, (i & 1) === 0);
      setFunc(i, 6, (i & 1) === 0);
    }

    // Alignment patterns (skip only the 3 corners overlapping finder patterns)
    const centers = ALIGN_POS[version];
    const cLen = centers.length;
    for (let i = 0; i < cLen; i += 1) {
      for (let j = 0; j < cLen; j += 1) {
        if ((i === 0 && j === 0) || (i === 0 && j === cLen - 1) || (i === cLen - 1 && j === 0)) continue;
        const cr = centers[i];
        const cc = centers[j];
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format info areas + dark module
    for (let i = 0; i < 9; i += 1) {
      if (i !== 6) {
        setFunc(8, i, false);
        setFunc(i, 8, false);
      }
    }
    for (let i = 0; i < 8; i += 1) {
      setFunc(8, size - 1 - i, false);
      if (i < 7) setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true); // Dark module

    // Version info areas for Versions >= 7
    if (version >= 7) {
      const vBits = computeVersionBits(version);
      for (let i = 0; i < 18; i += 1) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = Math.floor(i / 3);
        const b = size - 11 + (i % 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function placeDataBits(matrix, codewords) {
    const { size, modules, isFunc } = matrix;
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    let upward = true;

    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5; // Skip vertical timing column
      for (let step = 0; step < size; step += 1) {
        const r = upward ? size - 1 - step : step;
        for (let dx = 0; dx < 2; dx += 1) {
          const c = right - dx;
          if (isFunc[r][c]) continue;
          let dark = 0;
          if (bitIdx < totalBits) {
            dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx += 1;
          }
          modules[r][c] = dark;
        }
      }
      upward = !upward;
    }
  }

  function maskBit(mask, r, c) {
    switch (mask) {
      case 0: return ((r + c) & 1) === 0;
      case 1: return (r & 1) === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (((r >>> 1) + Math.floor(c / 3)) & 1) === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
      case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
      default: return false;
    }
  }

  function writeFormatBits(modules, size, mask) {
    const bits = computeFormatBits(mask);
    // Bit 0 is LSB, bit 14 is MSB
    const getBit = (i) => ((bits >>> i) & 1);
    // Top-left around finder
    for (let i = 0; i <= 5; i += 1) modules[8][i] = getBit(14 - i);
    modules[8][7] = getBit(8);
    modules[8][8] = getBit(7);
    modules[7][8] = getBit(6);
    for (let i = 0; i <= 5; i += 1) modules[5 - i][8] = getBit(5 - i);
    // Bottom-left & top-right
    for (let i = 0; i <= 6; i += 1) modules[size - 1 - i][8] = getBit(14 - i);
    for (let i = 0; i <= 7; i += 1) modules[8][size - 8 + i] = getBit(7 - i);
  }

  function evalPenalty(modules, size) {
    let score = 0;
    // N1: 5+ same-colored modules in a row/col
    for (let r = 0; r < size; r += 1) {
      let runColor = modules[r][0];
      let runLen = 1;
      for (let c = 1; c < size; c += 1) {
        if (modules[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }
    for (let c = 0; c < size; c += 1) {
      let runColor = modules[0][c];
      let runLen = 1;
      for (let r = 1; r < size; r += 1) {
        if (modules[r][c] === runColor) {
          runLen += 1;
        } else {
          if (runLen >= 5) score += 3 + (runLen - 5);
          runColor = modules[r][c];
          runLen = 1;
        }
      }
      if (runLen >= 5) score += 3 + (runLen - 5);
    }

    // N2: 2x2 blocks of same color
    for (let r = 0; r < size - 1; r += 1) {
      for (let c = 0; c < size - 1; c += 1) {
        const v = modules[r][c];
        if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
          score += 3;
        }
      }
    }

    // N3: finder-like 1:1:3:1:1 patterns (with 4 light modules on either side)
    const checkFinderLike = (arr) => {
      let hits = 0;
      for (let i = 0; i <= arr.length - 11; i += 1) {
        const p1 =
          arr[i] === 1 && arr[i + 1] === 0 && arr[i + 2] === 1 && arr[i + 3] === 1 && arr[i + 4] === 1 &&
          arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 0 && arr[i + 8] === 0 && arr[i + 9] === 0 && arr[i + 10] === 0;
        const p2 =
          arr[i] === 0 && arr[i + 1] === 0 && arr[i + 2] === 0 && arr[i + 3] === 0 && arr[i + 4] === 1 &&
          arr[i + 5] === 0 && arr[i + 6] === 1 && arr[i + 7] === 1 && arr[i + 8] === 1 && arr[i + 9] === 0 && arr[i + 10] === 1;
        if (p1 || p2) hits += 40;
      }
      return hits;
    };
    for (let r = 0; r < size; r += 1) score += checkFinderLike(modules[r]);
    const colArr = new Uint8Array(size);
    for (let c = 0; c < size; c += 1) {
      for (let r = 0; r < size; r += 1) colArr[r] = modules[r][c];
      score += checkFinderLike(colArr);
    }

    // N4: dark module balance
    let darkCount = 0;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) darkCount += modules[r][c];
    }
    const pct = (darkCount * 100) / (size * size);
    const k = Math.floor(Math.abs(pct - 50) / 5);
    score += k * 10;

    return score;
  }

  function encode(text) {
    const bytes = new TextEncoder().encode(String(text));
    const { version, segments } = pickVersionAndSegments(bytes);
    const codewords = buildCodewords(bytes, version, segments);
    const base = createMatrix(version);
    placeDataBits(base, codewords);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestModules = null;

    for (let mask = 0; mask < 8; mask += 1) {
      const cand = base.modules.map((row) => row.slice());
      for (let r = 0; r < base.size; r += 1) {
        for (let c = 0; c < base.size; c += 1) {
          if (!base.isFunc[r][c] && maskBit(mask, r, c)) {
            cand[r][c] ^= 1;
          }
        }
      }
      writeFormatBits(cand, base.size, mask);
      const score = evalPenalty(cand, base.size);
      if (score < bestScore) {
        bestScore = score;
        bestMask = mask;
        bestModules = cand;
      }
    }

    return { version, mask: bestMask, size: base.size, modules: bestModules };
  }

  function renderSvg(text, opts = {}) {
    const qr = encode(text);
    const quiet = opts.quiet !== undefined ? opts.quiet : 4;
    const fg = opts.fg || '#241229';
    const bg = opts.bg || '#ffffff';
    const dim = qr.size + quiet * 2;
    const parts = [];

    for (let r = 0; r < qr.size; r += 1) {
      let c = 0;
      while (c < qr.size) {
        if (qr.modules[r][c]) {
          const start = c;
          while (c < qr.size && qr.modules[r][c]) c += 1;
          parts.push(`M${start + quiet},${r + quiet}h${c - start}v1h-${c - start}z`);
        } else {
          c += 1;
        }
      }
    }

    return {
      ...qr,
      svg:
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" shape-rendering="crispEdges" role="img" aria-label="QR code for bike fit link">` +
        `<rect width="${dim}" height="${dim}" fill="${bg}"/>` +
        `<path d="${parts.join('')}" fill="${fg}"/>` +
        `</svg>`,
    };
  }

  const api = { encode, renderSvg };
  if (typeof window !== 'undefined') {
    window.SugarMagQR = api;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
