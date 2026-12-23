#!/usr/bin/env node
/**
 * Generates 100 deterministic golden bike-fit configurations, encodes them
 * into SugarMag URLs + scannable QR SVGs (`tests/qr-codes/001.svg`..`100.svg`),
 * and writes known-answer fixtures to `tests/golden-fixtures.json`.
 *
 * WARNING: Only re-run this generator when intentionally creating/extending
 * golden fixtures — NEVER overwrite existing golden QR codes to hide a
 * backwards-compatibility regression!
 */
'use strict';

const fs = require('fs');
const path = require('path');
const TABLES = require('../fit-tables.js');
const CODEC = require('../fit-codec.js');
const QR = require('../qr.js');

const PUBLIC_FIT_URL = 'https://sugarmagbike.com/fit.html';
const OUT_DIR = path.join(__dirname, 'qr-codes');
const FIXTURES_PATH = path.join(__dirname, 'golden-fixtures.json');

// Deterministic PRNG (Mulberry32) so fixture generation is 100% reproducible
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = makeRng(20261222);
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const randHalfMm = (min, max) => Math.round((min + rng() * (max - min)) * 2) / 2;

function baseState(overrides = {}) {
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
    ...overrides,
  };
}

function randomBikeA(name, opts = {}) {
  const hC = randHalfMm(265, 345);
  const dCS = randHalfMm(660, 810);
  const hS = Math.round((hC + dCS * 0.94) * 2) / 2;
  const dSL = randHalfMm(640, 840);
  const hL = Math.round((hS - randHalfMm(-20, 110)) * 2) / 2;
  const diagonalA = opts.diagonalA !== undefined ? opts.diagonalA : rng() > 0.5;
  return {
    bikeAName: name,
    dCS,
    hC,
    hS,
    dSL,
    hL,
    diagonalA,
    barW: diagonalA ? randHalfMm(360, 780) : null,
    measuredDCL: opts.withCheck ? randHalfMm(740, 860) : null,
    crankLenA: opts.withCrank !== false ? pick([165, 167.5, 170, 172.5, 175]) : null,
  };
}

function randomBikeB(name, opts = {}) {
  const hC = randHalfMm(265, 345);
  const dCS = randHalfMm(660, 810);
  const hS = Math.round((hC + dCS * 0.94) * 2) / 2;
  const dSL = randHalfMm(640, 840);
  const hL = Math.round((hS - randHalfMm(-20, 110)) * 2) / 2;
  const diagonalB = opts.diagonalB !== undefined ? opts.diagonalB : rng() > 0.5;
  return {
    bikeBName: name,
    b_dCS: dCS,
    b_hC: hC,
    b_hS: hS,
    b_dSL: dSL,
    b_hL: hL,
    diagonalB,
    b_barW: diagonalB ? randHalfMm(380, 800) : null,
    measuredDCL_B: opts.withCheck ? randHalfMm(740, 860) : null,
    b_crankLen: opts.withCrank !== false ? pick([165, 170, 172.5, 175]) : null,
    b_stemLen: opts.customCockpit ? pick([60, 70, 80, 90, 110, 120]) : 100,
    b_stemAngle: opts.customCockpit ? pick([-17, -10, -8, -6, 0, 6, 8]) : -6,
    b_headAngle: opts.customCockpit ? pick([65.5, 67, 70.5, 71.5, 72, 72.5, 73, 73.5]) : 72.5,
    crankAdapt: opts.crankAdapt !== undefined ? opts.crankAdapt : pick([0, 0.5, 0.75, 1]),
  };
}

const configs = [];
const pushCfg = (category, description, unit, includeB, overrides) => {
  const state = baseState(overrides);
  configs.push({
    id: configs.length + 1,
    category,
    description,
    unit,
    showComparison: includeB,
    includeB,
    state,
  });
};

// =========================================================================
// 1..20: NO NOTES (#f=2.) — solo, comparisons, units, edge cases
// =========================================================================
pushCfg('no-notes', 'Minimal unnamed solo bike (mm)', 'mm', false, randomBikeA('', { diagonalA: false, withCrank: false }));
pushCfg('no-notes', 'Lauf Uthald solo bike (mm, 172.5 crank)', 'mm', false, { bikeAName: 'Uthald', dCS: 797, hC: 282, hS: 1034, dSL: 838, hL: 985, crankLenA: 172.5 });
pushCfg('no-notes', 'Accented Úthald solo bike (cm, diagonal)', 'cm', false, randomBikeA('Lauf Úthald', { diagonalA: true, withCheck: true }));
pushCfg('no-notes', 'Seigla solo bike (in, 0.5mm precision)', 'in', false, { bikeAName: 'Seigla', dCS: 711.5, hC: 270.5, hS: 955.5, dSL: 698.5, hL: 890.5, crankLenA: 167.5 });
pushCfg('no-notes', 'Elja solo bike (mm, 165mm crank, check)', 'mm', false, randomBikeA('Elja', { diagonalA: false, withCheck: true }));
pushCfg('no-notes', 'eElja solo bike (cm, diagonal wide bar)', 'cm', false, { ...randomBikeA('eElja', { diagonalA: true }), barW: 780 });
pushCfg('no-notes', 'BC-R aero road solo (mm)', 'mm', false, randomBikeA('Lauf BC-R', { diagonalA: true, withCheck: true }));
pushCfg('no-notes', 'BC-G gravel easter egg solo (cm)', 'cm', false, randomBikeA('Lauf BC-G', { diagonalA: false }));
pushCfg('no-notes', 'Partial Bike A (only saddle height & crank)', 'cm', false, { bikeAName: 'In Progress', dCS: 720, hC: 275, hS: 960 });
pushCfg('no-notes', 'Max 2047.5mm length boundary test', 'mm', false, { bikeAName: 'Tall Bike', dCS: 1500.5, hC: 400, hS: 1850, dSL: 1200.5, hL: 1750, crankLenA: 220 });
pushCfg('no-notes', 'Full comparison Road vs Gravel (default cockpit)', 'cm', true, { ...randomBikeA('Road Bike', { diagonalA: true, withCheck: true }), ...randomBikeB('Gravel Bike', { diagonalB: true, withCheck: true, customCockpit: false, crankAdapt: 1 }) });
pushCfg('no-notes', 'Full comparison Uthald vs Seigla (custom cockpit, adapt 0%)', 'mm', true, { ...randomBikeA('Uthald', { diagonalA: false }), ...randomBikeB('Seigla', { diagonalB: true, customCockpit: true, crankAdapt: 0 }) });
pushCfg('no-notes', 'Full comparison Elja vs eElja (adapt 50%)', 'mm', true, { ...randomBikeA('Elja', { diagonalA: true }), ...randomBikeB('eElja', { diagonalB: true, customCockpit: true, crankAdapt: 0.5 }) });
pushCfg('no-notes', 'Full comparison BC-R vs BC-G (adapt 75%)', 'in', true, { ...randomBikeA('BC-R', { diagonalA: true }), ...randomBikeB('BC-G', { diagonalB: false, customCockpit: true, crankAdapt: 0.75 }) });
pushCfg('no-notes', 'Comparison with partial Bike B (only BB height)', 'cm', true, { ...randomBikeA('Road Bike', { diagonalA: false }), bikeBName: 'New Frame', b_hC: 278 });
pushCfg('no-notes', 'Comparison with null cockpit fields on Bike B', 'cm', true, { ...randomBikeA('Bike A'), ...randomBikeB('Bike B'), b_stemLen: null, b_stemAngle: null, b_headAngle: null });
pushCfg('no-notes', 'Long bike names (31 bytes max)', 'cm', true, { ...randomBikeA('My Favorite Custom Gravel Bike!'), ...randomBikeB('Brand New Carbon Race Machine!') });
pushCfg('no-notes', 'Minimum 100mm crank length test', 'mm', false, { ...randomBikeA('Kids Bike', { diagonalA: false }), crankLenA: 100 });
pushCfg('no-notes', 'Negative & steep stem angles (-35 to +45)', 'mm', true, { ...randomBikeA('XC Race'), ...randomBikeB('Trail Bike', { customCockpit: true }), b_stemLen: 50, b_stemAngle: -17, b_headAngle: 65.5 });
pushCfg('no-notes', 'Positive stem angle +17 deg & 140mm stem', 'in', true, { ...randomBikeA('Endurance'), ...randomBikeB('Touring'), b_stemLen: 140, b_stemAngle: 17, b_headAngle: 73.5 });

// =========================================================================
// 21..45: SHORT NOTES — 100% coverage of all 44 NOTE_KEY_DICT keys & all 11 NOTE_UNITS
// =========================================================================
const sampleValuesByUnit = [
  '12', '95 psi', '-1.5°', '143 mm', '42 cm', '2.4 in', '5 clicks', '25%', '2.2 bar', '5.5 Nm', '34T',
];
// Partition all 44 NOTE_KEY_DICT entries across 15 short-note configs (3 keys per config)
for (let i = 0; i < 15; i += 1) {
  const slice = TABLES.NOTE_KEY_DICT.slice(i * 3, i * 3 + 3);
  const notes = slice.map((k, j) => {
    const uIdx = (i * 3 + j) % sampleValuesByUnit.length;
    return { k, v: sampleValuesByUnit[uIdx] };
  });
  const includeB = i % 3 === 2;
  pushCfg(
    'short-notes',
    `Preset note keys batch ${i + 1} (${slice.join(', ')})`,
    ['mm', 'cm', 'in'][i % 3],
    includeB,
    {
      ...randomBikeA(`Preset Bike ${i + 1}`),
      ...(includeB ? randomBikeB(`Compare ${i + 1}`, { customCockpit: true }) : {}),
      notesA: notes,
      notesB: includeB ? [{ k: slice[0], v: sampleValuesByUnit[(i + 4) % sampleValuesByUnit.length] }] : [],
    }
  );
}

// 10 more short-note configs covering unit aliases, negative/zero/max tenths, and single-note cases
const shortExtras = [
  ['Single note: saddle angle 0 deg', 'mm', false, [{ k: 'Saddle angle', v: '0°' }]],
  ['Unit aliases: deg, inch, ", click', 'in', false, [
    { k: 'Saddle angle', v: '-2.5 deg' },
    { k: 'Front tire width', v: '2.4 inch' },
    { k: 'Rear tire width', v: '2.3"' },
    { k: 'Fork rebound', v: '1 click' },
  ]],
  ['Positive & negative tenths + large values', 'mm', false, [
    { k: 'Saddle angle', v: '+1.5°' },
    { k: 'Shock pressure', v: '295.5 psi' },
    { k: 'Cleat setback', v: '-4.5 mm' },
    { k: 'Sag', v: '30.5%' },
  ]],
  ['Metric & torque units (bar, Nm, cm, T)', 'cm', false, [
    { k: 'Front tire pressure', v: '4.5 bar' },
    { k: 'Rear tire pressure', v: '4.8 bar' },
    { k: 'Stem', v: '5 Nm' },
    { k: 'Bar width', v: '42 cm' },
    { k: 'Chainring(s)', v: '46T' },
  ]],
  ['Single note with value only (blank key)', 'cm', false, [{ k: '', v: '95 psi' }]],
  ['Single note with key only (blank value)', 'cm', false, [{ k: 'Saddle angle', v: '' }]],
  ['Comparison with notes on Bike B only', 'mm', true, [], [{ k: 'Shock pressure', v: '185 psi' }, { k: 'Fork pressure', v: '92 psi' }]],
  ['Comparison with notes on Bike A only', 'cm', true, [{ k: 'Front tire pressure', v: '62 psi' }, { k: 'Rear tire pressure', v: '65 psi' }], []],
  ['Dual chainring & wide cassette text', 'mm', false, [{ k: 'Chainring(s)', v: '48/35' }, { k: 'Cassette', v: '10-33' }]],
  ['Boundary signed tenths (-819.1 to +819.1)', 'mm', false, [{ k: 'Notes', v: '-819.1 mm' }, { k: 'Spacers', v: '819.1 mm' }]],
];
for (const [desc, unit, includeB, nA, nB] of shortExtras) {
  pushCfg('short-notes', desc, unit, includeB, {
    ...randomBikeA('Short Notes Bike'),
    ...(includeB ? randomBikeB('Short Bike B') : {}),
    notesA: nA,
    notesB: nB || [],
  });
}

// =========================================================================
// 46..75: FULL BIKE_TERM_DICT COVERAGE (all 124 terms including all 16 Lauf terms!)
// =========================================================================
// Distribute all 124 BIKE_TERM_DICT entries across 25 configs (~5 terms each) so EVERY
// single dictionary word is encoded, stored in a real QR SVG, and decoded back!
const termList = Array.from(TABLES.BIKE_TERM_DICT);
for (let i = 0; i < 25; i += 1) {
  const chunk = termList.slice(i * 5, i * 5 + 5);
  const includeB = i % 4 === 3;
  const notesA = [];
  if (chunk.length > 0) {
    notesA.push({
      k: TABLES.NOTE_KEY_DICT[i % TABLES.NOTE_KEY_DICT.length],
      v: chunk.slice(0, 3).map((t) => (t.startsWith(' ') ? `5${t}` : t)).join(' / '),
    });
  }
  if (chunk.length > 3) {
    notesA.push({
      k: `Custom ${chunk[3].trim() || 'Spec'}`,
      v: chunk.slice(3).map((t) => (t.startsWith(' ') ? `3${t}` : t)).join(' '),
    });
  }
  pushCfg(
    'dict-coverage',
    `BIKE_TERM_DICT batch ${i + 1}/25 (${chunk.map((s) => s.trim()).join(', ')})`,
    ['mm', 'cm', 'in'][i % 3],
    includeB,
    {
      ...randomBikeA(`Dict ${i + 1}`),
      ...(includeB ? randomBikeB(`Dict B ${i + 1}`, { customCockpit: true }) : {}),
      notesA,
      notesB: includeB ? [{ k: 'Frame model', v: `Lauf ${pick(['Seigla', 'Uthald', 'Elja', 'eElja', 'BC-R', 'BC-G'])}` }] : [],
    }
  );
}

// 5 dedicated realistic Lauf lineup configs (Seigla, Uthald, Elja, eElja, BC-R vs BC-G)
pushCfg('lauf-lineup', 'Lauf Seigla Weekend Warrior gravel setup', 'mm', false, {
  ...randomBikeA('Lauf Seigla'),
  notesA: [
    { k: 'Frame model', v: 'Lauf Seigla Weekend Warrior' },
    { k: 'Frame size', v: 'M' },
    { k: 'Fork brand / model', v: 'Lauf Grit 3rd Gen' },
    { k: 'Bar brand / model', v: 'Lauf Smoothie 420 mm' },
    { k: 'Front tire pressure', v: '28 psi' },
    { k: 'Rear tire pressure', v: '30 psi' },
    { k: 'Drivetrain', v: 'SRAM Rival AXS' },
  ],
});
pushCfg('lauf-lineup', 'Lauf Úthald endurance road setup', 'cm', false, {
  ...randomBikeA('Lauf Úthald'),
  notesA: [
    { k: 'Frame model', v: 'Lauf Úthald' },
    { k: 'Frame size', v: 'L' },
    { k: 'Bar brand / model', v: 'Lauf Smoothie 400 mm' },
    { k: 'Front tire', v: 'Continental GP5000 32 mm tubeless' },
    { k: 'Front tire pressure', v: '62 psi' },
    { k: 'Rear tire pressure', v: '65 psi' },
    { k: 'Saddle model', v: 'Specialized Power 143 mm' },
    { k: 'Saddle angle', v: '-1°' },
  ],
});
pushCfg('lauf-lineup', 'Lauf Elja full-suspension XC setup', 'mm', false, {
  ...randomBikeA('Lauf Elja'),
  notesA: [
    { k: 'Frame model', v: 'Lauf Elja' },
    { k: 'Fork brand / model', v: 'RockShox SID 120 mm' },
    { k: 'Fork pressure', v: '95 psi' },
    { k: 'Fork rebound', v: '4 clicks from closed' },
    { k: 'Shock pressure', v: '185 psi' },
    { k: 'Shock rebound', v: '6 clicks from closed' },
    { k: 'Front tire', v: 'Maxxis Rekon 2.4 in tubeless' },
    { k: 'Dropper travel', v: '150 mm' },
  ],
});
pushCfg('lauf-lineup', 'Lauf eElja eMTB setup', 'mm', false, {
  ...randomBikeA('Lauf eElja'),
  notesA: [
    { k: 'Frame model', v: 'Lauf eElja' },
    { k: 'Fork brand / model', v: 'Fox 34 130 mm' },
    { k: 'Fork pressure', v: '102 psi' },
    { k: 'Shock pressure', v: '205 psi' },
    { k: 'Front tire pressure', v: '22 psi' },
    { k: 'Rear tire pressure', v: '25 psi' },
    { k: 'Drivetrain', v: 'SRAM Eagle Transmission AXS' },
  ],
});
pushCfg('lauf-lineup', 'Lauf BC-R vs BC-G comparison', 'mm', true, {
  ...randomBikeA('Lauf BC-R', { diagonalA: true }),
  ...randomBikeB('Lauf BC-G', { diagonalB: true, customCockpit: true }),
  notesA: [
    { k: 'Frame model', v: 'Lauf BC-R' },
    { k: 'Front tire', v: 'Continental GP5000 35 mm tubeless' },
    { k: 'Drivetrain', v: 'SRAM Force AXS' },
  ],
  notesB: [
    { k: 'Frame model', v: 'Lauf BC-G' },
    { k: 'Fork brand / model', v: 'Lauf JAF' },
    { k: 'Front tire', v: 'Schwalbe G-One 45 mm tubeless' },
  ],
});

// =========================================================================
// 76..90: MEDIUM, PROSE, REPEATED PHRASES (LZSS / HUFFMAN / UTF-8 ESCAPES)
// =========================================================================
const mediumCases = [
  ['LZSS repeated suspension clicks', 'mm', false, [
    { k: 'Fork rebound', v: '4 clicks from closed' },
    { k: 'Fork compression', v: '3 clicks from closed' },
    { k: 'Shock rebound', v: '6 clicks from closed' },
    { k: 'Shock compression', v: '2 clicks from closed' },
    { k: 'Low speed comp', v: '5 clicks from closed' },
    { k: 'High speed comp', v: '2 clicks from closed' },
  ]],
  ['Huffman English prose single note', 'cm', false, [
    { k: 'Notes', v: 'Slightly nose down for steep climbs, check bolt torque after 100 miles' },
  ]],
  ['Huffman multi-sentence prose notes', 'mm', false, [
    { k: 'Notes', v: 'Drop saddle 2 mm when switching to thick winter bib tights and overshoes' },
    { k: 'Tires', v: 'Refresh tubeless sealant every three months before racing season starts' },
    { k: 'Cleat position', v: 'Shifted 3 mm rearward for long gravel climbs and reduced calf fatigue' },
  ]],
  ['UTF-8 special chars (accents, em-dash, plus-minus)', 'cm', false, [
    { k: 'Frame model', v: 'Cervélo Áspero — 56 cm' },
    { k: 'Saddle angle', v: '±0.5° level' },
    { k: 'Tires', v: '700×42c — café ride pressure' },
  ]],
  ['Custom keys with symbols & slashes', 'mm', false, [
    { k: 'L/R Rotor Size', v: '160/160 mm' },
    { k: 'BB Drop / Stack', v: '72 / 585 mm' },
    { k: 'Valve / Tape', v: '60 mm / 25 mm' },
  ]],
  ['Road race full spec (Shimano Di2)', 'mm', false, [
    { k: 'Frame model', v: 'Specialized Tarmac SL8' },
    { k: 'Frame size', v: '56' },
    { k: 'Drivetrain', v: 'Shimano Dura-Ace Di2 52/36' },
    { k: 'Cassette', v: '11-30' },
    { k: 'Pedals', v: 'Shimano SPD-SL' },
    { k: 'Tires', v: 'Continental GP5000 28 mm tubeless' },
  ]],
  ['Gravel race full spec (SRAM AXS)', 'cm', false, [
    { k: 'Frame model', v: 'Santa Cruz Stigmata' },
    { k: 'Bar brand / model', v: 'Enve Gravel 42 cm' },
    { k: 'Drivetrain', v: 'SRAM Force AXS 42T' },
    { k: 'Cassette', v: '10-52' },
    { k: 'Front tire', v: 'Maxxis Rambler 45 mm tubeless' },
    { k: 'Rear tire', v: 'Maxxis Rambler 45 mm tubeless' },
  ]],
  ['Enduro MTB full suspension tuning', 'mm', false, [
    { k: 'Fork brand / model', v: 'Fox 38 Factory 170 mm' },
    { k: 'Fork pressure', v: '98 psi' },
    { k: 'Fork tokens', v: '2 tokens' },
    { k: 'Shock brand / model', v: 'Fox Float X2' },
    { k: 'Shock pressure', v: '215 psi' },
    { k: 'Shock tokens', v: '1 tokens' },
  ]],
  ['Track / TT bike concise notes', 'mm', false, [
    { k: 'Saddle model', v: 'Fizik Mistica' },
    { k: 'Saddle angle', v: '-2°' },
    { k: 'Chainring(s)', v: '58T' },
    { k: 'Front tire pressure', v: '85 psi' },
    { k: 'Rear tire pressure', v: '88 psi' },
  ]],
  ['Fat bike Carbonara winter setup', 'in', false, [
    { k: 'Fork brand / model', v: 'Lauf Carbonara' },
    { k: 'Front tire pressure', v: '4.5 psi' },
    { k: 'Rear tire pressure', v: '5.5 psi' },
    { k: 'Front tire width', v: '4.6 in' },
    { k: 'Rear tire width', v: '4.6 in' },
  ]],
  ['Comparison with repeated prose across A & B', 'mm', true,
    [{ k: 'Notes', v: 'Check stem bolts and saddle clamp torque after every gravel race' }, { k: 'Tires', v: 'Continental GP5000 32 mm tubeless' }],
    [{ k: 'Notes', v: 'Check stem bolts and saddle clamp torque after every gravel race' }, { k: 'Tires', v: 'Continental GP5000 35 mm tubeless' }],
  ],
  ['Comparison MTB vs Gravel mixed notes', 'cm', true,
    [{ k: 'Fork pressure', v: '95 psi' }, { k: 'Shock pressure', v: '185 psi' }, { k: 'Dropper travel', v: '175 mm' }],
    [{ k: 'Fork brand / model', v: 'Lauf Grit 3rd Gen' }, { k: 'Front tire pressure', v: '29 psi' }, { k: 'Rear tire pressure', v: '31 psi' }],
  ],
  ['All-lowercase custom keys & values', 'mm', false, [
    { k: 'front wheel hub', v: 'hope pro 5 28h' },
    { k: 'rear wheel hub', v: 'hope pro 5 28h' },
    { k: 'brake pads', v: 'sintered metallic front and rear' },
  ]],
  ['All-uppercase model codes (tests Huffman fallback)', 'mm', false, [
    { k: 'SKU1', v: 'XTR-M9100-SGS-12SP' },
    { k: 'SKU2', v: 'CS-M9101-10-51T' },
    { k: 'SKU3', v: 'DT-XRC-1200-29-CL' },
  ]],
  ['Mixed numeric, dictionary, and prose', 'in', false, [
    { k: 'Saddle width', v: '145 mm' },
    { k: 'Saddle angle', v: '-1.2°' },
    { k: 'Notes', v: 'Dialed for 100-mile Unbound gravel pace; keep 20 mm spacers under stem' },
  ]],
];
for (const [desc, unit, includeB, nA, nB] of mediumCases) {
  pushCfg('medium-prose', desc, unit, includeB, {
    ...randomBikeA('Setup Bike'),
    ...(includeB ? randomBikeB('Compare Bike', { customCockpit: true }) : {}),
    notesA: nA,
    notesB: nB || [],
  });
}

// =========================================================================
// 91..100: MAXED-OUT LONG NOTES (12-15 notes per bike, long prose, A + B stress)
// =========================================================================
const make15StructuredNotes = (prefix) => [
  { k: 'Frame model', v: `${prefix} Lauf Elja` },
  { k: 'Frame size', v: 'L' },
  { k: 'Saddle model', v: 'Specialized Power Pro 143 mm' },
  { k: 'Saddle width', v: '143 mm' },
  { k: 'Saddle angle', v: '-1.5°' },
  { k: 'Fork brand / model', v: 'RockShox SID Ultimate 120 mm' },
  { k: 'Fork pressure', v: '95 psi' },
  { k: 'Fork rebound', v: '4 clicks from closed' },
  { k: 'Shock brand / model', v: 'RockShox SIDLuxe' },
  { k: 'Shock pressure', v: '185 psi' },
  { k: 'Shock rebound', v: '6 clicks from closed' },
  { k: 'Front tire pressure', v: '21.5 psi' },
  { k: 'Rear tire pressure', v: '23.5 psi' },
  { k: 'Chainring(s)', v: '34T' },
  { k: 'Dropper travel', v: '150 mm' },
];

pushCfg('maxed-out', '15 structured notes on solo bike (max note count)', 'mm', false, {
  ...randomBikeA('Lauf Elja Race', { diagonalA: true, withCheck: true }),
  notesA: make15StructuredNotes('2026'),
});

pushCfg('maxed-out', '15 mixed prose & component notes on solo bike', 'cm', false, {
  ...randomBikeA('Lauf Seigla Ultra', { diagonalA: true, withCheck: true }),
  notesA: [
    { k: 'Frame model', v: 'Lauf Seigla Weekend Warrior Carbon' },
    { k: 'Frame size', v: 'Large (56 cm equivalent)' },
    { k: 'Fork brand / model', v: 'Lauf Grit 3rd Gen leaf-spring fork' },
    { k: 'Bar brand / model', v: 'Lauf Smoothie 420 mm with 16 deg flare' },
    { k: 'Saddle model', v: 'Fizik Argo Vento R1 140 mm' },
    { k: 'Saddle angle', v: '-1° nose down for steep seated climbs' },
    { k: 'Front tire', v: 'Maxxis Rambler 45 mm tubeless w/ 60 ml sealant' },
    { k: 'Rear tire', v: 'Maxxis Rambler 45 mm tubeless w/ 60 ml sealant' },
    { k: 'Front tire pressure', v: '28 psi dry / 25 psi wet mud' },
    { k: 'Rear tire pressure', v: '30 psi dry / 27 psi wet mud' },
    { k: 'Drivetrain', v: 'SRAM Force AXS XPLR 42T x 10-44 cassette' },
    { k: 'Pedals', v: 'Shimano XTR SPD with 2 mm pedal washers' },
    { k: 'Cleat position', v: 'Full rearward on Lake MX238 shoes' },
    { k: 'Grip / tape', v: 'Double wrapped 3 mm gel tape on tops' },
    { k: 'Notes', v: 'Verified exact stack and reach after 200-mile test block in Boulder Canyon' },
  ],
});

pushCfg('maxed-out', '10 long-sentence prose notes (100+ chars each)', 'mm', false, {
  ...randomBikeA('Endurance Rig'),
  notesA: [
    { k: 'Notes', v: 'Primary summer road fit tuned for long Boulder Canyon and Magnolia Road climbs with zero knee pain' },
    { k: 'Saddle model', v: 'Specialized Power Mirror 143 mm rails centered with 5 mm setback post and carbon rail clamps' },
    { k: 'Tires', v: 'Continental GP5000 S TR 32 mm tubeless mounted on Enve 3.4 wheels with 25 mm internal rim width' },
    { k: 'Cleat position', v: 'Shimano SPD-SL yellow cleats set 4 mm back from ball of foot with 1 deg varus wedge on left shoe' },
    { k: 'Hood angle', v: 'Levers angled inward 5 deg to align wrists naturally on rough chipseal descents and long flats' },
    { k: 'Grip / tape', v: '2.5 mm tacky bar tape wrapped tightly over hoods with extra gel pad on outer palm contact zone' },
    { k: 'Stem spacers', v: '15 mm below stem and 5 mm chimney spacer above stem cap, torque steerer clamp bolts to 5 Nm' },
    { k: 'Drivetrain', v: 'SRAM Force AXS 46/33 chainrings paired with 10-36 cassette and waxed chain refreshed every 250 mi' },
    { k: 'Pedals', v: 'Favero Assioma Duo power meter pedals calibrated before every ride, check zero offset weekly' },
    { k: 'Frame model', v: 'Lauf Úthald size Large in gloss finish with Road Smoothie 400 mm bar and internal hose routing' },
  ],
});

pushCfg('maxed-out', 'Full A + B comparison with 15 structured notes on BOTH bikes (30 notes total)', 'mm', true, {
  ...randomBikeA('Lauf Elja A', { diagonalA: true, withCheck: true }),
  ...randomBikeB('Lauf eElja B', { diagonalB: true, withCheck: true, customCockpit: true }),
  notesA: make15StructuredNotes('XC'),
  notesB: make15StructuredNotes('eMTB'),
});

pushCfg('maxed-out', 'Full A + B comparison with 10 verbose notes on BOTH bikes', 'cm', true, {
  ...randomBikeA('Lauf Uthald Road', { diagonalA: true, withCheck: true }),
  ...randomBikeB('Lauf BC-R Aero', { diagonalB: true, withCheck: true, customCockpit: true }),
  notesA: [
    { k: 'Frame model', v: 'Lauf Úthald size L endurance carbon' },
    { k: 'Bar brand / model', v: 'Lauf Smoothie 400 mm carbon/glass' },
    { k: 'Saddle model', v: 'Specialized Power 143 mm' },
    { k: 'Saddle angle', v: '-1.2°' },
    { k: 'Front tire', v: 'Continental GP5000 32 mm tubeless' },
    { k: 'Rear tire', v: 'Continental GP5000 32 mm tubeless' },
    { k: 'Front tire pressure', v: '60 psi' },
    { k: 'Rear tire pressure', v: '63 psi' },
    { k: 'Drivetrain', v: 'SRAM Force AXS 48/35 x 10-33' },
    { k: 'Notes', v: 'All-day comfort fit for high-elevation Colorado rides and dirt connectors' },
  ],
  notesB: [
    { k: 'Frame model', v: 'Lauf BC-R aero road prototype' },
    { k: 'Bar brand / model', v: 'BC-R gullwing integrated 380 mm' },
    { k: 'Saddle model', v: 'Specialized Power 143 mm' },
    { k: 'Saddle angle', v: '-1.5°' },
    { k: 'Front tire', v: 'Continental GP5000 35 mm tubeless' },
    { k: 'Rear tire', v: 'Continental GP5000 35 mm tubeless' },
    { k: 'Front tire pressure', v: '54 psi' },
    { k: 'Rear tire pressure', v: '56 psi' },
    { k: 'Drivetrain', v: 'SRAM Red AXS 50/37 x 10-33' },
    { k: 'Notes', v: 'Lowered cockpit 10 mm and narrowed hoods for fast flat aero race pace' },
  ],
});

pushCfg('maxed-out', '15 custom-key notes (all non-dictionary keys)', 'mm', false, {
  ...randomBikeA('Custom Keys Bike'),
  notesA: Array.from({ length: 15 }, (_, idx) => ({
    k: `Custom Field #${idx + 1}`,
    v: `Setting value ${idx + 1} with ${10 + idx} mm offset and ${50 + idx * 3} psi`,
  })),
});

pushCfg('maxed-out', '15 numeric-only notes with every unit type', 'in', false, {
  ...randomBikeA('All Units Bike'),
  notesA: [
    { k: 'Fork pressure', v: '95 psi' },
    { k: 'Shock pressure', v: '185 psi' },
    { k: 'Saddle angle', v: '-1.5°' },
    { k: 'Saddle width', v: '143 mm' },
    { k: 'Bar width', v: '42 cm' },
    { k: 'Front tire width', v: '2.4 in' },
    { k: 'Rear tire width', v: '2.3 in' },
    { k: 'Fork rebound', v: '4 clicks' },
    { k: 'Shock rebound', v: '6 clicks' },
    { k: 'Fork sag', v: '20%' },
    { k: 'Shock sag', v: '28%' },
    { k: 'Front tire pressure', v: '1.6 bar' },
    { k: 'Rear tire pressure', v: '1.8 bar' },
    { k: 'Stem', v: '5.5 Nm' },
    { k: 'Chainring(s)', v: '34T' },
  ],
});

pushCfg('maxed-out', 'Heavy repeated text across 12 notes (LZSS+Huffman stress)', 'mm', false, {
  ...randomBikeA('Suspension Log'),
  notesA: Array.from({ length: 12 }, (_, idx) => ({
    k: `Tune Pass ${idx + 1}`,
    v: `Fork ${90 + idx} psi, ${3 + (idx % 4)} clicks from closed, Shock ${180 + idx} psi, ${5 + (idx % 3)} clicks from closed`,
  })),
});

pushCfg('maxed-out', 'UTF-8 international & symbol stress across 10 notes', 'cm', false, {
  ...randomBikeA('Úthald — Ísland'),
  notesA: [
    { k: 'Frame model', v: 'Lauf Úthald — Reykjavík Edition' },
    { k: 'Notes', v: 'Tuned for Þingvellir & Hvalfjörður wind — ±0.5° saddle level' },
    { k: 'Tires', v: '700×35c tubeless — 3.8 bar front / 4.0 bar rear' },
    { k: 'Saddle model', v: 'Selle Italia SLR — 145 mm' },
    { k: 'Fork brand / model', v: 'Lauf Grit 3rd Gen — 30 mm travel' },
    { k: 'Bar brand / model', v: 'Lauf Smoothie — 420 mm' },
    { k: 'Pedals', v: 'Shimano SPD-SL — 6° float' },
    { k: 'Cleat position', v: 'Centered ±1 mm, 1° wedge' },
    { k: 'Chainring(s)', v: '46/33T — 10–36 cassette' },
    { k: 'Dropper travel', v: '0 mm — rigid carbon post' },
  ],
});

pushCfg('maxed-out', 'Maximal 2-bike comparison with 12 notes on A and 12 notes on B', 'mm', true, {
  ...randomBikeA('Lauf Seigla Race', { diagonalA: true, withCheck: true }),
  ...randomBikeB('Lauf BC-G Proto', { diagonalB: true, withCheck: true, customCockpit: true }),
  notesA: make15StructuredNotes('Seigla').slice(0, 12),
  notesB: make15StructuredNotes('BC-G').slice(0, 12),
});

if (configs.length !== 100) {
  throw new Error(`Expected exactly 100 configs, got ${configs.length}`);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
// Clean any old SVGs
for (const f of fs.readdirSync(OUT_DIR)) {
  if (f.endsWith('.svg')) fs.unlinkSync(path.join(OUT_DIR, f));
}

const fixtures = [];
const versionCounts = {};
const modeCounts = { noNotes: 0, 0: 0, 1: 0, 2: 0, 3: 0 };

for (const cfg of configs) {
  const hash = CODEC.encodeFitHash({
    state: cfg.state,
    unit: cfg.unit,
    showComparison: cfg.showComparison,
    includeB: cfg.includeB,
  });
  const url = `${PUBLIC_FIT_URL}${hash}`;
  const decoded = CODEC.decodeFitHash(hash);
  if (!decoded) {
    throw new Error(`Failed immediate decode for config #${cfg.id} (${cfg.description})`);
  }

  const qr = QR.renderSvg(url, { fg: '#241229', bg: '#ffffff', quiet: 4 });
  const fileName = `${String(cfg.id).padStart(3, '0')}.svg`;
  fs.writeFileSync(path.join(OUT_DIR, fileName), qr.svg, 'utf8');

  versionCounts[qr.version] = (versionCounts[qr.version] || 0) + 1;

  // Record which notesMode was picked (for diagnostics)
  let notesMode = null;
  if (hash.startsWith('#f=2.')) {
    modeCounts.noNotes += 1;
  } else if (hash.startsWith('#f=3.')) {
    // Re-check mode via codec internals by testing compressNotesTail? Keep simple: store prefix
    modeCounts[0] += 0; // counted accurately in verify script
  }

  fixtures.push({
    id: cfg.id,
    category: cfg.category,
    description: cfg.description,
    qrFile: `qr-codes/${fileName}`,
    qrVersion: qr.version,
    qrSize: qr.size,
    urlLength: url.length,
    hash,
    url,
    input: {
      unit: cfg.unit,
      showComparison: cfg.showComparison,
      includeB: cfg.includeB,
      state: cfg.state,
    },
    expected: {
      unit: decoded.unit,
      hasB: decoded.hasB,
      state: decoded.state,
    },
  });
}

fs.writeFileSync(
  FIXTURES_PATH,
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      count: fixtures.length,
      publicUrl: PUBLIC_FIT_URL,
      fixtures,
    },
    null,
    2
  ) + '\n',
  'utf8'
);

console.log(`Generated ${fixtures.length} golden QR fixtures in ${OUT_DIR}`);
console.log('QR version distribution:', versionCounts);
