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
  zin: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.500" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.500 10.500L14 14M5 7h4M7 5v4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  zout: '<svg viewBox="0 0 16 16"><circle cx="7" cy="7" r="4.500" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10.500 10.500L14 14M5 7h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  edit: '<svg viewBox="0 0 16 16"><path d="M2.500 13.500l.700-3.200 7.300-7.300 2.500 2.500-7.300 7.300z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><path d="M12 3.200L22 20H2z" fill="#fbb315" stroke="#171a4a" stroke-width="1.800" stroke-linejoin="round"/><path d="M12 9.500v5" stroke="#171a4a" stroke-width="2.200" stroke-linecap="round"/><circle cx="12" cy="17.300" r="1.200" fill="#171a4a"/></svg>',
  vside: '<svg viewBox="0 0 16 16"><path d="M4 14L8.500 2" fill="none" stroke="currentColor" stroke-width="2.400" stroke-linecap="round"/><circle cx="11" cy="6" r="1.700" fill="currentColor"/><circle cx="9.800" cy="10.500" r="1.700" fill="currentColor"/></svg>',
  vfront: '<svg viewBox="0 0 16 16"><rect x="2.500" y="2" width="11" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6.300" cy="10.500" r="1.500" fill="currentColor"/><circle cx="9.500" cy="6" r="1.500" fill="currentColor"/></svg>',
  sliders: '<svg viewBox="0 0 16 16"><path d="M2 4.500h12M2 11.500h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="6" cy="4.500" r="2.300" fill="#fff" stroke="currentColor" stroke-width="2"/><circle cx="10.500" cy="11.500" r="2.300" fill="#fff" stroke="currentColor" stroke-width="2"/></svg>',
  amber: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500" fill="#fbb315"/><path d="M12 6.800v6.200" stroke="#171a4a" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="16.800" r="1.400" fill="#171a4a"/></svg>',
  crit: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500" fill="#dc3c3d"/><path d="M12 6.800v6.200" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="16.800" r="1.400" fill="#fff"/></svg>',
  info: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.500" fill="#3248f2"/><path d="M12 11v6" stroke="#fff" stroke-width="2.400" stroke-linecap="round"/><circle cx="12" cy="7.300" r="1.400" fill="#fff"/></svg>',
  plug: '<svg viewBox="0 0 24 24"><path d="M9 3v5M15 3v5M6.500 8h11v3.500a5.500 5.500 0 0 1-11 0zM12 17v4" fill="none" stroke="#ffd23f" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ---------- handles ---------- */
let drag = null, popIdx = -1, handleCount = -1;
const knob = (r, inner) => `<circle class="hit" r="26" fill="transparent"/><g class="knob"><ellipse cy="${r * 0.28}" rx="${r}" ry="${r}" fill="#171a4a" opacity=".22"/><circle class="ring" r="${r}" fill="#fff" stroke="#171a4a" stroke-width="2.500"/>${inner}</g>`;
const ARR_V = '<path d="M-4 -2.500L0 -6.500L4 -2.500M-4 2.500L0 6.500L4 2.500" fill="none" stroke="#171a4a" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>';
const ARR_H = '<path d="M-2.500 -4L-6.500 0L-2.500 4M2.500 -4L6.500 0L2.500 4" fill="none" stroke="#171a4a" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>';
const ARR_R = '<path d="M-6.500 3.500A7.400 7.400 0 0 1 6.500 3.500" fill="none" stroke="#171a4a" stroke-width="2.200" stroke-linecap="round"/><path d="M-8.300 -1L-6.700 3.900L-1.800 2.600M8.300 -1L6.700 3.900L1.800 2.600" fill="none" stroke="#171a4a" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>';
function buildHandles() {
  const n = S.geo.draws.length; handleCount = n;
  let h = (S.view === 'front' ? '<rect class="facehit" id="facehit" fill="transparent"/>' : '<line class="facehit" id="facehit" stroke="transparent" stroke-width="30" stroke-linecap="round"/>') + '<g id="plusmark" opacity="0" pointer-events="none"><circle r="12" fill="#ffd23f" stroke="#171a4a" stroke-width="2.500"/><path d="M-5 0h10M0 -5v10" stroke="#171a4a" stroke-width="2.500" stroke-linecap="round"/></g>';
  h += `<g class="hd" data-h="climber" tabindex="0" role="slider" aria-label="Climber height above the last bolt, metres"><ellipse class="hit" rx="34" ry="56" fill="transparent"/><g class="kpos">${knob(13, ARR_V)}</g></g>`;
  h += `<g class="hd" data-h="belayer" tabindex="0" role="slider" aria-label="Belayer distance from the wall, metres"><ellipse class="hit" cy="-8" rx="32" ry="58" fill="transparent"/><g class="kpos">${knob(13, ARR_H)}</g></g>`;
  h += `<g class="hd" data-h="slack" tabindex="0" role="slider" aria-label="Slack in the rope, metres">${knob(11, ARR_V)}</g>`;
  h += `<g class="hd" data-h="tilt" tabindex="0" role="slider" aria-label="Wall angle, degrees past vertical">${knob(17, ARR_R)}</g>`;
  for (let i = 0; i < n; i++) h += `<g class="hd${i === popIdx ? ' pop' : ''}" data-h="draw" data-i="${i}" tabindex="0" role="slider" aria-label="Quickdraw ${i + 1}, distance along the wall in metres. Delete removes it.">${knob(12.5, '<circle r="4.600" fill="none" stroke="#171a4a" stroke-width="2.600"/>')}</g>`;
  h += '<g id="detached" opacity="0" pointer-events="none"><circle r="15" fill="#fff" stroke="#dc3c3d" stroke-width="3" stroke-dasharray="4 4"/><path d="M-5 -5l10 10M5 -5l-10 10" stroke="#dc3c3d" stroke-width="2.600" stroke-linecap="round"/></g>';
  lHandles.innerHTML = h; popIdx = -1;
}
function placeHandles(D, info) {
  if (handleCount !== S.geo.draws.length) buildHandles();
  const st = info.st, k = cam.k, set = (el, p, extra) => { el.setAttribute('transform', `translate(${n1(p[0])} ${n1(p[1])})`); if (extra) extra(el); };
  // where the quickdraws sit close together in the picture (a tall wall seen whole) their handles shrink to fit between
  const ds = S.geo.draws, near = ds.length > 1 ? Math.min(...ds.slice(1).map((d, i) => d - ds[i])) * D.cs * k : 99, small = clamp(near / 30, 0.42, 1);
  lHandles.querySelectorAll('.hd').forEach((el) => {
    const kind = el.dataset.h;
    el.classList.toggle('drag', !!drag && drag.kind === kind && (kind !== 'draw' || +el.dataset.i === drag.i) && !drag.detached);
    if (kind === 'draw') { const i = +el.dataset.i; set(el, P2(st.bolts[i])); if (small < 1) el.setAttribute('transform', el.getAttribute('transform') + ` scale(${small.toFixed(2)})`); el.setAttribute('aria-valuenow', S.geo.draws[i]); el.setAttribute('aria-valuetext', f1(S.geo.draws[i]) + ' metres along the wall, ' + (D.front ? sideText(S.geo.side[i]) : outText(S.geo.out[i]))); }
    else if (kind === 'climber') { set(el, P2(D.start)); el.querySelector('.kpos').setAttribute('transform', `translate(${n1(0.85 * k)} 0)`); el.setAttribute('aria-valuenow', S.geo.above); el.setAttribute('aria-valuetext', f1(S.geo.above) + ' metres above the last bolt'); }
    else if (kind === 'belayer') { set(el, P2(D.belay)); el.querySelector('.kpos').setAttribute('transform', `translate(0 ${n1(BELAY_Y * k + k * 0.36 + 16)})`); el.setAttribute('aria-valuenow', D.front ? S.geo.belayZ : S.geo.belayX); el.setAttribute('aria-valuetext', D.front ? sideText(S.geo.belayZ) : f1(S.geo.belayX) + ' metres from the wall'); }
    else if (kind === 'slack') { el.style.display = D.front ? 'none' : ''; set(el, [X(info.low[0]), Y(Math.max(info.low[1], 0.12))]); el.setAttribute('aria-valuenow', D.slack); el.setAttribute('aria-valuetext', f1(D.slack) + ' metres of slack'); }
    else if (kind === 'tilt') { el.style.display = D.front ? 'none' : ''; set(el, [X(WALL_LEN * D.sn + D.faceOff - 1.3), Y(WALL_LEN * D.cs)]); el.setAttribute('aria-valuenow', S.geo.angle); el.setAttribute('aria-valuetext', S.geo.angle + ' degrees'); }
  });
  const fh = $('#facehit');
  if (D.front) { fh.setAttribute('x', X(-SIDE_MAX - 0.3)); fh.setAttribute('width', (2 * SIDE_MAX + 0.6) * k); fh.setAttribute('y', Y((WALL_LEN - 2.2) * D.cs)); fh.setAttribute('height', (WALL_LEN - 3.4) * D.cs * k); }
  else { fh.setAttribute('x1', X(1.2 * D.sn + D.faceOff)); fh.setAttribute('y1', Y(1.2 * D.cs)); fh.setAttribute('x2', X((WALL_LEN - 2.2) * D.sn + D.faceOff)); fh.setAttribute('y2', Y((WALL_LEN - 2.2) * D.cs)); }
  const det = $('#detached');
  if (drag && drag.detached) { det.setAttribute('opacity', 1); det.setAttribute('transform', `translate(${n1(drag.px)} ${n1(drag.py)})`); } else det.setAttribute('opacity', 0);
}
const world = (e) => { const r = svg.getBoundingClientRect(); const px = e.clientX - r.left, py = e.clientY - r.top; return { px, py, x: (px - cam.ox) / cam.k, y: (cam.gy - py) / cam.k }; };
const snap = (v) => Math.round(v * 10) / 10;
const alongWall = (w, D) => (D.front ? w.y / D.cs : w.x * D.u[0] + w.y * D.u[1]); // distance up the wall under the pointer
const sideways = (w) => clamp(snap(w.x), -SIDE_MAX, SIDE_MAX);
/* In the side view a quickdraw also moves across the wall's face: out onto a bulge or into a dimple.
   The first few centimetres do nothing, so sliding one along the wall does not dent it by accident,
   and after that it follows the pointer at half its pace, which makes a small distance easy to set. */
const OUT_DEAD = 0.12, OUT_PACE = 0.5;
const outward = (w, D) => w.x * D.n[0] + w.y * D.n[1];
// On a tall wall a metre is few pixels: the finger's way is then counted as it would be on a wall drawn at 40 px a metre,
// so a nudge and a pull right off take the same movement of the hand whatever the wall's height.
const reach = () => Math.min(1, cam.k / 40);
const outFor = (drag, perp) => { const m = (perp - drag.perp0) * reach(), free = Math.sign(m) * Math.max(0, Math.abs(m) - OUT_DEAD); return clamp(Math.round((drag.o0 + free * OUT_PACE) * 20) / 20, -OUT_MAX, OUT_MAX); };
const setSlack = (v) => setValue('slack_m', snap(v)); // the picture edits the shown set's slack
function addDraw(d, z) {
  const g = S.geo, ds = g.draws, zs = g.side;
  if (ds.length >= MAX_DRAWS) return -1;
  fixGeo(g);
  if (d == null) {
    const top = ds[ds.length - 1], mt = maxTopDraw(g);
    if (top + 1.2 <= mt) d = snap(Math.min(top + 2, mt - 0.1));
    else { let bi = 0, bg = ds[0]; for (let i = 1; i < ds.length; i++) if (ds[i] - ds[i - 1] > bg) { bg = ds[i] - ds[i - 1]; bi = i; } if (bg < 1.2) return -1; d = snap((bi ? ds[bi - 1] : 0) + bg / 2); }
  }
  d = snap(d); let i = ds.findIndex((x) => x > d); if (i < 0) i = ds.length;
  const lo = i ? ds[i - 1] + 0.6 : 1.0, hi = i < ds.length ? ds[i] - 0.6 : maxTopDraw(g);
  if (lo > hi + 1e-9) return -1;
  if (z == null) z = snap(i === 0 ? zs[0] : i >= ds.length ? zs[ds.length - 1] : (zs[i - 1] + zs[i]) / 2); // between its neighbours
  ds.splice(i, 0, clamp(d, lo, snap(hi - 0.049))); zs.splice(i, 0, z); g.out.splice(i, 0, 0); g.len.splice(i, 0, null); popIdx = i; handleCount = -1; fixGeo(g); return i;
}
function removeDraw(i) { const ds = S.geo.draws; if (ds.length <= 1) return; if (i == null) i = ds.length - 1; ds.splice(i, 1); S.geo.side.splice(i, 1); S.geo.out.splice(i, 1); S.geo.len.splice(i, 1); handleCount = -1; fixGeo(S.geo); }
/* A wall of another height is bolted afresh: the first quickdraw stays where it is, the last keeps its distance to the
   top, and the ones between are spread evenly at about the spacing they had, thirty at most. What each quickdraw had
   of its own (sideways, bulge, length) goes to the one that takes its place in the row. */
function setWall(m) {
  const g = S.geo; fixGeo(g);
  const ds = g.draws, n0 = ds.length, gapTop = Math.max(0, maxTopDraw(g) - ds[n0 - 1]), gap = clamp(n0 > 1 ? (ds[n0 - 1] - ds[0]) / (n0 - 1) : 2, 1.2, 3.5);
  g.wall = m; WALL_LEN = m + 0.1;
  const top = Math.max(1.6, maxTopDraw(g) - 0.1 - gapTop), first = clamp(ds[0], 1, Math.max(1, top - 0.6));
  const n = clamp(Math.round((top - first) / gap) + 1, top - first < 0.6 ? 1 : 2, MAX_DRAWS), pick = (a) => Array.from({ length: n }, (_, i) => a[n > 1 ? Math.round(i * (n0 - 1) / (n - 1)) : n0 - 1]);
  g.side = pick(g.side); g.out = pick(g.out); g.len = pick(g.len);
  g.draws = Array.from({ length: n }, (_, i) => snap(n > 1 ? first + (top - first) * i / (n - 1) : top));
  popIdx = -1; handleCount = -1; fixGeo(g);
}
function setAngle(a) { S.geo.angle = clamp(Math.round(a), -10, 45); fixGeo(S.geo); }
function dragMove(e) {
  const w = world(e), g = S.geo, D = derive(g);
  if (drag.kind === 'draw') {
    const d = alongWall(w, D), base = drag.base, i = drag.i;
    // pulled off the wall: away from its face in the side view, past its edge in the front view
    const off = D.front ? Math.abs(w.x) > WALL_HALF + (drag.detached ? 0 : 0.35 / reach()) : Math.abs(w.x * D.n[0] + w.y * D.n[1]) > (drag.detached ? 1.0 : 1.5) / reach();
    drag.px = w.px; drag.py = w.py;
    if (off && base.length >= 1) { drag.detached = true; g.draws = base.slice(); g.side = drag.baseSide.slice(); g.out = drag.baseOut.slice(); g.len = drag.baseLen.slice(); }
    else {
      drag.detached = false;
      if (D.front) drag.z = sideways(w); else drag.o = outFor(drag, outward(w, D));
      const lo = i ? base[i - 1] + 0.6 : 1.0, hi = i < base.length ? base[i] - 0.6 : maxTopDraw(g);
      if (lo <= hi) { g.draws = base.slice(); g.draws.splice(i, 0, clamp(snap(d), snap(lo), Math.floor(hi * 10) / 10)); g.side = drag.baseSide.slice(); g.side.splice(i, 0, drag.z); g.out = drag.baseOut.slice(); g.out.splice(i, 0, drag.o); g.len = drag.baseLen.slice(); g.len.splice(i, 0, drag.len); }
    }
    fixGeo(g);
  } else if (drag.kind === 'climber') { g.above = snap(w.y - drag.dy - D.P[D.P.length - 1][1]); fixGeo(g); }
  else if (drag.kind === 'belayer') { if (D.front) g.belayZ = clamp(snap(w.x - drag.dx), -SIDE_MAX, SIDE_MAX); else g.belayX = clamp(snap(w.x - drag.dx), 0.8, 5); }
  else if (drag.kind === 'slack') setSlack(drag.v0 + (drag.y0 - w.y) * 1.6);
  else if (drag.kind === 'tilt') setAngle(Math.atan2(w.x, w.y) * 180 / Math.PI + drag.a0);
  geoChanged(true);
}
function dragStart(e, kind, i) {
  const w = world(e), g = S.geo, D = derive(g);
  drag = { kind, i, id: e.pointerId };
  if (kind === 'draw') { drag.base = g.draws.slice(); drag.base.splice(i, 1); drag.baseSide = g.side.slice(); drag.z = drag.baseSide.splice(i, 1)[0]; drag.baseOut = g.out.slice(); drag.o = drag.o0 = drag.baseOut.splice(i, 1)[0]; drag.baseLen = g.len.slice(); drag.len = drag.baseLen.splice(i, 1)[0]; drag.perp0 = outward(w, D); }
  if (kind === 'climber') drag.dy = w.y - D.yh;
  if (kind === 'belayer') drag.dx = w.x - (D.front ? g.belayZ : g.belayX);
  if (kind === 'slack') { drag.v0 = D.slack; drag.y0 = w.y; }
  if (kind === 'tilt') { cam.frozen = true; drag.a0 = g.angle - Math.atan2(w.x, w.y) * 180 / Math.PI; }
  try { svg.setPointerCapture(e.pointerId); } catch (_) {}
  geoChanged(true);
}
function dragEnd() {
  if (!drag) return;
  const was = drag; drag = null;
  if (was.kind === 'tilt') { cam.frozen = false; camLayout(); camSettle(); }
  handleCount = -1; geoChanged(false);
}
svg.addEventListener('pointerdown', (e) => {
  if (stageEl.dataset.mode !== 'build' || e.button > 0) return;
  const hd = e.target.closest('.hd');
  if (hd) { e.preventDefault(); hd.focus({ preventScroll: true }); dragStart(e, hd.dataset.h, +hd.dataset.i || 0); return; }
  if (e.target.id === 'facehit') {
    e.preventDefault();
    const w = world(e), D = derive(S.geo), i = addDraw(alongWall(w, D), D.front ? sideways(w) : null);
    if (i >= 0) { dragStart(e, 'draw', i); } else flash('No room for another quickdraw there', 'Quickdraws need at least 0.6 m between them.');
  }
});
svg.addEventListener('pointermove', (e) => {
  if (drag && e.pointerId === drag.id) { dragMove(e); return; }
  const pm = $('#plusmark'); if (!pm) return;
  if (e.target.id === 'facehit' && stageEl.dataset.mode === 'build') {
    const w = world(e), D = derive(S.geo), d = clamp(alongWall(w, D), 1.2, WALL_LEN - 2.2);
    pm.setAttribute('transform', `translate(${n1(D.front ? X(sideways(w)) : X(d * D.sn + D.faceOff))} ${n1(Y(d * D.cs))})`); pm.setAttribute('opacity', 1);
  } else pm.setAttribute('opacity', 0);
});
svg.addEventListener('pointerup', dragEnd);
svg.addEventListener('pointercancel', dragEnd);
svg.addEventListener('pointerleave', () => { const pm = $('#plusmark'); if (pm) pm.setAttribute('opacity', 0); });
svg.addEventListener('keydown', (e) => {
  const hd = e.target.closest && e.target.closest('.hd'); if (!hd) return;
  const kind = hd.dataset.h, i = +hd.dataset.i || 0, g = S.geo, front = S.view === 'front', across = e.key === 'ArrowLeft' || e.key === 'ArrowRight';
  const dir = (e.key === 'ArrowUp' || e.key === 'ArrowRight') ? 1 : (e.key === 'ArrowDown' || e.key === 'ArrowLeft') ? -1 : 0;
  if (kind === 'draw' && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeDraw(i); geoChanged(false); return; }
  if (!dir) return;
  e.preventDefault();
  if (kind === 'draw' && front && across) g.side[i] = clamp(snap(g.side[i] + dir * 0.1), -SIDE_MAX, SIDE_MAX);
  else if (kind === 'draw' && across) g.out[i] = clamp(Math.round((g.out[i] + dir * 0.05) * 20) / 20, -OUT_MAX, OUT_MAX); // right is out of the wall, left is into it
  else if (kind === 'draw') { const lo = i ? g.draws[i - 1] + 0.6 : 1.0, hi = i < g.draws.length - 1 ? g.draws[i + 1] - 0.6 : maxTopDraw(g); g.draws[i] = clamp(snap(g.draws[i] + dir * 0.1), snap(lo), Math.floor(hi * 10) / 10); fixGeo(g); }
  else if (kind === 'climber') { g.above = snap(g.above + dir * 0.1); fixGeo(g); }
  else if (kind === 'belayer') { if (front) g.belayZ = clamp(snap(g.belayZ + dir * 0.1), -SIDE_MAX, SIDE_MAX); else g.belayX = clamp(snap(g.belayX + dir * 0.1), 0.8, 5); }
  else if (kind === 'slack') setSlack(curSet().slack_m + dir * 0.1);
  else if (kind === 'tilt') { setAngle(g.angle + dir); camLayout(); camSettle(); }
  geoChanged(false);
  const again = lHandles.querySelector(`.hd[data-h="${kind}"]${kind === 'draw' ? `[data-i="${i}"]` : ''}`); if (again) again.focus({ preventScroll: true });
});
