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
    barW: 400,
    measuredDCL: 807,
    bikeBName: 'Gravel Bike',
    b_hC: 278,
    b_dCS: 703,
    b_hS: 953,
    b_dSL: 694,
    b_hL: 908,
    b_barW: 440,
    measuredDCL_B: 811,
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

  function createEmptyState() {
    return {
      bikeAName: '',
      bikeBName: '',
      dCS: null,
      hC: null,
      hS: null,
      dSL: null,
      hL: null,
      barW: null,
      measuredDCL: null,
      b_hC: null,
      b_dCS: null,
      b_hS: null,
      b_dSL: null,
      b_hL: null,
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
    const crankToLever = Math.hypot(leverX, leverY, halfW);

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
    el('verifySubA').textContent =
      valid && fit.barW > 0
        ? `3D diagonal from BB center to lever (${formatLen(fit.barW)} bar width)`
        : '2D side-plane distance from BB to levers';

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
    el('tA_barW').textContent = validA ? (fitA.barW > 0 ? formatLen(fitA.barW) : '2D (none)') : '—';

    const effBarWA = validA ? fitA.barW : 0;
    const hasExplicitBarWB = state.b_barW !== null && !Number.isNaN(state.b_barW) && state.b_barW >= 0;
    const effBarWB = hasExplicitBarWB ? state.b_barW : effBarWA;
    el('b_barW').placeholder = effBarWA > 0 ? formatInputVal(effBarWA) : '—';

    const barWDiffCell = el('tD_barW');
    barWDiffCell.className = 'delta-cell';
    if (!validA || (effBarWA === 0 && !hasExplicitBarWB)) {
      barWDiffCell.textContent = '—';
    } else if (!hasExplicitBarWB) {
      barWDiffCell.textContent = 'Assuming same as A';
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
      el('tT_dSL').innerHTML =
        Math.abs(dslShift) >= 0.5
          ? `${escapeHtml(formatLen(targets.dSL))}<span class="target-note">${escapeHtml(formatLen(dslShift, { signed: true }))} for bar width</span>`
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
    const svg = el('fitDiagram');
    const W = 760;
    const validA = fitA.complete && fitA.valid;
    const validB = fitB && fitB.complete && fitB.valid;
    const hasBanner = Boolean(validA && validB && advice);
    const H = hasBanner ? 495 : 415;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    el('legendBikeB').hidden = !(validA && validB);
    el('legendArrows').hidden = !hasBanner;
    el('downloadSvgBtn').disabled = !validA;

    const nameA = state.bikeAName.trim() || 'Existing Bike';
    const nameB = state.bikeBName.trim() || 'New Bike';
    el('diagramSubtitle').textContent = hasBanner
      ? `Comparing ${nameB} (dashed ghost) to ${nameA} (solid), aligned at the crank center (BB).`
      : 'Scaled side view anchored at the crank center (BB).';

    const sharedDefs = `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#fdfcfa"/>
          <stop offset="100%" stop-color="#f2efe8"/>
        </linearGradient>
        <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e5e1d7"/>
          <stop offset="100%" stop-color="#f0ede6"/>
        </linearGradient>
        <radialGradient id="tireShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#1e293b" stop-opacity="0.28"/>
          <stop offset="65%" stop-color="#1e293b" stop-opacity="0.10"/>
          <stop offset="100%" stop-color="#1e293b" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="frameGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#475569"/>
          <stop offset="50%" stop-color="#2c3543"/>
          <stop offset="100%" stop-color="#1e2430"/>
        </linearGradient>
        <pattern id="draftGrid" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#ded9ce" stroke-width="0.7" opacity="0.55"/>
        </pattern>
        <filter id="pillShadow" x="-15%" y="-25%" width="130%" height="160%">
          <feDropShadow dx="0" dy="1" stdDeviation="1.4" flood-color="#0f172a" flood-opacity="0.10"/>
        </filter>
        <linearGradient id="pinkLegGrad" x1="0" y1="0" x2="1" y2="0.6">
          <stop offset="0%" stop-color="#b82c74"/>
          <stop offset="35%" stop-color="#e24a98"/>
          <stop offset="72%" stop-color="#f698c8"/>
          <stop offset="100%" stop-color="#d93f8e"/>
        </linearGradient>
        <marker id="arrowHead" markerWidth="7.5" markerHeight="7.5" refX="6.0" refY="3.2" orient="auto">
          <path d="M0,0.6 L6.5,3.2 L0,5.8 Z" fill="#be123c"/>
        </marker>
        <marker id="arrowHeadHalo" markerWidth="8.2" markerHeight="8.2" refX="6.3" refY="3.6" orient="auto">
          <path d="M0,0.6 L7.2,3.6 L0,6.6 Z" fill="#ffffff"/>
        </marker>
      </defs>
    `;

    if (!validA) {
      // Faint inviting placeholder bike using sample proportions
      const pScale = 0.25;
      const pGround = 342;
      const pOffX = W / 2 - 40;
      const psx = (x) => pOffX + x * pScale;
      const psy = (y) => pGround - y * pScale;
      svg.innerHTML = `
        ${sharedDefs}
        <rect width="${W}" height="${H}" fill="url(#bgGrad)"/>
        <rect width="${W}" height="${H}" fill="url(#draftGrid)"/>
        <g opacity="0.22">
          ${renderRealisticBike({ hC: 270, saddleX: -190, hS: 955, leverX: 475, hL: 890 }, psx, psy, pScale, pGround, 72.5)}
        </g>
        <line x1="28" y1="${pGround}" x2="${W - 28}" y2="${pGround}" stroke="#b8b2a5" stroke-width="1.8"/>
        <rect x="${W / 2 - 220}" y="156" width="440" height="78" rx="12" fill="#ffffff" fill-opacity="0.9" stroke="#e2dfd7"/>
        <text x="${W / 2}" y="188" text-anchor="middle" fill="#1c1d1f" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="700">
          Enter your measurements to draw the bike fit
        </text>
        <text x="${W / 2}" y="212" text-anchor="middle" fill="#64748b" font-family="system-ui, -apple-system, sans-serif" font-size="12.5">
          Or click "Load Sample" above for a road-to-gravel comparison
        </text>
      `;
      return;
    }

    const bannerH = hasBanner ? 78 : 0;
    const plotH = H - bannerH;
    const titleH = hasBanner ? 30 : 0;

    // Collect bounds in mm (world coords: x relative to BB, y height from Bike A's ground)
    const wheelRmm = Math.max(352, fitA.hC + 42);
    const estRearX = -425;
    const estFrontX = Math.max(630, fitA.leverX + 165);
    const pts = [
      { x: estRearX - wheelRmm, y: 0 },
      { x: estFrontX + wheelRmm, y: 0 },
      { x: 0, y: fitA.hC },
      { x: fitA.saddleX, y: fitA.hS },
      { x: fitA.leverX, y: fitA.hL },
    ];
    if (validB) {
      pts.push(
        { x: fitB.saddleX, y: fitA.hC + fitB.saddleY },
        { x: fitB.leverX, y: fitA.hC + fitB.leverY }
      );
    }

    const minX = Math.min(...pts.map((p) => p.x)) - 70;
    const maxX = Math.max(...pts.map((p) => p.x)) + 70;
    const maxY = Math.max(...pts.map((p) => p.y)) + 190;
    const minY = -65;

    const padX = 28;
    const padTop = 18 + titleH;
    const padBottom = 14;
    const scale = Math.min(
      (W - padX * 2) / (maxX - minX),
      (plotH - padTop - padBottom) / (maxY - minY)
    );
    const contentW = (maxX - minX) * scale;
    const offsetX = (W - contentW) / 2 - minX * scale;
    const groundY = plotH - padBottom - (0 - minY) * scale;

    const sx = (x) => offsetX + x * scale;
    const sy = (y) => groundY - y * scale;

    const bb = { x: sx(0), y: sy(fitA.hC) };
    const sadA = { x: sx(fitA.saddleX), y: sy(fitA.hS) };
    const levA = { x: sx(fitA.leverX), y: sy(fitA.hL) };
    const headAngle = state.b_headAngle && state.b_headAngle > 60 ? state.b_headAngle : 72.5;

    const parts = [];
    parts.push(sharedDefs);

    // Backdrop & grid
    parts.push(`<rect width="${W}" height="${H}" fill="url(#bgGrad)"/>`);
    parts.push(`<rect width="${W}" height="${plotH}" fill="url(#draftGrid)"/>`);

    // Subtle shaded floor strip
    parts.push(`<rect x="0" y="${groundY}" width="${W}" height="${plotH - groundY}" fill="url(#floorGrad)"/>`);

    // Top comparison header strip
    if (hasBanner) {
      parts.push(`
        <rect x="0" y="0" width="${W}" height="34" fill="#ffffff" fill-opacity="0.72"/>
        <line x1="0" y1="34" x2="${W}" y2="34" stroke="#e4e0d8" stroke-width="1"/>
        <text x="18" y="21" fill="#1c1d1f" font-family="system-ui, -apple-system, sans-serif" font-size="12.5" font-weight="700">
          ${escapeHtml(nameB)} → ${escapeHtml(nameA)} · BB-aligned overlay
        </text>
        <text x="${W - 18}" y="21" text-anchor="end" fill="#64748b" font-family="system-ui, -apple-system, sans-serif" font-size="10.8" font-weight="600">
          80 mm saddle${fitA.barW > 0 || fitB.barW > 0 ? ` · 3D bar width (${formatLen(fitB.barW)} / ${formatLen(fitA.barW)})` : ''} · SugarMag
        </text>
      `);
    }

    // Subtle BB vertical & horizontal drafting axes
    parts.push(`<line x1="${bb.x}" y1="${padTop}" x2="${bb.x}" y2="${groundY}" stroke="#cbd5e1" stroke-width="1" stroke-dasharray="5 4"/>`);
    parts.push(`<line x1="20" y1="${bb.y}" x2="${W - 20}" y2="${bb.y}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="5 4"/>`);

    // Ground line
    parts.push(`<line x1="16" y1="${groundY}" x2="${W - 16}" y2="${groundY}" stroke="#78716c" stroke-width="1.8"/>`);
    parts.push(`<text x="24" y="${groundY + 14}" fill="#78716c" font-family="system-ui, sans-serif" font-size="9.5" font-weight="700" letter-spacing="0.06em">GROUND</text>`);

    // Realistic bicycle illustration anchored to Bike A's exact contact points
    parts.push(renderRealisticBike(fitA, sx, sy, scale, groundY, headAngle));

    // Bike B ghost overlay (aligned on BB for true fit comparison)
    let sadB = null;
    let levB = null;
    if (validB) {
      sadB = { x: sx(fitB.saddleX), y: sy(fitA.hC + fitB.saddleY) };
      levB = { x: sx(fitB.leverX), y: sy(fitA.hC + fitB.leverY) };
      parts.push(renderGhostOverlay(bb, sadB, levB, scale));
    }

    // Fit measurement triangle (with crisp white halo so lines pop over frame & spokes)
    parts.push(`<line x1="${bb.x}" y1="${bb.y}" x2="${levA.x}" y2="${levA.y}" stroke="#ffffff" stroke-width="4" stroke-opacity="0.7" stroke-dasharray="6 4"/>`);
    parts.push(`<line x1="${bb.x}" y1="${bb.y}" x2="${levA.x}" y2="${levA.y}" stroke="#5b4bdb" stroke-width="2" stroke-dasharray="6 4"/>`);

    parts.push(`<line x1="${bb.x}" y1="${bb.y}" x2="${sadA.x}" y2="${sadA.y}" stroke="#ffffff" stroke-width="5.5" stroke-opacity="0.82" stroke-linecap="round"/>`);
    parts.push(`<line x1="${bb.x}" y1="${bb.y}" x2="${sadA.x}" y2="${sadA.y}" stroke="#d95d24" stroke-width="2.8" stroke-linecap="round"/>`);

    parts.push(`<line x1="${sadA.x}" y1="${sadA.y}" x2="${levA.x}" y2="${levA.y}" stroke="#ffffff" stroke-width="5.5" stroke-opacity="0.82" stroke-linecap="round"/>`);
    parts.push(`<line x1="${sadA.x}" y1="${sadA.y}" x2="${levA.x}" y2="${levA.y}" stroke="#0f766e" stroke-width="2.8" stroke-linecap="round"/>`);

    // Dimension labels
    if (diagramMode === 'inputs') {
      parts.push(dimLine(bb.x, groundY, bb.x, bb.y, `2: ${formatLen(fitA.hC)}`, '#2f3e46', 14, 0, 'start', W));
      parts.push(dimLine(sadA.x, groundY, sadA.x, sadA.y, `3: ${formatLen(fitA.hS)}`, '#d95d24', -12, 0, 'end', W));
      parts.push(dimLine(levA.x, groundY, levA.x, levA.y, `5: ${formatLen(fitA.hL)}`, '#0f766e', 14, 0, 'start', W));
      parts.push(pillLabel((bb.x + sadA.x) / 2 - 12, (bb.y + sadA.y) / 2, `1: ${formatLen(fitA.dCS)}`, '#d95d24', 'end', '#ffffff', W));
      parts.push(pillLabel((sadA.x + levA.x) / 2, Math.min(sadA.y, levA.y) - 22, `4: ${formatLen(fitA.dSL)}`, '#0f766e', 'middle', '#ffffff', W));
    } else {
      const topSadY = Math.min(sadA.y, sadB ? sadB.y : sadA.y);
      parts.push(dimSpanH(sadA.x, bb.x, topSadY - 22, `Setback ${formatLen(fitA.setback)}`, '#d95d24', W));

      const topLevY = Math.min(levA.y, levB ? levB.y : levA.y);
      parts.push(dimSpanH(bb.x, levA.x, topLevY - 26, `Reach ${formatLen(fitA.leverX)}`, '#0f766e', W));

      const stackX = Math.max(levA.x, levB ? levB.x : levA.x) + 46;
      parts.push(dimLine(stackX, bb.y, stackX, levA.y, `Stack ${formatLen(fitA.leverY)}`, '#0f766e', 10, -40, 'start', W));
      parts.push(pillLabel((bb.x + sadA.x) / 2 - 14, (bb.y + sadA.y) / 2, `Y ${formatLen(fitA.saddleY)}`, '#d95d24', 'end', '#ffffff', W));
    }

    // Crank-to-lever check label (tucked cleanly inside the open front triangle, clear of the fork & logo)
    parts.push(pillLabel(bb.x + (levA.x - bb.x) * 0.52 - 10, bb.y + (levA.y - bb.y) * 0.52 - 22, `Check ${formatLen(fitA.crankToLever)}`, '#5b4bdb', 'end', '#ffffff', W));

    // Directional move arrows + compact delta callouts when comparing
    if (hasBanner && sadB && levB) {
      drawMoveArrow(parts, sadB, sadA);
      drawMoveArrow(parts, levB, levA);

      const sadMoveText = formatMoveBadge(advice.dSadY, advice.dSadX);
      const levMoveText = formatMoveBadge(advice.dLevY, advice.dLevX);

      parts.push(pillLabel(Math.min(sadA.x, sadB.x) - 24, (sadA.y + sadB.y) / 2 + 22, `Saddle: ${sadMoveText}`, '#be123c', 'end', '#fff1f2', W));
      parts.push(pillLabel(Math.max(levA.x, levB.x) + 24, (levA.y + levB.y) / 2 - 14, `Levers: ${levMoveText}`, '#be123c', 'start', '#fff1f2', W));
    }

    // Contact point pins (on top)
    parts.push(contactPin(bb.x, bb.y, '#1e293b', 6.2));
    parts.push(contactPin(sadA.x, sadA.y, '#d95d24', 5.4));
    parts.push(contactPin(levA.x, levA.y, '#0f766e', 5.4));

    parts.push(pillLabel(bb.x, bb.y + 28, 'BB (0,0)', '#1e293b', 'middle', '#ffffff', W, 9.5));
    parts.push(`<text x="${sadA.x - 10}" y="${sadA.y - 10}" text-anchor="end" fill="#d95d24" font-family="system-ui, sans-serif" font-size="9.5" font-weight="800" stroke="#ffffff" stroke-width="2.5" paint-order="stroke">80 mm</text>`);

    // Embedded adjustment summary banner at bottom of SVG
    if (hasBanner) {
      const by = plotH + 1;
      const boxW = (W - 44) / 2;
      parts.push(`
        <rect x="0" y="${by}" width="${W}" height="${bannerH - 1}" fill="#ffffff"/>
        <line x1="0" y1="${by}" x2="${W}" y2="${by}" stroke="#e2dfd7" stroke-width="1"/>

        <rect x="16" y="${by + 13}" width="${boxW}" height="52" rx="8" fill="#fdf3ee" stroke="#d95d24" stroke-opacity="0.32"/>
        <circle cx="34" cy="${by + 39}" r="10" fill="#d95d24" fill-opacity="0.14"/>
        <path d="M29 ${by + 39} H39" stroke="#d95d24" stroke-width="2.6" stroke-linecap="round"/>
        <text x="52" y="${by + 32}" fill="#c24e19" font-family="system-ui, sans-serif" font-size="9.8" font-weight="800" letter-spacing="0.04em">SADDLE ADJUSTMENT</text>
        <text x="52" y="${by + 51}" fill="#1c1d1f" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700">${escapeHtml(truncate(advice.saddleSentence, 54))}</text>

        <rect x="${28 + boxW}" y="${by + 13}" width="${boxW}" height="52" rx="8" fill="#eef8f6" stroke="#0f766e" stroke-opacity="0.32"/>
        <circle cx="${46 + boxW}" cy="${by + 39}" r="10" fill="#0f766e" fill-opacity="0.14"/>
        <path d="M${41 + boxW} ${by + 38} H${48 + boxW} C${51 + boxW} ${by + 38} ${51 + boxW} ${by + 43} ${47.5 + boxW} ${by + 43}" stroke="#0f766e" stroke-width="2.1" stroke-linecap="round" fill="none"/>
        <text x="${64 + boxW}" y="${by + 32}" fill="#0c625b" font-family="system-ui, sans-serif" font-size="9.8" font-weight="800" letter-spacing="0.04em">STEM &amp; SPACERS (BEST MATCH)</text>
        <text x="${64 + boxW}" y="${by + 51}" fill="#1c1d1f" font-family="system-ui, sans-serif" font-size="11.5" font-weight="700">${escapeHtml(truncate(advice.topStemShort, 54))}</text>
      `);
    }

    svg.innerHTML = parts.join('');
  }

  function renderRealisticBike(fit, sx, sy, scale, groundY) {
    // Lauf Seigla (studio side-profile proportions):
    // 700x45-50c gravel tires, 425 mm chainstay, 70.5° head angle,
    // straight painted fork leg + black trailing-link Grit 3rd Gen leaf-spring assembly,
    // smooth carbon fillets, dropped thin seatstays, black chainstay protector,
    // iconic pink finish with dark plum downtube band & leaf mark.
    const wheelRmm = Math.max(354, fit.hC + 44);
    const wheelR = wheelRmm * scale;
    const wheelY = groundY - wheelR;

    const bbX = sx(0);
    const bbY = sy(fit.hC);
    const sadX = sx(fit.saddleX);
    const sadY = sy(fit.hS);
    const levX = sx(fit.leverX);
    const levY = sy(fit.hL);

    // Seigla 425 mm rear center
    const rearX = sx(-425);

    // Cockpit geometry working back from the exact lever hood point (Smoothie bar + short stem)
    const headAngleDeg = 70.5;
    const ha = deg2rad(headAngleDeg);
    const cosH = Math.cos(ha);
    const sinH = Math.sin(ha);

    const barMmX = fit.leverX - 80;
    const barMmY = fit.hL - 10;
    const stemPhi = deg2rad(90 - headAngleDeg - 6);
    const stemMmLen = 80;
    const stemTopMmX = barMmX - stemMmLen * Math.cos(stemPhi);
    const stemTopMmY = barMmY - stemMmLen * Math.sin(stemPhi);

    // Head tube along steerer axis (down and forward)
    const spacerMm = 18;
    const htTopMmX = stemTopMmX + spacerMm * cosH;
    const htTopMmY = stemTopMmY - spacerMm * sinH;
    const targetCrownY = wheelRmm + 392; // ~415 mm Grit 3rd Gen sagged A2C
    const maxHtLen = Math.max(95, (htTopMmY - (wheelRmm + 120)) / sinH);
    const desiredHtLen = (htTopMmY - targetCrownY) / sinH;
    const htLenMm = Math.max(95, Math.min(200, Math.min(maxHtLen, Math.max(125, desiredHtLen))));
    const htBotMmX = htTopMmX + htLenMm * cosH;
    const htBotMmY = Math.max(wheelRmm + 120, htTopMmY - htLenMm * sinH);

    // Front axle (steerer projection + ~45 mm fork offset)
    const tFork = Math.max(0, (htBotMmY - wheelRmm) / sinH);
    const frontMmX = Math.max(430, htBotMmX + tFork * cosH + 45);
    const frontX = sx(frontMmX);

    // Seat tube (~74% up from BB toward saddle rails for Seigla's gentle ~5° top tube slope)
    // + signature dropped ultra-thin seatstays joining ~70% up the seat tube.
    const railClampMmX = fit.saddleX;
    const railClampMmY = fit.hS - 28;
    const stRatio = 0.74;
    const stTopX = sx(railClampMmX * stRatio);
    const stTopY = sy(fit.hC + (railClampMmY - fit.hC) * stRatio);
    const stStayX = sx(railClampMmX * (stRatio * 0.70));
    const stStayY = sy(fit.hC + (railClampMmY - fit.hC) * (stRatio * 0.70));

    const stemTopX = sx(stemTopMmX);
    const stemTopY = sy(stemTopMmY);
    const barX = sx(barMmX);
    const barY = sy(barMmY);
    const htTopX = sx(htTopMmX);
    const htTopY = sy(htTopMmY);
    const htBotX = sx(htBotMmX);
    const htBotY = sy(htBotMmY);

    // Smooth junctions at head tube
    const dtEndX = htBotX - (htBotX - htTopX) * 0.16;
    const dtEndY = htBotY - (htBotY - htTopY) * 0.16;
    const ttEndX = htTopX + (htBotX - htTopX) * 0.16;
    const ttEndY = htTopY + (htBotY - htTopY) * 0.16;

    // Tube geometry vectors
    const dtAngle = Math.atan2(dtEndY - bbY, dtEndX - bbX);
    const dtNx = -Math.sin(dtAngle);
    const dtNy = Math.cos(dtAngle);
    const dtHalfBB = Math.max(4.0, 27 * scale);
    const dtHalfHT = Math.max(3.8, 25 * scale);

    // Down tube with Seigla's subtle flared organic fillet near the BB & head tube
    const dtBandT1 = 0.60;
    const dtBandT2 = 0.74;
    const dtPt = (t, off) => [
      bbX + (dtEndX - bbX) * t + dtNx * off,
      bbY + (dtEndY - bbY) * t + dtNy * off,
    ];
    const [b1x, b1y] = dtPt(dtBandT1, dtHalfBB * (1 - dtBandT1) + dtHalfHT * dtBandT1);
    const [b2x, b2y] = dtPt(dtBandT2, dtHalfBB * (1 - dtBandT2) + dtHalfHT * dtBandT2);
    const [b3x, b3y] = dtPt(dtBandT2 - 0.03, -(dtHalfBB * (1 - dtBandT2) + dtHalfHT * dtBandT2));
    const [b4x, b4y] = dtPt(dtBandT1 - 0.03, -(dtHalfBB * (1 - dtBandT1) + dtHalfHT * dtBandT1));
    const [leafX, leafY] = dtPt(0.66, 0);
    const dtDeg = dtAngle * (180 / Math.PI);

    const ttAngle = Math.atan2(ttEndY - stTopY, ttEndX - stTopX);
    const ttNx = -Math.sin(ttAngle);
    const ttNy = Math.cos(ttAngle);
    const ttHalfST = Math.max(2.0, 12.5 * scale);
    const ttHalfHT = Math.max(2.9, 19 * scale);

    // Tiny bento-box top-tube bolts near head tube & down-tube bottle bolts
    const bolt1X = stTopX + (ttEndX - stTopX) * 0.68 - ttNx * (ttHalfST + 3.5 * scale);
    const bolt1Y = stTopY + (ttEndY - stTopY) * 0.68 - ttNy * (ttHalfST + 3.5 * scale);
    const bolt2X = stTopX + (ttEndX - stTopX) * 0.80 - ttNx * (ttHalfHT + 1.5 * scale);
    const bolt2Y = stTopY + (ttEndY - stTopY) * 0.80 - ttNy * (ttHalfHT + 1.5 * scale);
    const [db1x, db1y] = dtPt(0.30, -(dtHalfBB + 3 * scale));
    const [db2x, db2y] = dtPt(0.44, -(dtHalfBB + 2 * scale));

    // Chainstay + sleek black protector along middle ~58%
    const csAngle = Math.atan2(wheelY - bbY, rearX - bbX);
    const csNx = -Math.sin(csAngle);
    const csNy = Math.cos(csAngle);
    const csHalfBB = Math.max(2.8, 18 * scale);
    const csHalfAx = Math.max(1.5, 9 * scale);
    const csPt = (t, off) => [
      bbX + (rearX - bbX) * t + csNx * off,
      bbY + (wheelY - bbY) * t + csNy * off,
    ];
    const [cp1x, cp1y] = csPt(0.24, csHalfBB * 0.76 + csHalfAx * 0.24 + 0.6);
    const [cp2x, cp2y] = csPt(0.78, csHalfBB * 0.22 + csHalfAx * 0.78 + 0.6);
    const [cp3x, cp3y] = csPt(0.78, -(csHalfBB * 0.22 + csHalfAx * 0.78 + 0.6));
    const [cp4x, cp4y] = csPt(0.24, -(csHalfBB * 0.76 + csHalfAx * 0.24 + 0.6));

    // Seatstay subtle kink notch right near seat tube
    const stMidX = rearX + (stStayX - rearX) * 0.90;
    const stMidY = wheelY + (stStayY - wheelY) * 0.90 + 2 * scale;

    // Seat tube vertical tiny "lauf" text position just below seatstay junction
    const stTextX = bbX + (stStayX - bbX) * 0.86;
    const stTextY = bbY + (stStayY - bbY) * 0.86;
    const stDeg = Math.atan2(bbY - stTopY, bbX - stTopX) * (180 / Math.PI);

    // Drivetrain: SRAM Force 1x + wide-range 10-52T silver Eagle cassette
    const ringR = 80 * scale;
    const cassR = wheelR * 0.245;
    const crankLen = 172 * scale;
    const crankAng = deg2rad(10); // sleek near-horizontal 3:30 crank pose like studio photo
    const pedalX = bbX + crankLen * Math.cos(crankAng);
    const pedalY = bbY + crankLen * Math.sin(crankAng);

    // Authentic Lauf Seigla Pink ("Fabulous Pink") + deep plum diagonal band
    const pinkMain = '#df4896';
    const pinkDark = '#b82f76';
    const pinkHi = '#f69ac9';
    const plumBand = '#3c1444';

    return `
      <g class="realistic-bike">
        <!-- Soft studio ground shadow spanning between tires -->
        <ellipse cx="${(rearX + frontX) / 2}" cy="${groundY + 2}" rx="${(frontX - rearX) * 0.56}" ry="${Math.max(4.5, wheelR * 0.065)}" fill="url(#tireShadow)" opacity="0.65"/>
        <ellipse cx="${rearX}" cy="${groundY + 1}" rx="${wheelR * 0.42}" ry="${Math.max(3.5, wheelR * 0.05)}" fill="url(#tireShadow)"/>
        <ellipse cx="${frontX}" cy="${groundY + 1}" rx="${wheelR * 0.42}" ry="${Math.max(3.5, wheelR * 0.05)}" fill="url(#tireShadow)"/>

        <!-- Wide Gravel Wheels (Goodyear Connector + deep gloss-black e*thirteen rims) -->
        <g opacity="0.82">
          ${renderWheel(rearX, wheelY, wheelR, true)}
          ${renderWheel(frontX, wheelY, wheelR, false)}
        </g>

        <!-- Chain & SRAM AXS Rear Derailleur -->
        <g stroke="#4b5563" stroke-width="${Math.max(1.1, 3.0 * scale)}" opacity="0.68" stroke-linecap="round">
          <line x1="${rearX}" y1="${wheelY - cassR}" x2="${bbX}" y2="${bbY - ringR}"/>
          <line x1="${rearX - 18 * scale}" y1="${wheelY + cassR + 58 * scale}" x2="${bbX}" y2="${bbY + ringR}"/>
        </g>
        <g opacity="0.88" stroke="#14171d" stroke-linecap="round" stroke-linejoin="round">
          <!-- AXS battery pod & body -->
          <rect x="${rearX - 24 * scale}" y="${wheelY + 24 * scale}" width="${22 * scale}" height="${16 * scale}" rx="${3 * scale}" fill="#1f242c"/>
          <path d="M${rearX + 2 * scale} ${wheelY + 10 * scale} L${rearX + 8 * scale} ${wheelY + cassR + 14 * scale} L${rearX - 20 * scale} ${wheelY + cassR + 60 * scale}"
                fill="none" stroke-width="${Math.max(2.3, 13 * scale)}"/>
          <circle cx="${rearX + 6 * scale}" cy="${wheelY + cassR + 16 * scale}" r="${Math.max(2.0, 11 * scale)}" fill="#2d333d"/>
          <circle cx="${rearX - 20 * scale}" cy="${wheelY + cassR + 60 * scale}" r="${Math.max(2.3, 13 * scale)}" fill="#2d333d"/>
        </g>

        <!-- Sweeping front hydraulic brake hose behind fork -->
        <path d="M${barX + 18 * scale} ${barY + 16 * scale} C${htTopX + 82 * scale} ${htTopY + 34 * scale}, ${frontX - 66 * scale} ${wheelY - 220 * scale}, ${frontX - 118 * scale} ${wheelY - 98 * scale}"
              fill="none" stroke="#14171d" stroke-width="${Math.max(0.85, 3.2 * scale)}" opacity="0.76"/>

        <!-- Lauf Seigla Carbon Frame (Pink with dark plum downtube band) -->
        <g stroke-linecap="round" stroke-linejoin="round" opacity="0.90">
          <!-- Rear flat-mount disc caliper -->
          <rect x="${rearX + 36 * scale}" y="${wheelY - 22 * scale}" width="${26 * scale}" height="${15 * scale}" rx="${3 * scale}" fill="#181c22"/>

          <!-- Tapered chainstay + black protector strip -->
          <polygon points="${bbX + csNx * csHalfBB},${bbY + csNy * csHalfBB} ${rearX + csNx * csHalfAx},${wheelY + csNy * csHalfAx} ${rearX - csNx * csHalfAx},${wheelY - csNy * csHalfAx} ${bbX - csNx * csHalfBB},${bbY - csNy * csHalfBB}"
                   fill="${pinkMain}" stroke="${pinkDark}" stroke-width="0.6"/>
          <polygon points="${cp1x},${cp1y} ${cp2x},${cp2y} ${cp3x},${cp3y} ${cp4x},${cp4y}"
                   fill="#1c1f26" stroke="#111318" stroke-width="0.4"/>

          <!-- Signature thin dropped seatstay with crisp junction -->
          <path d="M${rearX} ${wheelY} L${stMidX} ${stMidY} L${stStayX} ${stStayY}"
                fill="none" stroke="${pinkMain}" stroke-width="${Math.max(1.8, 10 * scale)}"/>
          <path d="M${rearX} ${wheelY - 0.7} L${stMidX} ${stMidY - 0.7} L${stStayX} ${stStayY - 0.7}"
                fill="none" stroke="${pinkHi}" stroke-width="${Math.max(0.55, 2.8 * scale)}" opacity="0.65"/>

          <!-- Round black carbon seatpost -->
          <line x1="${stTopX}" y1="${stTopY}" x2="${sadX}" y2="${sadY + 26 * scale}" stroke="#16181e" stroke-width="${Math.max(3.0, 18.5 * scale)}"/>
          <line x1="${stTopX}" y1="${stTopY}" x2="${sadX}" y2="${sadY + 26 * scale}" stroke="#6b7280" stroke-width="${Math.max(0.65, 3 * scale)}" opacity="0.45"/>

          <!-- Seat tube (flared cleanly into BB, slim above) -->
          <line x1="${bbX}" y1="${bbY}" x2="${stTopX}" y2="${stTopY}" stroke="${pinkMain}" stroke-width="${Math.max(4.4, 27 * scale)}"/>
          <line x1="${bbX + 1.1}" y1="${bbY}" x2="${stTopX + 1.1}" y2="${stTopY}" stroke="${pinkHi}" stroke-width="${Math.max(0.7, 3.4 * scale)}" opacity="0.5"/>
          <!-- Smooth BB-to-seat-tube flare & seatstay fillet -->
          <circle cx="${stStayX}" cy="${stStayY}" r="${Math.max(2.6, 16 * scale)}" fill="${pinkMain}"/>
          <circle cx="${stTopX}" cy="${stTopY}" r="${Math.max(2.9, 18 * scale)}" fill="#16181e"/>
          <!-- Tiny dark "lauf" text vertically on seat tube -->
          <text x="${stTextX + 1 * scale}" y="${stTextY}" text-anchor="middle"
                transform="rotate(${stDeg.toFixed(1)} ${stTextX.toFixed(1)} ${stTextY.toFixed(1)})"
                fill="${plumBand}" fill-opacity="0.72" font-family="system-ui, -apple-system, sans-serif"
                font-size="${Math.max(4.2, 16 * scale)}" font-weight="800" letter-spacing="0.06em">lauf</text>

          <!-- Down tube -->
          <polygon points="${bbX + dtNx * dtHalfBB},${bbY + dtNy * dtHalfBB} ${dtEndX + dtNx * dtHalfHT},${dtEndY + dtNy * dtHalfHT} ${dtEndX - dtNx * dtHalfHT},${dtEndY - dtNy * dtHalfHT} ${bbX - dtNx * dtHalfBB},${bbY - dtNy * dtHalfBB}"
                   fill="${pinkMain}" stroke="${pinkDark}" stroke-width="0.6"/>
          <line x1="${bbX - dtNx * dtHalfBB * 0.72}" y1="${bbY - dtNy * dtHalfBB * 0.72}" x2="${dtEndX - dtNx * dtHalfHT * 0.72}" y2="${dtEndY - dtNy * dtHalfHT * 0.72}"
                stroke="${pinkHi}" stroke-width="${Math.max(0.95, 4.6 * scale)}" opacity="0.6"/>
          <!-- Signature dark plum diagonal band + pink Lauf leaf mark -->
          <polygon points="${b1x},${b1y} ${b2x},${b2y} ${b3x},${b3y} ${b4x},${b4y}" fill="${plumBand}"/>
          <g transform="translate(${leafX.toFixed(1)} ${leafY.toFixed(1)}) rotate(${(dtDeg - 8).toFixed(1)}) scale(${Math.max(0.22, 1.05 * scale).toFixed(3)})">
            <path d="M-12 6 C-4 -10, 10 -12, 14 -6 C10 6, -2 12, -12 6 Z M-12 6 L10 -5" fill="none" stroke="${pinkMain}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          </g>

          <!-- Sleek tapered top tube -->
          <polygon points="${stTopX + ttNx * ttHalfST},${stTopY + ttNy * ttHalfST} ${ttEndX + ttNx * ttHalfHT},${ttEndY + ttNy * ttHalfHT} ${ttEndX - ttNx * ttHalfHT},${ttEndY - ttNy * ttHalfHT} ${stTopX - ttNx * ttHalfST},${stTopY - ttNy * ttHalfST}"
                   fill="${pinkMain}" stroke="${pinkDark}" stroke-width="0.55"/>
          <line x1="${stTopX - ttNx * ttHalfST * 0.75}" y1="${stTopY - ttNy * ttHalfST * 0.75}" x2="${ttEndX - ttNx * ttHalfHT * 0.75}" y2="${ttEndY - ttNy * ttHalfHT * 0.75}"
                stroke="${pinkHi}" stroke-width="${Math.max(0.85, 4 * scale)}" opacity="0.62"/>

          <!-- Smooth BB shell fillet & head tube fillet -->
          <circle cx="${bbX}" cy="${bbY}" r="${Math.max(5.2, 33 * scale)}" fill="${pinkMain}" stroke="${pinkDark}" stroke-width="0.6"/>
          <path d="M${ttEndX - 18 * scale} ${ttEndY + 12 * scale} Q${ttEndX + 10 * scale} ${ttEndY + 16 * scale} ${dtEndX - 16 * scale} ${dtEndY - 12 * scale} L${htBotX} ${htBotY} L${htTopX} ${htTopY} Z"
                fill="${pinkMain}"/>

          <!-- Tiny bento-box & bottle mount bolts -->
          <circle cx="${bolt1X}" cy="${bolt1Y}" r="${Math.max(0.9, 3.8 * scale)}" fill="#262930"/>
          <circle cx="${bolt2X}" cy="${bolt2Y}" r="${Math.max(0.9, 3.8 * scale)}" fill="#262930"/>
          <circle cx="${db1x}" cy="${db1y}" r="${Math.max(0.9, 3.8 * scale)}" fill="#262930"/>
          <circle cx="${db2x}" cy="${db2y}" r="${Math.max(0.9, 3.8 * scale)}" fill="#262930"/>

          <!-- Steerer spacers & painted head tube -->
          <line x1="${stemTopX}" y1="${stemTopY}" x2="${htTopX}" y2="${htTopY}" stroke="#1c1f26" stroke-width="${Math.max(4.0, 26 * scale)}"/>
          <line x1="${htTopX}" y1="${htTopY}" x2="${htBotX}" y2="${htBotY}" stroke="${pinkMain}" stroke-width="${Math.max(6.2, 41 * scale)}"/>
          <line x1="${htTopX + 1.5}" y1="${htTopY}" x2="${htBotX + 1.5}" y2="${htBotY}" stroke="${pinkHi}" stroke-width="${Math.max(0.9, 4.4 * scale)}" opacity="0.55"/>
          <circle cx="${htTopX}" cy="${htTopY}" r="${Math.max(3.1, 20 * scale)}" fill="#16181e"/>
          <circle cx="${htBotX}" cy="${htBotY}" r="${Math.max(3.2, 21 * scale)}" fill="${pinkDark}"/>

          <!-- Short black Seigla stem -->
          <line x1="${stemTopX}" y1="${stemTopY}" x2="${barX}" y2="${barY}" stroke="#14171d" stroke-width="${Math.max(3.8, 24 * scale)}"/>
          <circle cx="${stemTopX}" cy="${stemTopY}" r="${Math.max(2.2, 14 * scale)}" fill="#2d333d"/>
          <circle cx="${barX}" cy="${barY}" r="${Math.max(2.8, 18 * scale)}" fill="#14171d"/>
        </g>

        <!-- Authentic Lauf Grit 3rd Gen Fork (straight pink leg + black trailing-link leaf springs) -->
        ${renderLaufGritFork(htBotX, htBotY, frontX, wheelY, scale, pinkMain, pinkDark, pinkHi, plumBand)}

        <!-- SRAM Force 1x Chainring & Crank -->
        <g opacity="0.88">
          <circle cx="${bbX}" cy="${bbY}" r="${ringR}" fill="none" stroke="#181b22" stroke-width="${Math.max(2.2, 12 * scale)}"/>
          <circle cx="${bbX}" cy="${bbY}" r="${ringR * 0.88}" fill="none" stroke="#9ca3af" stroke-width="${Math.max(0.9, 4.5 * scale)}" stroke-dasharray="${Math.max(3.5, 18 * scale)} ${Math.max(2.5, 12 * scale)}"/>
          <g stroke="#181b22" stroke-width="${Math.max(2.0, 12 * scale)}" stroke-linecap="round">
            <line x1="${bbX}" y1="${bbY}" x2="${bbX + ringR * 0.88}" y2="${bbY - ringR * 0.20}"/>
            <line x1="${bbX}" y1="${bbY}" x2="${bbX - ringR * 0.20}" y2="${bbY - ringR * 0.88}"/>
            <line x1="${bbX}" y1="${bbY}" x2="${bbX - ringR * 0.88}" y2="${bbY + ringR * 0.20}"/>
            <line x1="${bbX}" y1="${bbY}" x2="${bbX + ringR * 0.20}" y2="${bbY + ringR * 0.88}"/>
          </g>
          <circle cx="${bbX}" cy="${bbY}" r="${Math.max(3.2, 20 * scale)}" fill="#181b22"/>
          <!-- Sleek black SRAM Force carbon crank arm -->
          <line x1="${bbX}" y1="${bbY}" x2="${pedalX}" y2="${pedalY}" stroke="#14171d" stroke-width="${Math.max(3.8, 25 * scale)}" stroke-linecap="round"/>
          <line x1="${bbX}" y1="${bbY}" x2="${pedalX}" y2="${pedalY}" stroke="#6b7280" stroke-width="${Math.max(0.75, 3.8 * scale)}" stroke-linecap="round" opacity="0.45"/>
          <circle cx="${pedalX}" cy="${pedalY}" r="${Math.max(1.4, 7 * scale)}" fill="#9ca3af"/>
        </g>

        <!-- Realistic Black Saddle & Lauf Smoothie Drop Handlebar + SRAM AXS Hood -->
        ${renderSaddle(sadX, sadY, scale, false)}
        ${renderDropBar(levX, levY, barX, barY, scale, false)}
      </g>
    `;
  }

  function renderLaufGritFork(crownX, crownY, axleX, axleY, s, pinkMain, pinkDark, pinkHi, plumBand) {
    // High-precision trace of the Lauf Grit 3rd Gen fork (mm-scaled relative to axle = 0,0):
    // - Smoothly curved, tapered pink carbon leg with glossy cylindrical gradient and squared tip.
    // - Crisp 160 mm silver-grey brake rotor (r = 80 mm) behind the open parallelogram window.
    // - Two widely separated, strictly parallel 3-blade S2 fiberglass leaf-spring stacks
    //   angling down-and-back perpendicular to the leg, with distinct open gaps between blades.
    // - Sleek, slim matte-black sculpted trailing-link carrier with concave upper sweep,
    //   forward axle collar, and distinctive arched lower cutout into the squared bottom lug.
    const tipX = axleX + 54 * s;
    const tipY = axleY + 34 * s;

    // Strictly parallel upper & lower 3-blade leaf-spring stacks (dx = -76, dy = +52)
    const uFrontX = axleX - 44 * s;
    const uFrontY = axleY - 146 * s;
    const uRearX = axleX - 120 * s;
    const uRearY = axleY - 94 * s;

    const lFrontX = axleX + 40 * s;
    const lFrontY = axleY + 24 * s;
    const lRearX = axleX - 36 * s;
    const lRearY = axleY + 76 * s;

    // Smooth continuous convex Bezier pink fork leg (zero polygon kink)
    const cFrontX = crownX + (tipX - crownX) * 0.56 + 18 * s;
    const cFrontY = crownY + (tipY - crownY) * 0.50 - 8 * s;
    const cBackX = crownX + (tipX - crownX) * 0.54 - 22 * s;
    const cBackY = crownY + (tipY - crownY) * 0.54 + 14 * s;

    const pinkLegPath = `
      M ${crownX - 28 * s} ${crownY + 12 * s}
      C ${crownX - 22 * s} ${crownY - 10 * s}, ${crownX + 10 * s} ${crownY - 14 * s}, ${crownX + 28 * s} ${crownY + 2 * s}
      Q ${cFrontX} ${cFrontY}, ${tipX + 16 * s} ${tipY - 12 * s}
      L ${tipX - 12 * s} ${tipY + 10 * s}
      Q ${cBackX} ${cBackY}, ${crownX - 28 * s} ${crownY + 12 * s}
      Z
    `;

    // 3 distinct crisp parallel black S2 leaf-spring blades (no blurred overlapping halos)
    const leafStack = (x1, y1, x2, y2) => {
      const ang = Math.atan2(y2 - y1, x2 - x1);
      const pnx = -Math.sin(ang);
      const pny = Math.cos(ang);
      const gap = Math.max(2.15, 9.8 * s);
      const bladeW = Math.max(0.8, 3.0 * s);
      const bandW = gap * 2 + bladeW + 1.2;
      const blades = [-1, 0, 1]
        .map((k) => {
          const ox = pnx * gap * k;
          const oy = pny * gap * k;
          return `<line x1="${x1 + ox}" y1="${y1 + oy}" x2="${x2 + ox}" y2="${y2 + oy}" stroke="#12151b" stroke-width="${bladeW}" stroke-linecap="butt"/>`;
        })
        .join('');
      return `
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#f7f5f0" stroke-width="${bandW}" stroke-opacity="0.88" stroke-linecap="butt"/>
        ${blades}
      `;
    };

    // Realistic 160 mm front disc brake rotor (r = 80 mm) behind the trailing link
    const rOut = 80 * s;
    const rIn = 60 * s;
    const rotorArms = [0, 1, 2, 3, 4, 5]
      .map((i) => {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        return `<line x1="${axleX + 18 * s * Math.cos(a)}" y1="${axleY + 18 * s * Math.sin(a)}" x2="${axleX + rIn * Math.cos(a + 0.25)}" y2="${axleY + rIn * Math.sin(a + 0.25)}" stroke="#9ca3af" stroke-width="${Math.max(1.2, 5.5 * s)}" stroke-linecap="round"/>`;
      })
      .join('');

    // Sleek, slim sculpted matte-black trailing-link carrier (matches grit_crop.png arch & lugs)
    const linkPath = `
      M ${uRearX - 18 * s} ${uRearY - 4 * s}
      C ${uRearX - 10 * s} ${uRearY - 14 * s}, ${uRearX + 2 * s} ${uRearY - 12 * s}, ${uRearX + 8 * s} ${uRearY}
      C ${axleX - 96 * s} ${axleY - 56 * s}, ${axleX - 68 * s} ${axleY - 24 * s}, ${axleX - 24 * s} ${axleY - 18 * s}
      L ${axleX + 6 * s} ${axleY - 16 * s}
      C ${axleX + 22 * s} ${axleY - 12 * s}, ${axleX + 22 * s} ${axleY + 16 * s}, ${axleX + 4 * s} ${axleY + 18 * s}
      L ${axleX - 18 * s} ${axleY + 20 * s}
      C ${axleX - 42 * s} ${axleY + 22 * s}, ${axleX - 54 * s} ${axleY + 38 * s}, ${axleX - 48 * s} ${axleY + 60 * s}
      L ${lRearX + 2 * s} ${lRearY + 12 * s}
      C ${lRearX - 4 * s} ${lRearY + 22 * s}, ${lRearX - 18 * s} ${lRearY + 22 * s}, ${lRearX - 26 * s} ${lRearY + 10 * s}
      L ${axleX - 68 * s} ${axleY + 58 * s}
      C ${axleX - 76 * s} ${axleY + 46 * s}, ${axleX - 72 * s} ${axleY + 30 * s}, ${axleX - 68 * s} ${axleY + 16 * s}
      C ${axleX - 88 * s} ${axleY - 12 * s}, ${axleX - 108 * s} ${axleY - 46 * s}, ${uRearX - 18 * s} ${uRearY - 4 * s}
      Z
    `;

    const legAng = Math.atan2(tipY - cFrontY, tipX - cFrontX);
    const legDeg = legAng * (180 / Math.PI);
    const logoX = axleX + 26 * s;
    const logoY = axleY - 16 * s;

    return `
      <g class="lauf-grit-fork" opacity="0.96">
        <!-- Crisp 160 mm silver front brake rotor visible inside the parallelogram window -->
        <g opacity="0.68">
          ${rotorArms}
          <circle cx="${axleX}" cy="${axleY}" r="${rOut}" fill="none" stroke="#8b93a0" stroke-width="${Math.max(1.8, 9 * s)}"/>
          <circle cx="${axleX}" cy="${axleY}" r="${rOut}" fill="none" stroke="#e5e7eb" stroke-width="${Math.max(0.7, 3 * s)}" stroke-dasharray="3 2.5"/>
          <circle cx="${axleX}" cy="${axleY}" r="${rIn}" fill="none" stroke="#9ca3af" stroke-width="${Math.max(0.8, 3 * s)}"/>
        </g>

        <!-- Upper & lower 3-blade S2 leaf-spring stacks with crisp distinct gaps -->
        ${leafStack(uFrontX, uFrontY, uRearX, uRearY)}
        ${leafStack(lFrontX, lFrontY, lRearX, lRearY)}

        <!-- Flat-mount disc brake caliper peeking behind the trailing link -->
        <path d="M${axleX - 102 * s} ${axleY - 34 * s} L${axleX - 84 * s} ${axleY - 26 * s} L${axleX - 78 * s} ${axleY + 24 * s} L${axleX - 96 * s} ${axleY + 18 * s} L${axleX - 106 * s} ${axleY - 6 * s} Z"
              fill="#111318" stroke="#000000" stroke-width="0.6" stroke-linejoin="round"/>
        <circle cx="${axleX - 96 * s}" cy="${axleY - 10 * s}" r="${Math.max(1.0, 5 * s)}" fill="#374151"/>
        <circle cx="${axleX - 92 * s}" cy="${axleY + 10 * s}" r="${Math.max(1.0, 5 * s)}" fill="#374151"/>

        <!-- Sleek matte-black sculpted trailing-link carbon carrier -->
        <path d="${linkPath}" fill="#22252c" stroke="#0e1015" stroke-width="0.95" stroke-linejoin="round"/>
        <!-- Subtle satin carbon highlight along upper spine -->
        <path d="M${uRearX - 8 * s} ${uRearY + 4 * s} C${axleX - 100 * s} ${axleY - 38 * s}, ${axleX - 78 * s} ${axleY - 8 * s}, ${axleX - 58 * s} ${axleY + 12 * s}"
              fill="none" stroke="#6b7280" stroke-width="${Math.max(0.7, 3.2 * s)}" stroke-linecap="round" opacity="0.5"/>
        <!-- Tiny metallic upper lug cap -->
        <circle cx="${uRearX - 8 * s}" cy="${uRearY - 6 * s}" r="${Math.max(1.3, 6.5 * s)}" fill="#64748b" stroke="#111318" stroke-width="0.5"/>

        <!-- Stepped matte-black inner axle-clearance pocket on back edge of pink leg -->
        <path d="M${axleX - 10 * s} ${axleY - 56 * s} L${axleX + 6 * s} ${axleY - 46 * s} L${axleX + 14 * s} ${axleY - 22 * s} L${axleX} ${axleY - 28 * s} Z"
              fill="#181b22"/>

        <!-- Smoothly curved pink main carbon fork leg with 3D cylindrical shading -->
        <path d="${pinkLegPath}" fill="url(#pinkLegGrad)" stroke="${pinkDark}" stroke-width="0.7" stroke-linejoin="round"/>
        <!-- Crisp specular edge highlight along leading curve -->
        <path d="M${crownX + 14 * s} ${crownY + 8 * s} Q${cFrontX - 6 * s} ${cFrontY + 2 * s}, ${tipX + 9 * s} ${tipY - 6 * s}"
              fill="none" stroke="#fce7f3" stroke-width="${Math.max(0.85, 3.8 * s)}" stroke-linecap="round" opacity="0.6"/>
        <!-- Dark plum "lauf" wordmark near tip of pink fork leg -->
        <text x="${logoX}" y="${logoY}" text-anchor="middle"
              transform="rotate(${legDeg.toFixed(1)} ${logoX.toFixed(1)} ${logoY.toFixed(1)})"
              fill="${plumBand}" fill-opacity="0.88" font-family="system-ui, -apple-system, sans-serif"
              font-size="${Math.max(4.0, 18 * s)}" font-weight="800" letter-spacing="0.06em">lauf</text>

        <!-- Thru-axle bolt with crisp silver collar -->
        <circle cx="${axleX}" cy="${axleY}" r="${Math.max(2.5, 13.5 * s)}" fill="#14171d" stroke="#d1d5db" stroke-width="${Math.max(0.75, 3.0 * s)}"/>
        <circle cx="${axleX}" cy="${axleY}" r="${Math.max(1.0, 5.2 * s)}" fill="#6b7280"/>
      </g>
    `;
  }

  function scaleFrom(s) {
    return s;
  }

  function renderWheel(cx, cy, r, isRear) {
    // Beefy 700x45-50c gravel tire on deep-section carbon rim
    const tireW = Math.max(4.6, r * 0.122);
    const rimW = Math.max(2.6, r * 0.082);
    const rimR = r - tireW * 0.88 - rimW * 0.3;
    const innerRimR = rimR - rimW * 0.65;
    const hubR = Math.max(3.2, r * 0.088);
    const rotorR = Math.max(6.5, r * 0.23);

    const spokes = [];
    const count = 20;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const x1 = cx + hubR * Math.cos(a + 0.16);
      const y1 = cy + hubR * Math.sin(a + 0.16);
      const x2 = cx + innerRimR * Math.cos(a);
      const y2 = cy + innerRimR * Math.sin(a);
      spokes.push(`<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}"/>`);
    }

    // Wide-range gravel 10-52T rear cassette
    const cassette = isRear
      ? `<circle cx="${cx}" cy="${cy}" r="${Math.max(7.2, r * 0.235)}" fill="#cbd5e1" fill-opacity="0.85" stroke="#475569" stroke-width="1.3" stroke-dasharray="2.6 1.2"/>
         <circle cx="${cx}" cy="${cy}" r="${Math.max(5.5, r * 0.18)}" fill="#94a3b8" fill-opacity="0.45" stroke="#475569" stroke-width="1"/>
         <circle cx="${cx}" cy="${cy}" r="${Math.max(3.9, r * 0.13)}" fill="none" stroke="#334155" stroke-width="1"/>`
      : '';

    return `
      <g>
        <!-- Spokes -->
        <g stroke="#64748b" stroke-width="0.7" opacity="0.52">${spokes.join('')}</g>
        <!-- Subtle gravel tread outer edge -->
        <circle cx="${cx}" cy="${cy}" r="${r - 0.5}" fill="none" stroke="#181c22" stroke-width="1.4" stroke-dasharray="2.2 1.8" opacity="0.75"/>
        <!-- Wide rubber tire -->
        <circle cx="${cx}" cy="${cy}" r="${r - tireW / 2 - 0.4}" fill="none" stroke="#1f242c" stroke-width="${tireW}"/>
        <!-- Deep-section carbon gravel rim (Zipp XPLR / 303s style) -->
        <circle cx="${cx}" cy="${cy}" r="${rimR}" fill="none" stroke="#262b36" stroke-width="${rimW}"/>
        <!-- Subtle stealth rim decal arcs at 12 & 6 o'clock -->
        <path d="M ${cx - rimR * 0.24} ${cy - rimR * 0.97} A ${rimR} ${rimR} 0 0 1 ${cx + rimR * 0.24} ${cy - rimR * 0.97}" fill="none" stroke="#94a3b8" stroke-width="${Math.max(1.0, rimW * 0.35)}" opacity="0.45"/>
        <path d="M ${cx - rimR * 0.24} ${cy + rimR * 0.97} A ${rimR} ${rimR} 0 0 0 ${cx + rimR * 0.24} ${cy + rimR * 0.97}" fill="none" stroke="#94a3b8" stroke-width="${Math.max(1.0, rimW * 0.35)}" opacity="0.45"/>
        <circle cx="${cx}" cy="${cy}" r="${innerRimR}" fill="none" stroke="#94a3b8" stroke-width="0.9"/>
        <!-- Valve stem -->
        <line x1="${cx}" y1="${cy + innerRimR}" x2="${cx}" y2="${cy + innerRimR - Math.max(3.5, r * 0.085)}" stroke="#334155" stroke-width="1.3" stroke-linecap="round"/>
        <!-- Disc rotor -->
        <circle cx="${cx}" cy="${cy}" r="${rotorR}" fill="none" stroke="#94a3b8" stroke-width="1.4" stroke-dasharray="3 2"/>
        ${cassette}
        <!-- Hub -->
        <circle cx="${cx}" cy="${cy}" r="${hubR}" fill="#181c24"/>
        <circle cx="${cx}" cy="${cy}" r="${Math.max(1.5, hubR * 0.4)}" fill="#e2e8f0"/>
      </g>
    `;
  }

  function renderSaddle(x, y, s, isGhost) {
    // 80 mm BRP sits at (x, y); saddle runs ~140 mm behind to ~130 mm ahead
    const path = `
      M ${x - 142 * s} ${y - 6 * s}
      C ${x - 95 * s} ${y + 3 * s}, ${x - 35 * s} ${y + 2 * s}, ${x} ${y}
      C ${x + 48 * s} ${y - 1 * s}, ${x + 98 * s} ${y + 1 * s}, ${x + 132 * s} ${y + 6 * s}
      C ${x + 136 * s} ${y + 13 * s}, ${x + 112 * s} ${y + 18 * s}, ${x + 68 * s} ${y + 17 * s}
      C ${x + 12 * s} ${y + 15 * s}, ${x - 52 * s} ${y + 22 * s}, ${x - 118 * s} ${y + 14 * s}
      C ${x - 138 * s} ${y + 10 * s}, ${x - 148 * s} ${y + 1 * s}, ${x - 142 * s} ${y - 6 * s}
      Z
    `;
    const rails = `M ${x - 86 * s} ${y + 16 * s} L ${x - 62 * s} ${y + 32 * s} L ${x + 48 * s} ${y + 30 * s} L ${x + 76 * s} ${y + 16 * s}`;
    if (isGhost) {
      return `
        <g opacity="0.68">
          <path d="${path}" fill="#64748b" fill-opacity="0.16" stroke="#475569" stroke-width="1.6" stroke-dasharray="4 3"/>
        </g>
      `;
    }
    return `
      <g>
        <path d="${rails}" fill="none" stroke="#64748b" stroke-width="${Math.max(1.2, 5.5 * s)}" stroke-linejoin="round"/>
        <rect x="${x - 22 * s}" y="${y + 24 * s}" width="${44 * s}" height="${14 * s}" rx="${4 * s}" fill="#1e293b"/>
        <path d="${path}" fill="#262b33" stroke="#0f172a" stroke-width="1"/>
        <!-- Accent highlight along top surface -->
        <path d="M ${x - 128 * s} ${y - 2 * s} C ${x - 55 * s} ${y + 4 * s}, ${x + 35 * s} ${y + 1 * s}, ${x + 118 * s} ${y + 6 * s}"
              fill="none" stroke="#d95d24" stroke-width="${Math.max(1.6, 6 * s)}" stroke-linecap="round" opacity="0.9"/>
      </g>
    `;
  }

  function renderDropBar(levX, levY, barX, barY, s, isGhost) {
    // Drop bar curve from stem clamp (barX, barY) -> forward ramp -> drop hook -> tail
    const barPath = `
      M ${barX} ${barY}
      C ${barX + 42 * s} ${barY - 4 * s}, ${levX - 18 * s} ${levY - 2 * s}, ${levX - 2 * s} ${levY + 12 * s}
      C ${levX + 18 * s} ${levY + 34 * s}, ${levX + 14 * s} ${levY + 102 * s}, ${levX - 38 * s} ${levY + 118 * s}
      L ${barX - 14 * s} ${levY + 122 * s}
    `;
    // Sculpted STI hood sitting right at (levX, levY)
    const hoodPath = `
      M ${levX - 26 * s} ${levY + 6 * s}
      C ${levX - 10 * s} ${levY - 2 * s}, ${levX + 2 * s} ${levY - 1 * s}, ${levX + 14 * s} ${levY - 30 * s}
      C ${levX + 20 * s} ${levY - 40 * s}, ${levX + 36 * s} ${levY - 36 * s}, ${levX + 36 * s} ${levY - 18 * s}
      L ${levX + 30 * s} ${levY + 18 * s}
      C ${levX + 18 * s} ${levY + 28 * s}, ${levX - 8 * s} ${levY + 24 * s}, ${levX - 26 * s} ${levY + 6 * s}
      Z
    `;
    // Brake lever blade sweeping downward in front of drop
    const bladePath = `
      M ${levX + 28 * s} ${levY + 10 * s}
      C ${levX + 38 * s} ${levY + 46 * s}, ${levX + 34 * s} ${levY + 86 * s}, ${levX + 16 * s} ${levY + 112 * s}
    `;
    if (isGhost) {
      return `
        <g opacity="0.68" fill="none">
          <path d="${barPath}" stroke="#475569" stroke-width="${Math.max(2.6, 16 * s)}" stroke-linecap="round" stroke-dasharray="5 3"/>
          <path d="${hoodPath}" fill="#64748b" fill-opacity="0.16" stroke="#475569" stroke-width="1.5" stroke-dasharray="3 2"/>
        </g>
      `;
    }
    return `
      <g>
        <path d="${barPath}" fill="none" stroke="#1e2430" stroke-width="${Math.max(3.6, 22 * s)}" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="${barPath}" fill="none" stroke="#0f766e" stroke-width="${Math.max(1.1, 4.5 * s)}" stroke-linecap="round" opacity="0.55"/>
        <path d="${bladePath}" fill="none" stroke="#475569" stroke-width="${Math.max(1.6, 9 * s)}" stroke-linecap="round"/>
        <path d="${hoodPath}" fill="#1f2937" stroke="#0f172a" stroke-width="1"/>
      </g>
    `;
  }

  function renderGhostOverlay(bb, sadB, levB, scale) {
    const barBX = levB.x - 88 * scale;
    const barBY = levB.y + 12 * scale;
    return `
      <g class="ghost-bike">
        <g stroke="#475569" stroke-width="2" stroke-dasharray="6 4" fill="none" opacity="0.72">
          <line x1="${bb.x}" y1="${bb.y}" x2="${sadB.x}" y2="${sadB.y}"/>
          <line x1="${sadB.x}" y1="${sadB.y}" x2="${levB.x}" y2="${levB.y}"/>
        </g>
        ${renderSaddle(sadB.x, sadB.y, scale, true)}
        ${renderDropBar(levB.x, levB.y, barBX, barBY, scale, true)}
        <circle cx="${sadB.x}" cy="${sadB.y}" r="4.2" fill="#ffffff" stroke="#475569" stroke-width="2"/>
        <circle cx="${levB.x}" cy="${levB.y}" r="4.2" fill="#ffffff" stroke="#475569" stroke-width="2"/>
      </g>
    `;
  }

  function contactPin(x, y, color, r) {
    return `
      <circle cx="${x}" cy="${y}" r="${r + 2}" fill="${color}" fill-opacity="0.18"/>
      <circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#ffffff" stroke-width="2"/>
    `;
  }

  function drawMoveArrow(parts, from, to) {
    const dist = Math.hypot(to.x - from.x, to.y - from.y);
    if (dist < 1.8) return;
    parts.push(`<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#ffffff" stroke-width="3.6" stroke-opacity="0.88" marker-end="url(#arrowHeadHalo)"/>`);
    parts.push(`<line x1="${from.x}" y1="${from.y}" x2="${to.x}" y2="${to.y}" stroke="#be123c" stroke-width="2.4" marker-end="url(#arrowHead)"/>`);
  }

  function formatMoveBadge(dY, dX) {
    const bits = [];
    if (Math.abs(dY) >= 0.5) bits.push(`${dY > 0 ? '↑' : '↓'} ${formatLen(Math.abs(dY))}`);
    if (Math.abs(dX) >= 0.5) bits.push(`${dX > 0 ? '→' : '←'} ${formatLen(Math.abs(dX))}`);
    return bits.length ? bits.join(', ') : 'Matched';
  }

  function truncate(str, max) {
    return str.length > max ? `${str.slice(0, max - 1)}…` : str;
  }

  function dimSpanH(x1, x2, y, label, color, W) {
    const lx = Math.min(x1, x2);
    const rx = Math.max(x1, x2);
    return `
      <g>
        <line x1="${lx}" y1="${y}" x2="${rx}" y2="${y}" stroke="${color}" stroke-width="1.35"/>
        <line x1="${lx}" y1="${y - 4}" x2="${lx}" y2="${y + 4}" stroke="${color}" stroke-width="1.35"/>
        <line x1="${rx}" y1="${y - 4}" x2="${rx}" y2="${y + 4}" stroke="${color}" stroke-width="1.35"/>
        ${pillLabel((lx + rx) / 2, y - 13, label, color, 'middle', '#ffffff', W)}
      </g>
    `;
  }

  function dimLine(x1, y1, x2, y2, label, color, dx, dy, anchor, W = 760) {
    const mx = (x1 + x2) / 2 + dx;
    const my = (y1 + y2) / 2 + dy;
    return `
      <g>
        <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="1.2" stroke-dasharray="3 3" opacity="0.72"/>
        <line x1="${x1 - 3.5}" y1="${y1}" x2="${x1 + 3.5}" y2="${y1}" stroke="${color}" stroke-width="1.2" opacity="0.8"/>
        <line x1="${x2 - 3.5}" y1="${y2}" x2="${x2 + 3.5}" y2="${y2}" stroke="${color}" stroke-width="1.2" opacity="0.8"/>
        ${pillLabel(mx, my, label, color, anchor, '#ffffff', W)}
      </g>
    `;
  }

  function pillLabel(x, y, text, color, anchor, bg = '#ffffff', W = 760, fontSize = 10.2) {
    const charW = fontSize * 0.59;
    const pad = 6.5;
    const w = text.length * charW + pad * 2;
    const h = fontSize + 8.5;
    let rx = x - w / 2;
    if (anchor === 'start') rx = x - 2;
    if (anchor === 'end') rx = x - w + 2;
    rx = Math.max(8, Math.min(W - 8 - w, rx));
    const ry = y - h / 2 - 0.5;
    const tx = rx + w / 2;
    return `
      <g filter="url(#pillShadow)">
        <rect x="${rx}" y="${ry}" width="${w}" height="${h}" rx="5" fill="${bg}" fill-opacity="0.96" stroke="${color}" stroke-opacity="0.38" stroke-width="1"/>
        <text x="${tx}" y="${y + fontSize * 0.3}" text-anchor="middle" fill="${color}" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700">${escapeHtml(text)}</text>
      </g>
    `;
  }

  function buildFitPayload(name) {
    const fitA = computeFit(state.dCS, state.hC, state.hS, state.dSL, state.hL, state.barW);
    const effBarWA = fitA.valid ? fitA.barW : 0;
    const hasExplicitBarWB = state.b_barW !== null && !Number.isNaN(state.b_barW) && state.b_barW >= 0;
    const effBarWB = hasExplicitBarWB ? state.b_barW : effBarWA;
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
        if (st.barW) bits.push(`${formatLen(st.barW)} bar`);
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
    const svg = el('fitDiagram');
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const preferredName = showComparison && state.bikeBName.trim()
      ? state.bikeBName.trim()
      : state.bikeAName.trim() || 'bike-fit';
    const slug = preferredName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `sugarmag-${slug}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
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
    const phMap = { dCS: 711, hC: 270, hS: 955, dSL: 698, hL: 890, barW: 400, measuredDCL: 806, b_hC: 278 };
    for (const [id, mm] of Object.entries(phMap)) {
      const node = el(id);
      if (node) node.placeholder = formatInputVal(mm);
    }
    syncComparisonUI();
  }

  function update() {
    const fitA = computeFit(state.dCS, state.hC, state.hS, state.dSL, state.hL, state.barW);
    renderValidation(el('validationBox'), fitA.complete && !fitA.valid ? fitA.errors : []);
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
        state = { ...createEmptyState(), ...parsed.state };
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
          state = cleaned;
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
        state = { ...createEmptyState(), ...(entry.stateMm || {}) };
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
