/* ============================================================================
 * SugarMag Bike Fit System — Progressive Drop-Bar Fit & Lauf Size Recommender
 * Pure client-side biomechanics engine (Levels 0, 1, 1a, 2, 3), Lauf Seigla &
 * Úthald size/cockpit matcher, BB-origin rider + frame SVG renderer, and
 * Fit Calculator deep-link integration via window.SugarMagCodec.
 * ============================================================================ */
(() => {
  'use strict';

  const DEG2RAD = Math.PI / 180;
  const RAD2DEG = 180 / Math.PI;
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const round1 = (v) => Math.round(v * 10) / 10;
  const round0 = (v) => Math.round(v);

  // ---------- Official Factory Geometry: Lauf Drop-Bar Lineup ----------
  // Stack, reach, HTA, STA, headTube, BB drop, chainstay, fork rake, and
  // Smoothie bar reach sourced from official Lauf Cycles specifications.
  const LAUF_MODELS = {
    seigla: {
      id: 'seigla',
      name: 'Lauf Seigla',
      category: 'Gravel',
      tagline: 'Long 4-Speed gravel geometry · 70.5° HTA · Smoothie 80 mm bar',
      hta: 70.5,
      bbDrop: 65,
      chainstay: 425,
      forkRake: 47,
      tireRadius: 354, // 700x45c nominal outer radius -> hC ≈ 289 mm
      barName: 'Lauf Smoothie (Gravel)',
      barReach: 80,
      barDrop: 125,
      hoodReach: 20,
      hoodY: 10,
      headsetCap: 10,
      halfStemClamp: 20,
      maxSpacers: 35,
      stemCandidates: [50, 60, 70, 80, 90, 100, 110],
      idealStemMin: 50,
      idealStemMax: 110,
      sizes: [
        { size: 'XS', stack: 523, reach: 378, sta: 72.9, headTube: 84, stockStem: 60, stockBarW: 400, stockCrank: 170, heightMin: 1560, heightMax: 1650, standover: null },
        { size: 'S', stack: 537, reach: 383, sta: 72.7, headTube: 99, stockStem: 70, stockBarW: 420, stockCrank: 170, heightMin: 1660, heightMax: 1740, standover: null },
        { size: 'M', stack: 564, reach: 394, sta: 72.5, headTube: 129, stockStem: 80, stockBarW: 420, stockCrank: 172.5, heightMin: 1750, heightMax: 1820, standover: null },
        { size: 'L', stack: 593, reach: 405, sta: 72.4, headTube: 159, stockStem: 90, stockBarW: 440, stockCrank: 172.5, heightMin: 1830, heightMax: 1900, standover: null },
        { size: 'XL', stack: 623, reach: 416, sta: 72.3, headTube: 191, stockStem: 100, stockBarW: 440, stockCrank: 175, heightMin: 1910, heightMax: 2000, standover: null },
      ],
    },
    uthald: {
      id: 'uthald',
      name: 'Lauf Úthald',
      category: 'Road / All-Road',
      tagline: 'Endurance road geometry · 71.5° HTA · Smoothie Road 75 mm bar',
      hta: 71.5,
      bbDrop: 73,
      chainstay: 405,
      forkRake: 48,
      tireRadius: 342, // 700x32c nominal outer radius -> hC ≈ 269 mm
      barName: 'Lauf Smoothie Road',
      barReach: 75,
      barDrop: 125,
      hoodReach: 20,
      hoodY: 10,
      headsetCap: 10,
      halfStemClamp: 20,
      maxSpacers: 35,
      stemCandidates: [70, 80, 90, 100, 110, 120],
      idealStemMin: 70,
      idealStemMax: 120,
      sizes: [
        { size: 'XS', stack: 514, reach: 373, sta: 73.0, headTube: 105, stockStem: 70, stockBarW: 400, stockCrank: 170, heightMin: 1560, heightMax: 1650, standover: 720 },
        { size: 'S', stack: 537, reach: 378, sta: 72.8, headTube: 130, stockStem: 80, stockBarW: 400, stockCrank: 170, heightMin: 1660, heightMax: 1740, standover: 753 },
        { size: 'M', stack: 564, reach: 389, sta: 72.6, headTube: 158, stockStem: 90, stockBarW: 420, stockCrank: 172.5, heightMin: 1750, heightMax: 1820, standover: 779 },
        { size: 'L', stack: 593, reach: 400, sta: 72.5, headTube: 189, stockStem: 100, stockBarW: 420, stockCrank: 172.5, heightMin: 1830, heightMax: 1900, standover: 808 },
        { size: 'XL', stack: 623, reach: 411, sta: 72.4, headTube: 220, stockStem: 110, stockBarW: 440, stockCrank: 175, heightMin: 1910, heightMax: 2000, standover: 835 },
      ],
    },
  };

  const SPACER_CANDIDATES = [0, 5, 10, 15, 20, 25, 30, 35];
  const STEM_ANGLE_CANDIDATES = [-6, 6];

  // ---------- Anthropometric Defaults & Conversions ----------
  function defaultCrankForInseam(inseamMm) {
    if (inseamMm < 765) return 165;
    if (inseamMm < 815) return 170;
    if (inseamMm < 890) return 172.5;
    return 175;
  }

  function defaultBarWidthForHeight(heightMm) {
    if (heightMm < 1660) return 400;
    if (heightMm < 1830) return 420;
    return 440;
  }

  function defaultShoeEuForHeight(heightMm) {
    return clamp(Math.round(35 + ((heightMm - 1500) / 500) * 12), 36, 48);
  }

  function shoeEuToFootLengthMm(eu) {
    // Standard Paris-point conversion (EU 43 ≈ 273 mm foot length)
    return clamp(eu * 6.67 - 13.8, 215, 325);
  }

  // Given height (mm) and optional known inseam (mm), generate anatomically
  // coherent defaults for Level 2 (Competitive Cyclist 8-point) & Level 3 (Kinematic).
  function estimateAnatomy(heightMm, knownInseamMm = null) {
    const H = clamp(Number(heightMm) || 1780, 1450, 2100);
    const inseam = knownInseamMm
      ? clamp(Number(knownInseamMm), 640, 1050)
      : round1(H * 0.470);
    const upperBody = Math.max(600, H - inseam);
    const upperScale = upperBody / (H * 0.530);
    const legScale = inseam / (H * 0.470);

    return {
      height: round1(H),
      inseam: round1(inseam),
      wingspan: round1(H),
      // Level 2 (Competitive Cyclist protocol definitions)
      ccSternalNotch: round1(inseam + upperBody * 0.656), // ~0.818 * H at average proportions
      ccTrunk: round1(upperBody * 0.656),                 // seated bench-to-sternal-notch (~0.348 * H)
      ccArm: round1(H * 0.376),                           // acromion to center of pen grip
      ccForearm: round1(H * 0.194),                       // elbow tip to center of pen grip
      ccThigh: round1(inseam * 0.728),                    // seated wall to front of kneecap (~0.342 * H)
      ccLowerLeg: round1(inseam * 0.649),                 // seated floor to top of kneecap (~0.305 * H)
      // Level 3 (Skeletal joint-to-joint segment lengths)
      kFemur: round1(H * 0.235 * legScale),               // hip pivot (trochanter) to knee axis
      kTibia: round1(H * 0.240 * legScale),               // knee axis to ankle axis (lateral malleolus)
      kTorso: round1(H * 0.278 * upperScale),             // seated hip pivot to shoulder axis (incl. mild spinal curve)
      kUpperArm: round1(H * 0.174),                       // shoulder axis to elbow axis
      kForearmGrip: round1(H * 0.174),                    // elbow axis to hood grip web
      shoeEu: defaultShoeEuForHeight(H),
      crankLen: defaultCrankForInseam(inseam),
    };
  }

  // ---------- 2D Kinematic Geometry Helper (Level 3 & Rider Stick-Figure) ----------
  function circleIntersectionKnee(hip, rFemur, ankle, rTibia) {
    const dx = ankle.x - hip.x;
    const dy = ankle.y - hip.y;
    const dRaw = Math.hypot(dx, dy);
    const maxReach = rFemur + rTibia - 2;
    const minReach = Math.abs(rFemur - rTibia) + 2;
    const d = clamp(dRaw, minReach, maxReach);

    const a = (rFemur * rFemur - rTibia * rTibia + d * d) / (2 * d);
    const hSq = Math.max(0, rFemur * rFemur - a * a);
    const h = Math.sqrt(hSq);

    const ux = dx / (dRaw || 1);
    const uy = dy / (dRaw || 1);
    const px = hip.x + a * ux;
    const py = hip.y + a * uy;

    // Two intersections; knee always bends FORWARD (+X)
    const c1 = { x: px - h * uy, y: py + h * ux };
    const c2 = { x: px + h * uy, y: py - h * ux };
    return c1.x >= c2.x ? c1 : c2;
  }

  function solveLowerBodyKinematics({
    femur,
    tibia,
    footLen,
    crankLen,
    kneeFlexBdcDeg,
    effStaDeg,
    ankleBdcDeg = 20,
    ankle3Deg = 8,
  }) {
    // Pedal + shoe stack & cleat-to-ankle geometry
    const shoeStack = 20;
    const cleatToAnkle = footLen * 0.495;
    const ankleAboveSole = footLen * 0.220;

    // 1. BDC pedal & ankle (crank pointing straight down: (0, -crankLen))
    const pedalBdc = { x: 0, y: -crankLen };
    const aBdc = ankleBdcDeg * DEG2RAD;
    const ankleBdc = {
      x: pedalBdc.x - cleatToAnkle * Math.cos(aBdc) + ankleAboveSole * Math.sin(aBdc),
      y: pedalBdc.y + shoeStack + cleatToAnkle * Math.sin(aBdc) + ankleAboveSole * Math.cos(aBdc),
    };

    // 2. Target hip-to-ankle distance from Law of Cosines for desired knee flexion
    const internalKneeRad = (180 - kneeFlexBdcDeg) * DEG2RAD;
    const targetHipAnkleDist = Math.sqrt(
      femur * femur + tibia * tibia - 2 * femur * tibia * Math.cos(internalKneeRad)
    );

    // 3. Place hip joint along the effective seat-tube ray so dist(hip, ankleBdc) = targetHipAnkleDist
    //    Hip joint sits ~40 mm forward & ~50 mm above the 80 mm saddle BRP
    const hipForwardOfBrp = 40;
    const hipAboveBrp = 50;
    const staRad = effStaDeg * DEG2RAD;
    const rx = -Math.cos(staRad);
    const ry = Math.sin(staRad);

    // Solve | (dCS*rx + hipForwardOfBrp - ankleBdc.x, dCS*ry + hipAboveBrp - ankleBdc.y) | = targetHipAnkleDist
    const ox = hipForwardOfBrp - ankleBdc.x;
    const oy = hipAboveBrp - ankleBdc.y;
    const b = 2 * (ox * rx + oy * ry);
    const c = ox * ox + oy * oy - targetHipAnkleDist * targetHipAnkleDist;
    const disc = Math.max(0, b * b - 4 * c);
    const dCS = clamp((-b + Math.sqrt(disc)) / 2, 520, 960);

    const saddleX = dCS * rx;
    const saddleY = dCS * ry;
    const hip = {
      x: saddleX + hipForwardOfBrp,
      y: saddleY + hipAboveBrp,
    };

    const kneeBdc = circleIntersectionKnee(hip, femur, ankleBdc, tibia);

    // 4. 3 o'clock pedal & KOPS check (crank horizontal forward: (+crankLen, 0))
    const pedal3 = { x: crankLen, y: 0 };
    const a3 = ankle3Deg * DEG2RAD;
    const ankle3 = {
      x: pedal3.x - cleatToAnkle * Math.cos(a3) + ankleAboveSole * Math.sin(a3),
      y: pedal3.y + shoeStack + cleatToAnkle * Math.sin(a3) + ankleAboveSole * Math.cos(a3),
    };
    const knee3 = circleIntersectionKnee(hip, femur, ankle3, tibia);
    // Anterior kneecap / tibial tuberosity sits ~20 mm forward of lateral condyle axis
    const kopsOffsetMm = round1(knee3.x + 20 - pedal3.x);

    return {
      dCS,
      saddleX,
      saddleY,
      setback: -saddleX,
      hip,
      pedalBdc,
      ankleBdc,
      kneeBdc,
      pedal3,
      ankle3,
      knee3,
      kopsOffsetMm,
    };
  }

  function solveUpperBodyKinematics({ hip, torso, upperArm, forearmGrip, torsoAngleDeg, shoulderAngleDeg, elbowBendDeg }) {
    const tRad = torsoAngleDeg * DEG2RAD;
    const shoulder = {
      x: hip.x + torso * Math.cos(tRad),
      y: hip.y + torso * Math.sin(tRad),
    };

    const upperArmDirDeg = torsoAngleDeg + shoulderAngleDeg - 180;
    const uaRad = upperArmDirDeg * DEG2RAD;
    const elbow = {
      x: shoulder.x + upperArm * Math.cos(uaRad),
      y: shoulder.y + upperArm * Math.sin(uaRad),
    };

    const forearmDirDeg = upperArmDirDeg + elbowBendDeg;
    const faRad = forearmDirDeg * DEG2RAD;
    const hand = {
      x: elbow.x + forearmGrip * Math.cos(faRad),
      y: elbow.y + forearmGrip * Math.sin(faRad),
    };

    return { shoulder, elbow, hand, upperArmDirDeg, forearmDirDeg };
  }

  // Inverse upper-body helper for Levels 0, 1, 1a, 2 so the Rider + Frame SVG
  // can still show an accurate illustrative posture for every level!
  function buildIllustrativeSkeleton(fit, anatomy, torsoAngleDeg) {
    const hip = { x: fit.saddleX + 40, y: fit.saddleY + 50 };
    const crankLen = fit.crankLen || 172.5;
    const footLen = shoeEuToFootLengthMm(anatomy.shoeEu || 43);
    const cleatToAnkle = footLen * 0.495;
    const ankleAboveSole = footLen * 0.220;
    const aBdc = 20 * DEG2RAD;
    const pedalBdc = { x: 0, y: -crankLen };
    const ankleBdc = {
      x: -cleatToAnkle * Math.cos(aBdc) + ankleAboveSole * Math.sin(aBdc),
      y: -crankLen + 20 + cleatToAnkle * Math.sin(aBdc) + ankleAboveSole * Math.cos(aBdc),
    };
    const kneeBdc = circleIntersectionKnee(hip, anatomy.kFemur, ankleBdc, anatomy.kTibia);

    // Solve actual knee flexion from hip-knee-ankle
    const v1x = hip.x - kneeBdc.x;
    const v1y = hip.y - kneeBdc.y;
    const v2x = ankleBdc.x - kneeBdc.x;
    const v2y = ankleBdc.y - kneeBdc.y;
    const cosK = clamp((v1x * v2x + v1y * v2y) / ((Math.hypot(v1x, v1y) * Math.hypot(v2x, v2y)) || 1), -1, 1);
    const kneeFlexDeg = round1(180 - Math.acos(cosK) * RAD2DEG);

    const tRad = torsoAngleDeg * DEG2RAD;
    const shoulder = {
      x: hip.x + anatomy.kTorso * Math.cos(tRad),
      y: hip.y + anatomy.kTorso * Math.sin(tRad),
    };
    const hand = { x: fit.leverX, y: fit.leverY };

    // Solve elbow between shoulder and hand (elbow bends downward/rearward)
    const dx = hand.x - shoulder.x;
    const dy = hand.y - shoulder.y;
    const dRaw = Math.hypot(dx, dy);
    const r1 = anatomy.kUpperArm;
    const r2 = anatomy.kForearmGrip;
    const d = clamp(dRaw, Math.abs(r1 - r2) + 4, r1 + r2 - 2);
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
    const ux = dx / (dRaw || 1);
    const uy = dy / (dRaw || 1);
    const px = shoulder.x + a * ux;
    const py = shoulder.y + a * uy;
    const e1 = { x: px - h * uy, y: py + h * ux };
    const e2 = { x: px + h * uy, y: py - h * ux };
    const elbow = e1.y <= e2.y ? e1 : e2; // elbow hangs below shoulder-hand chord

    // Compute shoulder & elbow angles for display
    const tsx = hip.x - shoulder.x;
    const tsy = hip.y - shoulder.y;
    const uax = elbow.x - shoulder.x;
    const uay = elbow.y - shoulder.y;
    const cosSh = clamp((tsx * uax + tsy * uay) / ((Math.hypot(tsx, tsy) * Math.hypot(uax, uay)) || 1), -1, 1);
    const shoulderAngleDeg = round1(Math.acos(cosSh) * RAD2DEG);

    const f1x = shoulder.x - elbow.x;
    const f1y = shoulder.y - elbow.y;
    const f2x = hand.x - elbow.x;
    const f2y = hand.y - elbow.y;
    const cosEl = clamp((f1x * f2x + f1y * f2y) / ((Math.hypot(f1x, f1y) * Math.hypot(f2x, f2y)) || 1), -1, 1);
    const elbowBendDeg = round1(180 - Math.acos(cosEl) * RAD2DEG);

    return {
      hip,
      pedalBdc,
      ankleBdc,
      kneeBdc,
      shoulder,
      elbow,
      hand,
      angles: {
        kneeFlexDeg,
        torsoAngleDeg: round1(torsoAngleDeg),
        shoulderAngleDeg,
        elbowBendDeg,
      },
    };
  }

  // ---------- Unified Fit Assembly (BB-Origin -> SugarMag 5-Point Tape Readings) ----------
  function finalizeFit({
    level,
    levelLabel,
    modelId,
    height,
    inseam,
    crankLen,
    barW,
    saddleX,
    saddleY,
    leverX,
    leverY,
    skeleton,
    extraMetrics = [],
    notes = [],
  }) {
    const model = LAUF_MODELS[modelId] || LAUF_MODELS.seigla;
    const hC = model.tireRadius - model.bbDrop; // Nominal crank-to-ground for this Lauf model
    const setback = -saddleX;
    const dCS = Math.hypot(setback, saddleY);
    const effSeatAngle = Math.atan2(saddleY, setback) * RAD2DEG;
    const hS = hC + saddleY;
    const hL = hC + leverY;
    const drop = saddleY - leverY;
    const saddleToLeverX = leverX - saddleX;
    const dSL = Math.hypot(saddleToLeverX, drop); // Centerline (tool) distance
    const crankToLever = Math.hypot(leverX, leverY);

    return {
      complete: true,
      valid: true,
      level,
      levelLabel,
      modelId: model.id,
      height: round1(height),
      inseam: round1(inseam),
      crankLen,
      barW,
      // BB-origin fit coordinates (80 mm BRP saddle anchor)
      saddleX: round1(saddleX),
      saddleY: round1(saddleY),
      setback: round1(setback),
      effSeatAngle: round1(effSeatAngle),
      leverX: round1(leverX),
      leverY: round1(leverY),
      drop: round1(drop),
      saddleToLeverX: round1(saddleToLeverX),
      // Synthetic 5-point SugarMag tape readings (centerline mode, mm)
      dCS: round1(dCS),
      hC: round1(hC),
      hS: round1(hS),
      dSL: round1(dSL),
      hL: round1(hL),
      crankToLever: round1(crankToLever),
      skeleton,
      extraMetrics,
      notes,
    };
  }

  // ---------- 5 Progressive Fit Levels ----------
  // Core helper shared by Levels 0, 1, and 1a (so stepping up preserves continuity!)
  function computeProportionalFit({
    level,
    levelLabel,
    modelId,
    height,
    inseam,
    wingspan,
    posture, // -3 (upright/endurance) to +3 (aggressive/race)
    crankLenOverride = null,
    extraMetrics = [],
    notes = [],
  }) {
    const H = clamp(Number(height) || 1780, 1450, 2100);
    const ins = clamp(Number(inseam) || H * 0.470, 640, 1050);
    const span = clamp(Number(wingspan) || H, 1400, 2200);
    const p = clamp(Number(posture) || 0, -3, 3);
    const crankLen = crankLenOverride || defaultCrankForInseam(ins);
    const barW = defaultBarWidthForHeight(H);
    const anatomy = estimateAnatomy(H, ins);

    // Saddle height along seat tube to 80 mm BRP (LeMond 0.883x + crank length delta from 172.5)
    const dCS = 0.883 * ins - (crankLen - 172.5) * 0.8;

    // Effective seat angle to 80 mm BRP:
    // Baseline 72.7° (gravel/all-road sweet spot). Longer-legged riders sit slightly
    // slacker (~-0.4° per +0.015 inseam ratio); aggressive posture rotates pelvis slightly forward (+0.35°/step).
    const inseamRatio = ins / H;
    const effStaDeg = clamp(72.7 - (inseamRatio - 0.470) * 22 + p * 0.35, 70.8, 74.6);
    const staRad = effStaDeg * DEG2RAD;
    const setback = dCS * Math.cos(staRad);
    const saddleX = -setback;
    const saddleY = dCS * Math.sin(staRad);

    // Cockpit horizontal reach (80 mm BRP -> lever hoods)
    // Driven by upper body (H - ins) and arm reach (span / 2) + posture
    const upperBody = H - ins; // ~943 mm for 1780 mm average rider
    const apeDelta = span - H; // positive ape index adds reach
    // At H=1780, ins=837, upperBody=943, p=0:
    //   saddleToLeverX = 0.525*943 + 0.156*1780 = 495.1 + 277.7 = 772.8 mm -> leverX = 772.8 - 220 = 553 mm!
    const saddleToLeverX = 0.525 * upperBody + 0.156 * H + 0.24 * apeDelta + p * 8.5;
    const leverX = saddleX + saddleToLeverX;

    // Saddle-to-lever drop (mm): scales with height/torso & strongly with posture slider
    // At H=1780, p=0: ~56 mm drop (neutral endurance/gravel).
    // p=-3 (upright): ~15 mm drop; p=+3 (aggressive race): ~98 mm drop.
    const dropScale = H / 1780;
    const drop = (56 + p * 14) * dropScale + (inseamRatio - 0.470) * 180;
    const leverY = saddleY - drop;

    // Representative torso angle for visual skeleton
    const torsoAngleDeg = clamp(46 - p * 2.2, 38, 54);
    const fitDraft = { saddleX, saddleY, leverX, leverY, crankLen };
    const skeleton = buildIllustrativeSkeleton(fitDraft, anatomy, torsoAngleDeg);

    return finalizeFit({
      level,
      levelLabel,
      modelId,
      height: H,
      inseam: ins,
      crankLen,
      barW,
      saddleX,
      saddleY,
      leverX,
      leverY,
      skeleton,
      extraMetrics,
      notes,
    });
  }

  function computeLevel0(input) {
    const H = clamp(Number(input.height) || 1780, 1450, 2100);
    const estInseam = round1(H * 0.470);
    return computeProportionalFit({
      level: '0',
      levelLabel: 'Level 0 · Height Only',
      modelId: input.modelId,
      height: H,
      inseam: estInseam,
      wingspan: H,
      posture: 0,
      extraMetrics: [
        { label: 'Est. Inseam (47%)', value: `${(estInseam / 10).toFixed(1)} cm` },
        { label: 'Posture Baseline', value: 'Neutral (46°)' },
      ],
      notes: [
        'Uses population-average 47% inseam-to-height ratio and a balanced endurance/gravel posture.',
        'Step up to Level 1 or 1a if you know your legs are proportionally longer/shorter or want a more upright/aggressive position.',
      ],
    });
  }

  function computeLevel1(input) {
    const H = clamp(Number(input.height) || 1780, 1450, 2100);
    const legBias = clamp(Number(input.legBias) || 0, -3, 3); // -3 short legs, +3 long legs
    const posture = clamp(Number(input.posture) || 0, -3, 3); // -3 upright, +3 aggressive
    const inseamRatio = 0.470 + legBias * 0.010; // 0.440 to 0.500
    const estInseam = round1(H * inseamRatio);

    const legLabels = ['Very short legs', 'Shorter legs', 'Slightly short legs', 'Average ratio', 'Slightly long legs', 'Longer legs', 'Very long legs'];
    const posLabels = ['Very upright', 'Endurance upright', 'Relaxed all-road', 'Balanced neutral', 'Sporty fast', 'Aggressive', 'Low race'];

    return computeProportionalFit({
      level: '1',
      levelLabel: 'Level 1 · Height + Sliders',
      modelId: input.modelId,
      height: H,
      inseam: estInseam,
      wingspan: H,
      posture,
      extraMetrics: [
        { label: 'Est. Inseam', value: `${(estInseam / 10).toFixed(1)} cm (${(inseamRatio * 100).toFixed(1)}%)` },
        { label: 'Proportion', value: legLabels[Math.round(legBias) + 3] || 'Average' },
        { label: 'Posture', value: posLabels[Math.round(posture) + 3] || 'Balanced' },
      ],
      notes: [
        `Leg-to-torso bias shifts estimated inseam to ${(inseamRatio * 100).toFixed(1)}% of height while holding total height fixed.`,
        'Longer legs raise saddle height & stack while shortening torso reach; shorter legs lengthen torso reach and favor slightly lower stack.',
      ],
    });
  }

  function computeLevel1a(input) {
    const H = clamp(Number(input.height) || 1780, 1450, 2100);
    const ins = clamp(Number(input.inseam) || H * 0.470, 640, 1050);
    const wingspan = input.wingspan ? clamp(Number(input.wingspan), 1400, 2200) : H;
    const posture = clamp(Number(input.posture) || 0, -3, 3);
    const inseamPct = (ins / H) * 100;
    const apeMm = round1(wingspan - H);

    let propSummary = 'Average leg/torso';
    if (inseamPct >= 48.5) propSummary = 'Long legs / short torso';
    else if (inseamPct <= 45.5) propSummary = 'Short legs / long torso';

    return computeProportionalFit({
      level: '1a',
      levelLabel: 'Level 1a · Simple Tape Measurements',
      modelId: input.modelId,
      height: H,
      inseam: ins,
      wingspan,
      posture,
      extraMetrics: [
        { label: 'Inseam Ratio', value: `${inseamPct.toFixed(1)}% (${propSummary})` },
        { label: 'Ape Index', value: `${apeMm >= 0 ? '+' : ''}${(apeMm / 10).toFixed(1)} cm` },
      ],
      notes: [
        'Measured cycling inseam directly anchors your saddle height (0.883× LeMond baseline) and real leg-to-torso split.',
        apeMm !== 0
          ? `Ape index (${apeMm >= 0 ? '+' : ''}${round0(apeMm)} mm) adjusts horizontal cockpit reach.`
          : 'Wingspan equals height (neutral ape index).',
      ],
    });
  }

  function computeLevel2(input) {
    // Competitive Cyclist 8-Measurement System modernized to BB-origin contact points
    const H = clamp(Number(input.height) || 1780, 1450, 2100);
    const ins = clamp(Number(input.inseam) || H * 0.470, 640, 1050);
    const base = estimateAnatomy(H, ins);

    const sternal = clamp(Number(input.ccSternalNotch) || base.ccSternalNotch, 1000, 1800);
    const trunk = clamp(Number(input.ccTrunk) || base.ccTrunk, 420, 820);
    const arm = clamp(Number(input.ccArm) || base.ccArm, 480, 880);
    const forearm = clamp(Number(input.ccForearm) || base.ccForearm, 230, 460);
    const thigh = clamp(Number(input.ccThigh) || base.ccThigh, 430, 780);
    const lowerLeg = clamp(Number(input.ccLowerLeg) || base.ccLowerLeg, 390, 700);
    const style = ['competitive', 'eddy', 'french'].includes(input.ccStyle) ? input.ccStyle : 'eddy';
    const crankLen = Number(input.crankLen) || defaultCrankForInseam(ins);
    const barW = defaultBarWidthForHeight(H);

    // Style presets matching Competitive Cyclist's 3 canonical road/all-road philosophies
    const presets = {
      competitive: {
        label: 'Competitive Fit',
        dcsDelta: 0,
        staBase: 73.2,
        reachFactor: 1.225,
        dropCoeff: 0.122,
        torsoDeg: 42,
      },
      eddy: {
        label: 'Eddy Fit (Balanced)',
        dcsDelta: 2,
        staBase: 72.7,
        reachFactor: 1.202,
        dropCoeff: 0.090,
        torsoDeg: 46,
      },
      french: {
        label: 'French Fit (Endurance)',
        dcsDelta: 5,
        staBase: 72.2,
        reachFactor: 1.178,
        dropCoeff: 0.056,
        torsoDeg: 50,
      },
    };
    const pr = presets[style];

    // 1. Saddle height to 80 mm BRP
    const dCS = 0.883 * ins + pr.dcsDelta - (crankLen - 172.5) * 0.8;

    // 2. Saddle setback using real Thigh / Lower-Leg ratio (baseline ~1.122)
    // Longer femur relative to tibia rotates effective seat angle slightly slacker (more setback).
    const femurRatio = thigh / lowerLeg;
    const effStaDeg = clamp(pr.staBase - (femurRatio - 1.122) * 9.5, 70.5, 74.8);
    const staRad = effStaDeg * DEG2RAD;
    const setback = dCS * Math.cos(staRad);
    const saddleX = -setback;
    const saddleY = dCS * Math.sin(staRad);

    // 3. Cockpit reach from Trunk + Arm + Forearm balance
    // Weighted upper-body reach index (~641 mm for a 178 cm rider -> ~771 mm Eddy saddleToLeverX)
    const forearmDelta = forearm - 0.515 * arm;
    const cockpitIndex = 0.56 * trunk + 0.44 * arm + 0.18 * forearmDelta;
    const saddleToLeverX = cockpitIndex * pr.reachFactor;
    const leverX = saddleX + saddleToLeverX;

    // 4. Saddle-to-lever drop from effective torso height (sternal notch - inseam) & arm length
    const torsoHeight = clamp(sternal - ins, 450, 820);
    const drop = torsoHeight * pr.dropCoeff + (arm - H * 0.376) * 0.15;
    const leverY = saddleY - drop;

    // Classic Competitive Cyclist summary figures for reference
    const noseToBarCenter = round1(saddleToLeverX - 125 - 95); // ~80mm BRP-to-nose (~125) + bar+hood (~95)
    const estEttPlusStem = round1(leverX - 95 + setback * 0.58);

    // Build illustrative skeleton using scaled segments from CC measurements
    const anatomy = estimateAnatomy(H, ins);
    anatomy.kFemur = round1(clamp(thigh * 0.688, 320, 560));
    anatomy.kTibia = round1(clamp(lowerLeg * 0.785, 310, 550));
    anatomy.kTorso = round1(clamp(trunk * 0.800, 380, 650));
    anatomy.kForearmGrip = round1(clamp(forearm * 0.900, 230, 410));
    anatomy.kUpperArm = round1(clamp((arm - forearm * 0.88) * 0.84, 230, 410));

    const skeleton = buildIllustrativeSkeleton({ saddleX, saddleY, leverX, leverY, crankLen }, anatomy, pr.torsoDeg);

    return finalizeFit({
      level: '2',
      levelLabel: `Level 2 · 8-Point (${pr.label})`,
      modelId: input.modelId,
      height: H,
      inseam: ins,
      crankLen,
      barW,
      saddleX,
      saddleY,
      leverX,
      leverY,
      skeleton,
      extraMetrics: [
        { label: 'Thigh / Lower Leg', value: `${femurRatio.toFixed(2)} (avg 1.12)` },
        { label: 'Torso Height', value: `${(torsoHeight / 10).toFixed(1)} cm` },
        { label: 'Est. Nose → Bar', value: `${(noseToBarCenter / 10).toFixed(1)} cm` },
        { label: 'Est. ETT + Stem', value: `${(estEttPlusStem / 10).toFixed(1)} cm` },
      ],
      notes: [
        `Competitive Cyclist 8-point measurements mapped directly to BB-origin contact points using ${pr.label}.`,
        femurRatio > 1.16
          ? 'Your femur-to-tibia ratio is above average — shifted saddle slightly rearward for balanced knee-over-pedal alignment.'
          : femurRatio < 1.08
            ? 'Your femur-to-tibia ratio is below average — shifted saddle slightly forward for a steeper effective seat angle.'
            : 'Balanced femur-to-tibia ratio — standard seat setback works cleanly.',
      ],
    });
  }

  function computeLevel3(input) {
    // 2D Articulated Joint-Angle Kinematic Solver
    const H = clamp(Number(input.height) || 1780, 1450, 2100);
    const ins = clamp(Number(input.inseam) || H * 0.470, 640, 1050);
    const base = estimateAnatomy(H, ins);

    const femur = clamp(Number(input.kFemur) || base.kFemur, 300, 560);
    const tibia = clamp(Number(input.kTibia) || base.kTibia, 300, 560);
    const torso = clamp(Number(input.kTorso) || base.kTorso, 360, 680);
    const upperArm = clamp(Number(input.kUpperArm) || base.kUpperArm, 220, 440);
    const forearmGrip = clamp(Number(input.kForearmGrip) || base.kForearmGrip, 220, 440);
    const shoeEu = clamp(Number(input.shoeEu) || base.shoeEu, 35, 49);
    const crankLen = clamp(Number(input.crankLen) || base.crankLen, 155, 180);
    const barW = defaultBarWidthForHeight(H);

    // Target biomechanical joint angles
    const kneeFlexDeg = clamp(Number(input.kneeFlexDeg) || 36, 26, 46);
    const torsoAngleDeg = clamp(Number(input.torsoAngleDeg) || 46, 34, 58);
    const shoulderAngleDeg = clamp(Number(input.shoulderAngleDeg) || 74, 62, 92);
    const elbowBendDeg = clamp(Number(input.elbowBendDeg) || 20, 5, 35);

    const footLen = shoeEuToFootLengthMm(shoeEu);

    // Solve effective seat angle so 3 o'clock knee aligns cleanly near KOPS
    // (slightly rearward ~-5 mm for endurance / ~+5 mm forward for low race torso angles)
    const targetKops = clamp((46 - torsoAngleDeg) * 1.2, -12, 12);
    let bestSta = 72.7;
    let bestLower = null;
    let bestKopsErr = Infinity;
    for (let sta = 69.5; sta <= 76.5; sta += 0.25) {
      const trial = solveLowerBodyKinematics({
        femur,
        tibia,
        footLen,
        crankLen,
        kneeFlexBdcDeg: kneeFlexDeg,
        effStaDeg: sta,
      });
      const err = Math.abs(trial.kopsOffsetMm - targetKops);
      if (err < bestKopsErr) {
        bestKopsErr = err;
        bestSta = sta;
        bestLower = trial;
      }
    }

    const upper = solveUpperBodyKinematics({
      hip: bestLower.hip,
      torso,
      upperArm,
      forearmGrip,
      torsoAngleDeg,
      shoulderAngleDeg,
      elbowBendDeg,
    });

    const skeleton = {
      hip: bestLower.hip,
      pedalBdc: bestLower.pedalBdc,
      ankleBdc: bestLower.ankleBdc,
      kneeBdc: bestLower.kneeBdc,
      pedal3: bestLower.pedal3,
      ankle3: bestLower.ankle3,
      knee3: bestLower.knee3,
      shoulder: upper.shoulder,
      elbow: upper.elbow,
      hand: upper.hand,
      angles: {
        kneeFlexDeg: round1(kneeFlexDeg),
        torsoAngleDeg: round1(torsoAngleDeg),
        shoulderAngleDeg: round1(shoulderAngleDeg),
        elbowBendDeg: round1(elbowBendDeg),
      },
    };

    return finalizeFit({
      level: '3',
      levelLabel: 'Level 3 · 2D Kinematic Solver',
      modelId: input.modelId,
      height: H,
      inseam: ins,
      crankLen,
      barW,
      saddleX: bestLower.saddleX,
      saddleY: bestLower.saddleY,
      leverX: upper.hand.x,
      leverY: upper.hand.y,
      skeleton,
      extraMetrics: [
        { label: 'Knee Flex (BDC)', value: `${round1(kneeFlexDeg)}°` },
        { label: '3 o’clock KOPS', value: `${bestLower.kopsOffsetMm >= 0 ? '+' : ''}${bestLower.kopsOffsetMm} mm` },
        { label: 'Torso / Shoulder', value: `${round0(torsoAngleDeg)}° / ${round0(shoulderAngleDeg)}°` },
        { label: 'Solved STA', value: `${bestSta.toFixed(1)}°` },
      ],
      notes: [
        `Solved directly from skeletal linkages: ${round0(kneeFlexDeg)}° knee flexion at BDC sets saddle height, 3 o'clock KOPS sets setback, and your torso/shoulder/elbow angles project directly to lever X/Y.`,
        `Shoe EU ${shoeEu} (${round0(footLen)} mm foot) and ${crankLen} mm cranks are included in the pedal-to-ankle geometry.`,
      ],
    });
  }

  function computeFit(level, input) {
    if (level === '0') return computeLevel0(input);
    if (level === '1') return computeLevel1(input);
    if (level === '1a') return computeLevel1a(input);
    if (level === '2') return computeLevel2(input);
    return computeLevel3(input);
  }

  // ---------- Lauf Drop-Bar Size & Cockpit Matcher ----------
  function solveFrameCockpit(model, frame, targetLeverX, targetLeverY, fit) {
    const htaRad = model.hta * DEG2RAD;
    let best = null;

    for (const stemLen of model.stemCandidates) {
      for (const stemAngle of STEM_ANGLE_CANDIDATES) {
        const stemGlobalRad = (90 - model.hta + stemAngle) * DEG2RAD;
        const stemDx = stemLen * Math.cos(stemGlobalRad);
        const stemDy = stemLen * Math.sin(stemGlobalRad);

        for (const spacers of SPACER_CANDIDATES) {
          const steererStack = model.headsetCap + spacers + model.halfStemClamp;
          const clampX = frame.reach - steererStack * Math.cos(htaRad);
          const clampY = frame.stack + steererStack * Math.sin(htaRad);

          const barClampX = clampX + stemDx;
          const barClampY = clampY + stemDy;

          const predLeverX = barClampX + model.barReach + model.hoodReach;
          const predLeverY = barClampY + model.hoodY;

          const errX = predLeverX - targetLeverX;
          const errY = predLeverY - targetLeverY;
          const errDist = Math.hypot(errX, errY);

          // Composite score: pure geometry error + mild ergonomic handling preferences
          let penalty = errDist * 1.15;
          penalty += Math.abs(stemLen - frame.stockStem) * 0.16;
          if (stemLen < model.idealStemMin) {
            penalty += 9 + (model.idealStemMin - stemLen) * 0.65;
          } else if (stemLen > model.idealStemMax) {
            penalty += 9 + (stemLen - model.idealStemMax) * 0.65;
          }
          if (stemAngle > 0) penalty += 4.5; // Slight preference for -6° if stack allows
          if (spacers === 0 || spacers === model.maxSpacers) penalty += 2.2;

          if (!best || penalty < best.penalty) {
            best = {
              stemLen,
              stemAngle,
              spacers,
              clampX: round1(clampX),
              clampY: round1(clampY),
              barClampX: round1(barClampX),
              barClampY: round1(barClampY),
              predLeverX: round1(predLeverX),
              predLeverY: round1(predLeverY),
              errX: round1(errX),
              errY: round1(errY),
              errDist: round1(errDist),
              penalty,
            };
          }
        }
      }
    }

    // Standover check (Úthald publishes official 32c standover)
    let standoverClearance = null;
    let standoverWarn = false;
    if (frame.standover !== null && fit.inseam) {
      standoverClearance = round0(fit.inseam - frame.standover);
      if (standoverClearance < 20) {
        standoverWarn = true;
        best.penalty += 22 + (20 - standoverClearance) * 1.5;
      }
    }

    // Seatpost setback check against Lauf's 0-setback design
    // Seat tube centerline at saddleY sits at x = -saddleY / tan(frame.sta)
    const frameSeatTubeXAtSaddleY = -(fit.saddleY / Math.tan(frame.sta * DEG2RAD));
    // Extra rearward setback beyond frame's seat-tube centerline (negative = further back)
    const extraSetbackNeeded = round1(frameSeatTubeXAtSaddleY - fit.saddleX);
    let seatpostNote = 'Matches stock 0-setback post';
    if (extraSetbackNeeded > 18) {
      seatpostNote = `Consider ~${Math.min(25, Math.round(extraSetbackNeeded / 5) * 5)} mm setback post`;
    } else if (extraSetbackNeeded < -18) {
      seatpostNote = 'Slide saddle forward on 0-setback post';
    }

    // Approximate exposed seatpost sanity note
    return {
      frame,
      cockpit: best,
      standoverClearance,
      standoverWarn,
      seatpostNote,
      extraSetbackNeeded,
      score: round1(best.penalty),
    };
  }

  function matchLaufSizes(modelId, fit) {
    const model = LAUF_MODELS[modelId] || LAUF_MODELS.seigla;
    const evaluated = model.sizes.map((frame) =>
      solveFrameCockpit(model, frame, fit.leverX, fit.leverY, fit)
    );

    const ranked = [...evaluated].sort((a, b) => a.score - b.score);
    const best = ranked[0];
    const second = ranked[1];
    const bestIdx = model.sizes.findIndex((s) => s.size === best.frame.size);

    const betweenSizes = Boolean(
      second &&
      Math.abs(model.sizes.findIndex((s) => s.size === second.frame.size) - bestIdx) === 1 &&
      second.score - best.score <= 12.5 &&
      second.cockpit.errDist <= 10
    );

    evaluated.forEach((item, idx) => {
      if (item.frame.size === best.frame.size) {
        item.verdict = 'Best Match';
        item.verdictClass = 'rec-verdict-best';
      } else if (betweenSizes && item.frame.size === second.frame.size) {
        item.verdict = 'Also Fits';
        item.verdictClass = 'rec-verdict-alt';
      } else if (item.cockpit.errDist <= 12 && item.score - best.score <= 22) {
        item.verdict = 'Workable';
        item.verdictClass = 'rec-verdict-workable';
      } else if (idx < bestIdx) {
        item.verdict = 'Too Small';
        item.verdictClass = 'rec-verdict-out';
      } else {
        item.verdict = 'Too Large';
        item.verdictClass = 'rec-verdict-out';
      }
    });

    let betweenSummary = '';
    if (betweenSizes) {
      const smaller = evaluated.find((e) => e.frame.size === (model.sizes.findIndex((s) => s.size === best.frame.size) < model.sizes.findIndex((s) => s.size === second.frame.size) ? best.frame.size : second.frame.size));
      const larger = smaller.frame.size === best.frame.size ? second : best;
      betweenSummary = `You're right between ${smaller.frame.size} and ${larger.frame.size}. Pick ${smaller.frame.size} (${smaller.cockpit.stemLen} mm stem, ${smaller.cockpit.spacers} mm spacers) for quicker handling and more room to go lower later; pick ${larger.frame.size} (${larger.cockpit.stemLen} mm stem, ${larger.cockpit.spacers} mm spacers) for a taller front end with fewer spacers and calmer steering.`;
    }

    return {
      model,
      results: evaluated,
      best,
      second,
      betweenSizes,
      betweenSummary,
    };
  }

  // ---------- Build Fit Calculator Deep Link (via frozen fit-codec.js) ----------
  function buildFitCalculatorUrl(fit, laufMatch, unit = 'cm') {
    const codec = typeof window !== 'undefined' ? window.SugarMagCodec : null;
    if (!codec || typeof codec.encodeFitHash !== 'function') {
      return 'fit.html';
    }
    const best = laufMatch && laufMatch.best;
    const modelName = laufMatch ? laufMatch.model.name : 'Lauf';
    const bikeName = best ? `${modelName} ${best.frame.size} (Rec)`.slice(0, 31) : 'Recommended Fit';
    const notesA = [];
    if (best) {
      notesA.push({ k: 'Frame size', v: `${modelName} ${best.frame.size}` });
      notesA.push({ k: 'Stem', v: `${best.cockpit.stemLen} mm ${best.cockpit.stemAngle > 0 ? '+' : ''}${best.cockpit.stemAngle}°` });
      notesA.push({ k: 'Spacers', v: `${best.cockpit.spacers} mm` });
      notesA.push({ k: 'Handlebar', v: `${laufMatch.model.barName} ${best.frame.stockBarW} mm` });
    }
    notesA.push({ k: 'Notes', v: `${fit.levelLabel} · Target drop ${round0(fit.drop)} mm` });

    const state = {
      bikeAName: bikeName,
      bikeBName: '',
      dCS: round1(fit.dCS),
      hC: round1(fit.hC),
      hS: round1(fit.hS),
      dSL: round1(fit.dSL),
      hL: round1(fit.hL),
      diagonalA: false,
      barW: best ? best.frame.stockBarW : fit.barW,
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
      crankLenA: fit.crankLen,
      b_crankLen: null,
      crankAdapt: 1,
      notesA,
      notesB: [],
    };

    const hash = codec.encodeFitHash({
      state,
      unit: ['mm', 'cm', 'in'].includes(unit) ? unit : 'cm',
      showComparison: false,
      includeB: false,
    });
    return hash ? `fit.html${hash}` : 'fit.html';
  }

  // ---------- BB-Origin Rider + Lauf Frame Kinematic SVG Renderer ----------
  function renderRiderFrameSvg(svg, fit, laufMatch, selectedSizeId) {
    const W = 760;
    const H = 445;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const model = laufMatch.model;
    const chosen = laufMatch.results.find((r) => r.frame.size === selectedSizeId) || laufMatch.best;
    const frame = chosen.frame;
    const cp = chosen.cockpit;
    const sk = fit.skeleton;

    const hC = fit.hC;
    const wheelR = model.tireRadius;
    const rearAxle = { x: -Math.sqrt(Math.max(1000, model.chainstay * model.chainstay - model.bbDrop * model.bbDrop)), y: wheelR };
    const htaRad = model.hta * DEG2RAD;
    const htTop = { x: frame.reach, y: hC + frame.stack };
    const htBot = {
      x: htTop.x + frame.headTube * Math.cos(htaRad),
      y: htTop.y - frame.headTube * Math.sin(htaRad),
    };
    // Front axle from head tube bottom along steerer + fork rake
    const forkDropY = htBot.y - wheelR;
    const steererRun = forkDropY / Math.tan(htaRad);
    const frontAxle = {
      x: htBot.x + steererRun + model.forkRake / Math.sin(htaRad),
      y: wheelR,
    };

    // World points (y from ground = hC + bbY)
    const toGround = (p) => ({ x: p.x, y: hC + p.y });
    const bbG = { x: 0, y: hC };
    const sadG = { x: fit.saddleX, y: fit.hS };
    const levG = { x: fit.leverX, y: fit.hL };
    const clampG = { x: cp.clampX, y: hC + cp.clampY };
    const barG = { x: cp.barClampX, y: hC + cp.barClampY };
    const predLevG = { x: cp.predLeverX, y: hC + cp.predLeverY };

    const hipG = toGround(sk.hip);
    const shG = toGround(sk.shoulder);
    const elG = toGround(sk.elbow);
    const haG = toGround(sk.hand);
    const knG = toGround(sk.kneeBdc);
    const anG = toGround(sk.ankleBdc);
    const pdG = toGround(sk.pedalBdc);

    // Head sits forward-up along neck from shoulder
    const tRad = sk.angles.torsoAngleDeg * DEG2RAD;
    const headG = {
      x: shG.x + 125 * Math.cos(tRad + 0.14),
      y: shG.y + 125 * Math.sin(tRad + 0.14),
    };

    // Compute bounds
    const minX = rearAxle.x - wheelR - 60;
    const maxX = Math.max(frontAxle.x + wheelR, headG.x + 110, levG.x + 120) + 60;
    const maxY = Math.max(headG.y + 135, shG.y + 210, fit.hS + 260);
    const minY = -55;

    const padX = 28;
    const padTop = 30;
    const padBot = 18;
    const scale = Math.min((W - padX * 2) / (maxX - minX), (H - padTop - padBot) / (maxY - minY));
    const contentW = (maxX - minX) * scale;
    const offsetX = (W - contentW) / 2 - minX * scale;
    const groundY = H - padBot - (0 - minY) * scale;

    const sx = (x) => offsetX + x * scale;
    const sy = (y) => groundY - y * scale;
    const pt = (p) => ({ x: sx(p.x), y: sy(p.y) });

    const pRear = pt(rearAxle);
    const pFront = pt(frontAxle);
    const pBb = pt(bbG);
    const pHtTop = pt(htTop);
    const pHtBot = pt(htBot);
    const pSad = pt(sadG);
    const pLev = pt(levG);
    const pClamp = pt(clampG);
    const pBar = pt(barG);
    const pPredLev = pt(predLevG);
    const pHip = pt(hipG);
    const pSh = pt(shG);
    const pEl = pt(elG);
    const pHa = pt(haG);
    const pKn = pt(knG);
    const pAn = pt(anG);
    const pPd = pt(pdG);
    const pHead = pt(headG);

    // Seat tube top junction (approx 80% of seat tube length from BB)
    const staRad = frame.sta * DEG2RAD;
    const stLen = Math.min(frame.stack * 0.88, fit.dCS * 0.72);
    const stTop = pt({ x: -stLen * Math.cos(staRad), y: hC + stLen * Math.sin(staRad) });
    const stMid = pt({ x: -(stLen * 0.76) * Math.cos(staRad), y: hC + (stLen * 0.76) * Math.sin(staRad) });

    const rPx = wheelR * scale;
    const rimPx = rPx * 0.86;
    const frameColor = model.id === 'seigla' ? '#cf2e7e' : '#352142';
    const frameStroke = model.id === 'seigla' ? '#9e2a66' : '#1f1228';

    // Helper for small SVG angle arc
    const angleArc = (c, a1Rad, a2Rad, r, color) => {
      const x1 = c.x + r * Math.cos(a1Rad);
      const y1 = c.y + r * Math.sin(a1Rad);
      const x2 = c.x + r * Math.cos(a2Rad);
      const y2 = c.y + r * Math.sin(a2Rad);
      let diff = a2Rad - a1Rad;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      const sweep = diff >= 0 ? 1 : 0;
      return `<path d="M ${x1.toFixed(1)} ${y1.toFixed(1)} A ${r} ${r} 0 0 ${sweep} ${x2.toFixed(1)} ${y2.toFixed(1)}" fill="none" stroke="${color}" stroke-width="1.6"/>`;
    };

    const torsoSvgRad = Math.atan2(pSh.y - pHip.y, pSh.x - pHip.x);
    const uaSvgRad = Math.atan2(pEl.y - pSh.y, pEl.x - pSh.x);
    const shToHipRad = Math.atan2(pHip.y - pSh.y, pHip.x - pSh.x);
    const knToHipRad = Math.atan2(pHip.y - pKn.y, pHip.x - pKn.x);
    const knToAnRad = Math.atan2(pAn.y - pKn.y, pAn.x - pKn.x);

    // Optional 3 o'clock ghost leg when Level 3 solved it
    let ghostLeg3 = '';
    if (sk.knee3 && sk.ankle3 && sk.pedal3) {
      const pKn3 = pt(toGround(sk.knee3));
      const pAn3 = pt(toGround(sk.ankle3));
      const pPd3 = pt(toGround(sk.pedal3));
      ghostLeg3 = `
        <g opacity="0.28">
          <line x1="${pBb.x}" y1="${pBb.y}" x2="${pPd3.x}" y2="${pPd3.y}" stroke="#241229" stroke-width="2" stroke-dasharray="3 3"/>
          <line x1="${pHip.x}" y1="${pHip.y}" x2="${pKn3.x}" y2="${pKn3.y}" stroke="#146c5c" stroke-width="3.5" stroke-linecap="round"/>
          <line x1="${pKn3.x}" y1="${pKn3.y}" x2="${pAn3.x}" y2="${pAn3.y}" stroke="#146c5c" stroke-width="3" stroke-linecap="round"/>
          <line x1="${pAn3.x}" y1="${pAn3.y}" x2="${pPd3.x}" y2="${pPd3.y}" stroke="#146c5c" stroke-width="2.5" stroke-linecap="round"/>
          <line x1="${pPd3.x}" y1="${pKn3.y - 12}" x2="${pPd3.x}" y2="${pPd3.y + 8}" stroke="#146c5c" stroke-width="1" stroke-dasharray="3 3"/>
          <circle cx="${pKn3.x}" cy="${pKn3.y}" r="3" fill="#146c5c"/>
        </g>
      `;
    }

    svg.innerHTML = `
      <defs>
        <linearGradient id="recBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#faf6ee"/>
          <stop offset="100%" stop-color="#f1e9da"/>
        </linearGradient>
        <pattern id="recGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#d9cfbc" stroke-width="0.7" opacity="0.55"/>
        </pattern>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#recBg)"/>
      <rect width="${W}" height="${H}" fill="url(#recGrid)"/>
      <rect x="0" y="${groundY}" width="${W}" height="${H - groundY}" fill="#e9e0cf"/>
      <line x1="20" y1="${groundY}" x2="${W - 20}" y2="${groundY}" stroke="#b8ae9c" stroke-width="1.6"/>

      <!-- Header tag inside SVG -->
      <text x="16" y="20" fill="#241229" font-family="IBM Plex Mono, monospace" font-size="10.5" font-weight="700">
        ${model.name.toUpperCase()} SIZE ${frame.size} · STEM ${cp.stemLen}MM (${cp.stemAngle > 0 ? '+' : ''}${cp.stemAngle}°) · ${cp.spacers}MM SPACERS
      </text>
      <text x="${W - 16}" y="20" text-anchor="end" fill="#5b5263" font-family="IBM Plex Mono, monospace" font-size="10">
        STACK ${frame.stack} · REACH ${frame.reach} · ERR ${cp.errDist}MM
      </text>

      <!-- Wheels -->
      <g fill="none">
        <circle cx="${pRear.x}" cy="${pRear.y}" r="${rPx}" stroke="#241229" stroke-width="${Math.max(4, 15 * scale)}" opacity="0.22"/>
        <circle cx="${pRear.x}" cy="${pRear.y}" r="${rimPx}" stroke="#241229" stroke-width="1.4" opacity="0.35"/>
        <circle cx="${pRear.x}" cy="${pRear.y}" r="3.5" fill="#241229" opacity="0.4"/>

        <circle cx="${pFront.x}" cy="${pFront.y}" r="${rPx}" stroke="#241229" stroke-width="${Math.max(4, 15 * scale)}" opacity="0.22"/>
        <circle cx="${pFront.x}" cy="${pFront.y}" r="${rimPx}" stroke="#241229" stroke-width="1.4" opacity="0.35"/>
        <circle cx="${pFront.x}" cy="${pFront.y}" r="3.5" fill="#241229" opacity="0.4"/>
      </g>

      <!-- True-geometry Lauf Frame + Cockpit -->
      <g stroke-linecap="round" stroke-linejoin="round" fill="none">
        <!-- Rear triangle -->
        <line x1="${pRear.x}" y1="${pRear.y}" x2="${pBb.x}" y2="${pBb.y}" stroke="${frameColor}" stroke-width="4.5"/>
        <line x1="${pRear.x}" y1="${pRear.y}" x2="${stMid.x}" y2="${stMid.y}" stroke="${frameColor}" stroke-width="3"/>
        <!-- Main triangle -->
        <line x1="${pBb.x}" y1="${pBb.y}" x2="${stTop.x}" y2="${stTop.y}" stroke="${frameColor}" stroke-width="6"/>
        <line x1="${pBb.x}" y1="${pBb.y}" x2="${pHtBot.x}" y2="${pHtBot.y}" stroke="${frameColor}" stroke-width="7"/>
        <line x1="${stTop.x}" y1="${stTop.y}" x2="${pHtTop.x}" y2="${pHtTop.y}" stroke="${frameColor}" stroke-width="5"/>
        <!-- Head tube & fork -->
        <line x1="${pHtTop.x}" y1="${pHtTop.y}" x2="${pHtBot.x}" y2="${pHtBot.y}" stroke="${frameStroke}" stroke-width="7.5"/>
        <line x1="${pHtBot.x}" y1="${pHtBot.y}" x2="${pFront.x}" y2="${pFront.y}" stroke="${frameColor}" stroke-width="5.5"/>
        <!-- Seatpost & saddle -->
        <line x1="${stTop.x}" y1="${stTop.y}" x2="${pSad.x}" y2="${pSad.y}" stroke="#241229" stroke-width="3.2"/>
        <line x1="${pSad.x - 18}" y1="${pSad.y}" x2="${pSad.x + 22}" y2="${pSad.y}" stroke="#241229" stroke-width="4"/>
        <!-- Steerer spacers + Stem + Drop Bar -->
        <line x1="${pHtTop.x}" y1="${pHtTop.y}" x2="${pClamp.x}" y2="${pClamp.y}" stroke="#146c5c" stroke-width="4.2"/>
        <line x1="${pClamp.x}" y1="${pClamp.y}" x2="${pBar.x}" y2="${pBar.y}" stroke="#241229" stroke-width="4"/>
        <path d="M ${pBar.x} ${pBar.y} L ${pPredLev.x} ${pPredLev.y + 3} Q ${pPredLev.x + 12} ${pPredLev.y + 18} ${pBar.x + 6} ${pBar.y + 24}" stroke="#241229" stroke-width="3.2"/>
        <!-- Hood -->
        <line x1="${pPredLev.x}" y1="${pPredLev.y + 3}" x2="${pPredLev.x + 3}" y2="${pPredLev.y - 8}" stroke="#241229" stroke-width="4"/>
        <!-- Crank at BDC -->
        <line x1="${pBb.x}" y1="${pBb.y}" x2="${pPd.x}" y2="${pPd.y}" stroke="#241229" stroke-width="3"/>
      </g>

      <!-- BB-origin dashed axes -->
      <line x1="${pBb.x}" y1="${groundY}" x2="${pBb.x}" y2="${pSad.y - 20}" stroke="#9a9186" stroke-width="1" stroke-dasharray="4 4"/>
      <line x1="${pSad.x - 18}" y1="${pBb.y}" x2="${pLev.x + 25}" y2="${pBb.y}" stroke="#9a9186" stroke-width="1" stroke-dasharray="4 4"/>

      <!-- Optional 3 o'clock KOPS ghost leg (Level 3) -->
      ${ghostLeg3}

      <!-- Articulated 2D Rider Skeleton -->
      <g stroke-linecap="round" stroke-linejoin="round" fill="none">
        <!-- Torso reference horizontal line -->
        <line x1="${pHip.x}" y1="${pHip.y}" x2="${pHip.x + 74}" y2="${pHip.y}" stroke="#c84718" stroke-width="1" stroke-dasharray="3 3" opacity="0.8"/>
        ${angleArc(pHip, 0, torsoSvgRad, 34, '#c84718')}
        ${angleArc(pSh, shToHipRad, uaSvgRad, 22, '#0f766e')}
        ${angleArc(pKn, knToHipRad, knToAnRad, 20, '#9e2a66')}

        <!-- Lower leg & foot -->
        <line x1="${pHip.x}" y1="${pHip.y}" x2="${pKn.x}" y2="${pKn.y}" stroke="#241229" stroke-width="5.5" opacity="0.86"/>
        <line x1="${pKn.x}" y1="${pKn.y}" x2="${pAn.x}" y2="${pAn.y}" stroke="#241229" stroke-width="4.5" opacity="0.86"/>
        <line x1="${pAn.x}" y1="${pAn.y}" x2="${pPd.x}" y2="${pPd.y}" stroke="#241229" stroke-width="3.5" opacity="0.86"/>

        <!-- Torso & arms -->
        <line x1="${pHip.x}" y1="${pHip.y}" x2="${pSh.x}" y2="${pSh.y}" stroke="#241229" stroke-width="6.5" opacity="0.9"/>
        <line x1="${pSh.x}" y1="${pSh.y}" x2="${pEl.x}" y2="${pEl.y}" stroke="#241229" stroke-width="4.5" opacity="0.86"/>
        <line x1="${pEl.x}" y1="${pEl.y}" x2="${pHa.x}" y2="${pHa.y}" stroke="#241229" stroke-width="4" opacity="0.86"/>

        <!-- Neck & Head -->
        <line x1="${pSh.x}" y1="${pSh.y}" x2="${pHead.x}" y2="${pHead.y}" stroke="#241229" stroke-width="3.5" opacity="0.82"/>
        <circle cx="${pHead.x}" cy="${pHead.y}" r="${Math.max(13, 86 * scale)}" fill="#faf6ee" stroke="#241229" stroke-width="2.4"/>
      </g>

      <!-- Joint Nodes -->
      <circle cx="${pBb.x}" cy="${pBb.y}" r="5.5" fill="#ffffff" stroke="#241229" stroke-width="2.2"/>
      <circle cx="${pSad.x}" cy="${pSad.y}" r="4.5" fill="#c84718" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pLev.x}" cy="${pLev.y}" r="4.8" fill="#146c5c" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pHip.x}" cy="${pHip.y}" r="4.5" fill="#241229" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pSh.x}" cy="${pSh.y}" r="4.2" fill="#241229" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pEl.x}" cy="${pEl.y}" r="3.6" fill="#241229" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pKn.x}" cy="${pKn.y}" r="4.2" fill="#9e2a66" stroke="#ffffff" stroke-width="1.5"/>
      <circle cx="${pAn.x}" cy="${pAn.y}" r="3.2" fill="#241229" stroke="#ffffff" stroke-width="1.2"/>

      <!-- Angle Readout Pills -->
      <g font-family="IBM Plex Mono, monospace" font-size="10.2" font-weight="700">
        <rect x="${pHip.x + 38}" y="${pHip.y - 25}" width="76" height="18" rx="4" fill="#ffffff" fill-opacity="0.94" stroke="#c84718" stroke-width="1"/>
        <text x="${pHip.x + 76}" y="${pHip.y - 12.5}" text-anchor="middle" fill="#c84718">Torso ${round0(sk.angles.torsoAngleDeg)}°</text>

        <rect x="${pSh.x - 74}" y="${pSh.y - 22}" width="66" height="18" rx="4" fill="#ffffff" fill-opacity="0.94" stroke="#0f766e" stroke-width="1"/>
        <text x="${pSh.x - 41}" y="${pSh.y - 9.5}" text-anchor="middle" fill="#0f766e">Shld ${round0(sk.angles.shoulderAngleDeg)}°</text>

        <rect x="${pKn.x + 12}" y="${pKn.y - 10}" width="74" height="18" rx="4" fill="#ffffff" fill-opacity="0.94" stroke="#9e2a66" stroke-width="1"/>
        <text x="${pKn.x + 49}" y="${pKn.y + 2.5}" text-anchor="middle" fill="#9e2a66">Knee ${round0(sk.angles.kneeFlexDeg)}°</text>

        <rect x="${pEl.x + 8}" y="${pEl.y + 4}" width="68" height="18" rx="4" fill="#ffffff" fill-opacity="0.94" stroke="#475569" stroke-width="1"/>
        <text x="${pEl.x + 42}" y="${pEl.y + 16.5}" text-anchor="middle" fill="#334155">Elb ${round0(sk.angles.elbowBendDeg)}°</text>
      </g>
    `;
  }

  // ---------- Browser UI Controller ----------
  function initUI() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('recommenderApp');
    if (!root) return;

    const state = {
      level: '0',
      modelId: 'seigla',
      unit: 'cm', // 'cm' | 'in' (display & height/length inputs)
      diagramMode: 'coords', // 'coords' | 'inputs' | 'rider'
      selectedSize: null, // null = follow best match
      // Shared + per-level canonical mm values
      height: 1780,
      legBias: 0,
      posture: 0,
      inseam: 837,
      wingspan: '',
      // Level 2 (Competitive Cyclist 8-point)
      ccStyle: 'eddy',
      ccSternalNotch: 1456,
      ccTrunk: 619,
      ccArm: 670,
      ccForearm: 345,
      ccThigh: 609,
      ccLowerLeg: 543,
      ccCrankLen: 172.5,
      // Level 3 (Kinematic)
      kFemur: 418,
      kTibia: 427,
      kTorso: 495,
      kUpperArm: 310,
      kForearmGrip: 310,
      shoeEu: 43,
      kCrankLen: 172.5,
      kneeFlexDeg: 36,
      torsoAngleDeg: 46,
      shoulderAngleDeg: 74,
      elbowBendDeg: 20,
      // Track manual overrides so changing height/inseam smartly updates unedited fields
      touched: {},
    };

    const $ = (id) => document.getElementById(id);

    function formatLen(mm) {
      if (state.unit === 'in') {
        return `${(mm / 25.4).toFixed(2)} in`;
      }
      const cm = round1(mm / 10);
      return `${cm.toFixed(1).replace(/\.0$/, '')} cm`;
    }

    function formatHeightBadge(mm) {
      const totalIn = mm / 25.4;
      const ft = Math.floor(totalIn / 12);
      const remIn = (totalIn - ft * 12).toFixed(1).replace(/\.0$/, '');
      if (state.unit === 'in') {
        return `${ft}' ${remIn}" (${round0(mm / 10)} cm)`;
      }
      return `${(mm / 10).toFixed(1).replace(/\.0$/, '')} cm (${ft}' ${remIn}")`;
    }

    function mmToInputVal(mm) {
      if (mm === '' || mm === null || mm === undefined) return '';
      if (state.unit === 'in') return (mm / 25.4).toFixed(2);
      return (mm / 10).toFixed(1).replace(/\.0$/, '');
    }

    function inputValToMm(raw) {
      const n = parseFloat(raw);
      if (!Number.isFinite(n)) return null;
      return state.unit === 'in' ? n * 25.4 : n * 10;
    }

    function cascadeEstimates(forceAll = false) {
      const knownInseam = state.touched.inseam ? state.inseam : null;
      const est = estimateAnatomy(state.height, knownInseam);
      const map = {
        inseam: est.inseam,
        ccSternalNotch: est.ccSternalNotch,
        ccTrunk: est.ccTrunk,
        ccArm: est.ccArm,
        ccForearm: est.ccForearm,
        ccThigh: est.ccThigh,
        ccLowerLeg: est.ccLowerLeg,
        ccCrankLen: est.crankLen,
        kFemur: est.kFemur,
        kTibia: est.kTibia,
        kTorso: est.kTorso,
        kUpperArm: est.kUpperArm,
        kForearmGrip: est.kForearmGrip,
        shoeEu: est.shoeEu,
        kCrankLen: est.crankLen,
      };
      Object.entries(map).forEach(([k, v]) => {
        if (forceAll || !state.touched[k]) {
          state[k] = v;
        }
      });
      if (forceAll) {
        state.touched = {};
      }
    }

    function syncInputsFromState() {
      const unitLabel = state.unit === 'in' ? 'in' : 'cm';
      document.querySelectorAll('[data-unit-label]').forEach((el) => {
        el.textContent = unitLabel;
      });
      document.querySelectorAll('[data-rec-unit]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.recUnit === state.unit);
      });

      // Height controls (shared across levels)
      const hSlider = $('recHeightRange');
      const hInput = $('recHeightInput');
      if (hSlider) hSlider.value = String(round0(state.height / 10));
      if (hInput) hInput.value = mmToInputVal(state.height);
      const hReadout = $('recHeightReadout');
      if (hReadout) hReadout.textContent = formatHeightBadge(state.height);

      // Level 1 sliders
      if ($('recLegBias')) $('recLegBias').value = String(state.legBias);
      if ($('recPosture1')) $('recPosture1').value = String(state.posture);
      if ($('recPosture1a')) $('recPosture1a').value = String(state.posture);

      const legTag = ['Very short legs', 'Shorter legs', 'Slightly short', 'Average', 'Slightly long', 'Longer legs', 'Very long legs'][Math.round(state.legBias) + 3];
      const posTag = ['Very upright', 'Endurance upright', 'Relaxed', 'Neutral', 'Sporty', 'Aggressive', 'Race low'][Math.round(state.posture) + 3];
      if ($('recLegBiasVal')) $('recLegBiasVal').textContent = legTag;
      if ($('recPosture1Val')) $('recPosture1Val').textContent = posTag;
      if ($('recPosture1aVal')) $('recPosture1aVal').textContent = posTag;

      // Length inputs
      const lenFields = [
        ['recInseam1a', 'inseam'],
        ['recWingspan1a', 'wingspan'],
        ['recInseam2', 'inseam'],
        ['recSternal2', 'ccSternalNotch'],
        ['recTrunk2', 'ccTrunk'],
        ['recArm2', 'ccArm'],
        ['recForearm2', 'ccForearm'],
        ['recThigh2', 'ccThigh'],
        ['recLowerLeg2', 'ccLowerLeg'],
        ['recInseam3', 'inseam'],
        ['recFemur3', 'kFemur'],
        ['recTibia3', 'kTibia'],
        ['recTorso3', 'kTorso'],
        ['recUpperArm3', 'kUpperArm'],
        ['recForearmGrip3', 'kForearmGrip'],
      ];
      lenFields.forEach(([id, key]) => {
        const el = $(id);
        if (!el || document.activeElement === el) return;
        el.value = mmToInputVal(state[key]);
      });

      if ($('recCrank2')) $('recCrank2').value = String(state.ccCrankLen);
      if ($('recCrank3')) $('recCrank3').value = String(state.kCrankLen);
      if ($('recShoe3') && document.activeElement !== $('recShoe3')) $('recShoe3').value = String(state.shoeEu);

      // Level 2 style toggle
      document.querySelectorAll('[data-cc-style]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.ccStyle === state.ccStyle);
      });

      // Level 3 joint angle sliders
      if ($('recKnee3')) $('recKnee3').value = String(state.kneeFlexDeg);
      if ($('recTorsoAng3')) $('recTorsoAng3').value = String(state.torsoAngleDeg);
      if ($('recShoulder3')) $('recShoulder3').value = String(state.shoulderAngleDeg);
      if ($('recElbow3')) $('recElbow3').value = String(state.elbowBendDeg);

      if ($('recKnee3Val')) $('recKnee3Val').textContent = `${state.kneeFlexDeg}°`;
      if ($('recTorsoAng3Val')) $('recTorsoAng3Val').textContent = `${state.torsoAngleDeg}°`;
      if ($('recShoulder3Val')) $('recShoulder3Val').textContent = `${state.shoulderAngleDeg}°`;
      if ($('recElbow3Val')) $('recElbow3Val').textContent = `${state.elbowBendDeg}°`;

      // Active level panels & tabs
      document.querySelectorAll('[data-rec-level]').forEach((btn) => {
        const active = btn.dataset.recLevel === state.level;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      document.querySelectorAll('[data-level-panel]').forEach((panel) => {
        panel.hidden = panel.dataset.levelPanel !== state.level;
      });

      // Lauf model toggle
      document.querySelectorAll('[data-lauf-model]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.laufModel === state.modelId);
      });

      // Diagram mode buttons
      document.querySelectorAll('[data-diag-mode]').forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.diagMode === state.diagramMode);
      });
    }

    function render() {
      syncInputsFromState();

      const input = {
        modelId: state.modelId,
        height: state.height,
        legBias: state.legBias,
        posture: state.posture,
        inseam: state.inseam,
        wingspan: state.wingspan === '' ? null : state.wingspan,
        ccStyle: state.ccStyle,
        ccSternalNotch: state.ccSternalNotch,
        ccTrunk: state.ccTrunk,
        ccArm: state.ccArm,
        ccForearm: state.ccForearm,
        ccThigh: state.ccThigh,
        ccLowerLeg: state.ccLowerLeg,
        crankLen: state.level === '3' ? state.kCrankLen : state.ccCrankLen,
        kFemur: state.kFemur,
        kTibia: state.kTibia,
        kTorso: state.kTorso,
        kUpperArm: state.kUpperArm,
        kForearmGrip: state.kForearmGrip,
        shoeEu: state.shoeEu,
        kneeFlexDeg: state.kneeFlexDeg,
        torsoAngleDeg: state.torsoAngleDeg,
        shoulderAngleDeg: state.shoulderAngleDeg,
        elbowBendDeg: state.elbowBendDeg,
      };

      const fit = computeFit(state.level, input);
      const laufMatch = matchLaufSizes(state.modelId, fit);
      const activeSize = state.selectedSize || laufMatch.best.frame.size;

      // 1. Primary Fit Coordinate Tiles
      if ($('outSaddleDist')) $('outSaddleDist').textContent = formatLen(fit.dCS);
      if ($('outSaddleY')) $('outSaddleY').textContent = formatLen(fit.saddleY);
      if ($('outSetback')) $('outSetback').textContent = formatLen(fit.setback);
      if ($('outEffSta')) $('outEffSta').textContent = `${fit.effSeatAngle.toFixed(1)}°`;
      if ($('outLeverX')) $('outLeverX').textContent = formatLen(fit.leverX);
      if ($('outLeverY')) $('outLeverY').textContent = formatLen(fit.leverY);
      if ($('outDrop')) $('outDrop').textContent = fit.drop >= 0 ? `${formatLen(fit.drop)} drop` : `${formatLen(-fit.drop)} rise`;
      if ($('outSaddleToLever')) $('outSaddleToLever').textContent = formatLen(fit.saddleToLeverX);

      // Extra level-specific pills
      const extraWrap = $('recExtraMetrics');
      if (extraWrap) {
        extraWrap.innerHTML = fit.extraMetrics
          .map((m) => `<div class="wedge-spec-pill"><span>${m.label}</span><strong>${m.value}</strong></div>`)
          .join('');
      }

      // Notes banner
      const notesEl = $('recNotes');
      if (notesEl) {
        notesEl.innerHTML = fit.notes.map((n) => `<li>${n}</li>`).join('');
      }

      // 2. Lauf Headline & Size Cards
      const best = laufMatch.best;
      if ($('recLaufSubtitle')) $('recLaufSubtitle').textContent = laufMatch.model.tagline;
      if ($('recBestHeadline')) {
        $('recBestHeadline').innerHTML = `
          <span class="rec-best-badge">${best.frame.size}</span>
          <div>
            <strong>Recommended: ${laufMatch.model.name} Size ${best.frame.size}</strong>
            <p>${best.cockpit.stemLen} mm stem (${best.cockpit.stemAngle > 0 ? '+' : ''}${best.cockpit.stemAngle}°) &middot; ${best.cockpit.spacers} mm spacers &middot; ${best.frame.stockBarW} mm ${laufMatch.model.barName} &middot; ${best.seatpostNote}</p>
          </div>
        `;
      }

      const betweenEl = $('recBetweenNote');
      if (betweenEl) {
        if (laufMatch.betweenSizes) {
          betweenEl.hidden = false;
          betweenEl.innerHTML = `<strong>Between sizes:</strong> ${laufMatch.betweenSummary}`;
        } else {
          betweenEl.hidden = true;
          betweenEl.textContent = '';
        }
      }

      // Size comparison cards / table
      const sizeGrid = $('recLaufGrid');
      if (sizeGrid) {
        sizeGrid.innerHTML = laufMatch.results
          .map((r) => {
            const isSelected = r.frame.size === activeSize;
            const errTxt = `ΔX ${r.cockpit.errX >= 0 ? '+' : ''}${round0(r.cockpit.errX)} mm · ΔY ${r.cockpit.errY >= 0 ? '+' : ''}${round0(r.cockpit.errY)} mm`;
            const standoverTxt = r.standoverClearance !== null
              ? `<span class="rec-size-meta ${r.standoverWarn ? 'rec-warn-text' : ''}">Standover clr: ${r.standoverClearance} mm</span>`
              : `<span class="rec-size-meta">Lauf height: ${round0(r.frame.heightMin / 10)}–${round0(r.frame.heightMax / 10)} cm</span>`;
            return `
              <button type="button" class="rec-size-card ${r.verdictClass} ${isSelected ? 'is-selected' : ''}" data-pick-size="${r.frame.size}">
                <div class="rec-size-top">
                  <span class="rec-size-letter">${r.frame.size}</span>
                  <span class="rec-size-verdict">${r.verdict}</span>
                </div>
                <div class="rec-size-geom">Stack ${r.frame.stack} · Reach ${r.frame.reach}</div>
                <div class="rec-size-cockpit">
                  <strong>${r.cockpit.stemLen} mm</strong> (${r.cockpit.stemAngle > 0 ? '+' : ''}${r.cockpit.stemAngle}°) + <strong>${r.cockpit.spacers} mm</strong> spc
                </div>
                <div class="rec-size-err">${errTxt}</div>
                ${standoverTxt}
              </button>
            `;
          })
          .join('');

        sizeGrid.querySelectorAll('[data-pick-size]').forEach((card) => {
          card.addEventListener('click', () => {
            state.selectedSize = card.dataset.pickSize;
            if (state.diagramMode !== 'rider') {
              state.diagramMode = 'rider';
            }
            render();
          });
        });
      }

      // 3. Diagram Rendering
      const svg = $('recDiagram');
      if (svg) {
        const barTitle = $('recDiagramTitle');
        if (state.diagramMode === 'rider') {
          if (barTitle) barTitle.textContent = `RIDER + FRAME // ${laufMatch.model.name.toUpperCase()} ${activeSize} · ${fit.levelLabel.toUpperCase()}`;
          renderRiderFrameSvg(svg, fit, laufMatch, activeSize);
        } else if (window.SugarMagDiagram) {
          if (barTitle) barTitle.textContent = `TARGET FIT // ${fit.levelLabel.toUpperCase()} · ${state.diagramMode === 'inputs' ? '5 TAPE INPUTS' : 'BB-ORIGIN X/Y'}`;
          window.SugarMagDiagram.render({
            svg,
            fitA: fit,
            fitB: null,
            advice: null,
            mode: state.diagramMode,
            nameA: `${laufMatch.model.name} ${activeSize}`,
            headAngle: laufMatch.model.hta,
            formatLen,
            idPrefix: 'rec-',
          });
        }
      }

      // 4. Send to Fit Calculator Link
      const calcUrl = buildFitCalculatorUrl(fit, laufMatch, state.unit);
      const sendBtn = $('recOpenInCalc');
      if (sendBtn) sendBtn.href = calcUrl;
      const sendBtnTop = $('recOpenInCalcTop');
      if (sendBtnTop) sendBtnTop.href = calcUrl;
    }

    // ---------- Event Listeners ----------
    // Level switcher
    document.querySelectorAll('[data-rec-level]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.level = btn.dataset.recLevel;
        if (state.level === '3') {
          state.diagramMode = 'rider';
        }
        render();
      });
    });

    // Lauf model switcher
    document.querySelectorAll('[data-lauf-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.modelId = btn.dataset.laufModel;
        state.selectedSize = null;
        render();
      });
    });

    // Unit toggle
    document.querySelectorAll('[data-rec-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.unit = btn.dataset.recUnit;
        render();
      });
    });

    // Diagram mode toggle
    document.querySelectorAll('[data-diag-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.diagramMode = btn.dataset.diagMode;
        render();
      });
    });

    // Height slider & exact input
    const hSlider = $('recHeightRange');
    if (hSlider) {
      hSlider.addEventListener('input', () => {
        state.height = clamp(Number(hSlider.value) * 10, 1450, 2100);
        state.selectedSize = null;
        cascadeEstimates(false);
        render();
      });
    }
    const hInput = $('recHeightInput');
    if (hInput) {
      hInput.addEventListener('input', () => {
        const mm = inputValToMm(hInput.value);
        if (mm && mm >= 1400 && mm <= 2200) {
          state.height = mm;
          state.selectedSize = null;
          cascadeEstimates(false);
          render();
        }
      });
    }

    // Level 1 & 1a sliders
    if ($('recLegBias')) {
      $('recLegBias').addEventListener('input', (e) => {
        state.legBias = Number(e.target.value);
        state.selectedSize = null;
        render();
      });
    }
    ['recPosture1', 'recPosture1a'].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        state.posture = Number(el.value);
        state.selectedSize = null;
        render();
      });
    });

    // Length field bindings
    function bindLengthInput(id, key, minMm, maxMm, allowBlank = false) {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        if (allowBlank && el.value.trim() === '') {
          state[key] = '';
          delete state.touched[key];
          state.selectedSize = null;
          render();
          return;
        }
        const mm = inputValToMm(el.value);
        if (mm && mm >= minMm && mm <= maxMm) {
          state[key] = round1(mm);
          state.touched[key] = true;
          if (key === 'inseam') cascadeEstimates(false);
          state.selectedSize = null;
          render();
        }
      });
    }

    bindLengthInput('recInseam1a', 'inseam', 640, 1050);
    bindLengthInput('recWingspan1a', 'wingspan', 1400, 2200, true);
    bindLengthInput('recInseam2', 'inseam', 640, 1050);
    bindLengthInput('recSternal2', 'ccSternalNotch', 1000, 1800);
    bindLengthInput('recTrunk2', 'ccTrunk', 420, 820);
    bindLengthInput('recArm2', 'ccArm', 480, 880);
    bindLengthInput('recForearm2', 'ccForearm', 230, 460);
    bindLengthInput('recThigh2', 'ccThigh', 430, 780);
    bindLengthInput('recLowerLeg2', 'ccLowerLeg', 390, 700);
    bindLengthInput('recInseam3', 'inseam', 640, 1050);
    bindLengthInput('recFemur3', 'kFemur', 300, 560);
    bindLengthInput('recTibia3', 'kTibia', 300, 560);
    bindLengthInput('recTorso3', 'kTorso', 360, 680);
    bindLengthInput('recUpperArm3', 'kUpperArm', 220, 440);
    bindLengthInput('recForearmGrip3', 'kForearmGrip', 220, 440);

    // Level 2 style buttons & crank
    document.querySelectorAll('[data-cc-style]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.ccStyle = btn.dataset.ccStyle;
        state.selectedSize = null;
        render();
      });
    });
    if ($('recCrank2')) {
      $('recCrank2').addEventListener('change', (e) => {
        state.ccCrankLen = Number(e.target.value);
        state.touched.ccCrankLen = true;
        render();
      });
    }

    // Level 3 crank, shoe, angle sliders & presets
    if ($('recCrank3')) {
      $('recCrank3').addEventListener('change', (e) => {
        state.kCrankLen = Number(e.target.value);
        state.touched.kCrankLen = true;
        render();
      });
    }
    if ($('recShoe3')) {
      $('recShoe3').addEventListener('input', (e) => {
        const v = parseInt(e.target.value, 10);
        if (v >= 35 && v <= 49) {
          state.shoeEu = v;
          state.touched.shoeEu = true;
          render();
        }
      });
    }
    [
      ['recKnee3', 'kneeFlexDeg'],
      ['recTorsoAng3', 'torsoAngleDeg'],
      ['recShoulder3', 'shoulderAngleDeg'],
      ['recElbow3', 'elbowBendDeg'],
    ].forEach(([id, key]) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener('input', () => {
        state[key] = Number(el.value);
        state.selectedSize = null;
        render();
      });
    });

    document.querySelectorAll('[data-kin-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const p = btn.dataset.kinPreset;
        if (p === 'endurance') {
          state.kneeFlexDeg = 37;
          state.torsoAngleDeg = 50;
          state.shoulderAngleDeg = 72;
          state.elbowBendDeg = 22;
        } else if (p === 'balanced') {
          state.kneeFlexDeg = 36;
          state.torsoAngleDeg = 46;
          state.shoulderAngleDeg = 74;
          state.elbowBendDeg = 20;
        } else if (p === 'race') {
          state.kneeFlexDeg = 34;
          state.torsoAngleDeg = 40;
          state.shoulderAngleDeg = 78;
          state.elbowBendDeg = 16;
        }
        state.selectedSize = null;
        render();
      });
    });

    // Reset estimates button(s)
    document.querySelectorAll('[data-reset-estimates]').forEach((btn) => {
      btn.addEventListener('click', () => {
        cascadeEstimates(true);
        state.selectedSize = null;
        render();
      });
    });

    // Initial render
    cascadeEstimates(true);
    render();
  }

  const api = Object.freeze({
    LAUF_MODELS,
    estimateAnatomy,
    computeLevel0,
    computeLevel1,
    computeLevel1a,
    computeLevel2,
    computeLevel3,
    computeFit,
    matchLaufSizes,
    buildFitCalculatorUrl,
    renderRiderFrameSvg,
  });

  if (typeof window !== 'undefined') {
    window.SugarMagRecommender = api;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initUI);
    } else {
      initUI();
    }
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
