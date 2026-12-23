/**
 * ============================================================================
 *  !!! STOP AND READ BEFORE EDITING — URL & QR BINARY CODEC ALGORITHMS !!!
 * ============================================================================
 *
 *  PURPOSE:
 *  Implements all binary bit-packing, bike-term tokenization, LZSS, and Static
 *  Canonical Huffman compression/decompression for SugarMag Bike Fit URLs and
 *  printed QR codes. Depends on frozen lookup tables in `fit-tables.js`.
 *
 *  --------------------------------------------------------------------------
 *  MANDATORY AI / DEVELOPER EDITING RULES:
 *  --------------------------------------------------------------------------
 *  1. WIRE-FORMAT IMMUTABILITY:
 *     Every published URL prefix is a PERMANENT wire contract:
 *       - `#fit=1.<b64url>` : Legacy JSON-in-Base64URL (decode-only support)
 *       - `#f=2.<b64url>`   : Bit-packed raw measurements & names (no notes)
 *       - `#f=3.<b64url>`   : Same core bits as `#f=2.` + 2-bit notesMode +
 *                             byte-aligned notes tail (4-way adaptive:
 *                             0=raw, 1=LZSS, 2=Huffman, 3=LZSS+Huffman)
 *     NEVER change bit widths, field order, scale factors, escape bytes, or
 *     canonical Huffman bit-assignment rules for `#fit=1.`, `#f=2.`, or `#f=3.`.
 *
 *  2. ADDING NEW FIELDS OR CHANGING COMPRESSION:
 *     - Keep `#fit=1.`, `#f=2.`, and `#f=3.` decoders 100% untouched.
 *     - Introduce `#f=4.` in both encoder and decoder.
 *     - Keep emitting `#f=2.` when a fit has no Setup Notes (minimum QR size).
 *
 *  3. BIT-LEVEL SPEC FOR `#f=2.` AND `#f=3.` (DO NOT DRIFT):
 *     Header (8 bits):
 *       [2b unitIdx][1b diagA][1b withB][1b diagB][2b adaptIdx][1b hasCockpitB]
 *     Bike A:
 *       [3b optMask: barW, crank, meas]
 *       [5 x 12b lengths in 0.5mm units, 0=blank, max 2047.5mm]
 *       [opt 12b barW][opt 8b crank: (mm-100)*2+1][opt 12b meas]
 *       [5b nameALen (0..31)][nameALen x 8b UTF-8]
 *     Bike B (only if withB == 1):
 *       [3b optMask][5 x 12b lengths][opt barW/crank/meas]
 *       [if hasCockpitB: 8b stemLen-20, 8b (ang+60)*2+1, 8b (ht-50)*4+1]
 *       [5b nameBLen (0..31)][nameBLen x 8b UTF-8]
 *     Notes Tail (ONLY in `#f=3.`):
 *       [2b notesMode: 0=raw, 1=lzss, 2=huff, 3=lzss+huff]
 *       [align to next byte boundary (0..7 zero pad bits)]
 *       [remaining bytes]:
 *         - mode 0: raw notes bit-stream
 *         - mode 1: LZSS(raw notes)
 *         - mode 2: [varint rawLen (1B <128, 2B >=128)][Huffman(raw notes)]
 *         - mode 3: [varint lzssLen (1B <128, 2B >=128)][Huffman(LZSS(raw notes))]
 *     Notes Bit-Stream (per bike: Bike A, then Bike B if withB == 1):
 *       [4b count (0..15)] x count:
 *         Key:   [6b kCode: 0..62 => NOTE_KEY_DICT[kCode];
 *                           63 => [5b len][alignByte][len B tokenized]]
 *         Value: [1b vMode: 0 => [4b unitIdx][14b signedTenths + 8192];
 *                           1 => [7b len (0..127)][alignByte][len B tokenized]]
 *
 *  4. MANDATORY VERIFICATION AFTER ANY EDIT:
 *     Run BOTH in Node.js (zero browser needed):
 *       node -e "require('./fit-codec.js').selfTest()"
 *       node tests/verify-qr-suite.js
 *     `verify-qr-suite.js` scans all 100 frozen QR code SVGs in `tests/qr-codes/`
 *     end-to-end and asserts every single one decodes back to its known original
 *     bike fit configuration. NEVER commit if either check fails.
 * ============================================================================
 */
(() => {
  'use strict';

  const TABLES =
    typeof window !== 'undefined' && window.SugarMagTables
      ? window.SugarMagTables
      : typeof require === 'function'
        ? require('./fit-tables.js')
        : null;

  if (!TABLES) {
    throw new Error('SugarMagTables (fit-tables.js) must be loaded before fit-codec.js');
  }

  const {
    UNIT_LIST,
    ADAPT_LIST,
    NOTE_KEY_DICT,
    NOTE_UNITS,
    NOTE_UNIT_MATCH,
    BIKE_TERM_DICT,
    HUFFMAN_CODE_LENGTHS,
  } = TABLES;

  const NOTE_KEY_MAP = new Map(NOTE_KEY_DICT.map((k, i) => [k.toLowerCase(), i]));

  // Longest-first matcher for greedy single-byte dictionary tokenization
  const BIKE_TERM_MATCHERS = BIKE_TERM_DICT
    .map((term, idx) => ({ term, token: 0x80 + idx }))
    .sort((a, b) => b.term.length - a.term.length);

  // ---------- Canonical Static Huffman Table Builder (RFC 1951 canonical order) ----------
  function buildCanonicalHuffman(lengths) {
    if (!lengths || lengths.length !== 256) {
      throw new Error('HUFFMAN_CODE_LENGTHS must contain exactly 256 entries');
    }
    let maxLen = 0;
    for (let i = 0; i < 256; i += 1) {
      const l = lengths[i];
      if (!Number.isInteger(l) || l < 1 || l > 15) {
        throw new Error(`Invalid Huffman length ${l} for symbol ${i}`);
      }
      if (l > maxLen) maxLen = l;
    }

    // Verify exact Kraft equality: sum(2^(maxLen - L[i])) === 2^maxLen
    const blCount = new Uint32Array(maxLen + 1);
    let kraft = 0;
    for (let i = 0; i < 256; i += 1) {
      blCount[lengths[i]] += 1;
      kraft += 1 << (maxLen - lengths[i]);
    }
    if (kraft !== (1 << maxLen)) {
      throw new Error(`Huffman table fails Kraft equality (${kraft} !== ${1 << maxLen})`);
    }

    const nextCode = new Uint32Array(maxLen + 1);
    let code = 0;
    for (let bits = 1; bits <= maxLen; bits += 1) {
      code = (code + blCount[bits - 1]) << 1;
      nextCode[bits] = code;
    }

    const encCodes = new Uint32Array(256);
    const encLens = new Uint8Array(256);
    // Flat binary trie for fast O(bits) decoding: node = { l, r, sym }
    const root = { l: null, r: null, sym: -1 };

    for (let sym = 0; sym < 256; sym += 1) {
      const len = lengths[sym];
      const c = nextCode[len];
      nextCode[len] += 1;
      encCodes[sym] = c;
      encLens[sym] = len;

      let node = root;
      for (let b = len - 1; b >= 0; b -= 1) {
        const bit = (c >>> b) & 1;
        if (bit === 0) {
          if (!node.l) node.l = { l: null, r: null, sym: -1 };
          node = node.l;
        } else {
          if (!node.r) node.r = { l: null, r: null, sym: -1 };
          node = node.r;
        }
      }
      node.sym = sym;
    }

    return { encCodes, encLens, root, maxLen };
  }

  const HUFF = buildCanonicalHuffman(HUFFMAN_CODE_LENGTHS);

  function huffmanEncode(bytes) {
    const bw = createBitWriter();
    for (let i = 0; i < bytes.length; i += 1) {
      const sym = bytes[i];
      bw.write(HUFF.encCodes[sym], HUFF.encLens[sym]);
    }
    return bw.toBytes();
  }

  function huffmanDecode(encodedBytes, expectedLen) {
    const out = new Uint8Array(expectedLen);
    let bitPos = 0;
    const totalBits = encodedBytes.length * 8;
    for (let i = 0; i < expectedLen; i += 1) {
      let node = HUFF.root;
      while (node.sym < 0) {
        if (bitPos >= totalBits) throw new Error('Truncated Huffman stream');
        const bit = (encodedBytes[bitPos >>> 3] >>> (7 - (bitPos & 7))) & 1;
        bitPos += 1;
        node = bit === 0 ? node.l : node.r;
        if (!node) throw new Error('Invalid Huffman bit sequence');
      }
      out[i] = node.sym;
    }
    return out;
  }

  // ---------- Notes Helpers ----------
  function normalizeNotes(arr) {
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        k: typeof item.k === 'string' ? item.k : '',
        v: typeof item.v === 'string' ? item.v : '',
      }));
  }

  function getNonEmptyNotes(arr) {
    return normalizeNotes(arr)
      .map((n) => ({ k: n.k.trim(), v: n.v.trim() }))
      .filter((n) => n.k !== '' || n.v !== '');
  }

  // ---------- Base64URL & Bit-Stream Primitives ----------
  function bytesToBase64Url(bytes) {
    if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
      return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(b64url) {
    const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
    if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
      return new Uint8Array(Buffer.from(padded, 'base64'));
    }
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function createBitWriter() {
    const bits = [];
    return {
      write(val, len) {
        const v = val >>> 0;
        for (let i = len - 1; i >= 0; i -= 1) bits.push((v >>> i) & 1);
      },
      writeBytes(arr) {
        for (let i = 0; i < arr.length; i += 1) this.write(arr[i], 8);
      },
      alignByte() {
        while (bits.length % 8 !== 0) bits.push(0);
      },
      toBytes() {
        const out = new Uint8Array(Math.ceil(bits.length / 8));
        for (let i = 0; i < bits.length; i += 1) {
          if (bits[i]) out[i >>> 3] |= 1 << (7 - (i & 7));
        }
        return out;
      },
    };
  }

  function createBitReader(bytes) {
    let pos = 0;
    const total = bytes.length * 8;
    return {
      read(len) {
        if (pos + len > total) throw new Error('Truncated fit payload');
        let v = 0;
        for (let i = 0; i < len; i += 1) {
          const b = (bytes[pos >>> 3] >>> (7 - (pos & 7))) & 1;
          v = (v << 1) | b;
          pos += 1;
        }
        return v;
      },
      readBytes(n) {
        const out = new Uint8Array(n);
        for (let i = 0; i < n; i += 1) out[i] = this.read(8);
        return out;
      },
      alignByte() {
        if (pos % 8 !== 0) pos += 8 - (pos % 8);
      },
      byteOffset() {
        return pos >>> 3;
      },
    };
  }

  function truncUtf8(str, maxBytes) {
    const clean = (str || '').trim();
    if (!clean) return new Uint8Array(0);
    const enc = new TextEncoder().encode(clean);
    if (enc.length <= maxBytes) return enc;
    let end = maxBytes;
    while (end > 0 && (enc[end] & 0xc0) === 0x80) end -= 1;
    return enc.slice(0, end);
  }

  // ---------- Bike Dictionary Tokenizer (0x80..0xFD tokens, 0xFE UTF-8 escape) ----------
  function tokenizeBikeText(str, maxBytes) {
    const clean = (str || '').trim();
    if (!clean) return new Uint8Array(0);
    const out = [];
    const te = new TextEncoder();
    let i = 0;
    while (i < clean.length) {
      let matched = null;
      for (let m = 0; m < BIKE_TERM_MATCHERS.length; m += 1) {
        const cand = BIKE_TERM_MATCHERS[m];
        if (clean.startsWith(cand.term, i)) {
          matched = cand;
          break;
        }
      }
      if (matched) {
        if (out.length + 1 > maxBytes) break;
        out.push(matched.token);
        i += matched.term.length;
      } else {
        const cp = clean.codePointAt(i);
        const ch = String.fromCodePoint(cp);
        const utf8 = te.encode(ch);
        let needed = 0;
        for (let b = 0; b < utf8.length; b += 1) needed += utf8[b] >= 0x80 ? 2 : 1;
        if (out.length + needed > maxBytes) break;
        for (let b = 0; b < utf8.length; b += 1) {
          if (utf8[b] >= 0x80) {
            out.push(0xfe, utf8[b]);
          } else {
            out.push(utf8[b]);
          }
        }
        i += ch.length;
      }
    }
    return new Uint8Array(out);
  }

  function detokenizeBikeText(bytes) {
    const te = new TextEncoder();
    const raw = [];
    for (let i = 0; i < bytes.length; i += 1) {
      const b = bytes[i];
      if (b === 0xfe) {
        if (i + 1 < bytes.length) raw.push(bytes[++i]);
      } else if (b >= 0x80 && b - 0x80 < BIKE_TERM_DICT.length) {
        const termBytes = te.encode(BIKE_TERM_DICT[b - 0x80]);
        for (let j = 0; j < termBytes.length; j += 1) raw.push(termBytes[j]);
      } else {
        raw.push(b);
      }
    }
    return new TextDecoder().decode(new Uint8Array(raw));
  }

  // ---------- Synchronous LZSS Compressor (window <= 255, match len 3..18) ----------
  function lzssCompress(input) {
    const out = [];
    let i = 0;
    const n = input.length;
    while (i < n) {
      const flagIdx = out.length;
      out.push(0);
      let flags = 0;
      for (let bit = 0; bit < 8 && i < n; bit += 1) {
        let bestLen = 0;
        let bestDist = 0;
        const maxDist = Math.min(255, i);
        const maxLen = Math.min(18, n - i);
        if (maxLen >= 3) {
          for (let d = 1; d <= maxDist; d += 1) {
            let l = 0;
            while (l < maxLen && input[i - d + l] === input[i + l]) l += 1;
            if (l > bestLen) {
              bestLen = l;
              bestDist = d;
              if (bestLen === maxLen) break;
            }
          }
        }
        if (bestLen >= 3) {
          flags |= 1 << bit;
          out.push(bestDist, bestLen - 3);
          i += bestLen;
        } else {
          out.push(input[i]);
          i += 1;
        }
      }
      out[flagIdx] = flags;
    }
    return new Uint8Array(out);
  }

  function lzssDecompress(input) {
    const out = [];
    let i = 0;
    const n = input.length;
    while (i < n) {
      const flags = input[i++];
      for (let bit = 0; bit < 8 && i < n; bit += 1) {
        if ((flags >>> bit) & 1) {
          if (i + 1 >= n) throw new Error('Corrupt LZSS stream');
          const dist = input[i++];
          const len = input[i++] + 3;
          const start = out.length - dist;
          if (start < 0) throw new Error('Invalid LZSS back-reference');
          for (let k = 0; k < len; k += 1) out.push(out[start + k]);
        } else {
          out.push(input[i++]);
        }
      }
    }
    return new Uint8Array(out);
  }

  function frameHuffman(origLen, huffBytes) {
    const hdr = origLen < 128
      ? [origLen]
      : [0x80 | ((origLen >>> 8) & 0x7f), origLen & 0xff];
    const framed = new Uint8Array(hdr.length + huffBytes.length);
    for (let i = 0; i < hdr.length; i += 1) framed[i] = hdr[i];
    framed.set(huffBytes, hdr.length);
    return framed;
  }

  function unframeHuffman(tail) {
    if (tail.length < 1) throw new Error('Truncated Huffman notes tail');
    let origLen;
    let offset;
    if ((tail[0] & 0x80) === 0) {
      origLen = tail[0];
      offset = 1;
    } else {
      if (tail.length < 2) throw new Error('Truncated 2-byte Huffman length');
      origLen = ((tail[0] & 0x7f) << 8) | tail[1];
      offset = 2;
    }
    return huffmanDecode(tail.slice(offset), origLen);
  }

  // ---------- 4-Way Adaptive Notes Compression (0=raw, 1=LZSS, 2=Huff, 3=LZSS+Huff) ----------
  function compressNotesTail(rawNotes) {
    let bestMode = 0;
    let bestBytes = rawNotes;

    const lzss = lzssCompress(rawNotes);
    if (lzss.length < bestBytes.length) {
      bestMode = 1;
      bestBytes = lzss;
    }

    if (rawNotes.length <= 32767) {
      const framed = frameHuffman(rawNotes.length, huffmanEncode(rawNotes));
      if (framed.length < bestBytes.length) {
        bestMode = 2;
        bestBytes = framed;
      }
    }

    if (lzss.length <= 32767) {
      const framed = frameHuffman(lzss.length, huffmanEncode(lzss));
      if (framed.length < bestBytes.length) {
        bestMode = 3;
        bestBytes = framed;
      }
    }

    return { mode: bestMode, bytes: bestBytes };
  }

  function decompressNotesTail(mode, tail) {
    if (mode === 0) return tail;
    if (mode === 1) return lzssDecompress(tail);
    if (mode === 2) return unframeHuffman(tail);
    if (mode === 3) return lzssDecompress(unframeHuffman(tail));
    throw new Error(`Unsupported notes compression mode: ${mode}`);
  }

  // ---------- Measurement Field Encoders ----------
  function encLen12(mm) {
    if (mm === null || mm === undefined || Number.isNaN(mm) || mm <= 0) return 0;
    return Math.max(1, Math.min(4095, Math.round(mm * 2)));
  }

  function decLen12(raw) {
    return raw === 0 ? null : raw / 2;
  }

  function encCrank8(mm) {
    if (mm === null || mm === undefined || Number.isNaN(mm) || mm < 100) return 0;
    return Math.max(1, Math.min(255, Math.round((mm - 100) * 2) + 1));
  }

  function decCrank8(raw) {
    return raw === 0 ? null : 100 + (raw - 1) / 2;
  }

  function encodeNotesList(bw, list) {
    const clean = getNonEmptyNotes(list).slice(0, 15);
    bw.write(clean.length, 4);
    for (const item of clean) {
      const presetIdx = NOTE_KEY_MAP.get(item.k.toLowerCase());
      if (presetIdx !== undefined) {
        bw.write(presetIdx, 6);
      } else {
        bw.write(63, 6);
        const kBytes = tokenizeBikeText(item.k, 31);
        bw.write(kBytes.length, 5);
        bw.alignByte();
        bw.writeBytes(kBytes);
      }

      const numMatch = item.v.match(/^([+-]?\d+(?:\.\d)?)\s*(|psi|°|deg|mm|cm|in|inch|inches|"|clicks?|%|bar|nm|t)$/i);
      const parsedNum = numMatch ? Number(numMatch[1]) : NaN;
      const unitKey = numMatch ? numMatch[2].toLowerCase() : '';
      const unitIdx = numMatch && NOTE_UNIT_MATCH[unitKey] !== undefined ? NOTE_UNIT_MATCH[unitKey] : -1;
      if (
        numMatch &&
        unitIdx >= 0 &&
        Number.isFinite(parsedNum) &&
        parsedNum >= -819.1 &&
        parsedNum <= 819.1
      ) {
        bw.write(0, 1); // Numeric + unit mode (19 bits)
        bw.write(unitIdx, 4);
        bw.write(Math.round(parsedNum * 10) + 8192, 14);
      } else {
        bw.write(1, 1); // Tokenized bike-dictionary string mode
        const vBytes = tokenizeBikeText(item.v, 127);
        bw.write(vBytes.length, 7);
        bw.alignByte();
        bw.writeBytes(vBytes);
      }
    }
  }

  function decodeNotesList(br) {
    const count = br.read(4);
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const kCode = br.read(6);
      let k = '';
      if (kCode < 63) {
        k = NOTE_KEY_DICT[kCode] || '';
      } else {
        const kLen = br.read(5);
        br.alignByte();
        k = kLen > 0 ? detokenizeBikeText(br.readBytes(kLen)) : '';
      }

      const vMode = br.read(1);
      let v = '';
      if (vMode === 0) {
        const uIdx = br.read(4);
        const rawTenths = br.read(14) - 8192;
        const num = rawTenths / 10;
        const numStr = Number.isInteger(num) ? String(num) : num.toFixed(1);
        v = `${numStr}${NOTE_UNITS[uIdx] || ''}`;
      } else {
        const vLen = br.read(7);
        br.alignByte();
        v = vLen > 0 ? detokenizeBikeText(br.readBytes(vLen)) : '';
      }
      out.push({ k, v });
    }
    return out;
  }

  function defaultEmptyState() {
    return {
      bikeAName: '',
      bikeBName: '',
      dCS: null,
      hC: null,
      hS: null,
      dSL: null,
      hL: null,
      diagonalA: false,
      barW: null,
      measuredDCL: null,
      b_hC: null,
      b_dCS: null,
      b_hS: null,
      b_dSL: null,
      b_hL: null,
      diagonalB: false,
      b_barW: null,
      measuredDCL_B: null,
      b_stemLen: 100,
      b_stemAngle: -6,
      b_headAngle: 72.5,
      a_stemLen: null,
      a_stemAngle: null,
      a_headAngle: null,
      crankLenA: null,
      b_crankLen: null,
      crankAdapt: 1,
      notesA: [],
      notesB: [],
    };
  }

  function hasBikeAData(st) {
    if (!st) return false;
    if (typeof st.bikeAName === 'string' && st.bikeAName.trim() !== '') return true;
    if (getNonEmptyNotes(st.notesA).length > 0) return true;
    return ['dCS', 'hC', 'hS', 'dSL', 'hL', 'barW', 'measuredDCL', 'crankLenA'].some(
      (id) => st[id] !== null && st[id] !== undefined
    );
  }

  function hasBikeBData(st) {
    if (!st) return false;
    if (typeof st.bikeBName === 'string' && st.bikeBName.trim() !== '') return true;
    if (getNonEmptyNotes(st.notesB).length > 0) return true;
    return ['b_hC', 'b_dCS', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'measuredDCL_B', 'b_crankLen'].some(
      (id) => st[id] !== null && st[id] !== undefined
    );
  }

  // ---------- Main Public Hash Encoder / Decoder ----------
  function encodeFitHash({ state, unit = 'cm', showComparison = false, includeB = false }) {
    const withB = Boolean(includeB && showComparison && hasBikeBData(state));
    if (!hasBikeAData(state) && !withB) return '';

    const bw = createBitWriter();
    const uIdx = Math.max(0, UNIT_LIST.indexOf(unit));
    const adIdx = ADAPT_LIST.includes(Number(state.crankAdapt)) ? ADAPT_LIST.indexOf(Number(state.crankAdapt)) : 3;

    const sL = state.b_stemLen;
    const sA = state.b_stemAngle;
    const hA = state.b_headAngle;
    const hasCockpitB = Boolean(
      withB && (
        (sL !== null && Math.round(sL) !== 100) ||
        (sA !== null && Math.round(sA * 2) !== -12) ||
        (hA !== null && Math.round(hA * 4) !== 290) ||
        sL === null || sA === null || hA === null
      )
    );

    // 8-bit header
    bw.write(uIdx, 2);
    bw.write(state.diagonalA ? 1 : 0, 1);
    bw.write(withB ? 1 : 0, 1);
    bw.write(withB && state.diagonalB ? 1 : 0, 1);
    bw.write(adIdx, 2);
    bw.write(hasCockpitB ? 1 : 0, 1);

    // Bike A
    const barWA = state.diagonalA ? encLen12(state.barW) : 0;
    const crankA = encCrank8(state.crankLenA);
    const measA = encLen12(state.measuredDCL);
    bw.write(barWA > 0 ? 1 : 0, 1);
    bw.write(crankA > 0 ? 1 : 0, 1);
    bw.write(measA > 0 ? 1 : 0, 1);
    bw.write(encLen12(state.dCS), 12);
    bw.write(encLen12(state.hC), 12);
    bw.write(encLen12(state.hS), 12);
    bw.write(encLen12(state.dSL), 12);
    bw.write(encLen12(state.hL), 12);
    if (barWA > 0) bw.write(barWA, 12);
    if (crankA > 0) bw.write(crankA, 8);
    if (measA > 0) bw.write(measA, 12);

    const nameABytes = truncUtf8(state.bikeAName, 31);
    bw.write(nameABytes.length, 5);
    bw.writeBytes(nameABytes);

    if (withB) {
      const barWB = state.diagonalB ? encLen12(state.b_barW) : 0;
      const crankB = encCrank8(state.b_crankLen);
      const measB = encLen12(state.measuredDCL_B);
      bw.write(barWB > 0 ? 1 : 0, 1);
      bw.write(crankB > 0 ? 1 : 0, 1);
      bw.write(measB > 0 ? 1 : 0, 1);
      bw.write(encLen12(state.b_dCS), 12);
      bw.write(encLen12(state.b_hC), 12);
      bw.write(encLen12(state.b_hS), 12);
      bw.write(encLen12(state.b_dSL), 12);
      bw.write(encLen12(state.b_hL), 12);
      if (barWB > 0) bw.write(barWB, 12);
      if (crankB > 0) bw.write(crankB, 8);
      if (measB > 0) bw.write(measB, 12);

      if (hasCockpitB) {
        const eSL = sL !== null && sL > 20 ? Math.max(1, Math.min(255, Math.round(sL - 20))) : 0;
        const eSA = sA !== null && !Number.isNaN(sA) ? Math.max(1, Math.min(255, Math.round((sA + 60) * 2) + 1)) : 0;
        const eHA = hA !== null && hA >= 50 ? Math.max(1, Math.min(255, Math.round((hA - 50) * 4) + 1)) : 0;
        bw.write(eSL, 8);
        bw.write(eSA, 8);
        bw.write(eHA, 8);
      }

      const nameBBytes = truncUtf8(state.bikeBName, 31);
      bw.write(nameBBytes.length, 5);
      bw.writeBytes(nameBBytes);
    }

    const notesA = getNonEmptyNotes(state.notesA);
    const notesB = withB ? getNonEmptyNotes(state.notesB) : [];
    if (notesA.length === 0 && notesB.length === 0) {
      return `#f=2.${bytesToBase64Url(bw.toBytes())}`;
    }

    const nbw = createBitWriter();
    encodeNotesList(nbw, notesA);
    if (withB) encodeNotesList(nbw, notesB);
    const { mode, bytes: tailBytes } = compressNotesTail(nbw.toBytes());

    bw.write(mode, 2);
    bw.alignByte();
    bw.writeBytes(tailBytes);

    return `#f=3.${bytesToBase64Url(bw.toBytes())}`;
  }

  function decodeFitHash(rawHash, createEmptyStateFn = defaultEmptyState) {
    if (!rawHash || typeof rawHash !== 'string') return null;

    // v2 / v3 compact binary format
    const mBin = rawHash.match(/#f=([23])\.([A-Za-z0-9_-]+)/);
    if (mBin) {
      try {
        const ver = Number(mBin[1]);
        const bytes = base64UrlToBytes(mBin[2]);
        const br = createBitReader(bytes);
        const uIdx = br.read(2);
        const diagonalA = br.read(1) === 1;
        const withB = br.read(1) === 1;
        const diagonalB = br.read(1) === 1;
        const adIdx = br.read(2);
        const hasCockpitB = br.read(1) === 1;

        const next = createEmptyStateFn();
        next.diagonalA = diagonalA;
        next.diagonalB = diagonalB;
        next.crankAdapt = ADAPT_LIST[adIdx] !== undefined ? ADAPT_LIST[adIdx] : 1;

        const hasBarWA = br.read(1) === 1;
        const hasCrankA = br.read(1) === 1;
        const hasMeasA = br.read(1) === 1;
        next.dCS = decLen12(br.read(12));
        next.hC = decLen12(br.read(12));
        next.hS = decLen12(br.read(12));
        next.dSL = decLen12(br.read(12));
        next.hL = decLen12(br.read(12));
        if (hasBarWA) next.barW = decLen12(br.read(12));
        if (hasCrankA) next.crankLenA = decCrank8(br.read(8));
        if (hasMeasA) next.measuredDCL = decLen12(br.read(12));

        const nameALen = br.read(5);
        if (nameALen > 0) next.bikeAName = new TextDecoder().decode(br.readBytes(nameALen));

        if (withB) {
          const hasBarWB = br.read(1) === 1;
          const hasCrankB = br.read(1) === 1;
          const hasMeasB = br.read(1) === 1;
          next.b_dCS = decLen12(br.read(12));
          next.b_hC = decLen12(br.read(12));
          next.b_hS = decLen12(br.read(12));
          next.b_dSL = decLen12(br.read(12));
          next.b_hL = decLen12(br.read(12));
          if (hasBarWB) next.b_barW = decLen12(br.read(12));
          if (hasCrankB) next.b_crankLen = decCrank8(br.read(8));
          if (hasMeasB) next.measuredDCL_B = decLen12(br.read(12));

          if (hasCockpitB) {
            const rSL = br.read(8);
            const rSA = br.read(8);
            const rHA = br.read(8);
            next.b_stemLen = rSL === 0 ? null : rSL + 20;
            next.b_stemAngle = rSA === 0 ? null : (rSA - 1) / 2 - 60;
            next.b_headAngle = rHA === 0 ? null : 50 + (rHA - 1) / 4;
          }

          const nameBLen = br.read(5);
          if (nameBLen > 0) next.bikeBName = new TextDecoder().decode(br.readBytes(nameBLen));
        }

        if (ver === 3) {
          const notesMode = br.read(2);
          br.alignByte();
          const tail = bytes.slice(br.byteOffset());
          const notesBytes = decompressNotesTail(notesMode, tail);
          const nbr = createBitReader(notesBytes);
          next.notesA = decodeNotesList(nbr);
          if (withB) next.notesB = decodeNotesList(nbr);
        }

        const unit = UNIT_LIST[uIdx] || 'cm';
        return { state: next, unit, hasB: withB || hasBikeBData(next) };
      } catch {
        return null;
      }
    }

    // Legacy v1 JSON format (#fit=1.<base64url>) — DO NOT REMOVE
    const match = rawHash.match(/#fit=1\.([A-Za-z0-9_-]+)/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(new TextDecoder().decode(base64UrlToBytes(match[1])));
      if (!parsed || typeof parsed !== 'object') return null;
      const next = createEmptyStateFn();
      const toNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

      if (typeof parsed.an === 'string') next.bikeAName = parsed.an;
      if (Array.isArray(parsed.a)) {
        next.dCS = toNum(parsed.a[0]);
        next.hC = toNum(parsed.a[1]);
        next.hS = toNum(parsed.a[2]);
        next.dSL = toNum(parsed.a[3]);
        next.hL = toNum(parsed.a[4]);
      }
      next.diagonalA = parsed.da === 1;
      if (parsed.wa !== undefined) next.barW = toNum(parsed.wa);
      if (parsed.ca !== undefined) next.crankLenA = toNum(parsed.ca);
      if (parsed.ma !== undefined) next.measuredDCL = toNum(parsed.ma);

      if (typeof parsed.bn === 'string') next.bikeBName = parsed.bn;
      if (Array.isArray(parsed.b)) {
        next.b_dCS = toNum(parsed.b[0]);
        next.b_hC = toNum(parsed.b[1]);
        next.b_hS = toNum(parsed.b[2]);
        next.b_dSL = toNum(parsed.b[3]);
        next.b_hL = toNum(parsed.b[4]);
      }
      next.diagonalB = parsed.db === 1;
      if (parsed.wb !== undefined) next.b_barW = toNum(parsed.wb);
      if (parsed.cb !== undefined) next.b_crankLen = toNum(parsed.cb);
      if (parsed.ad !== undefined && ADAPT_LIST.includes(Number(parsed.ad))) {
        next.crankAdapt = Number(parsed.ad);
      }
      if (parsed.mb !== undefined) next.measuredDCL_B = toNum(parsed.mb);
      if (Array.isArray(parsed.st)) {
        next.b_stemLen = toNum(parsed.st[0]);
        next.b_stemAngle = toNum(parsed.st[1]);
        next.b_headAngle = toNum(parsed.st[2]);
      }

      const unit = UNIT_LIST.includes(parsed.u) ? parsed.u : 'cm';
      return { state: next, unit, hasB: hasBikeBData(next) };
    } catch {
      return null;
    }
  }

  // ---------- Built-In Self-Test (run via `node -e "require('./fit-codec.js').selfTest()"`) ----------
  function selfTest() {
    const assert = (cond, msg) => {
      if (!cond) throw new Error(`SugarMagCodec selfTest FAILED: ${msg}`);
    };

    // 1. Table size & uniqueness invariants
    assert(UNIT_LIST.length <= 4, 'UNIT_LIST exceeds 2-bit capacity');
    assert(ADAPT_LIST.length <= 4, 'ADAPT_LIST exceeds 2-bit capacity');
    assert(NOTE_KEY_DICT.length <= 63, 'NOTE_KEY_DICT exceeds 6-bit capacity (63 reserved)');
    assert(new Set(NOTE_KEY_DICT.map((k) => k.toLowerCase())).size === NOTE_KEY_DICT.length, 'NOTE_KEY_DICT has duplicate entries');
    assert(NOTE_UNITS.length <= 16, 'NOTE_UNITS exceeds 4-bit capacity');
    assert(BIKE_TERM_DICT.length <= 126, 'BIKE_TERM_DICT exceeds 0x80..0xFD capacity');
    assert(new Set(BIKE_TERM_DICT).size === BIKE_TERM_DICT.length, 'BIKE_TERM_DICT has duplicate entries');
    assert(HUFFMAN_CODE_LENGTHS.length === 256, 'HUFFMAN_CODE_LENGTHS must have 256 entries');

    // 2. Frozen golden v2 vector (must decode identically forever)
    const g2 = decodeFitHash('#f=2.Bkx0RpAo0Y9lJGVXRoYWxkA');
    assert(g2 && g2.unit === 'mm', 'Golden v2 unit mismatch');
    assert(g2.state.bikeAName === 'Uthald' && g2.state.dCS === 797 && g2.state.crankLenA === 172.5, 'Golden v2 Bike A mismatch');

    // 3. Frozen golden v1 legacy JSON vector
    const g1 = decodeFitHash('#fit=1.eyJhbiI6IlV0aGFsZCIsImEiOls3OTcsMjgyLDEwMzQsODM4LDk4NV19');
    assert(g1 && g1.state.bikeAName === 'Uthald' && g1.state.hS === 1034, 'Golden v1 decode mismatch');

    // 4. All 4 compression modes (0=raw, 1=LZSS, 2=Huff, 3=LZSS+Huff) round-trip
    const testBufs = [
      new TextEncoder().encode('Short'),
      new TextEncoder().encode('Slightly nose down for steep climbs, check bolt torque after 100 miles'),
      new TextEncoder().encode('4 clicks from closed | 4 clicks from closed | 4 clicks from closed | 4 clicks from closed'),
    ];
    for (const buf of testBufs) {
      for (let mode = 0; mode <= 3; mode += 1) {
        let payload;
        if (mode === 0) payload = buf;
        else if (mode === 1) payload = lzssCompress(buf);
        else if (mode === 2) payload = frameHuffman(buf.length, huffmanEncode(buf));
        else {
          const l = lzssCompress(buf);
          payload = frameHuffman(l.length, huffmanEncode(l));
        }
        const back = decompressNotesTail(mode, payload);
        assert(
          back.length === buf.length && back.every((v, idx) => v === buf[idx]),
          `Compression mode ${mode} round-trip mismatch`
        );
      }
    }

    // 5. Full v3 round-trip with Lauf terms + custom prose + 2-bike comparison
    const richState = {
      ...defaultEmptyState(),
      bikeAName: 'Lauf Elja',
      dCS: 745, hC: 340, hS: 1045, dSL: 675, hL: 1030, crankLenA: 170,
      notesA: [
        { k: 'Fork pressure', v: '95 psi' },
        { k: 'Shock pressure', v: '185 psi' },
        { k: 'Shock rebound', v: '5 clicks from closed' },
        { k: 'Handlebar', v: 'Lauf Smoothie 420 mm' },
        { k: 'Saddle angle', v: '-1.5°' },
        { k: 'Notes', v: 'Slightly nose down for steep climbs, check bolt torque after 100 miles' },
      ],
      bikeBName: 'BC-R',
      b_dCS: 711, b_hC: 270, b_hS: 955, b_dSL: 698, b_hL: 890, b_crankLen: 172.5,
      notesB: [
        { k: 'Front tire', v: '28 mm GP5000 tubeless 65 psi' },
        { k: 'Drivetrain', v: 'SRAM Force AXS' },
      ],
    };
    const h3 = encodeFitHash({ state: richState, unit: 'mm', showComparison: true, includeB: true });
    assert(h3.startsWith('#f=3.'), 'Expected #f=3. for fit with notes');
    const dec3 = decodeFitHash(h3);
    assert(dec3 && dec3.state.bikeAName === 'Lauf Elja' && dec3.state.bikeBName === 'BC-R', 'v3 names mismatch');
    assert(JSON.stringify(dec3.state.notesA) === JSON.stringify(richState.notesA), 'v3 notesA mismatch');
    assert(JSON.stringify(dec3.state.notesB) === JSON.stringify(richState.notesB), 'v3 notesB mismatch');

    return { ok: true, v3SampleHash: h3, v3Len: h3.length };
  }

  const codec = Object.freeze({
    normalizeNotes,
    getNonEmptyNotes,
    tokenizeBikeText,
    detokenizeBikeText,
    lzssCompress,
    lzssDecompress,
    huffmanEncode,
    huffmanDecode,
    compressNotesTail,
    decompressNotesTail,
    encodeFitHash,
    decodeFitHash,
    selfTest,
  });

  if (typeof window !== 'undefined') {
    window.SugarMagCodec = codec;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = codec;
  }
})();
