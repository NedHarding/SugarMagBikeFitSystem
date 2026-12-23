(() => {
  'use strict';

  const deg2rad = (d) => (d * Math.PI) / 180;

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }
  const DEF_IDS = 'bgGrad|floorGrad|tireShadow|frameGrad|draftGrid|pillShadow|pinkLegGrad|arrowHead|arrowHeadHalo';

  function scopeSvgIds(markup, prefix) {
    if (!prefix) return markup;
    return markup
      .replace(new RegExp(`\\bid="(${DEF_IDS})"`, 'g'), `id="${prefix}$1"`)
      .replace(new RegExp(`url\\(#(${DEF_IDS})\\)`, 'g'), `url(#${prefix}$1)`);
  }

  function renderDiagram({
    svg,
    fitA,
    fitB,
    advice,
    mode = 'coords',
    nameA = 'Existing Bike',
    nameB = 'New Bike',
    headAngle = 72.5,
    formatLen,
    idPrefix = '',
  }) {
    const W = 760;
    const validA = fitA.complete && fitA.valid;
    const validB = fitB && fitB.complete && fitB.valid;
    const hasBanner = Boolean(validA && validB && advice);
    const H = hasBanner ? 495 : 415;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

    const sharedDefs = `
      <defs>
        <linearGradient id="bgGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#faf6ee"/>
          <stop offset="100%" stop-color="#f1e9da"/>
        </linearGradient>
        <linearGradient id="floorGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#e5dbc8"/>
          <stop offset="100%" stop-color="#efe7d8"/>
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
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#d9cfbc" stroke-width="0.7" opacity="0.6"/>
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
      svg.innerHTML = scopeSvgIds(`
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
      `, idPrefix);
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
    if (mode === 'inputs') {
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
      const crankShift = advice.crankSadShiftMm || 0;
      const sadTarget = Math.abs(crankShift) >= 0.5
        ? { x: sadA.x, y: sy(fitA.hS + crankShift) }
        : sadA;
      drawMoveArrow(parts, sadB, sadTarget);
      drawMoveArrow(parts, levB, levA);
      if (Math.abs(crankShift) >= 0.5) {
        parts.push(`<circle cx="${sadTarget.x}" cy="${sadTarget.y}" r="4.2" fill="#fff1f2" stroke="#be123c" stroke-width="1.8"/>`);
      }

      const sadMoveText = formatMoveBadge(advice.dSadY, advice.dSadX, formatLen);
      const levMoveText = formatMoveBadge(advice.dLevY, advice.dLevX, formatLen);

      parts.push(pillLabel(Math.min(sadTarget.x, sadB.x) - 24, (sadTarget.y + sadB.y) / 2 + 22, `Saddle: ${sadMoveText}`, '#be123c', 'end', '#fff1f2', W));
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

    svg.innerHTML = scopeSvgIds(parts.join(''), idPrefix);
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

  function formatMoveBadge(dY, dX, formatLen) {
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

  function downloadSvg(svg, preferredName) {
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svg);
    const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (preferredName || 'bike-fit').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.href = url;
    a.download = `sugarmag-${slug}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  window.SugarMagDiagram = {
    render: renderDiagram,
    downloadSvg,
  };
})();
