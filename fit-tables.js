/**
 * ============================================================================
 *  !!! STOP AND READ BEFORE EDITING — FROZEN BINARY CODEC LOOKUP TABLES !!!
 * ============================================================================
 *
 *  PURPOSE:
 *  This file holds EVERY static lookup table used by `fit-codec.js` to encode
 *  and decode SugarMag Bike Fit URLs (`#f=2.`, `#f=3.`) and PRINTED QR CODES.
 *
 *  WHY THESE RULES ARE STRICT (CRITICAL FOR HUMANS AND AI AGENTS):
 *  Users print bike fit sheets with QR codes and save browser bookmarks whose
 *  URLs encode binary indices into the arrays below. There is NO backend
 *  database — the URL *is* the saved data. Changing any existing index silently
 *  corrupts every previously printed QR code and bookmark in the wild.
 *
 *  --------------------------------------------------------------------------
 *  MANDATORY AI / DEVELOPER EDITING RULES:
 *  --------------------------------------------------------------------------
 *  1. NEVER REORDER, DELETE, RENAME, OR CHANGE THE CASE OF EXISTING ENTRIES
 *     in `UNIT_LIST`, `ADAPT_LIST`, `NOTE_KEY_DICT`, `NOTE_UNITS`,
 *     `BIKE_TERM_DICT`, or `HUFFMAN_CODE_LENGTHS` for an already-shipped
 *     format version (`#f=2.`, `#f=3.`).
 *
 *  2. CHECK FIXED BIT-WIDTH LIMITS BEFORE APPENDING:
 *     - `UNIT_LIST`            : 2-bit index -> MAX 4 entries  (currently 3/4)
 *     - `ADAPT_LIST`           : 2-bit index -> MAX 4 entries  (currently 4/4 — FULL)
 *     - `NOTE_KEY_DICT`        : 6-bit index -> MAX 63 entries (currently 44/63 — 19 free;
 *                                index 63 = 0b111111 is RESERVED for custom string keys)
 *     - `NOTE_UNITS`           : 4-bit index -> MAX 16 entries (currently 11/16 — 5 free)
 *     - `BIKE_TERM_DICT`       : 1-byte tokens 0x80..0xFD -> MAX 126 entries
 *                                (currently 124/126 — 2 free; 0xFE = UTF-8 escape,
 *                                0xFF = reserved)
 *     - `HUFFMAN_CODE_LENGTHS` : EXACTLY 256 entries (symbols 0..255).
 *                                MUST satisfy Kraft's equality:
 *                                  sum_{i=0..255} 2^(maxLen - L[i]) === 2^maxLen
 *                                Modifying ANY single entry breaks ALL existing
 *                                `#f=3.` Huffman-compressed URLs!
 *
 *  3. HOW TO MAKE BREAKING / EXPANSION CHANGES SAFELY:
 *     If a table is FULL or you want to retune `HUFFMAN_CODE_LENGTHS`:
 *     - DO NOT edit the v2/v3 tables in place.
 *     - Keep the v2/v3 tables frozen for decoding old `#f=2.` / `#f=3.` URLs.
 *     - Add a NEW versioned table (e.g. `BIKE_TERM_DICT_V4` or
 *       `HUFFMAN_CODE_LENGTHS_V4`) and bump the encoder in `fit-codec.js` to
 *       emit `#f=4.`, while keeping `#f=3.`, `#f=2.`, and `#fit=1.` decoders
 *       100% intact!
 *
 *  4. VERIFICATION REQUIREMENT AFTER ANY EDIT:
 *     Run BOTH in Node.js (zero browser needed):
 *       node -e "require('./fit-codec.js').selfTest()"
 *       node tests/verify-qr-suite.js
 *     This scans all 100 frozen golden QR code SVGs in `tests/qr-codes/`,
 *     verifies table bounds, Kraft equality, and asserts every QR code still
 *     decodes to its exact original configuration. If either fails, DO NOT COMMIT.
 * ============================================================================
 */
(() => {
  'use strict';

  // 2-bit unit index (0..3). DO NOT REORDER.
  const UNIT_LIST = Object.freeze(['mm', 'cm', 'in']);

  // 2-bit crank-length seat-height adaptation index (0..3). FULL (4/4). DO NOT REORDER.
  const ADAPT_LIST = Object.freeze([0, 0.5, 0.75, 1]);

  // 6-bit preset Setup Note key dictionary (indices 0..62; 63 = custom tokenized key).
  // Grouped by category (44/63 used — 19 free slots available to APPEND at the end).
  // DO NOT REORDER, DELETE, OR EDIT EXISTING STRINGS ONCE PUBLISHED.
  const NOTE_KEY_DICT = Object.freeze([
    // Frame (2)
    'Frame model', 'Frame size',
    // Saddle (3)
    'Saddle model', 'Saddle width', 'Saddle angle',
    // Fork (6)
    'Fork brand / model', 'Fork pressure', 'Fork sag', 'Fork rebound', 'Fork compression', 'Fork tokens',
    // Shock & Sag (7)
    'Shock brand / model', 'Shock pressure', 'Shock sag', 'Shock rebound', 'Shock compression', 'Shock tokens', 'Sag',
    // Tires (9)
    'Front tire', 'Front tire pressure', 'Front tire width',
    'Rear tire', 'Rear tire pressure', 'Rear tire width',
    'Tire pressure', 'Tire width', 'Tires',
    // Cockpit & Dropper (10)
    'Bar brand / model', 'Bar width', 'Bar sweep', 'Bar rise', 'Hood angle',
    'Grip / tape', 'Stem', 'Stem spacers', 'Spacers', 'Dropper travel',
    // Cleats, Pedals & Drivetrain (6)
    'Cleat position', 'Cleat setback', 'Pedals', 'Chainring(s)', 'Cassette', 'Drivetrain',
    // General (1)
    'Notes',
  ]);

  // 4-bit Setup Note numeric unit suffix table (indices 0..15; 11/16 used — 5 free slots).
  // DO NOT REORDER, DELETE, OR EDIT EXISTING ENTRIES ONCE PUBLISHED.
  const NOTE_UNITS = Object.freeze([
    '', ' psi', '°', ' mm', ' cm', ' in', ' clicks', '%', ' bar', ' Nm', 'T',
  ]);

  // Input aliases accepted during encoding -> index into NOTE_UNITS.
  // Adding new lowercase aliases pointing to existing indices is safe.
  const NOTE_UNIT_MATCH = Object.freeze({
    '': 0,
    psi: 1,
    '°': 2,
    deg: 2,
    mm: 3,
    cm: 4,
    in: 5,
    inch: 5,
    inches: 5,
    '"': 5,
    click: 6,
    clicks: 6,
    '%': 7,
    bar: 8,
    nm: 9,
    t: 10,
  });

  // 1-byte static cycling & Lauf vocabulary tokens mapped to byte values 0x80..0xFD.
  // Byte 0xFE = non-ASCII UTF-8 escape prefix; Byte 0xFF = reserved.
  // 124/126 used (2 free slots available to APPEND at the end).
  // DO NOT REORDER, DELETE, OR RENAME ANY ENTRY ONCE PUBLISHED.
  const BIKE_TERM_DICT = Object.freeze([
    // 0x80..0x97 — Multi-word setup phrases & common suffixes (24)
    ' from closed', ' from open', ' clicks', ' turns', ' tokens', ' spacers',
    ' tubeless', ' pressure', ' rebound', ' compression', ' lockout', ' preload',
    ' setback', ' saddle', ' angle', ' travel', ' offset', ' width',
    ' psi', ' bar', ' mm', ' Nm', '°', ' speed',
    // 0x98..0xB9 — Core bike anatomy & component terms (34)
    'Front', 'Rear', 'front', 'rear', 'Shock', 'Fork', 'shock', 'fork',
    'Saddle', 'Angle', 'Tire', 'Tires', 'tire', 'Wheel', 'Stem', 'Crank',
    'Bar', 'Handlebar', 'Dropper', 'Cleat', 'Pedal', 'Brake', 'Rotor', 'Chain',
    'Cassette', 'Chainring', 'Tape', 'Grip', 'Hood', 'Lever', 'Spacer', 'Token',
    'Sag', 'Carbon',
    // 0xBA..0xC9 — Lauf models, forks, bars & trims (16)
    'Lauf', 'Seigla', 'Uthald', 'Úthald', 'Elja', 'eElja', 'BC-R', 'BC-G',
    'True Grit', 'Anywhere', 'Grit', 'JAF', 'Carbonara', 'Trail Racer', 'Smoothie', 'Weekend Warrior',
    // 0xCA..0xDA — Component, suspension & wheel brands (17)
    'Shimano', 'SRAM', 'Campagnolo', 'Fox', 'RockShox', 'DT Swiss', 'Enve',
    'Zipp', 'Reserve', 'Chris King', 'Hope', 'OneUp', 'PNW', 'Wolf Tooth', 'Race Face',
    'Wahoo', 'Garmin',
    // 0xDB..0xEC — Bike, tire & saddle brands (18)
    'Specialized', 'Trek', 'Canyon', 'Cannondale', 'Giant', 'Santa Cruz', 'Cervélo',
    'Yeti', 'Pivot', 'Maxxis', 'Continental', 'Vittoria', 'Pirelli', 'Schwalbe', 'Panaracer',
    'WTB', 'Fizik', 'Ergon',
    // 0xED..0xFB — Groupsets, models & pedal standards (15)
    'AXS', 'Di2', 'Eagle', 'Transmission', 'Ultegra', 'Dura-Ace', 'GRX', 'Force',
    'Rival', 'XTR', 'SLX', 'SPD-SL', 'SPD', 'Power', 'GP5000',
  ]);

  // Frozen Static Canonical Huffman code lengths for all 256 byte values (0x00..0xFF),
  // tailored for tokenized bike setup notes (space = 4b, e/t/a/o/i/n/s/r = 5b,
  // digits = 6-7b, A-Z & top setup tokens = 8b).
  // CRITICAL: MUST have length 256 and satisfy exact Kraft equality (sum 2^(15-L[i]) == 32768).
  // NEVER MODIFY FOR #f=3 — create HUFFMAN_CODE_LENGTHS_V4 + bump to #f=4 if retuning!
  const HUFFMAN_CODE_LENGTHS = Object.freeze([
    // 0x00..0x0F (control / small binary counts)
    10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    // 0x10..0x1F
    10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    // 0x20..0x2F (' ' ! " # $ % & ' ( ) * + , - . /)
     4, 15, 15, 14, 14,  9, 14, 14,  8,  8, 14,  8,  7,  7,  7,  7,
    // 0x30..0x3F (0..9 : ; < = > ?)
     6,  6,  6,  7,  7,  6,  7,  7,  7,  7,  8, 14, 14, 14, 14, 14,
    // 0x40..0x4F (@ A..O)
    14,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,
    // 0x50..0x5F (P..Z [ \ ] ^ _)
     8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8, 14, 14, 14, 14, 14,
    // 0x60..0x6F (` a..o)
    14,  5,  7,  6,  6,  5,  7,  7,  6,  5, 10,  8,  6,  6,  5,  5,
    // 0x70..0x7F (p..z { | } ~ DEL)
     7, 10,  5,  5,  5,  6,  8,  7,  9,  7, 10, 14, 14, 14, 14, 14,
    // 0x80..0x8F (BIKE_TERM_DICT: setup phrases)
     8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,  8,
    // 0x90..0x9F (BIKE_TERM_DICT: units + anatomy)
     8,  8,  8,  8,  8,  8,  8,  8,  9,  9,  9,  9,  9,  9,  9,  9,
    // 0xA0..0xAF (BIKE_TERM_DICT: anatomy)
     9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,
    // 0xB0..0xBF (BIKE_TERM_DICT: anatomy + Lauf)
     9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,  9,
    // 0xC0..0xCF (BIKE_TERM_DICT: Lauf + brands)
     9,  9,  9,  9,  9,  9,  9,  9,  9, 10, 10, 10, 10, 10, 10, 10,
    // 0xD0..0xDF (BIKE_TERM_DICT: brands)
    10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    // 0xE0..0xEF (BIKE_TERM_DICT: brands + groupsets)
    10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10,
    // 0xF0..0xFF (BIKE_TERM_DICT: groupsets + 0xFE escape + 0xFF reserved)
    10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 11, 14,
  ]);

  const tables = Object.freeze({
    UNIT_LIST,
    ADAPT_LIST,
    NOTE_KEY_DICT,
    NOTE_UNITS,
    NOTE_UNIT_MATCH,
    BIKE_TERM_DICT,
    HUFFMAN_CODE_LENGTHS,
  });

  if (typeof window !== 'undefined') {
    window.SugarMagTables = tables;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = tables;
  }
})();
