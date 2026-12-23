(() => {
  'use strict';

  const STORAGE_KEY = 'sugarmag_bike_fit_v2';
  const SAVED_FITS_KEY = 'sugarmag_bike_fit_saved_v1';
  const VIEW_MODE_KEY = 'sugarmag_bike_fit_view_mode_v1';
  const PUBLIC_FIT_URL = 'https://sugarmagbike.com/fit.html';
  const DEFAULT_PAGE_TITLE = 'Fit Calculator — SugarMag Bike Fit System';

  const MOBILE_MEDIA = window.matchMedia('(max-width: 760px)');
  const CORE_A_IDS = ['dCS', 'hC', 'hS', 'dSL', 'hL'];
  const CORE_B_IDS = ['b_dCS', 'b_hC', 'b_hS', 'b_dSL', 'b_hL'];
  const SEQ_A_IDS = ['dCS', 'hC', 'hS', 'dSL', 'hL', 'barW', 'crankLenA', 'measuredDCL'];
  const SEQ_B_IDS = ['b_dCS', 'b_hC', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'b_crankLen', 'b_stemLen', 'b_stemAngle', 'b_headAngle', 'measuredDCL_B'];

  const UNITS = {
    mm: { factor: 1, decimals: 1, inputDecimals: 1, tolOk: 3, tolWarn: 8 },
    cm: { factor: 10, decimals: 1, inputDecimals: 2, tolOk: 3, tolWarn: 8 },
    in: { factor: 25.4, decimals: 2, inputDecimals: 2, tolOk: 3, tolWarn: 8 },
  };

  const STEM_LENGTHS = [60, 70, 80, 90, 100, 110, 120, 130, 140];
  const STEM_ANGLES = [-17, -10, -8, -6, 0, 6, 8, 10, 17];

  // Realistic sample: road bike (400 mm bars) -> gravel bike (440 mm bars)
  const SAMPLE_MM = {
    bikeAName: 'Road Bike',
    dCS: 711,
    hC: 270,
    hS: 955,
    dSL: 698,
    hL: 890,
    diagonalA: true,
    barW: 400,
    measuredDCL: 781,
    bikeBName: 'Gravel Bike',
    b_hC: 278,
    b_dCS: 703,
    b_hS: 953,
    b_dSL: 694,
    b_hL: 908,
    diagonalB: true,
    b_barW: 440,
    measuredDCL_B: 780,
    b_stemLen: 90,
    b_stemAngle: -6,
    b_headAngle: 72,
    crankLenA: 172.5,
    b_crankLen: 170,
    crankAdapt: 1,
  };

  const LENGTH_IDS = [
    'dCS', 'hC', 'hS', 'dSL', 'hL', 'barW', 'measuredDCL',
    'b_hC', 'b_dCS', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'measuredDCL_B',
  ];

  // These stay in fixed mm / degrees regardless of display unit toggle
  const RAW_IDS = ['crankLenA', 'b_crankLen', 'b_stemLen', 'b_stemAngle', 'b_headAngle'];

  const BIKE_B_IDS = ['b_hC', 'b_dCS', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'measuredDCL_B', 'b_crankLen'];

  let currentUnit = 'cm';
  let diagramMode = 'coords'; // 'coords' | 'inputs'
  let showComparison = false;
  let viewModeOverride = null; // 'mobile' | 'desktop' | null (auto)
  let mobileMode = false;
  let activeMobileTab = 'bikeA'; // 'bikeA' | 'fit' | 'bikeB'
  let shareScope = 'A'; // 'A' | 'AB'
  let hashSyncTimer = null;
  let state = createEmptyState();

  function hasBikeBData(st) {
    if (!st) return false;
    if (typeof st.bikeBName === 'string' && st.bikeBName.trim() !== '') return true;
    return BIKE_B_IDS.some((id) => st[id] !== null && st[id] !== undefined);
  }

  function normalizeDiagonalFlags(st, rawObj) {
    const hasExplicitA = rawObj && typeof rawObj.diagonalA === 'boolean';
    const hasExplicitB = rawObj && typeof rawObj.diagonalB === 'boolean';
    st.diagonalA = hasExplicitA ? rawObj.diagonalA : Boolean(st.barW && st.barW > 0);
    if (hasExplicitB) {
      st.diagonalB = rawObj.diagonalB;
    } else if (st.b_barW !== null && st.b_barW !== undefined) {
      st.diagonalB = st.b_barW > 0;
    } else {
      st.diagonalB = st.diagonalA;
    }
    return st;
  }

  function getEffectiveBarWA() {
    if (!state.diagonalA) return 0;
    return state.barW !== null && !Number.isNaN(state.barW) && state.barW > 0 ? state.barW : 0;
  }

  function getEffectiveBarWB(effBarWA) {
    if (!state.diagonalB) return 0;
    if (state.b_barW !== null && !Number.isNaN(state.b_barW) && state.b_barW >= 0) return state.b_barW;
    return effBarWA > 0 ? effBarWA : 0;
  }

  function createEmptyState() {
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
    };
  }

  function getCrankAdaptation() {
    const cA = state.crankLenA;
    const cB = state.b_crankLen;
    const bothSet = cA !== null && !Number.isNaN(cA) && cA > 0 && cB !== null && !Number.isNaN(cB) && cB > 0;
    const rawPct = Number(state.crankAdapt);
    const pct = [0, 0.5, 0.75, 1].includes(rawPct) ? rawPct : 1;
    // Shorter crank on Bike B (cB < cA) raises BDC pedal -> raise target saddle by (cA - cB) * pct
    const crankDiff = bothSet ? cB - cA : 0;
    const sadShiftMm = bothSet ? (cA - cB) * pct : 0;
    return { bothSet, cA, cB, pct, crankDiff, sadShiftMm };
  }

  const el = (id) => document.getElementById(id);
  const deg2rad = (d) => (d * Math.PI) / 180;

  function toUnit(mm) {
    return mm / UNITS[currentUnit].factor;
  }

  function fromUnit(val) {
    return val * UNITS[currentUnit].factor;
  }

  function formatLen(mm, opts = {}) {
    if (mm === null || mm === undefined || Number.isNaN(mm)) return '—';
    const u = UNITS[currentUnit];
    const dec = opts.decimals !== undefined ? opts.decimals : u.decimals;
    const raw = toUnit(mm);
    const rounded = Number(raw.toFixed(dec));
    const sign = opts.signed && rounded > 0 ? '+' : '';
    const text = Number.isInteger(rounded) && currentUnit === 'mm' && !opts.forceDecimals
      ? rounded.toString()
      : rounded.toFixed(dec).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
    return opts.noUnit ? `${sign}${text}` : `${sign}${text} ${currentUnit}`;
  }

  function formatMmRounded(mm, signed = false) {
    const r = Math.round(mm * 2) / 2; // 0.5 mm precision
    const sign = signed && r > 0 ? '+' : '';
    const text = Number.isInteger(r) ? r.toString() : r.toFixed(1);
    return `${sign}${text} mm`;
  }

  function formatAngle(deg) {
    return deg > 0 ? `+${deg}°` : `${deg}°`;
  }

  function formatInputVal(mm) {
    if (mm === null || mm === undefined || Number.isNaN(mm)) return '';
    const u = UNITS[currentUnit];
    return Number(toUnit(mm).toFixed(u.inputDecimals)).toString();
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /**
   * Compute fit geometry (mm) from the 5 measurements + optional handlebar width (3D correction).
   * All saddle measurements reference the 80 mm width point on the bike's centerline (z = 0).
   * Origin is crank center (BB): +x forward, +y up, +z right (lever sits at z = barW / 2).
   */
  function computeFit(dCS, hC, hS, dSL, hL, barW = 0) {
    if ([dCS, hC, hS, dSL, hL].some((v) => v === null || Number.isNaN(v) || v <= 0)) {
      return { complete: false, valid: false, errors: [] };
    }

    const width = barW !== null && !Number.isNaN(barW) && barW > 0 ? barW : 0;
    const halfW = width / 2;
    const errors = [];
    const saddleY = hS - hC;
    if (saddleY <= 0) {
      errors.push('Saddle to ground must be greater than crank to ground.');
    } else if (saddleY > dCS) {
      errors.push(
        `Saddle height above crank (${formatLen(saddleY)}) cannot exceed saddle-to-crank distance (${formatLen(dCS)}).`
      );
    }

    const drop = hS - hL; // positive = levers below saddle
    const minDSL = Math.hypot(drop, halfW);
    if (minDSL > dSL) {
      errors.push(
        width > 0
          ? `Combined vertical drop (${formatLen(Math.abs(drop))}) and half bar width (${formatLen(halfW)}) require saddle-to-levers of at least ${formatLen(minDSL)}.`
          : `Vertical difference between saddle and levers (${formatLen(Math.abs(drop))}) cannot exceed saddle-to-levers distance (${formatLen(dSL)}).`
      );
    }

    if (errors.length > 0) {
      return { complete: true, valid: false, errors };
    }

    const setback = Math.sqrt(Math.max(0, dCS * dCS - saddleY * saddleY));
    const saddleX = -setback;
    const seatAngle = Math.atan2(saddleY, setback) * (180 / Math.PI);

    const saddleToLeverX = Math.sqrt(Math.max(0, dSL * dSL - drop * drop - halfW * halfW));
    const leverX = saddleX + saddleToLeverX;
    const leverY = hL - hC;

    const crankToLever2D = Math.hypot(leverX, leverY);
    const crankToLever = crankToLever2D;

    return {
      complete: true,
      valid: true,
      errors: [],
      dCS,
      hC,
      hS,
      dSL,
      hL,
      barW: width,
      saddleX,
      saddleY,
      setback,
      seatAngle,
      saddleToLeverX,
      drop,
      leverX,
      leverY,
      crankToLever,
      crankToLever2D,
    };
  }

  /**
   * Compute stem + spacer recommendations to shift Bike B's levers by (dx, dy) mm.
   * Steerer points up-and-back at headAngle (deg from horizontal).
   * Stem angle is relative to perpendicular to the steerer (e.g. -6°, +6°, -17°).
   */
  function computeStemRecommendations(dx, dy, curLen, curAngle, headAngle) {
    const alpha = deg2rad(headAngle);
    const sinA = Math.sin(alpha);
    const cosA = Math.cos(alpha);

    const stemVec = (len, ang) => {
      const phi = deg2rad(90 - headAngle + ang);
      return { x: len * Math.cos(phi), y: len * Math.sin(phi) };
    };

    const cur = stemVec(curLen, curAngle);

    // Helper: best spacer stack (rounded to nearest 2.5 mm) for a given candidate stem
    const evalCandidate = (len, ang, kind, penalty) => {
      const cand = stemVec(len, ang);
      const remX = dx - (cand.x - cur.x);
      const remY = dy - (cand.y - cur.y);

      // Exact spacer along steerer to match remY, clamped to practical range and rounded to 2.5 mm
      const rawSpacer = remY / sinA;
      const spacer = Math.max(-40, Math.min(40, Math.round(rawSpacer / 2.5) * 2.5));

      const achievedX = cand.x - cur.x - spacer * cosA;
      const achievedY = cand.y - cur.y + spacer * sinA;
      const errX = achievedX - dx;
      const errY = achievedY - dy;
      const totalErr = Math.hypot(errX, errY);

      // Small preference penalty for huge spacer additions (steerer might be cut)
      const spacerPenalty = spacer > 15 ? (spacer - 15) * 0.45 : spacer < -25 ? (-25 - spacer) * 0.25 : 0;
      const score = totalErr + penalty + spacerPenalty;

      return { len, ang, spacer, errX, errY, totalErr, score, kind };
    };

    const keepOpt = evalCandidate(curLen, curAngle, 'keep', 0);

    const results = [keepOpt];

    // Flipped current stem (if angle != 0)
    if (curAngle !== 0) {
      results.push(evalCandidate(curLen, -curAngle, 'flip', 1.2));
    }

    // Search standard replacement stems
    const angles = Array.from(new Set([...STEM_ANGLES, curAngle, -curAngle]));
    const lengths = Array.from(new Set([...STEM_LENGTHS, curLen]));
    let bestSwap = null;
    for (const len of lengths) {
      for (const ang of angles) {
        if (len === curLen && (ang === curAngle || ang === -curAngle)) continue;
        // Prefer standard +/-6 or +/-17 over exotic angles slightly when tied
        const exoticPenalty = [-17, -6, 0, 6, 17].includes(ang) ? 0 : 0.8;
        const c = evalCandidate(len, ang, 'swap', 4.0 + exoticPenalty);
        if (!bestSwap || c.score < bestSwap.score) {
          bestSwap = c;
        }
      }
    }
    if (bestSwap) results.push(bestSwap);

    // Also find a low-spacer swap if the best option requires adding > 15 mm of spacers
    let bestLowSpacer = null;
    for (const len of lengths) {
      for (const ang of angles) {
        const c = evalCandidate(len, ang, len === curLen && ang === curAngle ? 'keep' : len === curLen && ang === -curAngle ? 'flip' : 'swap', 2.0);
        if (c.spacer <= 10 && (!bestLowSpacer || c.totalErr < bestLowSpacer.totalErr)) {
          bestLowSpacer = c;
        }
      }
    }
    if (
      bestLowSpacer &&
      !results.some((r) => r.len === bestLowSpacer.len && r.ang === bestLowSpacer.ang && r.spacer === bestLowSpacer.spacer) &&
      bestLowSpacer.totalErr < keepOpt.totalErr - 3
    ) {
      results.push(bestLowSpacer);
    }

    results.sort((a, b) => a.score - b.score);

    // Keep top 3 distinct options
    return results.slice(0, 3);
  }

  function describeSpacers(spacerMm) {
    if (Math.abs(spacerMm) < 1.25) return 'keep spacers as-is';
    const abs = Math.abs(spacerMm);
    const verb = spacerMm > 0 ? 'add' : 'remove';
    const numStr = Number.isInteger(abs) ? `${abs} mm` : `${abs.toFixed(1)} mm`;
    // Give a helpful 5 mm / 2.5 mm count hint when neat
    if (abs % 5 === 0) {
      const count = abs / 5;
      return `${verb} ${numStr} of spacers (${count} × 5 mm)`;
    }
    return `${verb} ${numStr} of spacers`;
  }

  function describeStemOption(opt, curLen, curAngle) {
    const spacerText = describeSpacers(opt.spacer);
    if (opt.kind === 'keep') {
      if (Math.abs(opt.spacer) < 1.25) {
        return {
          headline: `Keep ${curLen} mm (${formatAngle(curAngle)}) stem & spacers`,
          detail: 'Already right on target for the cockpit.',
          short: 'Keep stem & spacers',
        };
      }
      return {
        headline: `Keep ${curLen} mm (${formatAngle(curAngle)}) stem, ${spacerText}`,
        detail: 'No new stem needed.',
        short: `Keep stem, ${spacerText.replace(/ \(.*\)/, '')}`,
      };
    }
    if (opt.kind === 'flip') {
      return {
        headline: `Flip ${curLen} mm stem to ${formatAngle(opt.ang)}, ${spacerText}`,
        detail: `Reuses your existing ${curLen} mm stem flipped from ${formatAngle(curAngle)} to ${formatAngle(opt.ang)}.`,
        short: `Flip stem to ${formatAngle(opt.ang)}, ${spacerText.replace(/ \(.*\)/, '')}`,
      };
    }
    return {
      headline: `New ${opt.len} mm (${formatAngle(opt.ang)}) stem, ${spacerText}`,
      detail: `Replaces your ${curLen} mm (${formatAngle(curAngle)}) stem.`,
      short: `${opt.len} mm (${formatAngle(opt.ang)}) stem, ${spacerText.replace(/ \(.*\)/, '')}`,
    };
  }

  function renderValidation(box, errors) {
    if (!errors || errors.length === 0) {
      box.hidden = true;
      box.textContent = '';
      return;
    }
    box.hidden = false;
    box.innerHTML = errors.map((msg) => `<div>${escapeHtml(msg)}</div>`).join('');
  }

  function renderStats(fit) {
    const valid = fit.complete && fit.valid;
    el('statSetback').textContent = valid ? formatLen(fit.setback) : '—';
    el('statSaddleY').textContent = valid ? formatLen(fit.saddleY) : '—';
    el('statSeatAngle').textContent = valid ? `${fit.seatAngle.toFixed(1)}°` : '—';
    el('statSaddleLeverX').textContent = valid ? formatLen(fit.saddleToLeverX) : '—';
    el('statLeverX').textContent = valid ? formatLen(fit.leverX) : '—';
    el('statLeverY').textContent = valid ? formatLen(fit.leverY) : '—';
    el('statDCL').textContent = valid ? formatLen(fit.crankToLever) : '—';
    el('calcDCL').textContent = valid ? formatLen(fit.crankToLever) : '—';
    el('verifySubA').textContent = '2D side-plane distance (outside of crank to inside of lever)';

    if (valid) {
      if (fit.drop >= -0.05) {
        el('statDropLabel').textContent = 'Saddle-to-lever drop';
        el('statDrop').textContent = formatLen(Math.max(0, fit.drop));
        el('statDropNote').textContent = fit.drop > 0.05 ? 'Levers below saddle' : 'Level with saddle';
      } else {
        el('statDropLabel').textContent = 'Saddle-to-lever rise';
        el('statDrop').textContent = formatLen(Math.abs(fit.drop));
        el('statDropNote').textContent = 'Levers above saddle';
      }
    } else {
      el('statDropLabel').textContent = 'Saddle-to-lever drop';
      el('statDrop').textContent = '—';
      el('statDropNote').textContent = 'Levers below saddle';
    }
  }

  function evalVerifyMessage(calcMm, measuredMm) {
    const diff = measuredMm - calcMm;
    const absDiff = Math.abs(diff);
    const { tolOk, tolWarn } = UNITS[currentUnit];
    if (absDiff <= tolOk) {
      return {
        cls: 'ok',
        text: absDiff < 0.05
          ? 'Exact match — measurements look solid.'
          : `Close match (${formatLen(diff, { signed: true })} vs calculated) — within ${formatLen(tolOk)}.`,
      };
    }
    if (absDiff <= tolWarn) {
      return {
        cls: 'warn',
        text: `Small gap (${formatLen(diff, { signed: true })}). Check bike is vertical & bars are straight.`,
      };
    }
    return {
      cls: 'err',
      text: `Off by ${formatLen(diff, { signed: true })}. Recheck measurements (or note lateral bar width).`,
    };
  }

  function renderVerification(fit) {
    const statusEl = el('verifyStatus');
    if (!fit.complete || !fit.valid || state.measuredDCL === null || state.measuredDCL <= 0) {
      statusEl.hidden = true;
      return;
    }
    const res = evalVerifyMessage(fit.crankToLever, state.measuredDCL);
    statusEl.hidden = false;
    statusEl.className = `verify-status ${res.cls}`;
    statusEl.textContent = res.text;
  }

  function renderDeltaCell(cell, currentMm, targetMm) {
    cell.className = 'delta-cell';
    if (currentMm === null || targetMm === null || Number.isNaN(currentMm) || Number.isNaN(targetMm)) {
      cell.textContent = '—';
      return;
    }
    const diff = currentMm - targetMm;
    if (Math.abs(diff) < 0.5) {
      cell.textContent = 'On target';
      cell.classList.add('delta-zero');
    } else if (diff > 0) {
      cell.textContent = `${formatLen(diff, { signed: true })} over target`;
      cell.classList.add('delta-pos');
    } else {
      cell.textContent = `${formatLen(diff, { signed: true })} under target`;
      cell.classList.add('delta-neg');
    }
  }

  function renderTransfer(fitA) {
    const validA = fitA.complete && fitA.valid;
    el('tA_hC').textContent = validA ? formatLen(fitA.hC) : '—';
    el('tA_dCS').textContent = validA ? formatLen(fitA.dCS) : '—';
    el('tA_hS').textContent = validA ? formatLen(fitA.hS) : '—';
    el('tA_dSL').textContent = validA ? formatLen(fitA.dSL) : '—';
    el('tA_hL').textContent = validA ? formatLen(fitA.hL) : '—';
    el('tA_barW').textContent = validA
      ? (fitA.barW > 0 ? `${formatLen(fitA.barW)} (diagonal)` : 'Centerline')
      : '—';

    const effBarWA = validA ? fitA.barW : getEffectiveBarWA();
    const hasExplicitBarWB = state.diagonalB && state.b_barW !== null && !Number.isNaN(state.b_barW) && state.b_barW >= 0;
    const effBarWB = getEffectiveBarWB(effBarWA);
    el('tT_barW').textContent = state.diagonalB ? 'Fixed by bars' : 'Not needed';
    el('b_barW').placeholder = effBarWA > 0 ? formatInputVal(effBarWA) : formatInputVal(400);

    const barWDiffCell = el('tD_barW');
    barWDiffCell.className = 'delta-cell';
    if (!state.diagonalB) {
      barWDiffCell.textContent = 'Centerline (no correction)';
    } else if (!hasExplicitBarWB && effBarWA === 0) {
      barWDiffCell.textContent = 'Enter bar width';
    } else if (!validA) {
      barWDiffCell.textContent = '—';
    } else if (!hasExplicitBarWB) {
      barWDiffCell.textContent = 'Assuming same as A';
    } else if (effBarWA === 0) {
      barWDiffCell.textContent = 'Diagonal correction on';
    } else if (Math.abs(effBarWB - effBarWA) < 0.5) {
      barWDiffCell.textContent = 'Same width';
      barWDiffCell.classList.add('delta-zero');
    } else {
      const wDiff = effBarWB - effBarWA;
      barWDiffCell.textContent = `${formatLen(wDiff, { signed: true })} (${wDiff > 0 ? 'wider' : 'narrower'})`;
    }

    const bHC = state.b_hC;
    const hasBHC = validA && bHC !== null && bHC > 0;
    const bbDiff = hasBHC ? bHC - fitA.hC : null;

    const bbDiffCell = el('tD_hC');
    bbDiffCell.className = 'delta-cell';
    if (bbDiff === null) {
      bbDiffCell.textContent = '—';
    } else if (Math.abs(bbDiff) < 0.5) {
      bbDiffCell.textContent = 'Same BB height';
      bbDiffCell.classList.add('delta-zero');
    } else {
      bbDiffCell.textContent = `BB ${formatLen(bbDiff, { signed: true })} vs A`;
    }

    const crankInfo = getCrankAdaptation();
    const adaptWrap = el('crankAdaptWrap');
    const adaptSel = el('crankAdapt');
    const adaptNote = el('crankAdaptNote');
    if (adaptWrap) adaptWrap.hidden = !crankInfo.bothSet;
    if (adaptSel) adaptSel.value = String(crankInfo.pct);
    if (adaptNote) {
      if (!crankInfo.bothSet) {
        adaptNote.hidden = true;
      } else if (Math.abs(crankInfo.crankDiff) < 0.05) {
        adaptNote.hidden = false;
        adaptNote.textContent = `Both bikes use ${crankInfo.cA} mm cranks — no seat height change needed.`;
      } else if (crankInfo.pct === 0) {
        adaptNote.hidden = false;
        adaptNote.textContent = `Crank length ${crankInfo.cA} → ${crankInfo.cB} mm (${formatMmRounded(crankInfo.crankDiff, true)}): seat height adaptation off.`;
      } else {
        const pctLabel = `${Math.round(crankInfo.pct * 100)}%`;
        adaptNote.hidden = false;
        adaptNote.innerHTML =
          `Cranks ${crankInfo.cA} → ${crankInfo.cB} mm (${escapeHtml(formatMmRounded(crankInfo.crankDiff, true))}) at <strong>${pctLabel}</strong>: ` +
          `target saddle height <strong>${escapeHtml(formatLen(crankInfo.sadShiftMm, { signed: true }))}</strong>` +
          (currentUnit !== 'mm' ? ` (${escapeHtml(formatMmRounded(crankInfo.sadShiftMm, true))})` : '') + '.';
      }
    }

    const sadShift = crankInfo.sadShiftMm;
    const targetSadY = validA ? Math.max(10, fitA.saddleY + sadShift) : null;
    const targetSadX = validA ? fitA.saddleX : null;
    const targetDCS = validA ? Math.hypot(fitA.setback, targetSadY) : null;
    const targetDrop = validA ? targetSadY - fitA.leverY : null;
    const targetDSLB = validA
      ? Math.hypot(fitA.leverX - targetSadX, targetDrop, effBarWB / 2)
      : null;

    const targets = {
      dCS: targetDCS,
      hS: hasBHC ? bHC + targetSadY : null,
      dSL: targetDSLB,
      hL: hasBHC ? fitA.hL + bbDiff : null,
    };

    if (targets.dCS !== null) {
      const dcsShift = targets.dCS - fitA.dCS;
      el('tT_dCS').innerHTML =
        Math.abs(dcsShift) >= 0.5
          ? `${escapeHtml(formatLen(targets.dCS))}<span class="target-note">${escapeHtml(formatLen(dcsShift, { signed: true }))} for crank length</span>`
          : escapeHtml(formatLen(targets.dCS));
    } else {
      el('tT_dCS').textContent = '—';
    }

    if (targets.hS !== null) {
      el('tT_hS').innerHTML =
        Math.abs(sadShift) >= 0.5
          ? `${escapeHtml(formatLen(targets.hS))}<span class="target-note">${escapeHtml(formatLen(sadShift, { signed: true }))} for crank length</span>`
          : escapeHtml(formatLen(targets.hS));
    } else {
      el('tT_hS').textContent = validA ? 'Enter crank height' : '—';
    }

    if (targets.dSL !== null) {
      const dslShift = targets.dSL - fitA.dSL;
      const reasons = [];
      if (effBarWA > 0 && effBarWB > 0 && Math.abs(effBarWB - effBarWA) >= 0.5) reasons.push('bar width');
      else if (effBarWB > 0 && effBarWA === 0) reasons.push('diagonal');
      else if (effBarWA > 0 && effBarWB === 0) reasons.push('centerline');
      if (Math.abs(sadShift) >= 0.5) reasons.push('crank length');
      const shiftReason = reasons.length > 0 ? `for ${reasons.join(' & ')}` : 'adjusted';
      el('tT_dSL').innerHTML =
        Math.abs(dslShift) >= 0.5
          ? `${escapeHtml(formatLen(targets.dSL))}<span class="target-note">${escapeHtml(formatLen(dslShift, { signed: true }))} ${shiftReason}</span>`
          : escapeHtml(formatLen(targets.dSL));
    } else {
      el('tT_dSL').textContent = '—';
    }
    el('tT_hL').textContent = targets.hL !== null ? formatLen(targets.hL) : '—';

    renderDeltaCell(el('tD_dCS'), state.b_dCS, targets.dCS);
    renderDeltaCell(el('tD_hS'), state.b_hS, targets.hS);
    renderDeltaCell(el('tD_dSL'), state.b_dSL, targets.dSL);
    renderDeltaCell(el('tD_hL'), state.b_hL, targets.hL);

    const fitB = computeFit(state.b_dCS, state.b_hC, state.b_hS, state.b_dSL, state.b_hL, effBarWB);
    renderValidation(el('bikeBValidation'), fitB.complete && !fitB.valid ? fitB.errors : []);

    // Bike B crank-to-lever check
    const bVerifyGroup = el('bikeBVerifyGroup');
    if (fitB.complete && fitB.valid) {
      bVerifyGroup.hidden = false;
      el('calcDCL_B').textContent = formatLen(fitB.crankToLever);
      const pill = el('verifyStatus_B');
      if (state.measuredDCL_B !== null && state.measuredDCL_B > 0) {
        const res = evalVerifyMessage(fitB.crankToLever, state.measuredDCL_B);
        pill.hidden = false;
        pill.className = `inline-pill ${res.cls}`;
        pill.textContent = res.text;
      } else {
        pill.hidden = true;
      }
    } else {
      bVerifyGroup.hidden = true;
    }

    const adjBox = el('adjustmentsBox');
    let advice = null;
    let printAdjData = null;

    if (validA && fitB.complete && fitB.valid) {
      adjBox.hidden = false;
      const bikeBLabel = state.bikeBName.trim() || 'New Bike';
      el('adjustBikeName').textContent = bikeBLabel;

      const dSadY = targetSadY - fitB.saddleY; // + = raise saddle (includes crank length adaptation)
      const dSadX = targetSadX - fitB.saddleX; // + = push saddle forward
      const dLevY = fitA.leverY - fitB.leverY; // + = raise levers
      const dLevX = fitA.leverX - fitB.leverX; // + = push levers forward (longer reach)

      const curLen = state.b_stemLen && state.b_stemLen > 0 ? state.b_stemLen : 100;
      const curAngle = state.b_stemAngle !== null && !Number.isNaN(state.b_stemAngle) ? state.b_stemAngle : -6;
      const headAngle = state.b_headAngle && state.b_headAngle > 50 ? state.b_headAngle : 72.5;

      const stemOptions = computeStemRecommendations(dLevX, dLevY, curLen, curAngle, headAngle);
      const topStem = stemOptions[0];
      const topStemDesc = describeStemOption(topStem, curLen, curAngle);

      // Plain-English saddle phrase
      const sadParts = [];
      if (Math.abs(dSadY) >= 0.5) sadParts.push(`${dSadY > 0 ? 'raise' : 'lower'} the saddle ${formatLen(Math.abs(dSadY))}`);
      if (Math.abs(dSadX) >= 0.5) sadParts.push(`${dSadX > 0 ? 'push it forward' : 'slide it back'} ${formatLen(Math.abs(dSadX))}`);
      const saddleSentence = sadParts.length > 0
        ? capitalize(sadParts.join(' and '))
        : 'Saddle position already matches';

      const adjSummaryText = `${saddleSentence}. For the handlebars, ${topStemDesc.headline.charAt(0).toLowerCase() + topStemDesc.headline.slice(1)}.`;
      el('adjSummary').textContent = adjSummaryText;

      const sadYSub = Math.abs(sadShift) >= 0.5
        ? `${formatLen(fitB.saddleY)} → ${formatLen(targetSadY)} (${formatLen(sadShift, { signed: true })} crank)`
        : `${formatLen(fitB.saddleY)} → ${formatLen(targetSadY)}`;

      const adjItemsHtml = [
        buildAdj('Saddle height (vertical)', dSadY, 'Raise', 'Lower', 'adj-saddle', sadYSub),
        buildAdj('Saddle fore / aft', dSadX, 'Push forward', 'Slide back', 'adj-saddle', `Setback ${formatLen(fitB.setback)} → ${formatLen(fitA.setback)}`),
        buildAdj('Lever height (stack)', dLevY, 'Raise', 'Lower', 'adj-lever', `${formatLen(fitB.leverY)} → ${formatLen(fitA.leverY)}`),
        buildAdj('Lever reach (from BB)', dLevX, 'Extend forward', 'Bring back', 'adj-lever', `${formatLen(fitB.leverX)} → ${formatLen(fitA.leverX)}`),
      ].join('');
      el('adjustmentsList').innerHTML = adjItemsHtml;

      // Seatpost angle tip when saddle height changes significantly
      const railNote = el('railNote');
      let railTipHtml = '';
      if (Math.abs(dSadY) >= 3) {
        const seatAngDeg = 73;
        const postShift = dSadY / Math.sin(deg2rad(seatAngDeg));
        const inducedBack = dSadY / Math.tan(deg2rad(seatAngDeg)); // + = raising post moves saddle backward
        const netRail = dSadX + inducedBack; // + = slide forward on rails
        const postVerb = postShift > 0 ? 'Raise' : 'Lower';
        const railVerb = netRail >= 0 ? 'forward' : 'back';
        railTipHtml =
          `<strong>Seatpost &amp; rail tip (~${seatAngDeg}° seat tube):</strong> ${postVerb} the seatpost about <strong>${formatLen(Math.abs(postShift))}</strong> along the tube. ` +
          `Because the seat tube is angled, that also shifts the saddle ${formatLen(Math.abs(inducedBack))} ${inducedBack > 0 ? 'back' : 'forward'}—so slide the saddle ` +
          `${Math.abs(netRail) < 0.5 ? '<strong>0 (leave centered)</strong>' : `about <strong>${formatLen(Math.abs(netRail))} ${railVerb}</strong>`} on the rails to hit the exact setback, then re-check.`;
        railNote.hidden = false;
        railNote.innerHTML = railTipHtml;
      } else {
        railNote.hidden = true;
      }

      // Stem options UI
      const usingDefaults = state.b_stemLen === null || state.b_stemAngle === null || state.b_headAngle === null;
      const stemNoteText =
        `Based on a ${curLen} mm (${formatAngle(curAngle)}) stem and ${headAngle}° head tube angle${usingDefaults ? ' (defaults used for blank fields)' : ''}.`;
      el('stemAssumptionNote').textContent = stemNoteText;

      const stemCardsHtml = stemOptions
        .map((opt, idx) => {
          const desc = describeStemOption(opt, curLen, curAngle);
          const tag = idx === 0 ? 'Best match' : opt.kind === 'keep' ? 'Spacers only' : opt.kind === 'flip' ? 'Flip stem' : 'Alternative';
          const errText = opt.totalErr < 0.6
            ? 'Exact'
            : `±${opt.totalErr.toFixed(1)} mm (${formatMmRounded(opt.errX, true)} X, ${formatMmRounded(opt.errY, true)} Y)`;
          const warnHtml = opt.spacer > 15
            ? `<span class="stem-warn">Requires ${formatMmRounded(opt.spacer)} extra steerer — check if your steerer is uncut.</span>`
            : '';
          return `
            <div class="stem-card ${idx === 0 ? 'best' : ''}">
              <div class="stem-card-top">
                <span class="stem-tag">${tag}</span>
                <span class="stem-err">${errText}</span>
              </div>
              <div class="stem-headline">${escapeHtml(desc.headline)}</div>
              <div class="stem-detail">${escapeHtml(desc.detail)}</div>
              ${warnHtml}
            </div>
          `;
        })
        .join('');
      el('stemOptions').innerHTML = stemCardsHtml;

      advice = {
        dSadY,
        dSadX,
        dLevY,
        dLevX,
        crankSadShiftMm: sadShift,
        saddleSentence,
        topStemShort: topStemDesc.short,
        topStemHeadline: topStemDesc.headline,
        topStemErr: topStem.totalErr,
      };

      printAdjData = {
        adjSummaryText,
        adjItemsHtml,
        railTipHtml,
        stemNoteText,
        stemCardsHtml,
        curLen,
        curAngle,
        headAngle,
        usingDefaults,
      };
    } else {
      adjBox.hidden = true;
    }

    return { fitB, advice, targets, crankInfo, effBarWA, effBarWB, bbDiff, printAdjData };
  }

  function capitalize(s) {
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  function buildAdj(title, deltaMm, posVerb, negVerb, extraCls, subText) {
    if (Math.abs(deltaMm) < 0.5) {
      return `
        <div class="adj-item ${extraCls}">
          <span class="adj-title">${title}</span>
          <span class="adj-action done">Matched (0)</span>
          <span class="adj-sub">${subText}</span>
        </div>
      `;
    }
    const verb = deltaMm > 0 ? posVerb : negVerb;
    return `
      <div class="adj-item ${extraCls}">
        <span class="adj-title">${title}</span>
        <span class="adj-action">${verb} ${formatLen(Math.abs(deltaMm))}</span>
        <span class="adj-sub">${subText}</span>
      </div>
    `;
  }

  function renderDiagram(fitA, fitB, advice) {
    const validA = fitA.complete && fitA.valid;
    const validB = fitB && fitB.complete && fitB.valid;
    const hasBanner = Boolean(validA && validB && advice);
    const nameA = state.bikeAName.trim() || 'Existing Bike';
    const nameB = state.bikeBName.trim() || 'New Bike';
    const headAngle = state.b_headAngle && state.b_headAngle > 60 ? state.b_headAngle : 72.5;

    el('legendBikeB').hidden = !(validA && validB);
    el('legendArrows').hidden = !hasBanner;
    el('downloadSvgBtn').disabled = !validA;
    el('diagramSubtitle').textContent = hasBanner
      ? `Comparing ${nameB} (dashed ghost) to ${nameA} (solid), aligned at the crank center (BB).`
      : 'Scaled side view anchored at the crank center (BB).';

    window.SugarMagDiagram.render({
      svg: el('fitDiagram'),
      fitA,
      fitB,
      advice,
      mode: diagramMode,
      nameA,
      nameB,
      headAngle,
      formatLen,
    });
  }

  function buildFitPayload(name) {
    const effBarWA = getEffectiveBarWA();
    const fitA = computeFit(state.dCS, state.hC, state.hS, state.dSL, state.hL, effBarWA);
    const effBarWB = getEffectiveBarWB(fitA.valid ? fitA.barW : effBarWA);
    const fitB = computeFit(state.b_dCS, state.b_hC, state.b_hS, state.b_dSL, state.b_hL, effBarWB);

    const pickComputed = (f) =>
      f.complete && f.valid
        ? {
            setbackMm: Number(f.setback.toFixed(2)),
            saddleYMm: Number(f.saddleY.toFixed(2)),
            seatAngleDeg: Number(f.seatAngle.toFixed(2)),
            saddleToLeverXMm: Number(f.saddleToLeverX.toFixed(2)),
            dropMm: Number(f.drop.toFixed(2)),
            leverXMm: Number(f.leverX.toFixed(2)),
            leverYMm: Number(f.leverY.toFixed(2)),
            crankToLeverMm: Number(f.crankToLever.toFixed(2)),
          }
        : null;

    return {
      schema: 'sugarmag-bike-fit/v1',
      name: (name || state.bikeAName || 'Bike Fit').trim(),
      savedAt: new Date().toISOString(),
      displayUnit: currentUnit,
      stateMm: { ...state },
      computedMm: {
        existingBike: pickComputed(fitA),
        newBike: pickComputed(fitB),
      },
    };
  }

  function downloadJsonPayload(payload) {
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (payload.name || 'bike-fit').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'bike-fit';
    a.href = url;
    a.download = `sugarmag-${slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function readSavedFits() {
    try {
      const raw = localStorage.getItem(SAVED_FITS_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function writeSavedFits(list) {
    try {
      localStorage.setItem(SAVED_FITS_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  const bikeStatusTimers = { A: null, B: null };
  function showBikeStatus(bike, message, cls = 'ok') {
    const box = el(bike === 'A' ? 'bikeAStatus' : 'bikeBStatus');
    if (!box) return;
    box.hidden = false;
    box.className = `bike-inline-status ${cls}`;
    box.textContent = message;
    if (bikeStatusTimers[bike]) clearTimeout(bikeStatusTimers[bike]);
    bikeStatusTimers[bike] = setTimeout(() => {
      box.hidden = true;
    }, 3800);
  }

  function extractBikeState(slot) {
    if (slot === 'A') {
      return {
        bikeAName: state.bikeAName || '',
        dCS: state.dCS,
        hC: state.hC,
        hS: state.hS,
        dSL: state.dSL,
        hL: state.hL,
        diagonalA: Boolean(state.diagonalA),
        barW: state.barW,
        measuredDCL: state.measuredDCL,
        crankLenA: state.crankLenA,
        a_stemLen: state.a_stemLen,
        a_stemAngle: state.a_stemAngle,
        a_headAngle: state.a_headAngle,
      };
    }
    return {
      bikeAName: state.bikeBName || '',
      dCS: state.b_dCS,
      hC: state.b_hC,
      hS: state.b_hS,
      dSL: state.b_dSL,
      hL: state.b_hL,
      diagonalA: Boolean(state.diagonalB),
      barW: state.b_barW,
      measuredDCL: state.measuredDCL_B,
      crankLenA: state.b_crankLen,
      a_stemLen: state.b_stemLen,
      a_stemAngle: state.b_stemAngle,
      a_headAngle: state.b_headAngle,
    };
  }

  function hasAnyMeasurementsForSlot(slot) {
    const keys = slot === 'A'
      ? ['dCS', 'hC', 'hS', 'dSL', 'hL']
      : ['b_dCS', 'b_hC', 'b_hS', 'b_dSL', 'b_hL'];
    return keys.some((k) => state[k] !== null && state[k] !== undefined);
  }

  function buildSingleBikePayload(slot) {
    const isA = slot === 'A';
    const bikeData = extractBikeState(slot);
    const defaultLabel = isA ? 'Existing Bike' : 'New Bike';
    const name = (bikeData.bikeAName || '').trim() || `${defaultLabel} ${new Date().toLocaleDateString()}`;
    bikeData.bikeAName = name;

    const effBarW = bikeData.diagonalA && bikeData.barW && bikeData.barW > 0 ? bikeData.barW : 0;
    const fit = computeFit(bikeData.dCS, bikeData.hC, bikeData.hS, bikeData.dSL, bikeData.hL, effBarW);
    const computed = fit.complete && fit.valid
      ? {
          setbackMm: Number(fit.setback.toFixed(2)),
          saddleYMm: Number(fit.saddleY.toFixed(2)),
          seatAngleDeg: Number(fit.seatAngle.toFixed(2)),
          saddleToLeverXMm: Number(fit.saddleToLeverX.toFixed(2)),
          dropMm: Number(fit.drop.toFixed(2)),
          leverXMm: Number(fit.leverX.toFixed(2)),
          leverYMm: Number(fit.leverY.toFixed(2)),
          crankToLeverMm: Number(fit.crankToLever.toFixed(2)),
        }
      : null;

    return {
      schema: 'sugarmag-bike-fit/v1',
      kind: 'single-bike',
      name,
      savedAt: new Date().toISOString(),
      displayUnit: currentUnit,
      stateMm: {
        ...createEmptyState(),
        ...bikeData,
      },
      computedMm: {
        existingBike: computed,
        newBike: null,
      },
    };
  }

  function saveSingleBike(slot) {
    const isA = slot === 'A';
    if (!hasAnyMeasurementsForSlot(slot)) {
      showBikeStatus(slot, `Enter measurements for ${isA ? 'Existing Bike' : 'New Bike'} before saving.`, 'warn');
      return;
    }
    const payload = buildSingleBikePayload(slot);
    const name = payload.name;

    const fits = readSavedFits();
    const existingIdx = fits.findIndex((f) => (f.name || '').trim().toLowerCase() === name.toLowerCase());
    if (existingIdx >= 0) {
      fits.splice(existingIdx, 1);
    }
    fits.unshift(payload);
    if (!writeSavedFits(fits)) {
      showBikeStatus(slot, 'Could not save to browser storage.', 'err');
      return;
    }
    if (isA && !state.bikeAName.trim()) {
      state.bikeAName = name;
      el('bikeAName').value = name;
    } else if (!isA && !state.bikeBName.trim()) {
      state.bikeBName = name;
      el('bikeBName').value = name;
    }
    renderSavedFits();
    showBikeStatus(slot, existingIdx >= 0 ? `Updated "${name}" in browser storage.` : `Saved "${name}" to browser storage.`, 'ok');
  }

  function downloadSingleBikeJson(slot) {
    const isA = slot === 'A';
    if (!hasAnyMeasurementsForSlot(slot)) {
      showBikeStatus(slot, `Enter measurements for ${isA ? 'Existing Bike' : 'New Bike'} before exporting JSON.`, 'warn');
      return;
    }
    const payload = buildSingleBikePayload(slot);
    downloadJsonPayload(payload);
    showBikeStatus(slot, `Downloaded JSON for "${payload.name}".`, 'ok');
  }

  function loadEntryIntoSlot(entry, slot) {
    if (!entry) return;
    const src = entry.stateMm || {};
    const toNum = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
    const bikeName = (typeof src.bikeAName === 'string' && src.bikeAName.trim())
      || (typeof entry.name === 'string' && entry.name.trim())
      || 'Saved Bike';
    const barW = toNum(src.barW);
    const isDiag = typeof src.diagonalA === 'boolean' ? src.diagonalA : Boolean(barW && barW > 0);

    if (slot === 'A') {
      state.bikeAName = bikeName;
      state.dCS = toNum(src.dCS);
      state.hC = toNum(src.hC);
      state.hS = toNum(src.hS);
      state.dSL = toNum(src.dSL);
      state.hL = toNum(src.hL);
      state.diagonalA = isDiag;
      state.barW = barW;
      state.measuredDCL = toNum(src.measuredDCL);
      state.crankLenA = toNum(src.crankLenA);
      if (toNum(src.a_stemLen) !== null) state.a_stemLen = toNum(src.a_stemLen);
      if (toNum(src.a_stemAngle) !== null) state.a_stemAngle = toNum(src.a_stemAngle);
      if (toNum(src.a_headAngle) !== null) state.a_headAngle = toNum(src.a_headAngle);
    } else {
      state.bikeBName = bikeName;
      state.b_dCS = toNum(src.dCS);
      state.b_hC = toNum(src.hC);
      state.b_hS = toNum(src.hS);
      state.b_dSL = toNum(src.dSL);
      state.b_hL = toNum(src.hL);
      state.diagonalB = isDiag;
      state.b_barW = barW;
      state.measuredDCL_B = toNum(src.measuredDCL);
      state.b_crankLen = toNum(src.crankLenA);
      if (toNum(src.a_stemLen) !== null) state.b_stemLen = toNum(src.a_stemLen);
      if (toNum(src.a_stemAngle) !== null) state.b_stemAngle = toNum(src.a_stemAngle);
      if (toNum(src.a_headAngle) !== null) state.b_headAngle = toNum(src.a_headAngle);
      showComparison = true;
    }
    syncInputsFromState();
    update();
    showBikeStatus(slot, `Loaded "${entry.name || bikeName}" into ${slot === 'A' ? 'Existing Bike (A)' : 'New Bike (B)'}.`, 'ok');
  }

  function swapBikes() {
    const prevA = {
      name: state.bikeAName,
      dCS: state.dCS,
      hC: state.hC,
      hS: state.hS,
      dSL: state.dSL,
      hL: state.hL,
      diagonal: state.diagonalA,
      barW: state.barW,
      measuredDCL: state.measuredDCL,
      crankLen: state.crankLenA,
      stemLen: state.a_stemLen,
      stemAngle: state.a_stemAngle,
      headAngle: state.a_headAngle,
    };

    state.bikeAName = state.bikeBName;
    state.dCS = state.b_dCS;
    state.hC = state.b_hC;
    state.hS = state.b_hS;
    state.dSL = state.b_dSL;
    state.hL = state.b_hL;
    state.diagonalA = state.diagonalB;
    state.barW = state.b_barW;
    state.measuredDCL = state.measuredDCL_B;
    state.crankLenA = state.b_crankLen;
    state.a_stemLen = state.b_stemLen;
    state.a_stemAngle = state.b_stemAngle;
    state.a_headAngle = state.b_headAngle;

    state.bikeBName = prevA.name;
    state.b_dCS = prevA.dCS;
    state.b_hC = prevA.hC;
    state.b_hS = prevA.hS;
    state.b_dSL = prevA.dSL;
    state.b_hL = prevA.hL;
    state.diagonalB = prevA.diagonal;
    state.b_barW = prevA.barW;
    state.measuredDCL_B = prevA.measuredDCL;
    state.b_crankLen = prevA.crankLen;
    if (prevA.stemLen !== null && prevA.stemLen !== undefined) state.b_stemLen = prevA.stemLen;
    if (prevA.stemAngle !== null && prevA.stemAngle !== undefined) state.b_stemAngle = prevA.stemAngle;
    if (prevA.headAngle !== null && prevA.headAngle !== undefined) state.b_headAngle = prevA.headAngle;

    showComparison = true;
    syncInputsFromState();
    update();

    const labelA = state.bikeAName.trim() || 'Existing Bike';
    const labelB = state.bikeBName.trim() || 'New Bike';
    const msg = `Swapped bikes — Reference (A): ${labelA}, Comparison (B): ${labelB}.`;
    showBikeStatus('A', msg, 'ok');
    showBikeStatus('B', msg, 'ok');
  }

  function renderSavedFits() {
    const fits = readSavedFits();
    for (const slot of ['A', 'B']) {
      const menu = el(slot === 'A' ? 'loadBikeAMenu' : 'loadBikeBMenu');
      if (!menu) continue;
      const itemsHtml = fits.length > 0
        ? fits
            .map((entry, idx) => {
              const comp = entry.computedMm && entry.computedMm.existingBike;
              const meta = comp
                ? `setback ${formatLen(comp.setbackMm)} · reach ${formatLen(comp.leverXMm)}`
                : 'Saved bike';
              const safeName = escapeHtml(entry.name || 'Untitled Bike');
              return `
                <div class="bike-load-row">
                  <button type="button" class="menu-item bike-load-item" data-load-slot="${slot}" data-idx="${idx}" role="menuitem">
                    <span class="bike-load-name">${safeName}</span>
                    <span class="bike-load-meta">${escapeHtml(meta)}</span>
                  </button>
                  <button type="button" class="bike-load-del" data-delete-idx="${idx}" data-slot="${slot}" title="Delete ${safeName}" aria-label="Delete ${safeName}">&times;</button>
                </div>
              `;
            })
            .join('')
        : '<div class="menu-empty">No saved bikes yet</div>';
      menu.innerHTML = `${itemsHtml}<div class="menu-divider" role="separator"></div><button type="button" class="menu-item" data-import-slot="${slot}" role="menuitem">Import JSON file…</button>`;
    }
  }

  function downloadSvg() {
    const preferredName = showComparison && state.bikeBName.trim()
      ? state.bikeBName.trim()
      : state.bikeAName.trim() || 'bike-fit';
    window.SugarMagDiagram.downloadSvg(el('fitDiagram'), preferredName);
  }

  function syncLeverModeUI() {
    document.querySelectorAll('.mode-btn[data-bike="A"]').forEach((btn) => {
      const active = (btn.dataset.leverMode === 'diagonal') === state.diagonalA;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    document.querySelectorAll('.mode-btn[data-bike="B"]').forEach((btn) => {
      const active = (btn.dataset.leverMode === 'diagonal') === state.diagonalB;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const dSLDesc = el('dSLDesc');
    if (dSLDesc) {
      dSLDesc.textContent = state.diagonalA
        ? '80 mm saddle point diagonally to one lever (corrected using bar width below)'
        : "80 mm saddle point to levers along the bike's centerline";
    }
    const dSLMobileHint = el('dSLMobileHint');
    if (dSLMobileHint) {
      dSLMobileHint.textContent = state.diagonalA
        ? 'Diagonal from 80 mm saddle pt to 1 lever'
        : '80 mm saddle pt to levers (centerline)';
    }
    const barWWrap = el('barWWrap');
    if (barWWrap) barWWrap.hidden = !state.diagonalA;
    const bBarWWrap = el('bBarWWrap');
    if (bBarWWrap) bBarWWrap.hidden = !state.diagonalB;
  }

  function renderDiagonalNote() {
    const note = el('diagNoteA');
    if (!note) return;
    if (!state.diagonalA) {
      note.hidden = true;
      return;
    }
    const w = getEffectiveBarWA();
    if (w <= 0) {
      note.hidden = false;
      note.className = 'diag-note is-warn';
      note.textContent = 'Enter handlebar width between levers to apply diagonal correction.';
      return;
    }
    const dSL = state.dSL;
    const halfW = w / 2;
    if (dSL !== null && !Number.isNaN(dSL) && dSL > halfW) {
      const centerDSL = Math.sqrt(dSL * dSL - halfW * halfW);
      const diff = centerDSL - dSL;
      note.hidden = false;
      note.className = 'diag-note';
      note.innerHTML = `Centerline equivalent: <strong>${escapeHtml(formatLen(centerDSL))}</strong> (${escapeHtml(formatLen(diff, { signed: true }))} diagonal correction)`;
      return;
    }
    note.hidden = true;
  }

  function syncComparisonUI() {
    const section = el('transferSection');
    const body = el('transferBody');
    const btn = el('toggleCompareBtn');
    const swapTopBtn = el('swapBikesTopBtn');
    const diagramTitle = el('diagramTitle');
    if (section) section.classList.toggle('is-collapsed', !showComparison);
    if (body) body.hidden = !showComparison;
    if (swapTopBtn) swapTopBtn.hidden = !showComparison;
    if (btn) {
      btn.textContent = showComparison ? 'Hide Comparison' : 'Compare New Bike';
      btn.setAttribute('aria-expanded', showComparison ? 'true' : 'false');
    }
    if (diagramTitle) {
      diagramTitle.textContent = showComparison ? 'Fit & Comparison Graphic' : 'Fit Graphic';
    }
  }

  function syncInputsFromState() {
    el('bikeAName').value = state.bikeAName || '';
    el('bikeBName').value = state.bikeBName || '';
    for (const id of LENGTH_IDS) {
      el(id).value = formatInputVal(state[id]);
    }
    for (const id of RAW_IDS) {
      el(id).value = state[id] === null || state[id] === undefined ? '' : String(state[id]);
    }
    const crankAdaptSel = el('crankAdapt');
    if (crankAdaptSel) {
      const pct = [0, 0.5, 0.75, 1].includes(Number(state.crankAdapt)) ? Number(state.crankAdapt) : 1;
      crankAdaptSel.value = String(pct);
    }
    document.querySelectorAll('[data-unit-label]').forEach((node) => {
      node.textContent = currentUnit;
    });
    document.querySelectorAll('.unit-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.unit === currentUnit);
    });
    const phMap = { dCS: 711, hC: 270, hS: 955, dSL: 698, hL: 890, barW: 400, measuredDCL: 781, b_hC: 278 };
    for (const [id, mm] of Object.entries(phMap)) {
      const node = el(id);
      if (node) node.placeholder = formatInputVal(mm);
    }
    syncComparisonUI();
    syncLeverModeUI();
  }

  function renderPrintSheet(fitA, transfer) {
    const sheet = el('printSheet');
    if (!sheet) return;

    const { fitB, advice, crankInfo, effBarWA, effBarWB, printAdjData } = transfer;
    const validA = fitA.complete && fitA.valid;
    const validB = Boolean(fitB && fitB.complete && fitB.valid);
    const hasNewBike = Boolean(showComparison && hasBikeBData(state));

    const nameA = state.bikeAName.trim() || 'Existing Bike';
    const nameB = state.bikeBName.trim() || 'New Bike';
    const headAngle = state.b_headAngle && state.b_headAngle > 60 ? state.b_headAngle : 72.5;
    const dateStr = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });

    // ---------- Page 1: Current / Existing Bike Fit ----------
    el('printBikeAName').textContent = nameA;
    const metaAParts = [`Units: ${currentUnit.toUpperCase()}`, dateStr];
    if (state.crankLenA && state.crankLenA > 0) metaAParts.unshift(`Cranks: ${state.crankLenA} mm`);
    metaAParts.push('Scan to open fit →');
    el('printMetaA').innerHTML = metaAParts.map((t) => `<span>${escapeHtml(t)}</span>`).join('');
    el('printPageNum1').textContent = hasNewBike ? 'Page 1 of 2' : 'Page 1 of 1';

    const printQrA = el('printQrA');
    if (printQrA && window.SugarMagQR) {
      try {
        const hashA = encodeFitHash(false);
        const urlA = hashA ? `${PUBLIC_FIT_URL}${hashA}` : PUBLIC_FIT_URL;
        printQrA.innerHTML = window.SugarMagQR.renderSvg(urlA, { fg: '#241229', bg: '#ffffff', quiet: 2 }).svg;
      } catch {
        printQrA.innerHTML = '';
      }
    }

    // Pure current bike diagram on Page 1
    window.SugarMagDiagram.render({
      svg: el('printDiagramA'),
      fitA,
      fitB: null,
      advice: null,
      mode: diagramMode,
      nameA,
      nameB,
      headAngle,
      formatLen,
      idPrefix: 'p1_',
    });

    const methodTagA = state.diagonalA
      ? (effBarWA > 0 ? `Diagonal · ${formatLen(effBarWA)} bars` : 'Diagonal (enter bar width)')
      : 'Centerline (tool)';
    el('printMethodTagA').textContent = methodTagA;

    const measureItems = [
      { num: '1', cls: 'accent-saddle', label: 'Saddle to crank', val: formatLen(state.dCS) },
      { num: '2', cls: 'accent-crank', label: 'Crank to ground', val: formatLen(state.hC) },
      { num: '3', cls: 'accent-saddle', label: 'Saddle to ground', val: formatLen(state.hS) },
      { num: '4', cls: 'accent-lever', label: 'Saddle to levers', val: formatLen(state.dSL) },
      { num: '5', cls: 'accent-lever', label: 'Levers to ground', val: formatLen(state.hL) },
    ];
    if (state.diagonalA) {
      let sub = '';
      if (effBarWA > 0 && state.dSL && state.dSL > effBarWA / 2) {
        const cEq = Math.sqrt(state.dSL * state.dSL - (effBarWA / 2) ** 2);
        sub = `centerline eq. ${formatLen(cEq)}`;
      }
      measureItems.push({ num: 'W', cls: 'accent-width', label: 'Handlebar width', val: formatLen(state.barW), sub });
    }
    if (state.crankLenA && state.crankLenA > 0) {
      measureItems.push({ num: 'C', cls: 'accent-crank', label: 'Crank length', val: `${state.crankLenA} mm` });
    }
    el('printMeasuresA').innerHTML = measureItems
      .map(
        (m) => `
          <div class="print-measure-item">
            <span class="mini-num ${m.cls}">${m.num}</span>
            <span class="print-measure-label">${escapeHtml(m.label)}${m.sub ? ` <em>(${escapeHtml(m.sub)})</em>` : ''}</span>
            <strong class="print-measure-val">${escapeHtml(m.val)}</strong>
          </div>
        `
      )
      .join('');

    // Verification bar for Bike A
    const calcAStr = validA ? formatLen(fitA.crankToLever) : '—';
    const hasMeasA = state.measuredDCL !== null && state.measuredDCL > 0;
    const measAStr = hasMeasA ? formatLen(state.measuredDCL) : '—';
    let verifyPillHtml = '';
    if (validA && hasMeasA) {
      const res = evalVerifyMessage(fitA.crankToLever, state.measuredDCL);
      verifyPillHtml = `<span class="print-pill ${res.cls}">${escapeHtml(res.text)}</span>`;
    }
    el('printVerifyA').innerHTML = `
      <div class="print-verify-left">
        <span class="mini-num accent-check">M</span>
        <span class="print-verify-label">Crank-to-lever check (2D):</span>
        <strong class="print-verify-val">${escapeHtml(calcAStr)}</strong>
        ${hasMeasA
          ? `<span class="print-verify-meas">Measured: <strong>${escapeHtml(measAStr)}</strong></span>`
          : `<span class="print-verify-meas">Measured: __________</span>`}
      </div>
      ${verifyPillHtml}
    `;

    // 8 Calculated Fit Statistics
    const dropIsRise = validA && fitA.drop < -0.05;
    const statTiles = [
      { label: 'Saddle setback', val: validA ? formatLen(fitA.setback) : '—', note: 'Behind crank (X)' },
      { label: 'Saddle vertical height', val: validA ? formatLen(fitA.saddleY) : '—', note: 'Above crank (Y)' },
      { label: 'Effective seat angle', val: validA ? `${fitA.seatAngle.toFixed(1)}°` : '—', note: 'To 80 mm point' },
      { label: 'Saddle-to-lever reach', val: validA ? formatLen(fitA.saddleToLeverX) : '—', note: 'Horizontal from 80 mm pt' },
      {
        label: dropIsRise ? 'Saddle-to-lever rise' : 'Saddle-to-lever drop',
        val: validA ? formatLen(dropIsRise ? Math.abs(fitA.drop) : Math.max(0, fitA.drop)) : '—',
        note: dropIsRise ? 'Levers above saddle' : validA && fitA.drop <= 0.05 ? 'Level with saddle' : 'Levers below saddle',
      },
      { label: 'Lever reach', val: validA ? formatLen(fitA.leverX) : '—', note: 'Forward of crank (X)' },
      { label: 'Lever stack', val: validA ? formatLen(fitA.leverY) : '—', note: 'Above crank (Y)' },
      { label: 'Crank-to-lever check', val: validA ? formatLen(fitA.crankToLever) : '—', note: '2D side-plane direct' },
    ];
    el('printStatsA').innerHTML = statTiles
      .map(
        (s) => `
          <div class="print-stat-tile">
            <span class="print-stat-label">${escapeHtml(s.label)}</span>
            <strong class="print-stat-val">${escapeHtml(s.val)}</strong>
            <span class="print-stat-note">${escapeHtml(s.note)}</span>
          </div>
        `
      )
      .join('');

    // ---------- Page 2: New Bike Comparison (ONLY if there is a new bike) ----------
    const page2 = el('printPage2');
    const printQrB = el('printQrB');
    if (!hasNewBike) {
      page2.hidden = true;
      el('printDiagramB').innerHTML = '';
      if (printQrB) printQrB.innerHTML = '';
      return;
    }

    page2.hidden = false;
    el('printBikeBTitle').textContent = `${nameB} vs. ${nameA}`;
    el('printColA').textContent = nameA;
    el('printColB').textContent = `${nameB} (Current)`;

    const metaBParts = [`Units: ${currentUnit.toUpperCase()}`];
    if (state.b_crankLen && state.b_crankLen > 0) {
      metaBParts.push(
        state.crankLenA && state.crankLenA > 0
          ? `Cranks: ${state.crankLenA} → ${state.b_crankLen} mm`
          : `Cranks: ${state.b_crankLen} mm`
      );
    }
    const curStemL = state.b_stemLen && state.b_stemLen > 0 ? state.b_stemLen : 100;
    const curStemA = state.b_stemAngle !== null && !Number.isNaN(state.b_stemAngle) ? state.b_stemAngle : -6;
    metaBParts.push(`Stem: ${curStemL} mm (${formatAngle(curStemA)}) · HT ${headAngle}°`);
    metaBParts.push('Scan to open comparison →');
    el('printMetaB').innerHTML = metaBParts.map((t) => `<span>${escapeHtml(t)}</span>`).join('');

    if (printQrB && window.SugarMagQR) {
      try {
        const hashB = encodeFitHash(true);
        const urlB = hashB ? `${PUBLIC_FIT_URL}${hashB}` : PUBLIC_FIT_URL;
        printQrB.innerHTML = window.SugarMagQR.renderSvg(urlB, { fg: '#241229', bg: '#ffffff', quiet: 2 }).svg;
      } catch {
        printQrB.innerHTML = '';
      }
    }

    const methodTagB = state.diagonalB
      ? (effBarWB > 0 ? `${nameB}: Diagonal (${formatLen(effBarWB)} bars)` : `${nameB}: Diagonal`)
      : `${nameB}: Centerline`;
    el('printMethodTagB').textContent = methodTagB;

    // Comparison Diagram (only when both Bike A & Bike B are complete & valid)
    const diagBWrap = el('printDiagramBWrap');
    if (validA && validB) {
      diagBWrap.hidden = false;
      window.SugarMagDiagram.render({
        svg: el('printDiagramB'),
        fitA,
        fitB,
        advice,
        mode: diagramMode,
        nameA,
        nameB,
        headAngle,
        formatLen,
        idPrefix: 'p2_',
      });
    } else {
      diagBWrap.hidden = true;
      el('printDiagramB').innerHTML = '';
    }

    // Transfer Table rows (mirroring live computed table cells)
    const rowDefs = [
      { num: '1', cls: 'accent-saddle', name: 'Saddle to crank', aId: 'tA_dCS', tId: 'tT_dCS', bVal: formatLen(state.b_dCS), dId: 'tD_dCS' },
      { num: '2', cls: 'accent-crank', name: 'Crank to ground', aId: 'tA_hC', tId: 'tT_hC', bVal: formatLen(state.b_hC), dId: 'tD_hC' },
      { num: '3', cls: 'accent-saddle', name: 'Saddle to ground', aId: 'tA_hS', tId: 'tT_hS', bVal: formatLen(state.b_hS), dId: 'tD_hS' },
      { num: '4', cls: 'accent-lever', name: 'Saddle to levers', aId: 'tA_dSL', tId: 'tT_dSL', bVal: formatLen(state.b_dSL), dId: 'tD_dSL' },
      { num: '5', cls: 'accent-lever', name: 'Levers height to ground', aId: 'tA_hL', tId: 'tT_hL', bVal: formatLen(state.b_hL), dId: 'tD_hL' },
    ];
    if (state.diagonalA || state.diagonalB) {
      const bBarVal = state.diagonalB
        ? (state.b_barW !== null && state.b_barW > 0 ? formatLen(state.b_barW) : effBarWA > 0 ? `${formatLen(effBarWA)} (same as A)` : '—')
        : 'Centerline';
      rowDefs.push({ num: 'W', cls: 'accent-width', name: 'Handlebar width', aId: 'tA_barW', tId: 'tT_barW', bVal: bBarVal, dId: 'tD_barW' });
    }
    el('printTransferBody').innerHTML = rowDefs
      .map((r) => {
        const dCell = el(r.dId);
        return `
          <tr>
            <td><span class="mini-num ${r.cls}">${r.num}</span> ${escapeHtml(r.name)}</td>
            <td>${escapeHtml(el(r.aId).textContent)}</td>
            <td class="print-target-cell">${el(r.tId).innerHTML}</td>
            <td class="print-mono">${escapeHtml(r.bVal)}</td>
            <td class="${escapeHtml(dCell.className)}">${escapeHtml(dCell.textContent)}</td>
          </tr>
        `;
      })
      .join('');

    // Subbar: New Bike crank-to-lever check & crank adaptation note
    const subParts = [];
    if (validB) {
      let chk = `<strong>${escapeHtml(nameB)} crank-to-lever check (2D):</strong> ${escapeHtml(formatLen(fitB.crankToLever))}`;
      if (state.measuredDCL_B !== null && state.measuredDCL_B > 0) {
        const resB = evalVerifyMessage(fitB.crankToLever, state.measuredDCL_B);
        chk += ` · Measured ${escapeHtml(formatLen(state.measuredDCL_B))} <span class="print-pill ${resB.cls}">${escapeHtml(resB.text)}</span>`;
      }
      subParts.push(`<div>${chk}</div>`);
    }
    if (crankInfo && crankInfo.bothSet) {
      const adaptEl = el('crankAdaptNote');
      if (adaptEl && !adaptEl.hidden) {
        subParts.push(`<div>${adaptEl.innerHTML}</div>`);
      }
    }
    const subbar = el('printBikeBSubbar');
    if (subParts.length > 0) {
      subbar.hidden = false;
      subbar.innerHTML = subParts.join('');
    } else {
      subbar.hidden = true;
      subbar.innerHTML = '';
    }

    // Adjustments & Stem Recommendations
    const adjWrap = el('printAdjWrap');
    const partialNote = el('printPartialBNote');
    if (validA && validB && printAdjData) {
      adjWrap.hidden = false;
      partialNote.hidden = true;
      el('printAdjTitle').textContent = `How to Adjust ${nameB}`;
      el('printCockpitTag').textContent = `${printAdjData.curLen} mm (${formatAngle(printAdjData.curAngle)}) · ${printAdjData.headAngle}° HT`;
      el('printAdjSummary').textContent = printAdjData.adjSummaryText;
      el('printAdjGrid').innerHTML = printAdjData.adjItemsHtml;

      const pRail = el('printRailNote');
      if (printAdjData.railTipHtml) {
        pRail.hidden = false;
        pRail.innerHTML = printAdjData.railTipHtml;
      } else {
        pRail.hidden = true;
        pRail.innerHTML = '';
      }

      el('printStemNote').textContent = printAdjData.stemNoteText;
      el('printStemGrid').innerHTML = printAdjData.stemCardsHtml;
    } else {
      adjWrap.hidden = true;
      partialNote.hidden = false;
      if (fitB && fitB.complete && !fitB.valid && fitB.errors.length > 0) {
        partialNote.textContent = `${nameB} measurement check error: ${fitB.errors.join(' ')}`;
      } else {
        partialNote.textContent = validA
          ? `Enter all 5 current measurements for ${nameB} to calculate saddle, spacer, and stem adjustments.`
          : `Complete all 5 measurements for both ${nameA} and ${nameB} to calculate comparison adjustments.`;
      }
    }
  }

  function loadViewModePref() {
    try {
      const saved = localStorage.getItem(VIEW_MODE_KEY);
      if (saved === 'mobile' || saved === 'desktop') {
        viewModeOverride = saved;
      }
    } catch {
      // Ignore storage errors
    }
  }

  function saveViewModePref() {
    try {
      if (viewModeOverride === 'mobile' || viewModeOverride === 'desktop') {
        localStorage.setItem(VIEW_MODE_KEY, viewModeOverride);
      } else {
        localStorage.removeItem(VIEW_MODE_KEY);
      }
    } catch {
      // Ignore storage errors
    }
  }

  function syncMobileModeUI() {
    mobileMode = viewModeOverride ? viewModeOverride === 'mobile' : MOBILE_MEDIA.matches;
    document.body.classList.toggle('mobile-mode', mobileMode);
    document.body.dataset.mobileTab = activeMobileTab;

    const menuItem = el('mobileModeMenuBtn');
    if (menuItem) {
      menuItem.textContent = mobileMode ? 'Switch to Desktop View' : 'Switch to Mobile Mode';
    }

    document.querySelectorAll('.mobile-tab[data-mobile-tab]').forEach((tab) => {
      const isActive = tab.dataset.mobileTab === activeMobileTab;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
  }

  function setMobileTab(tabName, opts = {}) {
    if (!['bikeA', 'fit', 'bikeB'].includes(tabName)) return;
    activeMobileTab = tabName;
    syncMobileModeUI();
    if (opts.scroll !== false && mobileMode) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  function updateMobileTabBadges(fitA, fitB) {
    const countEntered = (ids) => ids.filter((id) => state[id] !== null && !Number.isNaN(state[id]) && state[id] > 0).length;
    const nA = countEntered(CORE_A_IDS);
    const nB = countEntered(CORE_B_IDS);
    const validA = Boolean(fitA && fitA.complete && fitA.valid);
    const validB = Boolean(fitB && fitB.complete && fitB.valid);

    const lblA = el('mobileTabLabelA');
    const lblB = el('mobileTabLabelB');
    const badgeA = el('mobileTabBadgeA');
    const badgeFit = el('mobileTabBadgeFit');
    const badgeB = el('mobileTabBadgeB');

    const shortName = (raw, fallback) => {
      const s = (raw || '').trim();
      if (!s) return fallback;
      return s.length > 12 ? `${s.slice(0, 11)}…` : s;
    };

    if (lblA) lblA.textContent = shortName(state.bikeAName, 'Bike A');
    if (lblB) lblB.textContent = shortName(state.bikeBName, 'New Bike');

    if (badgeA) {
      badgeA.textContent = validA ? '✓ 5/5' : `${nA}/5`;
      badgeA.classList.toggle('is-done', validA);
    }
    if (badgeFit) {
      badgeFit.textContent = validA ? (showComparison && validB ? 'A vs B' : 'Ready') : '—';
      badgeFit.classList.toggle('is-done', validA);
    }
    if (badgeB) {
      if (!showComparison) {
        badgeB.textContent = 'Off';
        badgeB.classList.remove('is-done');
      } else {
        badgeB.textContent = validB ? '✓ 5/5' : `${nB}/5`;
        badgeB.classList.toggle('is-done', validB);
      }
    }
  }

  function bindNextKeySequence(ids) {
    ids.forEach((id, idx) => {
      const input = el(id);
      if (!input) return;
      input.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        for (let j = idx + 1; j < ids.length; j += 1) {
          const nextEl = el(ids[j]);
          if (nextEl && !nextEl.disabled && nextEl.offsetParent !== null) {
            e.preventDefault();
            nextEl.focus();
            if (typeof nextEl.select === 'function') nextEl.select();
            if (mobileMode) {
              nextEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
            return;
          }
        }
        // Last visible field in sequence: dismiss mobile keyboard cleanly
        if (mobileMode) {
          e.preventDefault();
          input.blur();
        }
      });
    });
  }

  function hasBikeAData(st) {
    if (!st) return false;
    if (typeof st.bikeAName === 'string' && st.bikeAName.trim() !== '') return true;
    return ['dCS', 'hC', 'hS', 'dSL', 'hL', 'barW', 'measuredDCL', 'crankLenA'].some(
      (id) => st[id] !== null && st[id] !== undefined
    );
  }

  function hasAnyFitData(st) {
    return hasBikeAData(st) || hasBikeBData(st);
  }

  function bytesToBase64Url(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToBytes(b64url) {
    const padded = b64url.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64url.length + 3) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function fromBase64Url(b64url) {
    return new TextDecoder().decode(base64UrlToBytes(b64url));
  }

  // Ultra-compact bit-packed binary format (#f=2.<base64url>):
  // Stores ONLY raw user inputs (no calculated geometry):
  // - Lengths: 12-bit unsigned in 0.5 mm units (0 = blank, max 2047.5 mm)
  // - Crank length: 8-bit unsigned in 0.5 mm units offset from 100 mm (0 = blank, 100.0–227.0 mm)
  // - Optional fields & Bike B cockpit omitted entirely when blank/default
  const UNIT_LIST = ['mm', 'cm', 'in'];
  const ADAPT_LIST = [0, 0.5, 0.75, 1];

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
    };
  }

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

  function truncUtf8(str, maxBytes) {
    const clean = (str || '').trim();
    if (!clean) return new Uint8Array(0);
    const enc = new TextEncoder().encode(clean);
    if (enc.length <= maxBytes) return enc;
    // Avoid splitting multi-byte UTF-8 sequence
    let end = maxBytes;
    while (end > 0 && (enc[end] & 0xc0) === 0x80) end -= 1;
    return enc.slice(0, end);
  }

  function encodeFitHash(includeB) {
    const withB = Boolean(includeB && showComparison && hasBikeBData(state));
    if (!hasBikeAData(state) && !withB) return '';

    const bw = createBitWriter();
    const uIdx = Math.max(0, UNIT_LIST.indexOf(currentUnit));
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

    // Bike A: 3-bit optional mask + 5 x 12-bit lengths + optional fields + name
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

    return `#f=2.${bytesToBase64Url(bw.toBytes())}`;
  }

  function decodeFitHash(rawHash) {
    if (!rawHash || typeof rawHash !== 'string') return null;

    // v2 compact binary format (#f=2.<base64url>)
    const m2 = rawHash.match(/#f=2\.([A-Za-z0-9_-]+)/);
    if (m2) {
      try {
        const br = createBitReader(base64UrlToBytes(m2[1]));
        const uIdx = br.read(2);
        const diagonalA = br.read(1) === 1;
        const withB = br.read(1) === 1;
        const diagonalB = br.read(1) === 1;
        const adIdx = br.read(2);
        const hasCockpitB = br.read(1) === 1;

        const next = createEmptyState();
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

        const unit = UNIT_LIST[uIdx] && UNITS[UNIT_LIST[uIdx]] ? UNIT_LIST[uIdx] : 'cm';
        return { state: next, unit, hasB: withB || hasBikeBData(next) };
      } catch {
        return null;
      }
    }

    // Legacy v1 JSON format (#fit=1.<base64url>)
    const match = rawHash.match(/#fit=1\.([A-Za-z0-9_-]+)/);
    if (!match) return null;
    try {
      const parsed = JSON.parse(fromBase64Url(match[1]));
      if (!parsed || typeof parsed !== 'object') return null;
      const next = createEmptyState();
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
      if (parsed.ad !== undefined && [0, 0.5, 0.75, 1].includes(Number(parsed.ad))) {
        next.crankAdapt = Number(parsed.ad);
      }
      if (parsed.mb !== undefined) next.measuredDCL_B = toNum(parsed.mb);
      if (Array.isArray(parsed.st)) {
        next.b_stemLen = toNum(parsed.st[0]);
        next.b_stemAngle = toNum(parsed.st[1]);
        next.b_headAngle = toNum(parsed.st[2]);
      }

      const unit = parsed.u && UNITS[parsed.u] ? parsed.u : 'cm';
      return { state: next, unit, hasB: hasBikeBData(next) };
    } catch {
      return null;
    }
  }

  function buildBookmarkTitle(includeB) {
    const nameA = (state.bikeAName || '').trim();
    const nameB = (state.bikeBName || '').trim();
    const withB = Boolean(includeB && showComparison && hasBikeBData(state));
    if (withB) {
      return `${nameB || 'New Bike'} vs ${nameA || 'Existing Bike'} — SugarMag Fit`;
    }
    if (nameA) {
      return `${nameA} — SugarMag Fit`;
    }
    if (hasBikeAData(state)) {
      return 'Bike Fit — SugarMag Fit';
    }
    return DEFAULT_PAGE_TITLE;
  }

  function buildSharePayload(includeB) {
    const withB = Boolean(includeB && showComparison && hasBikeBData(state));
    const hash = encodeFitHash(withB);
    const url = hash ? `${PUBLIC_FIT_URL}${hash}` : PUBLIC_FIT_URL;
    const nameA = (state.bikeAName || '').trim();
    const nameB = (state.bikeBName || '').trim();
    let label = '';
    if (withB) {
      label = `${nameB || 'New Bike'} vs ${nameA || 'Existing Bike'}`;
    } else if (nameA) {
      label = nameA;
    }
    const text = label ? `SugarMag bike fit - ${label}` : 'SugarMag bike fit';
    return { title: text, text, url };
  }

  async function shareFitLink(includeB, opts = {}) {
    const payload = buildSharePayload(includeB);
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: payload.title, text: payload.text, url: payload.url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        // Fall through to copy/modal if native share fails
      }
    }

    const shareText = `${payload.text}\n${payload.url}`;
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(shareText);
        copied = true;
      } catch {
        copied = false;
      }
    }

    if (copied) {
      if (opts.button) {
        const prev = opts.button.textContent;
        opts.button.textContent = 'Copied Link!';
        setTimeout(() => {
          opts.button.textContent = prev;
        }, 1800);
      } else {
        showBikeStatus(includeB ? 'B' : 'A', `Copied: ${payload.text}`, 'ok');
      }
      return;
    }

    openShareModal(includeB ? 'AB' : 'A');
  }

  function applyUrlAndTitle(includeB) {
    document.title = buildBookmarkTitle(includeB);
    const hash = encodeFitHash(includeB);
    try {
      const target = hash || (window.location.pathname + window.location.search);
      if (hash && window.location.hash !== hash) {
        history.replaceState(null, '', hash);
      } else if (!hash && window.location.hash) {
        history.replaceState(null, '', target);
      }
    } catch {
      // Ignore history errors on restricted origins
    }
  }

  function scheduleUrlSync() {
    const modal = el('shareModal');
    const includeB = modal && !modal.hidden
      ? shareScope === 'AB'
      : Boolean(showComparison && hasBikeBData(state));
    document.title = buildBookmarkTitle(includeB);
    clearTimeout(hashSyncTimer);
    hashSyncTimer = setTimeout(() => {
      applyUrlAndTitle(includeB);
    }, 220);
  }

  function getBookmarkPromptHtml() {
    const ua = navigator.userAgent || '';
    const isIOS = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);
    const isMac = /Mac/i.test(navigator.platform || ua) && !isIOS;

    if (isIOS) {
      return 'Tap <strong>Share &rarr; Add Bookmark</strong> and save it in a <strong>SugarMagBike</strong> folder to sync across your devices.';
    }
    if (isAndroid) {
      return 'Tap your browser menu (<strong>&#8942; &rarr; &#9733; Bookmark</strong>) and save it in a <strong>SugarMagBike</strong> folder to sync across your devices.';
    }
    if (isMac) {
      return 'Press <kbd>&#8984;D</kbd> to bookmark this fit and save it in a <strong>SugarMagBike</strong> folder — your browser will sync it to your phone.';
    }
    return 'Press <kbd>Ctrl+D</kbd> to bookmark this fit and save it in a <strong>SugarMagBike</strong> folder — your browser will sync it to your phone.';
  }

  function renderShareModal() {
    const modal = el('shareModal');
    if (!modal || modal.hidden) return;

    const canCompare = Boolean(showComparison && hasBikeBData(state));
    if (!canCompare) shareScope = 'A';
    const includeB = canCompare && shareScope === 'AB';

    const scopeWrap = el('shareScopeWrap');
    if (scopeWrap) scopeWrap.hidden = !canCompare;

    const nameA = (state.bikeAName || '').trim() || 'Existing Bike';
    const nameB = (state.bikeBName || '').trim() || 'New Bike';
    const btnA = el('shareScopeBtnA');
    const btnAB = el('shareScopeBtnAB');
    if (btnA) {
      btnA.textContent = `${nameA} Only`;
      btnA.classList.toggle('active', !includeB);
      btnA.setAttribute('aria-pressed', !includeB ? 'true' : 'false');
    }
    if (btnAB) {
      btnAB.textContent = `${nameB} vs ${nameA}`;
      btnAB.classList.toggle('active', includeB);
      btnAB.setAttribute('aria-pressed', includeB ? 'true' : 'false');
    }

    // Immediately sync the live page URL & tab title so Ctrl+D / Cmd+D saves this exact scope
    clearTimeout(hashSyncTimer);
    applyUrlAndTitle(includeB);

    const hash = encodeFitHash(includeB);
    const publicUrl = hash ? `${PUBLIC_FIT_URL}${hash}` : PUBLIC_FIT_URL;
    const title = buildBookmarkTitle(includeB);

    el('shareBookmarkTitle').textContent = title;
    el('shareBookmarkTip').innerHTML = getBookmarkPromptHtml();
    el('shareUrlInput').value = publicUrl;

    const nativeBtn = el('shareNativeBtn');
    if (nativeBtn) nativeBtn.hidden = typeof navigator.share !== 'function';

    const qrBox = el('shareQrBox');
    if (qrBox && window.SugarMagQR) {
      try {
        const res = window.SugarMagQR.renderSvg(publicUrl, { fg: '#241229', bg: '#ffffff', quiet: 4 });
        qrBox.innerHTML = res.svg;
      } catch (err) {
        qrBox.innerHTML = `<p class="share-qr-err">${escapeHtml(err.message || 'Could not generate QR code.')}</p>`;
      }
    }
  }

  function openShareModal(preferredScope) {
    const modal = el('shareModal');
    if (!modal) return;
    const canCompare = Boolean(showComparison && hasBikeBData(state));
    if (preferredScope === 'A') {
      shareScope = 'A';
    } else if (preferredScope === 'AB' && canCompare) {
      shareScope = 'AB';
    } else {
      shareScope = canCompare ? 'AB' : 'A';
    }
    const status = el('shareCopyStatus');
    if (status) {
      status.hidden = true;
      status.textContent = '';
    }
    modal.hidden = false;
    document.body.classList.add('modal-open');
    renderShareModal();
  }

  function closeShareModal() {
    const modal = el('shareModal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    scheduleUrlSync();
  }

  function loadFromUrlHash(announce = true) {
    const decoded = decodeFitHash(window.location.hash);
    if (!decoded) return false;
    state = decoded.state;
    currentUnit = decoded.unit;
    showComparison = decoded.hasB;
    syncInputsFromState();
    update();
    if (announce) {
      const label = state.bikeAName.trim() || 'bike fit';
      showBikeStatus(
        'A',
        decoded.hasB
          ? `Loaded comparison from link (${state.bikeBName.trim() || 'New Bike'} vs ${label}).`
          : `Loaded "${label}" from bookmark / link.`,
        'ok'
      );
    }
    return true;
  }

  function update() {
    const fitA = computeFit(state.dCS, state.hC, state.hS, state.dSL, state.hL, getEffectiveBarWA());
    renderValidation(el('validationBox'), fitA.complete && !fitA.valid ? fitA.errors : []);
    renderDiagonalNote();
    renderStats(fitA);
    renderVerification(fitA);
    const transfer = renderTransfer(fitA);
    renderDiagram(fitA, showComparison ? transfer.fitB : null, showComparison ? transfer.advice : null);
    renderPrintSheet(fitA, transfer);
    updateMobileTabBadges(fitA, transfer.fitB);
    saveState();
    scheduleUrlSync();
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ unit: currentUnit, showComparison, state }));
    } catch {
      // Ignore storage errors
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed.unit && UNITS[parsed.unit]) {
        currentUnit = parsed.unit;
      }
      if (parsed.state && typeof parsed.state === 'object') {
        state = normalizeDiagonalFlags({ ...createEmptyState(), ...parsed.state }, parsed.state);
      }
      if (typeof parsed.showComparison === 'boolean') {
        showComparison = parsed.showComparison;
      } else {
        showComparison = hasBikeBData(state);
      }
    } catch {
      // Ignore corrupted storage
    }
  }

  function bindEvents() {
    for (const id of LENGTH_IDS) {
      el(id).addEventListener('input', (e) => {
        const raw = e.target.value.trim();
        if (raw === '') {
          state[id] = null;
        } else {
          const num = Number(raw);
          state[id] = Number.isFinite(num) ? fromUnit(num) : null;
        }
        update();
      });
    }

    for (const id of RAW_IDS) {
      el(id).addEventListener('input', (e) => {
        const raw = e.target.value.trim();
        if (raw === '') {
          state[id] = null;
        } else {
          const num = Number(raw);
          state[id] = Number.isFinite(num) ? num : null;
        }
        update();
      });
    }

    el('bikeAName').addEventListener('input', (e) => {
      state.bikeAName = e.target.value;
      update();
    });

    el('bikeBName').addEventListener('input', (e) => {
      state.bikeBName = e.target.value;
      update();
    });

    el('crankAdapt').addEventListener('change', (e) => {
      const val = Number(e.target.value);
      state.crankAdapt = [0, 0.5, 0.75, 1].includes(val) ? val : 1;
      update();
    });

    document.querySelectorAll('.unit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.unit;
        if (!UNITS[next] || next === currentUnit) return;
        currentUnit = next;
        syncInputsFromState();
        renderSavedFits();
        update();
      });
    });

    document.querySelectorAll('.mode-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bike = btn.dataset.bike;
        const isDiag = btn.dataset.leverMode === 'diagonal';
        if (bike === 'A') {
          if (state.diagonalA === isDiag) return;
          state.diagonalA = isDiag;
          syncLeverModeUI();
          update();
          if (isDiag && !state.barW) el('barW').focus();
        } else if (bike === 'B') {
          if (state.diagonalB === isDiag) return;
          state.diagonalB = isDiag;
          syncLeverModeUI();
          update();
          if (isDiag && !state.b_barW) el('b_barW').focus();
        }
      });
    });

    document.querySelectorAll('.chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        diagramMode = chip.dataset.mode;
        document.querySelectorAll('.chip').forEach((c) => {
          c.classList.toggle('active', c.dataset.mode === diagramMode);
        });
        update();
      });
    });

    // Header hamburger menu & per-bike save/load dropdowns
    const menuBtn = el('menuToggleBtn');
    const menuPanel = el('headerMenu');
    const saveABtn = el('saveBikeABtn');
    const saveAMenu = el('saveBikeAMenu');
    const loadABtn = el('loadBikeABtn');
    const loadAMenu = el('loadBikeAMenu');
    const saveBBtn = el('saveBikeBBtn');
    const saveBMenu = el('saveBikeBMenu');
    const loadBBtn = el('loadBikeBBtn');
    const loadBMenu = el('loadBikeBMenu');

    const allMenus = [
      [menuBtn, menuPanel],
      [saveABtn, saveAMenu],
      [loadABtn, loadAMenu],
      [saveBBtn, saveBMenu],
      [loadBBtn, loadBMenu],
    ];

    const closeAllMenus = () => {
      for (const [b, p] of allMenus) {
        if (p) p.hidden = true;
        if (b) b.setAttribute('aria-expanded', 'false');
      }
    };

    for (const [b, p] of allMenus) {
      if (!b || !p) continue;
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = p.hidden;
        closeAllMenus();
        p.hidden = !willOpen;
        b.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
      });
    }

    menuPanel.addEventListener('click', () => {
      closeAllMenus();
    });

    for (const menu of [saveAMenu, saveBMenu]) {
      if (!menu) continue;
      menu.addEventListener('click', (e) => {
        const shareBtn = e.target.closest('button[data-save-share]');
        if (shareBtn) {
          const slot = shareBtn.dataset.saveShare;
          closeAllMenus();
          shareFitLink(slot === 'B');
          return;
        }
        const bookmarkBtn = e.target.closest('button[data-save-bookmark]');
        if (bookmarkBtn) {
          const slot = bookmarkBtn.dataset.saveBookmark;
          closeAllMenus();
          openShareModal(slot === 'B' ? 'AB' : 'A');
          return;
        }
        const browserBtn = e.target.closest('button[data-save-browser]');
        if (browserBtn) {
          const slot = browserBtn.dataset.saveBrowser;
          closeAllMenus();
          saveSingleBike(slot);
          return;
        }
        const jsonBtn = e.target.closest('button[data-save-json]');
        if (jsonBtn) {
          const slot = jsonBtn.dataset.saveJson;
          closeAllMenus();
          downloadSingleBikeJson(slot);
        }
      });
    }

    let pendingImportSlot = 'A';
    for (const menu of [loadAMenu, loadBMenu]) {
      if (!menu) continue;
      menu.addEventListener('click', (e) => {
        const delBtn = e.target.closest('button[data-delete-idx]');
        if (delBtn) {
          e.stopPropagation();
          const idx = Number(delBtn.dataset.deleteIdx);
          const slot = delBtn.dataset.slot;
          const fits = readSavedFits();
          const removed = fits[idx];
          if (removed) {
            fits.splice(idx, 1);
            writeSavedFits(fits);
            renderSavedFits();
            showBikeStatus(slot, `Deleted "${removed.name || 'Saved bike'}".`, 'ok');
          }
          return;
        }
        const loadBtn = e.target.closest('button[data-load-slot]');
        if (loadBtn) {
          const slot = loadBtn.dataset.loadSlot;
          const idx = Number(loadBtn.dataset.idx);
          const entry = readSavedFits()[idx];
          closeAllMenus();
          if (entry) loadEntryIntoSlot(entry, slot);
          return;
        }
        const impBtn = e.target.closest('button[data-import-slot]');
        if (impBtn) {
          pendingImportSlot = impBtn.dataset.importSlot;
          closeAllMenus();
          el('importBikeJsonInput').click();
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.menu-wrap')) {
        closeAllMenus();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeAllMenus();
        closeShareModal();
      }
    });

    // Bookmark & QR modal events
    const shareFitMenuBtn = el('shareFitMenuBtn');
    if (shareFitMenuBtn) {
      shareFitMenuBtn.addEventListener('click', () => {
        shareFitLink(Boolean(showComparison && hasBikeBData(state)));
      });
    }

    const bookmarkQrBtn = el('bookmarkQrMenuBtn');
    if (bookmarkQrBtn) {
      bookmarkQrBtn.addEventListener('click', () => openShareModal());
    }

    const shareModal = el('shareModal');
    if (shareModal) {
      shareModal.addEventListener('click', (e) => {
        if (e.target === shareModal) closeShareModal();
      });
    }

    const shareCloseBtn = el('shareModalCloseBtn');
    if (shareCloseBtn) shareCloseBtn.addEventListener('click', closeShareModal);

    document.querySelectorAll('[data-share-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shareScope = btn.dataset.shareScope === 'AB' ? 'AB' : 'A';
        renderShareModal();
      });
    });

    const shareCopyBtn = el('shareCopyBtn');
    if (shareCopyBtn) {
      shareCopyBtn.addEventListener('click', async () => {
        const urlInput = el('shareUrlInput');
        const status = el('shareCopyStatus');
        const url = urlInput ? urlInput.value : '';
        if (!url) return;
        let copied = false;
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          try {
            await navigator.clipboard.writeText(url);
            copied = true;
          } catch {
            copied = false;
          }
        }
        if (!copied && urlInput) {
          urlInput.focus();
          urlInput.select();
          try {
            copied = document.execCommand('copy');
          } catch {
            copied = false;
          }
        }
        if (status) {
          status.hidden = false;
          status.className = `share-copy-status ${copied ? 'ok' : 'warn'}`;
          status.textContent = copied
            ? 'Fit link copied to clipboard.'
            : 'Select the URL above to copy it.';
        }
      });
    }

    const shareNativeBtn = el('shareNativeBtn');
    if (shareNativeBtn) {
      shareNativeBtn.addEventListener('click', () => {
        const includeB = Boolean(showComparison && hasBikeBData(state) && shareScope === 'AB');
        shareFitLink(includeB, { button: shareNativeBtn });
      });
    }

    window.addEventListener('hashchange', () => {
      loadFromUrlHash(true);
    });

    el('swapBikesBtn').addEventListener('click', swapBikes);
    el('swapBikesTopBtn').addEventListener('click', swapBikes);

    el('importBikeJsonInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const slot = pendingImportSlot;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          const incoming = parsed && typeof parsed.stateMm === 'object' ? parsed.stateMm : parsed;
          if (!incoming || typeof incoming !== 'object') {
            throw new Error('Invalid JSON structure');
          }
          const label = (typeof parsed.name === 'string' && parsed.name.trim())
            || incoming.bikeAName
            || file.name.replace(/\.json$/i, '');
          loadEntryIntoSlot({ name: label, stateMm: incoming }, slot);
        } catch (err) {
          showBikeStatus(slot, `Could not import JSON: ${err.message || 'invalid file'}.`, 'err');
        } finally {
          e.target.value = '';
        }
      };
      reader.onerror = () => {
        showBikeStatus(slot, 'Could not read the selected file.', 'err');
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    el('toggleCompareBtn').addEventListener('click', () => {
      showComparison = !showComparison;
      syncComparisonUI();
      update();
    });

    el('loadSampleBtn').addEventListener('click', () => {
      state = { ...SAMPLE_MM };
      showComparison = true;
      syncInputsFromState();
      update();
    });

    el('resetBtn').addEventListener('click', () => {
      state = createEmptyState();
      showComparison = false;
      syncInputsFromState();
      update();
    });

    el('printBtn').addEventListener('click', () => {
      update();
      window.print();
    });

    window.addEventListener('beforeprint', () => {
      update();
    });

    // Mobile Mode toggle & tab navigation
    const toggleMobileMode = () => {
      viewModeOverride = mobileMode ? 'desktop' : 'mobile';
      saveViewModePref();
      syncMobileModeUI();
      if (mobileMode) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    const mobileModeMenuBtn = el('mobileModeMenuBtn');
    if (mobileModeMenuBtn) mobileModeMenuBtn.addEventListener('click', toggleMobileMode);

    if (typeof MOBILE_MEDIA.addEventListener === 'function') {
      MOBILE_MEDIA.addEventListener('change', () => {
        if (!viewModeOverride) syncMobileModeUI();
      });
    }

    document.querySelectorAll('.mobile-tab[data-mobile-tab]').forEach((tab) => {
      tab.addEventListener('click', () => {
        setMobileTab(tab.dataset.mobileTab);
      });
    });

    const goFitBtn = el('mobileGoFitBtn');
    if (goFitBtn) goFitBtn.addEventListener('click', () => setMobileTab('fit'));

    const mobileShareFitBtn = el('mobileShareFitBtn');
    if (mobileShareFitBtn) {
      mobileShareFitBtn.addEventListener('click', () => {
        shareFitLink(Boolean(showComparison && hasBikeBData(state)), { button: mobileShareFitBtn });
      });
    }

    const goBBtn = el('mobileGoBBtn');
    if (goBBtn) {
      goBBtn.addEventListener('click', () => {
        if (!showComparison) {
          showComparison = true;
          syncComparisonUI();
          update();
        }
        setMobileTab('bikeB');
      });
    }

    const startCompareBtn = el('mobileStartCompareBtn');
    if (startCompareBtn) {
      startCompareBtn.addEventListener('click', () => {
        showComparison = true;
        syncComparisonUI();
        update();
      });
    }

    const mobileShareFromBBtn = el('mobileShareFromBBtn');
    if (mobileShareFromBBtn) {
      mobileShareFromBBtn.addEventListener('click', () => {
        shareFitLink(true, { button: mobileShareFromBBtn });
      });
    }

    const printFromBBtn = el('mobilePrintFromBBtn');
    if (printFromBBtn) {
      printFromBBtn.addEventListener('click', () => {
        update();
        window.print();
      });
    }

    // Mobile expand/contract info panels
    document.querySelectorAll('.mobile-expand-btn[data-expand-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const panel = el(btn.dataset.expandTarget);
        if (!panel) return;
        const willOpen = panel.hidden;
        panel.hidden = !willOpen;
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        btn.textContent = willOpen
          ? (btn.dataset.labelOpen || 'Hide ▴')
          : (btn.dataset.labelClosed || 'Info ▾');
      });
    });

    const notesToggleBtn = el('mobileNotesToggleBtn');
    const notesCard = el('notesCard');
    if (notesToggleBtn && notesCard) {
      notesToggleBtn.addEventListener('click', () => {
        const willOpen = !notesCard.classList.contains('is-mobile-open');
        notesCard.classList.toggle('is-mobile-open', willOpen);
        notesToggleBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        notesToggleBtn.textContent = willOpen
          ? (notesToggleBtn.dataset.labelOpen || 'Hide ▴')
          : (notesToggleBtn.dataset.labelClosed || 'Show ▾');
      });
    }

    bindNextKeySequence(SEQ_A_IDS);
    bindNextKeySequence(SEQ_B_IDS);

    el('downloadSvgBtn').addEventListener('click', downloadSvg);

    el('downloadJsonBtn').addEventListener('click', () => {
      const name = state.bikeAName.trim() || 'Bike Fit';
      const payload = buildFitPayload(name);
      downloadJsonPayload(payload);
      showBikeStatus('A', `Downloaded full fit JSON for "${payload.name}".`, 'ok');
    });
  }

  loadViewModePref();
  const loadedFromHash = Boolean(decodeFitHash(window.location.hash));
  if (!loadedFromHash) {
    loadState();
  }
  bindEvents();
  syncMobileModeUI();
  syncInputsFromState();
  renderSavedFits();
  if (loadedFromHash) {
    loadFromUrlHash(true);
  } else {
    update();
  }
})();
