/* ---------- icons ---------- */
const IC = {
  check: '<svg viewBox="0 0 14 14"><path d="M2.5 7.5l3 3 6-7" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 16 16"><path d="M8 2.500v11M2.500 8h11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  minus: '<svg viewBox="0 0 16 16"><path d="M2.500 8h11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
  prev: '<svg viewBox="0 0 12 12"><path d="M7.500 2L3.500 6l4 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 12 12"><path d="M4.500 2l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  x: '<svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.500v15a1 1 0 0 0 1.500.86l12.500-7.500a1 1 0 0 0 0-1.720L8.500 3.640A1 1 0 0 0 7 4.500z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><rect x="5" y="4" width="5" height="16" rx="1.500" fill="currentColor"/><rect x="14" y="4" width="5" height="16" rx="1.500" fill="currentColor"/></svg>',
  replay: '<svg viewBox="0 0 24 24"><path d="M5 12a7 7 0 1 0 2.300-5.200" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round"/><path d="M4 4.500V9h4.500" fill="none" stroke="currentColor" stroke-width="2.800" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  reset: '<svg viewBox="0 0 16 16"><path d="M3 8a5 5 0 1 0 1.600-3.700" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><path d="M2.500 2.500v3.300h3.300" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  down: '<svg viewBox="0 0 16 16"><path d="M8 2.500v7.500M4.700 7l3.300 3.300L11.300 7M3 13.500h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  edit: '<svg viewBox="0 0 16 16"><path d="M2.500 13.500l.700-3.200 7.300-7.300 2.500 2.500-7.300 7.300z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  warn: `<svg viewBox="0 0 24 24"><path d="M12 3.200L22 20H2z" fill="${WARN}" stroke="${INK}" stroke-width="1.800" stroke-linejoin="round"/><path d="M12 9.500v5" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/><circle cx="12" cy="17.300" r="1.200" fill="${INK}"/></svg>`,
  vside: '<svg viewBox="0 0 16 16"><path d="M4 14L8.500 2" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/><circle cx="11" cy="6" r="1.700" fill="currentColor"/><circle cx="9.800" cy="10.500" r="1.700" fill="currentColor"/></svg>',
  vfront: '<svg viewBox="0 0 16 16"><rect x="2.500" y="2" width="11" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6.300" cy="10.500" r="1.500" fill="currentColor"/><circle cx="9.500" cy="6" r="1.500" fill="currentColor"/></svg>',
  sliders: '<svg viewBox="0 0 16 16"><path d="M2 4.500h12M2 11.500h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="4.500" r="2.300" fill="#fff" stroke="currentColor" stroke-width="2"/><circle cx="10.500" cy="11.500" r="2.300" fill="#fff" stroke="currentColor" stroke-width="2"/></svg>',
  amber: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500" fill="${WARN}"/><path d="M12 6.800v6.200" stroke="${INK}" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="16.800" r="1.400" fill="${INK}"/></svg>`,
  crit: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500" fill="${CRIT}"/><path d="M12 6.800v6.200" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="16.800" r="1.400" fill="#fff"/></svg>`,
};

IC.vwall = '<svg viewBox="0 0 16 16"><path d="M2.500 14V2h10l-1 2.500-3 2.500-2 3.500-1 3.500zM3.7 10.5a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M5.7 7a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0M8.5 4.2a1.7 1.7 0 1 0 3.4 0a1.7 1.7 0 1 0 -3.4 0" fill="currentColor" fill-rule="evenodd" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><path d="M1.500 14h13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>'; // an overhanging wall with three bends, the bends as holes
IC.biner = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M7 1.500h1.600c1.100 0 1.900.800 1.900 1.900v.800c0 1-.800 1.800-1.800 1.800H7c-1 0-1.800-.800-1.800-1.800v-.800c0-1.100.800-1.900 1.800-1.900z" stroke-width="1.600"/><path d="M8 6v4" stroke-width="2.600"/><path d="M7 10h1.600c1.100 0 1.900.800 1.900 1.900v.800c0 1-.800 1.800-1.800 1.800H7c-1 0-1.800-.800-1.800-1.800v-.800c0-1.100.800-1.900 1.800-1.900z" stroke-width="1.600"/></svg>'; // a quickdraw: two carabiners and the sling
IC.wheel = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="13" r="5.5"/><path d="M13 17l4.5 4.5"/><path d="M19 2.5v9M16.5 5l2.5-2.5L21.5 5M16.5 9l2.5 2.5L21.5 9"/></svg>'; // a magnifier with an up-and-down arrow: scrolling zooms

/* ---------- handles ----------
   Side, Wall: the kinks, the top, the turn handle, the sections' names and the edge (press and pull to bend it).
   Side, Quickdraws: the quickdraws and the edge (press to add one). The other kind is drawn small and still.
   Front: the quickdraws (sideways and along the wall) and the face (press to add one); the wall is not shaped there.
   Always: the climber and the belayer; in Side the slack. The handles are drawn afresh with the picture. */
let drag = null, press = null, pinch = null; // press: a pointer down that is not a drag of anything: a tap, or moving a close view
const knob = (r, inner, hit) => `<circle class="hit" r="${hit || 26}" fill="transparent"/><g class="knob"><ellipse cy="${r * 0.28}" rx="${r}" ry="${r}" fill="${INK}" opacity=".22"/><circle class="ring" r="${r}" fill="#fff" stroke="${INK}" stroke-width="2.500"/>${inner}</g>`;
const ARR_V = `<path d="M-4 -2.500L0 -6.500L4 -2.500M-4 2.500L0 6.500L4 2.500" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`;
const ARR_H = `<path d="M-2.500 -4L-6.500 0L-2.500 4M2.500 -4L6.500 0L2.500 4" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`;
const ARR_R = `<path d="M-6.500 3.500A7.400 7.400 0 0 1 6.500 3.500" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round"/><path d="M-8.300 -1L-6.700 3.900L-1.800 2.600M8.300 -1L6.700 3.900L1.800 2.600" fill="none" stroke="${INK}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`;
const RING = `<circle r="4.600" fill="none" stroke="${INK}" stroke-width="2.600"/>`;
const DIAMOND = `<path d="M0 -5.2L5.2 0L0 5.2L-5.2 0Z" fill="${INK}"/>`;
const tr = (p) => `transform="translate(${n1(p[0])} ${n1(p[1])})"`;
let HPTS = []; // the handle centres drawn, so that the climber's grip makes room for them
function hd(kind, i, p, inner, r, label, extra, hit) {
  HPTS.push(p);
  return `<g class="hd${drag && drag.kind === kind && drag.i === i && !drag.detached ? ' drag' : ''}" data-h="${kind}" data-i="${i}" tabindex="0" role="slider" aria-label="${esc(label)}" ${tr(p)}>${extra || ''}${knob(r, inner, hit)}</g>`;
}
/* for each screen point, the distance to the nearest other one; quickdraws close together leave room between their grips */
const nearestPx = (pts) => pts.map((p, i) => pts.reduce((m, q, j) => (j === i ? m : Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1]))), 1e9));
const hitR = (nn, max) => clamp(nn / 2, 6, max || 22);
function faceHit(prof, from, to) { // the wall's edge, as a wide invisible stroke
  const pts = [at(prof, from).p];
  prof.pts.forEach((p, j) => { if (prof.S[j] > from && prof.S[j] < to) pts.push(p); });
  pts.push(at(prof, to).p);
  return `<path class="facehit" id="facehit" tabindex="-1" d="M${pts.map(pt).join('L')}" fill="none" stroke="transparent" stroke-width="30" stroke-linecap="round" stroke-linejoin="round"/>`;
}
const PLUS = `<g id="plusmark" opacity="0" pointer-events="none"><circle r="12" fill="${SUN}" stroke="${INK}" stroke-width="2.500"/><path d="M-5 0h10M0 -5v10" stroke="${INK}" stroke-width="2.500" stroke-linecap="round"/></g>`;
const DETACHED = (p) => `<g pointer-events="none" ${tr(p)}><circle r="15" fill="#fff" stroke="${CRIT}" stroke-width="3" stroke-dasharray="4 4"/><path d="M-5 -5l10 10M5 -5l-10 10" stroke="${CRIT}" stroke-width="2.600" stroke-linecap="round"/></g>`;
const drawLabel = (D, i) => `Quickdraw ${i + 1}, ${f1(S.geo.draws[i])} m along the wall${D.front ? ', ' + sideText(sideOf(i)) + '. Arrows move it' : '. Up and down slide it'}, Delete removes it.`;
/* the quickdraws' grips, each as large as its neighbours and the climber's grip (climb) leave room for */
function drawHandles(D, climb) {
  const pts = D.P.map(P2), nn = nearestPx(pts.concat([climb])).slice(0, pts.length);
  return pts.map((p, i) => hd('draw', i, p, RING, Math.min(12.5, Math.max(6, nn[i] / 2 - 2)), drawLabel(D, i), '', hitR(nn[i]))).join('');
}
function placeHandles(D, info, boxes) {
  const c = W.ctrl, k = cam.k, prof = D.prof, climb = climbKnob(D);
  HPTS = [];
  let h = '';
  if (D.front) {
    const top = prof.top[1];
    h += `<rect class="facehit" id="facehit" tabindex="-1" x="${n1(X(-WALL_HALF))}" y="${n1(Y(top))}" width="${n1(2 * WALL_HALF * k)}" height="${n1(top * k)}" fill="transparent"/>`;
    h += drawHandles(D, climb);
  } else {
    h += faceHit(prof, 0.4, prof.L - 0.4) + PLUS;
    if (S.tool === 'wall') {
      const tp = tiltAt(boxes), pts = c.slice(1).map(P2), nn = nearestPx(pts.concat([tp, climb]));
      h += hd('tilt', 0, tp, ARR_R, Math.min(15, Math.max(8, nn[pts.length] / 2 - 2)), `Wall angle, ${Math.round(leanOf(c))} degrees past vertical: left and right turn the whole wall`, '', hitR(nn[pts.length]));
      pts.forEach((p, j) => {
        const i = j + 1, top = i === c.length - 1, fading = drag && drag.kind === 'kink' && drag.i === i && !top && inLine(c, i, drag.fresh ? 12 / cam.k : 0);
        h += hd('kink', i, p, DIAMOND, Math.min(top ? 12 : 11, Math.max(6, nn[j] / 2 - 2)), top ? 'Top of the wall: up and down set the height, left and right its lean' : `Kink ${i}: arrows move it, Delete removes it`,
          fading ? `<circle r="19" fill="none" stroke="${INK}" stroke-width="2" stroke-dasharray="3 4"/>` : '', hitR(nn[j]));
      });
    } else {
      h += drawHandles(D, climb);
    }
  }
  // the climber's grip right of them, at least 30 px off so that it stays clear of the wall's handles; the belayer's under the floor
  const nn = HPTS.reduce((m, q) => Math.min(m, Math.hypot(q[0] - climb[0], q[1] - climb[1])), 1e9);
  h += `<g class="hd${drag && drag.kind === 'climber' ? ' drag' : ''}" data-h="climber" data-i="0" tabindex="0" role="slider" aria-label="Climber height above the last bolt, metres" aria-valuetext="${f1(S.geo.above)} metres above the last bolt" ${tr(climb)}>${knob(Math.min(13, Math.max(7, nn / 2 - 2)), ARR_V, clamp(nn / 2, 9, 26))}</g>`;
  h += `<g class="hd${drag && drag.kind === 'belayer' ? ' drag' : ''}" data-h="belayer" data-i="0" tabindex="0" role="slider" aria-label="${D.front ? 'Belayer from the first bolt, sideways, metres' : 'Belayer from the first bolt, out from the wall, metres'}" aria-valuetext="${D.front ? (Math.abs(D.belaySide) < 0.05 ? 'in line with the first bolt' : sideText(D.belaySide) + ' of the first bolt') : (D.belayOut < -0.05 ? f1(-D.belayOut) + ' metres behind the first bolt, nearer the wall' : f1(D.belayOut) + ' metres out from the first bolt')}" ${tr([X(D.front ? S.geo.belayZ : S.geo.belayX), groundY()])}>${knob(13, ARR_H)}</g>`;
  if (!D.front) h += `<g class="hd${drag && drag.kind === 'slack' ? ' drag' : ''}" data-h="slack" data-i="0" tabindex="0" role="slider" aria-label="Slack in the rope, metres" aria-valuetext="${f1(D.slack)} metres of slack" ${tr([X(info.low[0]), Y(Math.max(info.low[1], 0.12))])}>${knob(11, ARR_V)}</g>`;
  if (drag && drag.detached) h += DETACHED([drag.px, drag.py]);
  lHandles.innerHTML = h;
}

/* ---------- the pointer ---------- */
const world = (e) => { const r = svg.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top, x = (px - cam.ox) / cam.k, y = (cam.gy - py) / cam.k; return { px, py, x, y, w: [x, y] }; };
// On a tall wall a metre is few pixels: the finger's way is then counted as it would be on a wall drawn at 40 px a metre,
// so a pull right off takes the same movement of the hand whatever the wall's height.
const reach = () => Math.min(1, cam.k / 40);
const setSlack = (v) => setValue('slack_m', round(v, 0.1)); // the picture edits the shown set's slack
const SLOP = (e) => (e.pointerType === 'mouse' ? 3 : 8); // less than this is a tap, not a drag
const lastBoltY = () => at(wprof(), W.draws[W.draws.length - 1]).p[1];
/* the climber's height above the last bolt, as the model has it: in height, up to 0.35 m below the top */
const setAbove = (v) => { W.above = clamp(round(v, 0.1), ABOVE_MIN, aboveMax(wprof(), lastBoltY())); };
/* the belayer along the ground, from the foot of the wall out to BELAY_MAX, clear of the rock; no word at a limit */
const setBelayX = (v) => { const prof = wprof(), bx = belayAt(prof, v, at(prof, W.draws[0]).p[0]); if (bx != null) W.belayX = bx; }; // out from the first bolt
function dragStart(e, kind, i) {
  const w = world(e), D = derive(S.geo), front = D.front;
  let d = null;
  if (kind === 'climber') d = { kind, y0: w.y, a0: W.above };
  else if (kind === 'belayer') d = { kind, dx: w.x - (front ? W.belayZ : W.belayX) };
  else if (kind === 'slack') d = { kind, v0: D.slack, y0: w.y };
  else if (kind === 'sec') { W.sel = i; return null; }
  else if (kind === 'kink') d = { kind, i, off: sub(w.w, W.ctrl[i]), E: wallEdit() };
  else if (kind === 'tilt') { const c0 = W.ctrl.map((p) => p.slice()), F = P2(c0[0]); W.sel = -1; d = { kind, c0, F, E: wallEdit(), a0: leanOf(c0) - dgr(Math.atan2(w.px - F[0], F[1] - w.py)) }; } // turned about the foot's place on the screen when pressed
  else if (kind === 'draw') { d = drawDown(i); if (front) d.off = [w.x - D.P[i][0], w.y - D.P[i][1]]; }
  return d;
}
/* a press on the wall's edge (Side) or face (Front) */
function faceDown(w) {
  const D = derive(S.geo), prof = D.prof;
  if (D.front) { // a new quickdraw where the face is pressed, at that height and that far across
    const i = addDrawAt(frontS(prof, w.y, 0), clamp(round(w.x, 0.1), -SIDE_MAX, SIDE_MAX)); if (i < 0) return null;
    const d = drawDown(i); d.off = [0, 0]; return d;
  }
  const nr = nearest(prof, w.w), near = Math.max(0.4, 16 / cam.k); // a press that just misses a kink or a quickdraw takes that one, rather than making another beside it
  if (S.tool === 'wall') {
    const j = W.ctrl.findIndex((p, i) => i > 0 && Math.abs(prof.S[i] - nr.s) < near);
    if (j > 0) return dragStart(w._e, 'kink', j);
    return { kind: 'kink', pending: true, s: nr.s, off: sub(w.w, nr.p) }; // the kink is made once the pointer moves
  }
  const j = W.draws.findIndex((s) => Math.abs(s - nr.s) < GAP);
  if (j >= 0) return dragStart(w._e, 'draw', j);
  const i = addDrawAt(nr.s); if (i < 0) return null;
  return drawDown(i);
}
function dragMove(w) {
  const d = drag, D = derive(S.geo);
  if (d.kind === 'climber') setAbove(d.a0 + w.y - d.y0);
  else if (d.kind === 'belayer') {
    const v = round(w.x - d.dx, 0.1);
    if (D.front) W.belayZ = clamp(v, -SIDE_MAX, SIDE_MAX); // in front of the wall; no word at the edge
    else { const f = dragFrame(), lim = cam.grow && !cam.grow.zoomed && f ? (f.right - cam.ox) / cam.k - 1.0 : 1e9; d.goal = null; setBelayX(Math.min(v, Math.max(W.belayX, lim))); } // within the picture, as a kink
  } else if (d.kind === 'slack') setSlack(d.v0 + (d.y0 - w.y) * 1.6);
  else if (d.kind === 'kink') {
    if (d.pending) { const i = insertKink(d.s); if (i < 0) { d.kind = 'none'; return; } Object.assign(d, { i, pending: false, fresh: true, E: wallEdit() }); }
    d.goal = null; movePoint(d.E, d.i, frameClamp(sub(w.w, d.off))); // within the picture
  } else if (d.kind === 'tilt') turnTo(d.E, d.c0, Math.round(dgr(Math.atan2(w.px - d.F[0], d.F[1] - w.py)) + d.a0)); // whole degrees; stopped by a limit
  else if (d.kind === 'draw' && D.front) { // sideways and along the wall; pulled off the side of the wall, or off the picture where that is nearer, it goes
    const x = w.x - d.off[0], y = w.y - d.off[1], prof = wprof();
    const pic = zoomed() ? Infinity : ((w.x > 0 ? cam.W - cam.ox : cam.ox) - (d.detached ? 24 : 8)) / cam.k;
    const off = Math.abs(w.x) > Math.min(WALL_HALF + (d.detached ? 0 : 0.35 / reach()), pic) && d.base.length > 0; // the last quickdraw stays
    d.detached = off;
    if (off) { drawOff(d); return; }
    drawOn(d); W.zs[d.qid] = clamp(round(x, 0.1), -SIDE_MAX, SIDE_MAX); // let go in the margin by the edge, it stays there
    slideTo(d, frontS(prof, y, W.draws[d.i] != null && W.ids[d.i] === d.qid ? W.draws[d.i] : 0), prof);
  } else if (d.kind === 'draw') drawMove(d, w, reach());
}
/* a kink, the top or the belayer held past the picture's edge: it goes on that way, by dv metres (or, zoomed, follows the
   sliding view) */
function edgeMove(d, dv) {
  if (d.kind === 'belayer') {
    if (!dv) { const r = svg.getBoundingClientRect(); dragMove(world({ clientX: r.left + d.px, clientY: r.top + d.py })); return; }
    if (!dv[0]) return;
    d.goal = (d.goal == null ? W.belayX : d.goal) + dv[0]; setBelayX(d.goal); return;
  }
  if (d.kind !== 'kink' || d.pending) return;
  const r = svg.getBoundingClientRect(), w = world({ clientX: r.left + d.px, clientY: r.top + d.py });
  let want = frameClamp(sub(w.w, d.off));
  if (dv) { const g = d.goal || (d.goal = W.ctrl[d.i].slice()); g[0] += dv[0]; g[1] += dv[1]; want = [dv[0] ? g[0] : want[0], dv[1] ? g[1] : want[1]]; } // a running goal: steps under the 10 cm snap add up
  movePoint(d.E, d.i, want);
}
function dragEnd() {
  if (!drag) return;
  const d = drag; drag = null; stageEl.classList.remove('dragging');
  if (d.kind === 'kink' && d.pending) tapFace(d.s); // pressed and let go without pulling: a tap
  else if (d.kind === 'kink' && d.i < W.ctrl.length - 1 && inLine(W.ctrl, d.i, d.fresh ? 12 / cam.k : 0)) removeKink(d.i); // pulled back in line: the two sections are one again
  if (d.kind === 'draw' && d.detached) { delete W.zs[d.qid]; delete W.ls[d.qid]; }
  growEnd(); cam.frozen = false;
  geoChanged(false);
}
/* in Wall, a tap on the edge picks its section */
function tapFace(s) { if (S.view === 'side' && S.tool === 'wall' && W.ctrl.length > 2) W.sel = clamp(segAt(wprof(), s), 0, W.ctrl.length - 2); }
const zoomOn = () => S.zoomOn; // the wheel, two fingers and dragging the air move the picture only while Scroll to zoom is on
const fingers = new Map();
const fpair = () => [...fingers.values()].slice(0, 2), fdist = (f) => Math.hypot(f[0][0] - f[1][0], f[0][1] - f[1][1]), fmid = (f) => [(f[0][0] + f[1][0]) / 2, (f[0][1] + f[1][1]) / 2];
const building = () => stageEl.dataset.mode === 'build';
svg.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size >= 2 && zoomOn() && !pinch) { // two fingers on the picture: a pinch
    e.preventDefault(); if (drag) dragEnd(); press = null; const f = fpair(); pinch = { d: fdist(f), m: fmid(f) };
    for (const id of fingers.keys()) try { svg.setPointerCapture(id); } catch (_) {}
    return;
  }
  if (e.button > 0 || pinch) return;
  const el = building() ? e.target.closest('.hd') : null, w = world(e), face = building() && !el && e.target.id === 'facehit';
  w._e = e;
  let d = null;
  if (el) { e.preventDefault(); el.focus({ preventScroll: true }); d = dragStart(e, el.dataset.h, +el.dataset.i || 0); }
  else if (face) { e.preventDefault(); d = faceDown(w); }
  if (d) { Object.assign(d, { id: e.pointerId, sx: e.clientX, sy: e.clientY, slop: SLOP(e), moved: false }); d.i = d.i == null ? 0 : d.i; drag = d; cam.frozen = true; growStart(); stageEl.classList.add('dragging'); try { svg.setPointerCapture(e.pointerId); } catch (_) {} }
  else {
    press = { id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, kind: el ? el.dataset.h : face ? 'face' : 'air', w, moved: false, slop: SLOP(e), pan: !el && zoomed() && zoomOn() };
    if (press.pan) { e.preventDefault(); try { svg.setPointerCapture(e.pointerId); } catch (_) {} }
  }
  if (building() || d) geoChanged(true); // drawn on the next frame, not at once: the finger's touchstart still has to find the grip in the page
});
svg.addEventListener('pointermove', (e) => {
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (pinch) {
    if (fingers.size < 2 || !cam.box) return;
    const r = svg.getBoundingClientRect(), f = fpair(), nd = fdist(f), m = fmid(f);
    zoomAt(m[0] - r.left, m[1] - r.top, nd / (pinch.d || 1)); if (cam.view) panBy(m[0] - pinch.m[0], m[1] - pinch.m[1]);
    pinch.d = nd; pinch.m = m; paintView(); return;
  }
  if (drag && e.pointerId === drag.id) {
    if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < drag.slop) return;
    drag.moved = true; const w = world(e); drag.px = w.px; drag.py = w.py; dragMove(w); geoChanged(true); return;
  }
  if (press && e.pointerId === press.id) {
    if (!press.moved && Math.hypot(e.clientX - press.sx, e.clientY - press.sy) < press.slop) return;
    press.moved = true;
    if (press.pan && !pinch) { panBy(e.clientX - press.lx, e.clientY - press.ly); press.lx = e.clientX; press.ly = e.clientY; paintView(); }
    return;
  }
  const pm = $('#plusmark'); if (!pm) return;
  if (e.target.id === 'facehit' && building()) { const w = world(e), nr = nearest(wprof(), w.w); pm.setAttribute('transform', `translate(${n1(X(nr.p[0]))} ${n1(Y(nr.p[1]))})`); pm.setAttribute('opacity', 1); }
  else pm.setAttribute('opacity', 0);
});
['pointerup', 'pointercancel'].forEach((t) => window.addEventListener(t, (e) => { if (!svg.contains(e.target)) fingers.delete(e.pointerId); }, true)); // a finger lifted outside the picture
const fingerUp = (e) => { fingers.delete(e.pointerId); if (pinch && fingers.size < 2) { pinch = null; press = null; return true; } return !!pinch; };
svg.addEventListener('pointerup', (e) => {
  if (fingerUp(e)) return;
  if (drag && e.pointerId === drag.id) { dragEnd(); return; }
  if (press && e.pointerId === press.id) {
    const p = press; press = null;
    if (!p.moved && building()) { if (p.kind === 'face') tapFace(nearest(wprof(), p.w.w).s); else if (p.kind === 'air' && W.sel >= 0) W.sel = -1; geoChanged(false); }
  }
});
svg.addEventListener('pointercancel', (e) => { fingerUp(e); if (drag && e.pointerId === drag.id) dragEnd(); if (press && e.pointerId === press.id) press = null; });
svg.addEventListener('pointerleave', () => { const pm = $('#plusmark'); if (pm) pm.setAttribute('opacity', 0); });
// a finger on a grip or on the wall's edge shapes the wall; anywhere else on the picture it scrolls the page, unless the picture is closed in on
svg.addEventListener('touchstart', (e) => {
  if (e.touches.length >= 2 && zoomOn()) { e.preventDefault(); return; }
  const el = building() && e.target.closest('.hd');
  if (el || (building() && e.target.id === 'facehit') || (zoomed() && zoomOn())) e.preventDefault();
}, { passive: false });
svg.addEventListener('touchmove', (e) => { if (pinch) e.preventDefault(); }, { passive: false });
svg.addEventListener('wheel', (e) => {
  if (!zoomOn()) return;
  e.preventDefault(); const w = world(e); zoomAt(w.px, w.py, Math.exp(-clamp(e.deltaY, -200, 200) * 0.002)); paintView();
}, { passive: false });
/* + and − zoom about the middle of the picture while Scroll to zoom is on and the focus is in the picture */
document.addEventListener('keydown', (e) => {
  if (!zoomOn() || !svg.contains(document.activeElement) || !cam.box || !['+', '=', '-', '−'].includes(e.key)) return;
  e.preventDefault(); zoomAt(cam.W / 2, cam.box.head + (cam.H - cam.box.floor - cam.box.head) / 2, e.key === '-' || e.key === '−' ? 1 / 1.25 : 1.25); paintView();
});
svg.addEventListener('keydown', (e) => {
  const el = e.target.closest && e.target.closest('.hd'); if (!el || !building()) return;
  const kind = el.dataset.h, i = +el.dataset.i || 0, front = S.view === 'front', qid = kind === 'draw' ? W.ids[i] : null;
  const dir = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key], del = e.key === 'Delete' || e.key === 'Backspace';
  let done = true;
  if (kind === 'climber' && dir && dir[1]) setAbove(W.above + dir[1] * 0.1);
  else if (kind === 'belayer' && dir && dir[0]) { if (front) W.belayZ = clamp(round(W.belayZ + dir[0] * 0.1, 0.1), -SIDE_MAX, SIDE_MAX); else setBelayX(round(W.belayX + dir[0] * 0.1, 0.1)); }
  else if (kind === 'slack' && dir && dir[1]) setSlack(curSet().slack_m + dir[1] * 0.1);
  else if (kind === 'sec' && (e.key === 'Enter' || e.key === ' ')) W.sel = i;
  else if (kind === 'sec' && dir && dir[1]) { W.sel = i; setSecAngle(i, dir[1]); }
  else if (kind === 'tilt' && dir && dir[0]) { W.sel = -1; leanBy(dir[0]); }
  else if (kind === 'kink' && del && i < W.ctrl.length - 1) removeKink(i);
  else if (kind === 'kink' && dir) movePoint(wallEdit(), i, add(W.ctrl[i], dir, 0.1));
  else if (kind === 'draw' && del) removeDraw(i);
  else if (kind === 'draw' && dir && dir[1]) drawNudge(i, dir[1]);
  else if (kind === 'draw' && dir && dir[0] && front) { const id = W.ids[i]; W.zs[id] = clamp(round((W.zs[id] || 0) + dir[0] * 0.1, 0.1), -SIDE_MAX, SIDE_MAX); }
  else done = false;
  if (!done) return;
  e.preventDefault(); geoChanged(false);
  const qi = kind === 'draw' ? W.ids.indexOf(qid) : -1; // a quickdraw keeps the keyboard where it has gone, also after hopping over its neighbour
  const fk = `.hd[data-h="${kind}"][data-i="${kind === 'draw' ? (qi >= 0 ? qi : Math.min(i, W.draws.length - 1)) : i}"]`, again = lHandles.querySelector(fk) || lStatic.querySelector(fk); if (again) again.focus({ preventScroll: true });
});
