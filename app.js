(() => {
  'use strict';

  const STORAGE_KEY = 'sugarmag_bike_fit_v2';
  const SAVED_FITS_KEY = 'sugarmag_bike_fit_saved_v1';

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
  };

  const LENGTH_IDS = [
    'dCS', 'hC', 'hS', 'dSL', 'hL', 'barW', 'measuredDCL',
    'b_hC', 'b_dCS', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'measuredDCL_B',
  ];

  // These stay in fixed mm / degrees regardless of display unit toggle
  const RAW_IDS = ['b_stemLen', 'b_stemAngle', 'b_headAngle'];

  const BIKE_B_IDS = ['b_hC', 'b_dCS', 'b_hS', 'b_dSL', 'b_hL', 'b_barW', 'measuredDCL_B'];

  let currentUnit = 'cm';
  let diagramMode = 'coords'; // 'coords' | 'inputs'
  let showComparison = false;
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
    };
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

    const targetDSLB = validA
      ? Math.hypot(fitA.saddleToLeverX, fitA.drop, effBarWB / 2)
      : null;

    const targets = hasBHC
      ? { dCS: fitA.dCS, hS: fitA.hS + bbDiff, dSL: targetDSLB, hL: fitA.hL + bbDiff }
      : { dCS: null, hS: null, dSL: null, hL: null };

    el('tT_dCS').textContent = hasBHC ? formatLen(targets.dCS) : 'Enter crank height';
    el('tT_hS').textContent = hasBHC ? formatLen(targets.hS) : '—';
    if (hasBHC && targets.dSL !== null) {
      const dslShift = targets.dSL - fitA.dSL;
      const shiftReason = effBarWA > 0 && effBarWB > 0
        ? 'for bar width'
        : effBarWB > 0
          ? 'for diagonal'
          : 'to centerline';
      el('tT_dSL').innerHTML =
        Math.abs(dslShift) >= 0.5
          ? `${escapeHtml(formatLen(targets.dSL))}<span class="target-note">${escapeHtml(formatLen(dslShift, { signed: true }))} ${shiftReason}</span>`
          : escapeHtml(formatLen(targets.dSL));
    } else {
      el('tT_dSL').textContent = '—';
    }
    el('tT_hL').textContent = hasBHC ? formatLen(targets.hL) : '—';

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

    if (validA && fitB.complete && fitB.valid) {
      adjBox.hidden = false;
      const bikeBLabel = state.bikeBName.trim() || 'New Bike';
      el('adjustBikeName').textContent = bikeBLabel;

      const dSadY = fitA.saddleY - fitB.saddleY; // + = raise saddle
      const dSadX = fitA.saddleX - fitB.saddleX; // + = push saddle forward
      const dLevY = fitA.leverY - fitB.leverY;   // + = raise levers
      const dLevX = fitA.leverX - fitB.leverX;   // + = push levers forward (longer reach)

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

      el('adjSummary').textContent = `${saddleSentence}. For the handlebars, ${topStemDesc.headline.charAt(0).toLowerCase() + topStemDesc.headline.slice(1)}.`;

      el('adjustmentsList').innerHTML = [
        buildAdj('Saddle height (vertical)', dSadY, 'Raise', 'Lower', 'adj-saddle', `${formatLen(fitB.saddleY)} → ${formatLen(fitA.saddleY)}`),
        buildAdj('Saddle fore / aft', dSadX, 'Push forward', 'Slide back', 'adj-saddle', `Setback ${formatLen(fitB.setback)} → ${formatLen(fitA.setback)}`),
        buildAdj('Lever height (stack)', dLevY, 'Raise', 'Lower', 'adj-lever', `${formatLen(fitB.leverY)} → ${formatLen(fitA.leverY)}`),
        buildAdj('Lever reach (from BB)', dLevX, 'Extend forward', 'Bring back', 'adj-lever', `${formatLen(fitB.leverX)} → ${formatLen(fitA.leverX)}`),
      ].join('');

      // Seatpost angle tip when saddle height changes significantly
      const railNote = el('railNote');
      if (Math.abs(dSadY) >= 3) {
        const seatAngDeg = 73;
        const postShift = dSadY / Math.sin(deg2rad(seatAngDeg));
        const inducedBack = dSadY / Math.tan(deg2rad(seatAngDeg)); // + = raising post moves saddle backward
        const netRail = dSadX + inducedBack; // + = slide forward on rails
        const postVerb = postShift > 0 ? 'Raise' : 'Lower';
        const railVerb = netRail >= 0 ? 'forward' : 'back';
        railNote.hidden = false;
        railNote.innerHTML =
          `<strong>Seatpost &amp; rail tip (~${seatAngDeg}° seat tube):</strong> ${postVerb} the seatpost about <strong>${formatLen(Math.abs(postShift))}</strong> along the tube. ` +
          `Because the seat tube is angled, that also shifts the saddle ${formatLen(Math.abs(inducedBack))} ${inducedBack > 0 ? 'back' : 'forward'}—so slide the saddle ` +
          `${Math.abs(netRail) < 0.5 ? '<strong>0 (leave centered)</strong>' : `about <strong>${formatLen(Math.abs(netRail))} ${railVerb}</strong>`} on the rails to hit the exact setback, then re-check.`;
      } else {
        railNote.hidden = true;
      }

      // Stem options UI
      const usingDefaults = state.b_stemLen === null || state.b_stemAngle === null || state.b_headAngle === null;
      el('stemAssumptionNote').textContent =
        `Based on a ${curLen} mm (${formatAngle(curAngle)}) stem and ${headAngle}° head tube angle${usingDefaults ? ' (defaults used for blank fields)' : ''}.`;

      el('stemOptions').innerHTML = stemOptions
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

      advice = {
        dSadY,
        dSadX,
        dLevY,
        dLevX,
        saddleSentence,
        topStemShort: topStemDesc.short,
        topStemHeadline: topStemDesc.headline,
        topStemErr: topStem.totalErr,
      };
    } else {
      adjBox.hidden = true;
    }

    return { fitB, advice };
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

  let saveStatusTimer = null;
  function showSaveStatus(message, cls = 'ok') {
    const box = el('saveStatus');
    box.hidden = false;
    box.className = `save-status ${cls}`;
    box.textContent = message;
    if (saveStatusTimer) clearTimeout(saveStatusTimer);
    saveStatusTimer = setTimeout(() => {
      box.hidden = true;
    }, 4000);
  }

  function renderSavedFits() {
    const listEl = el('savedFitsList');
    const fits = readSavedFits();
    const jumpBtn = el('loadSavedJumpBtn');
    if (jumpBtn) {
      jumpBtn.textContent = fits.length > 0 ? `Load Saved (${fits.length})` : 'Load Saved';
    }
    if (fits.length === 0) {
      listEl.innerHTML = '<div class="saved-empty">No saved fits yet. Give your current fit a name above and click <strong>Save to Browser</strong>, or click <strong>Import JSON</strong>.</div>';
      return;
    }

    listEl.innerHTML = fits
      .map((entry, idx) => {
        const dt = entry.savedAt ? new Date(entry.savedAt) : null;
        const dateStr = dt && !Number.isNaN(dt.getTime())
          ? dt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
          : '';
        const st = entry.stateMm || {};
        const compA = entry.computedMm && entry.computedMm.existingBike;
        const bits = [];
        if (st.bikeAName) bits.push(st.bikeAName);
        if (compA) bits.push(`setback ${formatLen(compA.setbackMm)}, reach ${formatLen(compA.leverXMm)}`);
        if ((st.diagonalA ?? true) && st.barW) bits.push(`${formatLen(st.barW)} bar`);
        if (dateStr) bits.push(dateStr);
        return `
          <div class="saved-item">
            <div class="saved-meta">
              <span class="saved-title">${escapeHtml(entry.name || 'Untitled Fit')}</span>
              <span class="saved-sub">${escapeHtml(bits.join(' · ') || 'Saved measurements')}</span>
            </div>
            <div class="saved-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-save-action="load" data-idx="${idx}">Load</button>
              <button type="button" class="btn btn-secondary btn-sm" data-save-action="loadB" data-idx="${idx}" title="Load this fit's bike into the New Bike comparison column">Load as B</button>
              <button type="button" class="btn btn-secondary btn-sm" data-save-action="json" data-idx="${idx}">JSON</button>
              <button type="button" class="btn btn-ghost btn-sm btn-danger" data-save-action="delete" data-idx="${idx}">Delete</button>
            </div>
          </div>
        `;
      })
      .join('');
  }

  function saveCurrentFitNamed() {
    const input = el('saveFitName');
    const rawName = input.value.trim();
    const name = rawName || state.bikeAName.trim() || `Bike Fit ${new Date().toLocaleDateString()}`;
    const payload = buildFitPayload(name);
    const fits = readSavedFits();
    const existingIdx = fits.findIndex((f) => (f.name || '').trim().toLowerCase() === name.toLowerCase());
    if (existingIdx >= 0) {
      fits.splice(existingIdx, 1);
    }
    fits.unshift(payload);
    if (!writeSavedFits(fits)) {
      showSaveStatus('Could not save to browser storage (storage may be full or disabled).', 'err');
      return;
    }
    input.value = name;
    renderSavedFits();
    showSaveStatus(existingIdx >= 0 ? `Updated "${name}" in browser storage.` : `Saved "${name}" to browser storage.`, 'ok');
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
    const nameInput = el('bikeBName');
    const btn = el('toggleCompareBtn');
    const diagramTitle = el('diagramTitle');
    if (section) section.classList.toggle('is-collapsed', !showComparison);
    if (body) body.hidden = !showComparison;
    if (nameInput) nameInput.hidden = !showComparison;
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

  function update() {
    const fitA = computeFit(state.dCS, state.hC, state.hS, state.dSL, state.hL, getEffectiveBarWA());
    renderValidation(el('validationBox'), fitA.complete && !fitA.valid ? fitA.errors : []);
    renderDiagonalNote();
    renderStats(fitA);
    renderVerification(fitA);
    const { fitB, advice } = renderTransfer(fitA);
    renderDiagram(fitA, showComparison ? fitB : null, showComparison ? advice : null);
    saveState();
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

    // Header hamburger menu toggle
    const menuBtn = el('menuToggleBtn');
    const menuPanel = el('headerMenu');
    const closeMenu = () => {
      menuPanel.hidden = true;
      menuBtn.setAttribute('aria-expanded', 'false');
    };
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = menuPanel.hidden;
      menuPanel.hidden = !willOpen;
      menuBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    });
    menuPanel.addEventListener('click', () => {
      closeMenu();
    });
    document.addEventListener('click', (e) => {
      if (!menuPanel.hidden && !e.target.closest('.menu-wrap')) {
        closeMenu();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menuPanel.hidden) {
        closeMenu();
        menuBtn.focus();
      }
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
      window.print();
    });

    el('downloadSvgBtn').addEventListener('click', downloadSvg);

    const handleDownloadJson = () => {
      const name = el('saveFitName').value.trim() || state.bikeAName.trim() || 'Bike Fit';
      const payload = buildFitPayload(name);
      downloadJsonPayload(payload);
      showSaveStatus(`Downloaded JSON for "${payload.name}".`, 'ok');
    };
    el('downloadJsonBtn').addEventListener('click', handleDownloadJson);
    el('downloadJsonCardBtn').addEventListener('click', handleDownloadJson);

    el('importJsonBtn').addEventListener('click', () => {
      el('importJsonInput').click();
    });

    el('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || ''));
          const incoming = parsed && typeof parsed.stateMm === 'object' ? parsed.stateMm : parsed;
          if (!incoming || typeof incoming !== 'object') {
            throw new Error('Invalid JSON structure');
          }
          const validKeys = new Set(Object.keys(createEmptyState()));
          const cleaned = createEmptyState();
          let matched = 0;
          for (const key of Object.keys(incoming)) {
            if (!validKeys.has(key)) continue;
            const val = incoming[key];
            if (key === 'bikeAName' || key === 'bikeBName') {
              cleaned[key] = typeof val === 'string' ? val : '';
              matched++;
            } else if (key === 'diagonalA' || key === 'diagonalB') {
              cleaned[key] = Boolean(val);
            } else if (val === null || val === '') {
              cleaned[key] = null;
            } else if (typeof val === 'number' && Number.isFinite(val)) {
              cleaned[key] = val;
              matched++;
            }
          }
          if (matched === 0) {
            throw new Error('No bike fit measurements found in file');
          }
          if (parsed.displayUnit && UNITS[parsed.displayUnit]) {
            currentUnit = parsed.displayUnit;
          }
          state = normalizeDiagonalFlags(cleaned, incoming);
          if (hasBikeBData(state)) showComparison = true;
          const label = (typeof parsed.name === 'string' && parsed.name.trim()) || state.bikeAName || file.name.replace(/\.json$/i, '');
          el('saveFitName').value = label;
          syncInputsFromState();
          renderSavedFits();
          update();
          showSaveStatus(`Imported "${label}" from ${file.name}.`, 'ok');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } catch (err) {
          showSaveStatus(`Could not import JSON: ${err.message || 'invalid file'}.`, 'err');
        } finally {
          e.target.value = '';
        }
      };
      reader.onerror = () => {
        showSaveStatus('Could not read the selected file.', 'err');
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    el('saveFitJumpBtn').addEventListener('click', () => {
      const input = el('saveFitName');
      if (!input.value.trim() && state.bikeAName.trim()) {
        input.value = state.bikeAName.trim();
      }
      el('savedFitsSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => input.focus(), 250);
    });

    el('loadSavedJumpBtn').addEventListener('click', () => {
      el('savedFitsSection').scrollIntoView({ behavior: 'smooth', block: 'center' });
      const firstLoad = el('savedFitsList').querySelector('button[data-save-action="load"]');
      if (firstLoad) {
        setTimeout(() => firstLoad.focus(), 250);
      }
    });

    el('saveFitForm').addEventListener('submit', (e) => {
      e.preventDefault();
      saveCurrentFitNamed();
    });

    el('savedFitsList').addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-save-action]');
      if (!btn) return;
      const idx = Number(btn.dataset.idx);
      const fits = readSavedFits();
      const entry = fits[idx];
      if (!entry) return;
      const action = btn.dataset.saveAction;
      if (action === 'load') {
        if (entry.displayUnit && UNITS[entry.displayUnit]) {
          currentUnit = entry.displayUnit;
        }
        state = normalizeDiagonalFlags({ ...createEmptyState(), ...(entry.stateMm || {}) }, entry.stateMm);
        if (hasBikeBData(state)) showComparison = true;
        el('saveFitName').value = entry.name || '';
        syncInputsFromState();
        renderSavedFits();
        update();
        showSaveStatus(`Loaded "${entry.name}".`, 'ok');
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (action === 'loadB') {
        const src = entry.stateMm || {};
        state.bikeBName = src.bikeAName || entry.name || 'Saved Bike';
        state.b_dCS = src.dCS ?? null;
        state.b_hC = src.hC ?? null;
        state.b_hS = src.hS ?? null;
        state.b_dSL = src.dSL ?? null;
        state.b_hL = src.hL ?? null;
        state.diagonalB = typeof src.diagonalA === 'boolean' ? src.diagonalA : Boolean(src.barW && src.barW > 0);
        state.b_barW = src.barW ?? null;
        state.measuredDCL_B = src.measuredDCL ?? null;
        showComparison = true;
        syncInputsFromState();
        update();
        showSaveStatus(`Loaded "${entry.name}" into New Bike (B) for comparison.`, 'ok');
        document.querySelector('.transfer-card').scrollIntoView({ behavior: 'smooth', block: 'start' });
      } else if (action === 'json') {
        downloadJsonPayload(entry);
      } else if (action === 'delete') {
        fits.splice(idx, 1);
        writeSavedFits(fits);
        renderSavedFits();
        showSaveStatus(`Deleted "${entry.name}".`, 'ok');
      }
    });
  }

  loadState();
  bindEvents();
  syncInputsFromState();
  renderSavedFits();
  update();
})();
