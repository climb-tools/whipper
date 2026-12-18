/* ---------- camera ----------
   cam.view: null shows the whole wall; { cx, cy, z } closes in z times on the world point (cx, cy). Only the user sets it
   (Scroll to zoom: the wheel, two fingers, + and −), between the whole wall and K_MAX px a metre. */
/* the colours the drawings write out: the style sheet's own (app.css) */
const rootCSS = getComputedStyle(document.documentElement), css = (v) => rootCSS.getPropertyValue(v).trim();
const INK = css('--ink'), SUN = css('--sun'), CRIT = css('--crit'), WARN = css('--warn'), CORAL = css('--coral');
const stageEl = $('#stage'), svg = $('#scene'), lStatic = $('#lStatic'), lLive = $('#lLive'), lHandles = $('#lHandles'), defs = $('#defs');
/* recenter: lay the whole wall out in the middle next time; k, k0: px a metre now and for the whole wall; ox, gy: the screen x
   of x = 0 and y of the ground; W, H: the picture's size; frozen: no new layout during a drag; view: the close view or null;
   view0: the last layout was a close view; keepK: the scale a slid close view keeps; box: the frame laid out (layout);
   pit: the drop below a rescue stance shown, m; topH, dockH: the top row's and the docks' height, px; rb: how far down
   the top left corner is taken (resetBottom); ctl: the controls over the film (ctlBoxes); grow: the picture's scale while a
   drag grows the wall (growStart) */
const cam = { recenter: true, k: 30, k0: 30, ox: 100, gy: 700, W: 600, H: 900, frozen: false, view: null, view0: false, keepK: null, box: null, pit: 0, topH: 0, dockH: 0, rb: null, ctl: [], grow: null };
const X = (x) => cam.ox + x * cam.k, Y = (y) => cam.gy - y * cam.k;
const P2 = (p) => [X(p[0]), Y(p[1])];
const n1 = (v) => round(v, 0.1);
const pt = (p) => n1(X(p[0])) + ' ' + n1(Y(p[1]));
const K_MAX = 60; // the closest view: 60 px a metre (two quickdraws 2 m apart are 120 px apart)
const zMax = () => Math.max(1, K_MAX / cam.k0);
const PHONE_MQ = '(max-width:640px)', NARROW_W = 560; // a phone, as app.css has it; a picture narrow enough for tighter margins
const SCALE_W = 40; // the strip down the left edge that the height scale takes; what is written on the wall starts right of it
/* The picture shows what must be shown: the wall's outline with the ground, the belayer and the climber, and room for the
   labels on the right; on the results the drop below a rescue belayer's stance. Its scale follows nothing else. */
function layout(D) {
  const r = stageEl.getBoundingClientRect();
  cam.W = r.width; cam.H = r.height; cam.pit = pitShown();
  const tp = $('#stagetop'); cam.topH = tp ? tp.offsetHeight : 0;
  // the picture starts below the controls at the top; on a phone they are a block of two or three rows, all of it measured
  // (the set and the falls in the row under the top one), with room for the handles and the labels at the wall's top
  let low = tp && tp.lastElementChild ? tp.getBoundingClientRect().bottom - r.top : 0;
  const phone = matchMedia(PHONE_MQ).matches;
  if (phone && tp) for (const c of tp.children) { if (c.matches('.tinfo, .infop')) continue; const b = c.getBoundingClientRect(); if (b.height) low = Math.max(low, b.bottom - r.top); }
  const head = low ? Math.max(58, low + (phone ? 22 : 6)) : 58;
  // what the controls at the bottom cover: a dock of one row leaves the usual room, one that wraps to a second row pushes the ground up by that row.
  // Always the taller of the two docks at this width, measured now, so the scale is the same on the wall and on the results whatever came before.
  const oneRow = cam.W < NARROW_W ? 70 : 80;
  const dockH = (el) => { if (!el || !el.firstElementChild) return 0; if (!el.hidden) return el.offsetHeight; el.style.visibility = 'hidden'; el.hidden = false; const h = el.offsetHeight; el.hidden = true; el.style.visibility = ''; return h; };
  cam.dockH = Math.max(dockH($('#dockBuild')), dockH($('#dockWatch')));
  const floor = (cam.W < NARROW_W ? 134 : 150) + Math.max(0, cam.dockH - oneRow), prof = D.prof;
  const xs = prof.pts.map((p) => p[0]), minX = Math.min(...xs), maxX = Math.max(...xs), top = prof.top[1];
  const sideR = Math.max(maxX + 1.0, W.belayX + 1.0, D.startX + 1.1, minX + 5.2), sideL = minX - 0.4;
  const right = D.front ? WALL_HALF + 0.3 : sideR, left = D.front ? -WALL_HALF - 0.3 : sideL;
  // in Front the wall sits in the middle of the picture, as far in from the right edge as the height scale takes on the left;
  // in Side there is room for the labels right of the climber and the belayer
  const LpF = SCALE_W + 8, LpS = SCALE_W + 26, RpS = cam.W - 16 - (cam.W < NARROW_W ? 92 : 130);
  const Lp = D.front ? LpF : LpS, Rp = D.front ? cam.W - LpF : RpS;
  // one scale for Side and Front, so the wall is as high in either: the one at which the wall's height and its outline from the
  // side fit. Front shows as much of the wall's width as that leaves, with the quickdraws and the belayer in it.
  const zOut = Math.max(Math.abs(D.belay3[2]), ...D.P3.map((p) => Math.abs(p[2]))) + 1.0;
  cam.k0 = Math.min((cam.H - floor - head) / (top + 0.5 + cam.pit), (RpS - LpS) / (sideR - sideL), (cam.W - 2 * LpF) / (2 * zOut));
  cam.box = { left, right, top, Lp, Rp, head, floor };
  const v = cam.view;
  if (!v) { // the whole wall: in the middle at first (and after Reset, a close view or a new window size); after that the foot
    // keeps its place on the screen, moved sideways only as far as the outline needs to fit (no sideways jump when a drag ends)
    const fx = cam.ox + prof.foot[0] * cam.k, fresh = D.front || cam.recenter || cam.view0 || !isFinite(fx); // Front: always in the middle
    cam.k = cam.k0; cam.gy = cam.H - floor - cam.pit * cam.k;
    cam.ox = fresh ? (Lp + Rp) / 2 - cam.k * (left + right) / 2 : clamp(fx - prof.foot[0] * cam.k, Lp - cam.k * left, Math.max(Lp - cam.k * left, Rp - cam.k * right));
    cam.recenter = false; cam.view0 = false; return;
  }
  cam.view0 = true; // a close view: the whole wall comes back in the middle
  if (cam.keepK) { v.z = cam.keepK / cam.k0; cam.keepK = null; } // after a drag that slid the close view: the same scale
  v.z = clamp(v.z, 1, zMax()); cam.k = cam.k0 * v.z;
  // keep the close view on the wall: never past the ground, the top or the sides
  const hh = (cam.H - floor - head) / (2 * cam.k), hw = (cam.W - 16 - 8) / (2 * cam.k);
  v.cy = top + 0.5 < 2 * hh ? (top + 0.5) / 2 : clamp(v.cy, hh, top + 0.5 - hh);
  { const a = left + hw - 0.6, b = right - hw + 0.6; v.cx = clamp(v.cx, Math.min(a, b), Math.max(a, b)); } // a narrow wall may sit anywhere across, as long as it is all in
  // and the face itself stays in the picture, at least a metre of it in from either side
  const y0 = v.cy - hh, y1 = v.cy + hh, fx = prof.pts.filter((p) => p[1] >= y0 && p[1] <= y1).map((p) => p[0]).concat(levelXs(prof.pts, y0), levelXs(prof.pts, y1));
  if (fx.length && !D.front) { const m = Math.min(1, hw * 0.5), lo = Math.min(...fx) + m - hw, hi = Math.max(...fx) - m + hw; if (lo <= hi) v.cx = clamp(v.cx, lo, hi); }
  cam.ox = cam.W / 2 - v.cx * cam.k;
  cam.gy = head + (cam.H - floor - head) / 2 + v.cy * cam.k;
}
/* While the wall is dragged the picture changes its scale only when the wall's outline (with the ground, the belayer and
   the usual margins) no longer fits; never because of where the pointer is. It scales about the foot, the ground staying
   where it is, and during a drag it only grows (room is given back when the drag ends).
   A kink or the top follows the finger within the picture. Held past the picture's edge (more than EDGE_DEAD px), it goes
   on moving that way at a steady pace (GROW_RATE of the wall's height a second, after a soft start of GROW_EASE s), the
   wall grows, and the picture follows the outline. A close view keeps its scale: there the kink or top held at the edge
   slides the view along instead, at the same calm pace. The belayer dragged out does the same. Letting go changes nothing,
   unless the outline grew smaller during the drag. */
const EDGE_DEAD = 6, GROW_RATE = 0.2, GROW_EASE = 0.8, PAN_PX = 130;
const dragFrame = () => { const b = cam.box; return b && { top: b.head, right: b.Rp, left: b.Lp, bottom: cam.H - b.floor }; };
function growLayout(D) {
  const g = cam.grow, f = dragFrame(); if (!g || g.zoomed || !f) return;
  const prof = D.prof, xs = prof.pts.map((p) => p[0]), minX = Math.min(...xs), foot = prof.foot[0];
  if (g.fx == null) g.fx = g.ox + foot * g.k0;
  const b = cam.box, right = Math.max(Math.max(...xs) + 1.0, W.belayX + 1.0, D.start[0] + 1.1, minX + 5.2) - foot, left = minX - 0.4 - foot;
  g.k = Math.min(g.k, (g.gy - b.head) / (prof.top[1] + 0.5), (b.Rp - b.Lp) / (right - left));
  g.fx = clamp(g.fx, b.Lp - left * g.k, b.Rp - right * g.k);
  cam.k = g.k; cam.gy = g.gy; cam.ox = g.fx - foot * g.k;
}
/* where a dragged kink may go in the picture as it is: inside the frame, with the outline's margins */
function frameClamp(p) {
  const f = dragFrame(); if (!cam.grow || !f || cam.grow.zoomed) return p;
  return [clamp(p[0], (f.left - cam.ox) / cam.k + 0.4, (f.right - cam.ox) / cam.k - 1.0), Math.min(p[1], (cam.gy - f.top) / cam.k - 0.5)];
}
/* how far past the frame's edge the pointer is held, beyond the dead band: [x, y] each -1..1 */
function pastEdge() {
  const f = dragFrame(); if (!f || drag.px == null) return [0, 0];
  const o = (v) => clamp((v - EDGE_DEAD) / 30, 0, 1);
  return [o(drag.px - f.right) - o(f.left - drag.px), o(f.top - drag.py) - (cam.grow.zoomed ? o(drag.py - f.bottom) : 0)];
}
let growT = 0, edgeT = 0;
function growTick(t) {
  if (!drag || !cam.grow) { growT = 0; return; }
  const dt = growT ? Math.min(0.05, (t - growT) / 1000) : 0; growT = t;
  const e = drag.moved ? pastEdge() : [0, 0];
  if (e[0] || e[1]) {
    edgeT += dt; const ease = smooth(Math.min(1, edgeT / GROW_EASE)), h = Math.max(10, W.ctrl[W.ctrl.length - 1][1]);
    if (cam.grow.zoomed) { cam.ox -= e[0] * PAN_PX * ease * dt; cam.gy += e[1] * PAN_PX * ease * dt; edgeMove(drag, null); }
    else edgeMove(drag, [e[0] * GROW_RATE * h * ease * dt, e[1] * GROW_RATE * h * ease * dt]);
    paintBuild();
  } else edgeT = 0;
  requestAnimationFrame(growTick);
}
function growStart() {
  if (S.view === 'front' || !['kink', 'tilt', 'belayer'].includes(drag.kind)) return; // the picture follows the wall's outline while it is dragged
  cam.grow = zoomed() ? { zoomed: true } : { k: cam.k, k0: cam.k, ox: cam.ox, gy: cam.gy };
  growT = 0; edgeT = 0; requestAnimationFrame(growTick);
}
function growEnd() {
  const g = cam.grow; cam.grow = null; if (!g) return;
  if (g.zoomed && cam.view && cam.box) { const my = cam.box.head + (cam.H - cam.box.floor - cam.box.head) / 2; cam.view.cx = (cam.W / 2 - cam.ox) / cam.k; cam.view.cy = (cam.gy - my) / cam.k; cam.keepK = cam.k; }
}
const zoomed = () => !!cam.view && cam.view.z > 1.001;
function zoomAt(px, py, f) { // keep the world point under (px, py) where it is
  if (!cam.box) return;
  const w = [(px - cam.ox) / cam.k, (cam.gy - py) / cam.k], z0 = cam.view ? cam.view.z : 1, z = clamp(z0 * f, 1, zMax());
  if (z < 1.001) { cam.view = null; return; }
  const k = cam.k0 * z, mx = cam.W / 2, my = cam.box.head + (cam.H - cam.box.floor - cam.box.head) / 2;
  cam.view = { z, cx: w[0] - (px - mx) / k, cy: w[1] + (py - my) / k };
}
function panBy(dx, dy) { if (!cam.view) return; cam.view.cx -= dx / cam.k; cam.view.cy += dy / cam.k; }

const pitShown = () => (S.tab === 'results' && RUNS.some((r) => r.kind === 'rescue') ? curSet().ledge : 0); // the drop below the stance, when the shown set has a rescue catch
/* ---------- text pills ---------- */
const mctx = document.createElement('canvas').getContext('2d');
const TW = new Map(); // the widths measured so far: the same numbers and names come back every frame
const tw = (t, font) => {
  const f = font || '600 12.5px Figtree', key = f + '|' + t; let w = TW.get(key);
  if (w == null) { if (TW.size > 5000) TW.clear(); mctx.font = f; w = mctx.measureText(t).width; TW.set(key, w); }
  return w;
};
if (document.fonts) document.fonts.addEventListener('loadingdone', () => TW.clear()); // measured before the fonts came: again
/* Where a label goes: its left edge, width and height (the text set a little smaller if that keeps it inside the picture). */
function pillBox(x, text, o) {
  let fs = o.fs || 12.5, pad = o.pad || 16, w = tw(text, '600 ' + fs + 'px Figtree') + pad; const h = o.h || 24;
  const left = (ww) => (o.anchor === 'start' ? x : o.anchor === 'end' ? x - ww : x - ww / 2);
  // a label stays inside the picture: set a little smaller if that is enough, pushed in from the edge if not
  if (left(w) + w > cam.W - 4 && !o.fs) { fs = 11.5; pad = 12; w = tw(text, '600 ' + fs + 'px Figtree') + pad; }
  const ax = cam.W > w + 8 ? clamp(left(w), o.minX || 4, cam.W - w - 4) : left(w);
  return { ax, w, h, fs };
}
function pill(x, y, text, o) {
  o = o || {};
  const { ax, w, h, fs } = pillBox(x, text, o);
  return `<g><rect x="${n1(ax)}" y="${n1(y - h / 2)}" width="${n1(w)}" height="${h}" rx="${h / 2}" fill="${o.bg || '#fff'}"${o.stroke ? ` stroke="${o.stroke}" stroke-width="1.5"` : ''}/><text x="${n1(ax + w / 2)}" y="${n1(y + fs * 0.35)}" text-anchor="middle" font-size="${fs}" font-weight="600" fill="${o.fg || INK}">${esc(text)}</text></g>`;
}
/* the small line marks in front of a number, 12 px wide from (x, y), its left middle */
const glyphPath = (d, c, w = 1.6, more = '') => `<path d="${d}" stroke="${c}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"${more}/>`;
const glyphAt = (x, y, s) => `<g transform="translate(${x} ${y})">${s}</g>`; // a mark drawn with (0, 0) at its left middle
const GLYPH = {
  turn: (x, y, c) => `<path d="M${x} ${y + 5}H${x + 11}M${x} ${y + 5}L${x + 8} ${y - 5}M${x + 6} ${y + 5}A6 6 0 0 0 ${x + 3.7} ${y + 0.3}" stroke="${c}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  slack: (x, y, c) => `<path d="M${x} ${y - 4}Q${x + 6} ${y + 10} ${x + 12} ${y - 4}" stroke="${c}" stroke-width="1.7" fill="none" stroke-linecap="round"/>`,
  dist: (x, y, c) => `<path d="M${x} ${y - 5}v10M${x + 12} ${y - 5}v10M${x + 2} ${y}h8M${x + 4.5} ${y - 2.5}l-2.5 2.5 2.5 2.5M${x + 7.5} ${y - 2.5}l2.5 2.5-2.5 2.5" stroke="${c}" stroke-width="1.5" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  fall: (x, y, c) => glyphAt(x, y, glyphPath('M6 -5V5M2 -5H10M3 2L6 5L9 2', c)),
  lift: (x, y, c) => glyphAt(x, y, glyphPath('M6 5V-5M2 5H10M3 -2L6 -5L9 -2', c)),
  force: (x, y, c) => glyphAt(x, y, glyphPath('M1 5L7 -1', c, 2) + `<path d="M11.5 -5.5L4.2 -3.6L9.6 1.8Z" fill="${c}"/>`),
  hitDraw: (x, y, c) => glyphAt(x, y, `<circle cx="3.5" cy="2.2" r="3" stroke="${c}" stroke-width="1.6" fill="none"/>` + glyphPath('M8.2 -0.6L12 -2.6M6.3 -2.4L7.6 -6.2M8.6 3L12.4 3.6', c)),
  hitWall: (x, y, c) => glyphAt(x, y, glyphPath('M1.2 -6V6', c, 2.2) + glyphPath('M5 0H11.5M5 -2L10 -5.5M5 2L10 5.5', c)),
  hitGround: (x, y, c) => glyphAt(x, y, glyphPath('M0 5.6H12', c, 2.2) + glyphPath('M6 2V-5M4 2L1 -3.5M8 2L11 -3.5', c)),
  drop: (x, y, c) => glyphAt(x, y, glyphPath('M0 -4.5H5V5.5', c, 2) + glyphPath('M9.5 -4.5V4.5M7 2L9.5 4.5L12 2', c)),
  slide: (x, y, c) => glyphAt(x, y, glyphPath('M0 5L12 -1', c) + `<circle cx="5" cy="-0.4" r="2.4" fill="${c}"/>`),
  over: (x, y, c) => glyphAt(x, y, glyphPath('M2 5V-6', c, 1.2, ' stroke-dasharray="1.5 2.2"') + glyphPath('M2 5L10.5 -5.5M2 -1.2A6.2 6.2 0 0 1 5.99 0.25', c)),
  slab: (x, y, c) => glyphAt(x, y, glyphPath('M10 5V-6', c, 1.2, ' stroke-dasharray="1.5 2.2"') + glyphPath('M10 5L1.5 -5.5M10 -1.2A6.2 6.2 0 0 0 6.01 0.25', c)),
};
const glyphIcon = (g, c) => `<svg viewBox="-2 -7 16 14" width="16" height="14" aria-hidden="true">${GLYPH[g](0, 0, c || INK)}</svg>`;
/* where a number in a round pill goes: its left edge, width and height (gpill) */
const gpillBox = (x, text, o) => { const gw = o.g ? 17 : 0, w = tw(text, '700 12px Figtree') + 16 + gw; return { ax: clamp(o.anchor === 'end' ? x - w : x, o.minX || 4, Math.max(o.minX || 4, cam.W - w - 4)), w, h: 22, gw }; };
/* the box it takes in the picture, { x0, x1, y0, y1 }, at height y */
const gpillRect = (x, y, text, o) => { const b = gpillBox(x, text, o); return { x0: b.ax, x1: b.ax + b.w, y0: y - b.h / 2, y1: y + b.h / 2 }; };
/* a number in a round pill, with a line mark in front of it (o.g); o.m names what it shows */
function gpill(x, y, text, o) {
  o = o || {};
  const fs = 12, { ax, w, h, gw } = gpillBox(x, text, o), fg = o.fg || INK;
  return `<g class="gp"${o.m ? ` data-m="${o.m}"` : ''}><rect x="${n1(ax)}" y="${n1(y - h / 2)}" width="${n1(w)}" height="${h}" rx="${h / 2}" fill="${o.bg || '#fff'}"/>${o.g ? GLYPH[o.g](n1(ax + 8), n1(y), fg) : ''}<text x="${n1(ax + 8 + gw)}" y="${n1(y + fs * 0.36)}" font-size="${fs}" font-weight="700" fill="${fg}">${esc(text)}</text></g>`;
}
/* The height scale as a measuring rule while the wall is built: beside the metres, bars for the height above the last
   bolt (coral, and thin below it the last quickdraw's length), the free fall straight down (white on the rock, ink on the
   sky) and where the rope comes tight, down to the ground (pale); each with its number, and a faint line across to the
   climber, the last bolt and where the rope comes tight. The free fall is twice the coral bar and the quickdraw, plus the
   slack (derive). When friction holds the climber on the rock before the rope comes tight, the middle bar is the drop
   sliding down the rock and the pale one starts where they stop. Heights above the ground are the harness's. */
const RULE = { above: CORAL, free: ['#fff', INK], tight: ['#9aa6f0', '#b9c1f5'], lift: SUN, sky: '#4b4f7d', x: 28, px: 46 };
/* the colours of a label: ink, the sun (chosen, or the belayer's lift), a see-through blue on the rock, white */
const PILL_LOOK = { ink: { bg: INK, fg: '#fff' }, sun: { bg: SUN, fg: INK }, rock: { bg: 'rgba(16,28,156,.6)', fg: '#fff' }, white: { bg: '#fff', fg: INK } };
/* a bar of the rule in column bx from height a to b, and a faint line from x0 to x1 on the screen at height y */
const ruleBar = (bx, a, b, c, w = 6) => `<rect x="${bx}" y="${n1(Y(Math.max(a, b)))}" width="${w}" height="${n1(Math.max(0, Math.abs(a - b) * cam.k))}" rx="${w / 3}" fill="${c}"/>`;
const ruleAcross = (y, x0, x1, c) => `<path d="M${n1(x0)} ${n1(Y(y))}H${n1(x1)}" stroke="${c}" stroke-width="1" stroke-dasharray="2 4" opacity=".6"/>`;
/* a faint line from the rule across to x on the screen at height y: white over the rock, dark over the sky */
function ruleTo(D, y, x) {
  const a = RULE.px - 2, r0 = D.front ? X(-WALL_HALF) : -1e9, r1 = D.front ? X(WALL_HALF) : X(faceAt(D.prof, y));
  const seg = (p, q, c) => (q - p > 2 ? ruleAcross(y, p, q, c) : '');
  return seg(a, Math.min(x, r0), RULE.sky) + seg(Math.max(a, r0), Math.min(x, r1), '#fff') + seg(Math.max(a, r1), x, RULE.sky);
}
/* is the rule on the rock (white marks) or on the sky (ink): in Front the wall may stand clear of the left edge */
const ruleOnRock = (D) => !D.front || X(-WALL_HALF) <= SCALE_W + 4;
function ruleAt(D) {
  const n = D.P.length, rest = D.restY != null, hit = D.hitsGround, ty = D.tightAt, lb = D.P[n - 1][1];
  const rb = cam.rb != null ? cam.rb : -1e9, ph = 22;
  let y1 = Math.max(Y(D.yh) - 11, rb + 14);
  let y2 = Math.max(Y((D.yh + ty) / 2) + 5, y1 + ph + 2);
  let y3 = Math.max(Y(ty) + 11, y2 + ph + 2);
  // on a low wall drawn small the stack would reach down to the foot, the belayer and the slack: it goes up instead, onto the sky
  const yEnd = hit ? y2 : y3, lim = cam.gy - 30;
  if (yEnd > lim) { const up = Math.min(yEnd - lim, Math.max(0, y1 - (rb + 14))); y1 -= up; y2 -= up; y3 -= up; }
  const pills = [[y1, f1(S.geo.above), 'above']].concat(rest ? [[y2, f1(D.yh - D.restY), 'slide'], [y3, f1(D.restY), 'rest']] : [[y2, f1(D.freeFall), 'free']].concat(hit ? [] : [[y3, f1(D.tightY), 'tight']]));
  // the boxes of its numbers, for the other labels to keep clear of
  const boxes = pills.map(([y, t]) => gpillRect(RULE.px, y, t, { anchor: 'start', minX: RULE.px }));
  return { hit, ty, lb, len: D.lens[n - 1], pills, boxes, y0: Math.min(y1, Y(D.yh)) };
}
function ruleSVG(D, r, onRock) {
  const n = D.P.length, i = onRock ? 0 : 1, x = RULE.x, hot = drag && drag.kind === 'climber';
  const across = (y, to) => ruleTo(D, y, X(to));
  let h = across(D.yh, D.start[0]) + across(r.lb, D.P[n - 1][0]) + (r.hit ? '' : across(r.ty, D.restY != null ? stopAt(D)[0] : D.top[0]));
  h += ruleBar(x, D.yh, r.lb, RULE.above) + ruleBar(x + 2, r.lb, r.lb - r.len, RULE.above, 2) + ruleBar(x + 8, D.yh, r.ty, RULE.free[i]) + (r.hit ? '' : ruleBar(x + 8, r.ty, 0, RULE.tight[i]));
  const look = { above: hot ? PILL_LOOK.sun : { bg: RULE.above, fg: '#fff' }, free: PILL_LOOK.ink, slide: PILL_LOOK.ink, tight: PILL_LOOK.white, rest: PILL_LOOK.white };
  r.pills.forEach(([y, t, m]) => { h += gpill(RULE.px, y, t, { anchor: 'start', m, minX: RULE.px, ...look[m] }); });
  return `<g class="hrule">${h}</g>`;
}
/* where friction holds the climber on the rock before the rope comes tight: their harness by the rock at that height */
const stopAt = (D) => [D.front ? D.start[0] : faceAt(D.prof, D.restY) + HX, D.restY];
/* does a label from x0 to x1, hh above and below y, cover one of the rule's numbers (boxes: ruleAt) */
const boxHit = (boxes, x0, x1, y, hh) => boxes.some((b) => x0 < b.x1 && x1 > b.x0 && y - hh < b.y1 && y + hh > b.y0);
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
};

/* ---------- the static scenery: air, wall, floor ---------- */
const HOLD_COL = ['#ffffff', '#b9c5ff', INK, '#8ea0ff'];
let HOLDS = { L: -1, o: [] };
function holds(L) { // the same holds low down whatever the height, and more of them on a taller wall
  if (Math.abs(HOLDS.L - L) < 1e-9) return HOLDS.o;
  const o = []; let d = 0.7, i = 0; while (d < L - 0.5) { const r = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1; o.push([d, 0.16 + r * 0.26, 0.07 + ((r * 7) % 1) * 0.11, i % 4]); d += 0.62 + ((r * 13) % 1) * 0.75; i++; }
  HOLDS = { L, o }; return o;
}
/* the scale in metres at the left edge, written on the wall: every metre on a wall of ordinary height, every five or ten on a
   tall one; without a colour the faint lines across, drawn behind the wall */
const resetBottom = () => { // how far down the top left corner is taken: by Reset, or by the set and the falls
  let y = -1e9; const t = stageEl.getBoundingClientRect().top;
  document.querySelectorAll('#stagetop .treset, #stagetop .sstep').forEach((b) => { const r = b.getBoundingClientRect(); if (r.height) y = Math.max(y, r.bottom - t + 4); });
  return y;
};
/* what the film's labels keep clear of: the controls over the picture (the set and the catch, the buttons at the top right,
   the i, the dock), as boxes { x0, x1, y0, y1 } in the picture */
const ctlBoxes = () => {
  if (stageEl.dataset.mode !== 'watch') return [];
  const t = stageEl.getBoundingClientRect();
  return [...document.querySelectorAll('#stagetop .sstep, #stagetop .tools > :not(.toolsw), #stagetop .tinfo, #dockWatch')].map((e) => e.getBoundingClientRect())
    .filter((r) => r.width && r.height).map((r) => ({ x0: r.left - t.left, x1: r.right - t.left, y0: r.top - t.top, y1: r.bottom - t.top }));
};
/* both read at once (cam.rb, cam.ctl), before the layers are written, so that reading them does not lay the page out again */
const readCorner = () => { cam.rb = resetBottom(); cam.ctl = ctlBoxes(); };
function scaleSVG(col, rim, rule, yh) {
  const k = cam.k, big = k >= 22 ? 2 : k >= 11 ? 5 : 10, small = k >= 11 ? 1 : 5, top = Math.floor(rim);
  const rb = cam.rb != null ? cam.rb : resetBottom(); // what stands in the top left corner: the scale gives way under it (read in renderScene)
  // beside the rule (rule: ruleAt) a metre's number gives way to the rule's numbers and to the bar above the last bolt
  const free = (m) => !rule || (rule.pills.every((p) => Math.abs(Y(m) - p[0]) > 16) && !(Y(m) > rule.y0 - 6 && Y(m) < Y(rule.lb) + 6));
  const named = (m) => m % big === 0 && m <= rim - 9 / k && Y(m) > Math.max(-12, rb) && Y(m) < cam.H + 12 && free(m); // only what is on the screen
  let h = '', last = 0;
  for (let m = 1; m <= top; m++) if (named(m) && (yh == null || m > yh)) last = m; // the unit goes above the climber's start (yh): beside the rule's bars it would run into them
  if (!col) { for (let m = 1; m <= top + 3; m++) if (m % big === 0) h += `<path d="M0 ${n1(Y(m))}H${cam.W}" stroke="${INK}" stroke-opacity=".06"/>`; return h; }
  for (let m = 1; m <= top; m++) {
    if (m % small || m > rim - 3 / k || Y(m) < Math.max(-12, rb) || Y(m) > cam.H + 12) continue;
    h += `<path d="M0 ${n1(Y(m))}h${m % big ? 6 : 11}" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/>`;
    if (named(m)) h += `<text x="16" y="${n1(Y(m) + 4)}" font-size="11.5" font-weight="600" fill="${col}">${m}${m === last ? ' m' : ''}</text>`;
  }
  return `<g class="hscale">${h}</g>`;
}
function wallPath(prof) {
  const pts = prof.pts, T = P2(prof.top), gy = cam.gy, rr = Math.min(30, cam.k * 0.6), u = norm(sub(prof.top, pts[pts.length - 2]));
  const r2_ = u[0] < 0.3 ? rr : 0; // round the top edge, unless the wall tops out over a roof
  let d = `M${n1(X(prof.foot[0]))} ${gy + 4}`;
  pts.slice(0, -1).forEach((p) => { d += `L${pt(p)}`; });
  d += r2_ ? `L${n1(T[0] - u[0] * r2_)} ${n1(T[1] + u[1] * r2_)}Q${n1(T[0])} ${n1(T[1])} ${n1(T[0] - r2_)} ${n1(T[1])}` : `L${n1(T[0])} ${n1(T[1])}`;
  const far = Math.min(-80, X(Math.min(...pts.map((p) => p[0])) - 5));
  return d + `L${n1(far)} ${n1(T[1])}L${n1(far)} ${gy + 4}Z`;
}
/* An element is written only when its HTML changes (during most drags the scenery stays as it is); true when it was.
   patch also keeps the keyboard focus on the same control, found again by its id or by data-act and data-k/v/d/i, and,
   unless still (what does not scroll, and is written during drags: reading the scroll would lay the page out), the scroll. */
const put = (el, h) => { if (el._html === h) return false; el.innerHTML = h; el._html = h; return true; };
function patch(el, html, still) {
  if (el._html === html) return;
  const a = document.activeElement, inside = a && el.contains(a);
  const sel = !inside ? null : a.id ? '#' + a.id : a.dataset.act ? `[data-act="${a.dataset.act}"]` + ['k', 'v', 'd', 'i'].map((k) => (a.dataset[k] != null ? `[data-${k}="${a.dataset[k]}"]` : '')).join('') : null;
  const top = still ? 0 : el.scrollTop, left = still ? 0 : el.scrollLeft;
  put(el, html);
  if (!still) { el.scrollTop = top; el.scrollLeft = left; }
  if (sel) { const again = el.querySelector(sel); if (again) again.focus({ preventScroll: true }); }
}
/* What both views have: the rock's patterns, laid from ox on the ground; the sky; the rock; the ground, with the strip in
   front of the wall (GROUND_M deep) from x, w wide. The belayer's labels and handle sit under that strip, at groundY(). */
const GROUND_M = 0.36;
const groundY = () => cam.gy + cam.k * GROUND_M + 16;
function wallDefs(ox, wall) {
  const k = cam.k, at0 = `patternUnits="userSpaceOnUse" patternTransform="translate(${n1(ox)} ${cam.gy})"`;
  put(defs,
    `<pattern id="nuts" width="${n1(k * 0.5)}" height="${n1(k * 0.5)}" ${at0}><circle cx="${n1(k * 0.25)}" cy="${n1(k * 0.25)}" r="${n1(Math.max(1.1, k * 0.032))}" fill="#fff" opacity=".2"/></pattern>` +
    `<pattern id="seams" width="${n1(k * 2.44)}" height="${n1(k * 2.44)}" ${at0}><path d="M0 0H${n1(k * 2.44)}M${n1(k * 1.22)} 0V${n1(k * 2.44)}M0 ${n1(k * 1.22)}H${n1(k * 1.22)}" stroke="#101c9c" stroke-width="1.5" opacity=".28" fill="none"/></pattern>` +
    `<clipPath id="wallclip"><path d="${wall}"/></clipPath>`);
}
const skySVG = () => `<rect width="${cam.W}" height="${cam.H}" fill="#e6ecff"/><circle cx="${n1(cam.W * 0.8)}" cy="${n1(cam.H * 0.2)}" r="${n1(cam.W * 0.34)}" fill="#eef2ff"/>`;
const rockSVG = (wall) => `<path d="${wall}" fill="#3248f2"/><path d="${wall}" fill="url(#seams)"/><path d="${wall}" fill="url(#nuts)"/>`;
const groundSVG = (x, w) => { const gy = cam.gy; return `<rect x="0" y="${gy}" width="${cam.W}" height="${Math.max(0, cam.H - gy)}" fill="${INK}"/><rect x="${n1(x)}" y="${gy}" width="${n1(w)}" height="${n1(cam.k * GROUND_M)}" rx="7" fill="#4a5be0"/><rect x="${n1(x)}" y="${gy}" width="${n1(w)}" height="4" rx="2" fill="#8ea0ff"/>`; };
function renderStatic(D) {
  const k = cam.k, prof = D.prof, wall = wallPath(prof), F = P2(prof.foot);
  const e = Math.max(5, k * 0.13);
  wallDefs(F[0], wall);
  let h = skySVG() + scaleSVG(null, prof.top[1]);
  holds(prof.L).forEach((o) => { const f = at(prof, o[0]), c = P2(f.p); h += `<ellipse cx="${n1(c[0])}" cy="${n1(c[1])}" rx="${n1(o[2] * k)}" ry="${n1(o[1] * k * 0.5)}" transform="rotate(${n1(f.ang)} ${n1(c[0])} ${n1(c[1])})" fill="${HOLD_COL[o[3]]}"/>`; });
  // the face catches the light in a strip along its edge
  const rim = 'M' + prof.pts.map(pt).join('L') + `L${n1(Math.min(-80, X(Math.min(...prof.pts.map((p) => p[0])) - 5)))} ${n1(Y(prof.top[1]))}`;
  h += rockSVG(wall) + `<g clip-path="url(#wallclip)"><path d="${rim}" fill="none" stroke="#6c7fff" stroke-width="${n1(e * 2)}" stroke-linejoin="round"/></g>`;
  const build = stageEl.dataset.mode === 'build', wallTool = build && S.tool === 'wall', c = W.ctrl;
  const rule = build ? ruleAt(D) : null, boxes = rule ? rule.boxes : [];
  h += scaleSVG('#dfe5ff', prof.top[1], rule, D.yh) + (build ? ruleSVG(D, rule, true) : '');
  h += groundSVG(F[0] - k * 0.5, cam.W - F[0] + k * 0.5 + 40);
  // over the wall while it is built: the whole wall's angle, the sections' names (in Wall a press on one picks it), the kinks
  if (build) {
    const big = bigAngle(D, boxes); h += big.h;
    const avoid = (wallTool ? c.slice(1).map((p) => P2(p).concat(16)).concat([tiltAt(boxes).concat(20)]) : D.P.map((p) => P2(p).concat(16))).concat(big.box ? [big.box] : []);
    if (c.length > 2) h += sectionLabels(runs(c, false), { sel: wallTool ? W.sel : -1, tab: wallTool, avoid, boxes }); // one section: the big figure says it
    if (!wallTool) c.slice(1, -1).forEach((p) => { const q = P2(p); h += `<circle cx="${n1(q[0])}" cy="${n1(q[1])}" r="3.5" fill="#fff" stroke="${INK}" stroke-width="1.5"/>`; }); // kinks, small and still
  }
  put(lStatic, h);
  return boxes;
}
/* the turn handle: in the rock beside the top, clear of the rule's numbers (boxes) */
function tiltAt(boxes) {
  const t = P2(W.ctrl[W.ctrl.length - 1]), p = [t[0] - Math.max(1.3 * cam.k, 46), t[1] + Math.max(0.6 * cam.k, 20)];
  for (const b of boxes) if (p[0] + 18 > b.x0 && p[0] - 18 < b.x1 && p[1] + 21 > b.y0 && p[1] - 21 < b.y1) p[1] = b.y1 + 23; // below a number of the rule, not on it
  return p;
}
/* the whole wall's lean from foot to top, large on the rock low down where there is room, with its arc at the foot; clear of
   the rule's numbers (boxes). Returns its drawing and the circle it takes, [x, y, r] on the screen, for the names to avoid. */
function bigAngle(D, boxes) {
  const c = W.ctrl, a = Math.round(leanOf(c)), k = cam.k, F = P2(c[0]), gy = cam.gy;
  let h = '';
  if (zoomed()) return { h, box: null }; // in a close view the dock says the angle; the figure would sit anywhere
  if (Math.abs(a) >= 1 && gy < cam.H) {
    const u = norm(sub(c[c.length - 1], c[0])), R = Math.min(k * 2.3, 90), a2 = [F[0] + u[0] * R, gy - u[1] * R], col = a > 0 ? '#fff' : INK;
    h += `<path d="M${n1(F[0])} ${gy}V${n1(gy - R - 8)}" stroke="${col}" stroke-width="1.5" stroke-dasharray="1 6" stroke-linecap="round" opacity=".8"/><path d="M${n1(F[0])} ${n1(gy - R)}A${n1(R)} ${n1(R)} 0 0 ${a > 0 ? 1 : 0} ${n1(a2[0])} ${n1(a2[1])}" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" opacity=".9"/>`;
  }
  if (drag && drag.kind === 'tilt') { const T = P2(c[c.length - 1]); h += `<path d="M${n1(F[0])} ${n1(F[1])}L${n1(T[0])} ${n1(T[1])}" stroke="${SUN}" stroke-width="2.5" stroke-dasharray="2 7" stroke-linecap="round"/>`; }
  const big = clamp(cam.W * 0.1, 38, 70), word = kindOf(a) + (c.length > 2 ? ' overall' : ''), wd = Math.max(tw(Math.abs(a) + '°', '800 ' + big + 'px Gabarito'), tw(word, '700 17px Gabarito')), x = SCALE_W + 16;
  // on the rock: the face must lie to the right of the figure all the way down it
  const faceX = (yy) => Math.min(...levelXs(D.prof.pts, yy));
  for (let ty = gy - Math.max(k * 4.3, 104); ty > cam.box.head + big; ty -= 24) {
    const wy0 = (gy - ty - 28) / k, wy1 = (gy - ty + big) / k;
    if (wy0 < 0 || wy1 > c[c.length - 1][1]) continue;
    if (X(Math.min(faceX(wy0), faceX(wy1), faceX((wy0 + wy1) / 2))) - 24 < x + wd) continue;
    if (ty > cam.H - cam.box.floor) continue;
    if (boxes.some((b) => b.x0 < x + wd && b.x1 > x && b.y1 + 3 > ty - big * 0.8 && b.y0 - 3 < ty + 30)) continue; // clear of the rule's numbers
    return { box: [x + wd / 2, ty - big / 3, wd / 2 + 10], h: h + `<text class="disp" x="${n1(x)}" y="${n1(ty)}" font-size="${n1(big)}" font-weight="800" fill="#fff" letter-spacing="-2">${Math.abs(a)}°</text><text class="disp" x="${n1(x + 2)}" y="${n1(ty + 24)}" font-size="17" font-weight="700" fill="#fff" opacity=".9">${word}</text>` };
  }
  return { h, box: null };
}
/* the sections of the wall, named on the rock beside them; sel is highlighted; with tab each is a button; clear of the
   rule's numbers (o.boxes) and of the handles (o.avoid) */
function sectionLabels(rs, o) {
  o = o || {}; const k = cam.k, placed = []; let h = '';
  rs.map((r, i) => [r, i]).sort((a, b) => (b[1] === o.sel) - (a[1] === o.sel)).forEach(([r, i]) => {
    const on = o.sel === i, mid = mixp(r.a, r.b, 0.5), u = norm(sub(r.b, r.a)), nn = [u[1], -u[0]], len = dist(r.a, r.b), into = 5 / k;
    if (on) h += `<path d="M${pt(add(r.a, nn, -into * 1.5))}L${pt(add(r.b, nn, -into * 1.5))}" stroke="${SUN}" stroke-width="5" stroke-linecap="round" stroke-dasharray="0.1 9"/>`; // the chosen section: a dotted line on the rock beside it
    const steep = Math.abs(nn[0]) >= 0.5;
    if (len * k < (steep ? 30 : 12) && !on) return;
    // written on the rock beside its section: left of a face, above and behind a roof, below and behind a ledge
    const x = steep ? X(mid[0]) - 30 : X(Math.min(r.a[0], r.b[0])) - 10;
    let y = steep ? Y(mid[1]) : Y(mid[1]) + nn[1] * 22;
    const wd = tw(r.label) + 16, x0 = Math.max(SCALE_W + 4, x - wd), x1 = x0 + wd;
    // clear of the rule's numbers and the handles (o.avoid: screen circles [x, y, r]): slide along the section, else leave the name out
    const hitsAt = (yy) => boxHit(o.boxes, x0, x1, yy, 13) || (o.avoid || []).some((c) => c[0] + c[2] > x0 && c[0] - c[2] < x1 && Math.abs(c[1] - yy) < 12 + c[2]) || (!on && placed.some((q) => x0 < q[1] && x1 > q[0] && Math.abs(yy - q[2]) < 26));
    const span = steep ? Math.max(0, Math.abs(Y(r.b[1]) - Y(r.a[1])) / 2 - 14) : 30;
    const tryY = [0, -28, 28, -56, 56, -84, 84].filter((d) => Math.abs(d) <= span).map((d) => y + d).find((yy) => !hitsAt(yy));
    if (tryY == null) { if (!on) return; } else y = tryY;
    if (y < (cam.box ? cam.box.head : 0) - 4 || y > cam.H) return;
    placed.push([x0, x1, y]);
    const g = pill(x, y, r.label, { anchor: 'end', ...(on ? PILL_LOOK.sun : PILL_LOOK.rock), minX: SCALE_W + 4 });
    h += o.tab ? `<g class="hd lbl" data-h="sec" data-i="${i}" tabindex="0" role="button" aria-label="Section ${i + 1}: ${esc(r.label)}. Arrows up and down change its angle.">${g}</g>` : g;
  });
  return h;
}

/* The same wall turned to face you, 20 m wide: across is metres sideways along the wall, up is height. A kink is a level line
   across the face at its height; each section between is shaded by how it leans: lighter where the rock leans out towards
   you, darker under a roof, a little darker where it lies back as a slab. */
function renderStaticFront(D) {
  const k = cam.k, gy = cam.gy, prof = D.prof, c = prof.ctrl, top = prof.top[1];
  const xl = X(-WALL_HALF), xr = X(WALL_HALF), ty = Y(top), rr = Math.min(30, k * 0.6);
  const wall = `M${n1(xl)} ${gy + 4}V${n1(ty + rr)}Q${n1(xl)} ${n1(ty)} ${n1(xl + rr)} ${n1(ty)}H${n1(xr - rr)}Q${n1(xr)} ${n1(ty)} ${n1(xr)} ${n1(ty + rr)}V${gy + 4}Z`;
  wallDefs(X(0), wall);
  let h = skySVG() + scaleSVG(null, top) + rockSVG(wall) + '<g clip-path="url(#wallclip)">';
  const build = stageEl.dataset.mode === 'build';
  // each section's light: out towards you is lighter, under a roof is shade; a roof seen face on is a thin band, drawn 6 px at least
  const bands = [];
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[i], b = c[i + 1], ang = angOf(a, b), y0 = Y(Math.max(a[1], b[1])), y1 = Y(Math.min(a[1], b[1])), kind = kindOf(ang);
    const hh = Math.max(y1 - y0, kind === 'roof' || kind === 'ledge' ? 6 : 0), ym = (y0 + y1) / 2;
    const fill = kind === 'roof' ? ['#0b1470', 0.55] : kind === 'ledge' ? ['#fff', 0.4] : kind === 'overhang' ? ['#fff', 0.08 + 0.4 * ang / 60] : kind === 'slab' ? ['#0b1470', 0.08 + 0.35 * -ang / 60] : null;
    if (fill) h += `<rect x="${n1(xl)}" y="${n1(ym - hh / 2)}" width="${n1(xr - xl)}" height="${n1(hh)}" fill="${fill[0]}" opacity="${fill[1].toFixed(2)}"/>`;
    // its name while the wall is built; in the film no words, its angle alone
    const label = !build ? (kind === 'vertical' ? '' : Math.round(Math.abs(ang)) + '°') : kind === 'roof' || kind === 'ledge' ? secLabel(a, b) : kind === 'vertical' ? 'vertical' : Math.round(Math.abs(ang)) + '°';
    bands.push({ ym, hh, label, thin: kind === 'roof' || kind === 'ledge' });
  }
  holds(prof.L).forEach((o, i) => {
    const y = at(prof, o[0]).p[1];
    [0.13, 0.61, 0.29, 0.87, 0.45, 0.03, 0.71, 0.37].forEach((ph, j) => { const z = (((i * 0.618034 + ph) % 1) - 0.5) * (2 * WALL_HALF - 0.5), cx = X(z), cy = Y(y + (j % 2) * 0.31); h += `<ellipse cx="${n1(cx)}" cy="${n1(cy)}" rx="${n1(o[2] * k * 1.2)}" ry="${n1(o[1] * k * 0.4)}" transform="rotate(${(i * 37 + j * 60) % 90 - 45} ${n1(cx)} ${n1(cy)})" fill="${HOLD_COL[(o[3] + j) % 4]}" opacity=".9"/>`; });
  });
  c.slice(1, -1).forEach((p) => { h += `<path d="M${n1(xl)} ${n1(Y(p[1]))}H${n1(xr)}" stroke="#fff" stroke-width="2" stroke-dasharray="7 6" opacity=".7"/>`; }); // the kinks: level lines across the face
  h += `</g><path d="M${n1(X(0))} ${gy}V${n1(ty + 8)}" stroke="#fff" stroke-width="1.5" stroke-dasharray="1 7" stroke-linecap="round" opacity=".55"/>`;
  // each section's angle, small at the right edge, where there is room
  let last = -1e9;
  bands.slice().sort((p, q) => q.ym - p.ym).forEach((b) => {
    const y = b.thin && b.hh < 16 ? b.ym + 11 : b.ym;
    if (!b.label || (b.hh < 16 && !b.thin) || Math.abs(y - last) < 18 || y < cam.box.head || y > cam.H - cam.box.floor) return;
    last = y; h += `<text x="${n1(xr - 8)}" y="${n1(y + 4)}" text-anchor="end" font-size="11.5" font-weight="700" fill="#fff" opacity=".85">${esc(b.label)}</text>`;
  });
  const sky = !ruleOnRock(D), rule = build ? ruleAt(D) : null; // the scale on the sky left of the wall, or (closed in) on the rock
  h += scaleSVG(sky ? '#7f84ad' : '#dfe5ff', top, rule, D.yh) + (build ? ruleSVG(D, rule, !sky) : '');
  h += groundSVG(xl - k * 0.5, xr - xl + k);
  for (let m = -10; m <= 10; m += 2) h += `<path d="M${n1(X(m))} ${n1(gy + k * GROUND_M + 3)}v${m ? 5 : 9}" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".5"/>`; // every 2 m across, the middle longer; the labels say how far
  put(lStatic, h);
  return rule ? rule.boxes : [];
}

/* ---------- where everything is at time s (seconds after letting go) ---------- */
function stateAt(D, run, s) {
  const sc = run && run.sc, tff = sc ? sc.summary.free_fall_time_s : D.tff, n = D.P.length, top = D.top;
  const onLedge = !D.front && !!(sc && sc.summary.ground_hit && sc.summary.ground_hit.ledge_m != null); // landed on a ledge: straight down onto it
  const Ltop = dist(top, D.start);
  let H, along = 0, up = 0, takenIn = 0, phase = 'ready', t = 0, tau = 0, force = 0, vy = 0, vb = 0, pieces = null;
  if (s <= 0) H = D.start.slice();
  else if (s < tff || !sc || sc.summary.climber_stops) { // friction holds the climber on the rock: they stay where they stopped
    const ss = Math.min(s, tff), way = flightAt(sc, ss), y = way ? way[1] : D.yh - 0.5 * G * ss * ss;
    // the way the model gives: flying off the rock, and sliding down a slab; without one a climber who swings drifts out at the
    // speed they left the wall with, and one who falls plumb is eased under the last carabiner
    H = [D.front ? top[0] : way ? way[0] : D.swing ? D.start[0] + (run ? run.set : curSet()).push * ss : onLedge ? D.start[0] : Math.max(lerp(D.start[0], top[0], smooth(ss / tff)), faceAt(D.prof, y) + 0.14), y];
    phase = s < tff ? 'fall' : 'tight'; vy = way ? (y - flightAt(sc, Math.max(0, ss - 0.02))[1]) / Math.max(1e-3, Math.min(ss, 0.02)) : -G * ss;
    if (sc) { // a belayer who is already moving when the rope comes tight: running out, or pushing off early
      const u = smooth(clamp((ss / tff - 0.35) / 0.65, 0, 1));
      along = sc.series.belayer_along_m[0] * u; up = sc.series.belayer_up_m[0] * u; takenIn = Math.max(0, D.modelFall - sc.summary.free_fall_m) * u;
    }
  } else {
    const tm = (sc.series.climber_height_m.length - 1) * DT;
    t = Math.min(s - tff, tm);
    H = [top[0], sample(sc, 'climber_height_m', t)];
    along = sample(sc, 'belayer_along_m', t); up = sample(sc, 'belayer_up_m', t);
    vb = (sample(sc, 'belayer_up_m', Math.min(tm, t + 0.03)) - sample(sc, 'belayer_up_m', Math.max(0, t - 0.03))) / 0.06;
    force = sample(sc, 'climber_force_kN', t);
    tau = clamp(sample(sc, 'belayer_force_kN', t) / 1.2, 0.25, 1);
    pieces = sc.series.piece_kN.map((a) => interp(a, t)); // tension in each piece of rope, belayer to climber
    phase = 'caught';
  }
  const dTop = dist(top, H);
  let spare = 0, loop = D.slack;
  if (phase === 'fall' || phase === 'tight') { spare = Math.max(0, Ltop - dTop); loop = clamp(D.slack - takenIn - Math.max(0, dTop - Ltop), 0, D.slack); if (dTop > Ltop) tau = 0.12; }
  if (phase === 'caught') loop = 0;
  const B = [D.belay[0] + D.hd[0] * along, D.belay[1] + up]; // run toward the wall, lifted off the ground
  // Each quickdraw hangs from its bolt while the rope is slack, and points where the rope pulls it while it is loaded
  const bolts = D.P, C = phase === 'caught' && pieces ? loadedDraws(D, sc, t, pieces, along, up, H[1]) : D.HG;
  if (phase === 'caught') H = [!D.front && sc.summary.climber_swings ? sample(sc, 'climber_out_m', t) : onLedge ? D.start[0] : C[n - 1][0], H[1]];
  // the rope's way up: through every carabiner, and over the rock wherever it lies on it
  const path = [], pathS = []; // and how far along the wall each of them is, for laying the drawn rope over the corners
  const mi = [-1]; // which point of the model each point of the way is: a contact's corners are all one point there
  const rocksAfter = (i) => D.rocks.forEach((r) => { if (r.after === i) { path.push(r.p); pathS.push(D.prof.S[r.j]); mi.push(D.contacts[r.contact].at); } });
  rocksAfter(-1); // a bulge between the belayer and the first quickdraw
  C.forEach((c, i) => { path.push(c); pathS.push(S.geo.draws[i]); mi.push(D.qIdx[i]); rocksAfter(i); });
  mi.push(D.route.draws.length);
  // the tension along each piece of the way drawn; over a contact, halfway between the rope coming in and going out
  if (pieces) pieces = mi.slice(1).map((b, k) => (mi[k] === b ? (pieces[b] + pieces[b + 1]) / 2 : pieces[mi[k] + 1]));
  // a belayer who has jumped off a drop has the ground that far below their stance
  const floorY = sc && sc.summary.ledge_m > 0 && up < -0.3 ? -sc.summary.ledge_m : 0;
  return { H, B, C, path, pathS, bolts, loop, spare, phase, t, tau, force, along, up, vy, vb, tff, s, floorY, pieces };
}

/* The quickdraws while the rope holds the climber (display only; the model's fall is not changed by it). Each points from
   its bolt the way the rope pulls its carabiner: the sum of the rope's tensions on either side of it (piece_kN), each along
   the rope to the point before and after it, in space. The ends move: the belayer as they are pulled in or lifted, the
   climber as they drop and swing; the points between keep the places the model settled them in (derive), so the first
   quickdraw turns toward the belayer and the last follows the climber. Where the rope runs almost straight through, the
   sum says little about the direction, and the quickdraw keeps the model's settled one. It does not point into the rock it
   is bolted to further than it hangs (hangOf). With little rope tension through it (under 0.3 kN) it eases back to hanging,
   so it hangs again when the rope goes slack. pieces: the tension in each piece of the model's route, belayer to climber;
   along, up: the belayer's way; y: the climber's height. */
function loadedDraws(D, sc, t, pieces, along, up, y) {
  const n = D.P.length, nr = D.route.draws.length, P3 = D.P3, out = new Array(n);
  const pos = D.loadedPos;
  const B3 = [D.belay3[0] + D.hd3[0] * along, D.belay3[1] + up, D.belay3[2] + D.hd3[2] * along];
  const H3 = [sc.summary.climber_swings ? sample(sc, 'climber_out_m', t) : D.C3[n - 1][0], y, D.C3[n - 1][2]];
  const toward = (a, c, k, o) => { const d = Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) || 1; o[0] += (a[0] - c[0]) / d * k; o[1] += (a[1] - c[1]) / d * k; o[2] += (a[2] - c[2]) / d * k; };
  for (let i = 0; i < n; i++) {
    const m = D.qIdx[i], c = D.C3[i], p = P3[i], L = D.lens[i], hg = D.hang3[i], nn = D.N3[i], o = [0, 0, 0];
    const ta = pieces[m] || 0, tb = pieces[m + 1] || 0, T = Math.max(ta, tb);
    toward(m ? pos[m - 1] : B3, c, ta, o); toward(m < nr - 1 ? pos[m + 1] : H3, c, tb, o);
    const R = Math.hypot(o[0], o[1], o[2]), w = smooth(T / 0.3), a = T > 1e-9 ? smooth(R / T / 0.2) : 0; // a: how far the rope bends there (0.2: about 12°)
    const h = [(hg[0] - p[0]) / L, (hg[1] - p[1]) / L, (hg[2] - p[2]) / L], cl = Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) || 1;
    const sv = [(c[0] - p[0]) / cl, (c[1] - p[1]) / cl, (c[2] - p[2]) / cl], rd = R > 1e-9 ? [o[0] / R, o[1] / R, o[2] / R] : sv;
    let d = [lerp(sv[0], rd[0], a), lerp(sv[1], rd[1], a), lerp(sv[2], rd[2], a)];
    if (i === 0 && sc.raw && sc.raw.pointsAt) { // where the model has the first carabiner: a belayer pulled into it pushes it up the rope
      const e = sc.raw.pointsAt[m].map((a) => interp(a, t));
      const hq = [p[0] + h[0] * L, p[1] + h[1] * L, p[2] + h[2] * L], q = [lerp(hq[0], e[0], w), lerp(hq[1], e[1], w), lerp(hq[2], e[2], w)];
      out[i] = D.front ? [q[2], q[1]] : [q[0], q[1]];
      continue;
    }
    const into = Math.max(0, h[0] * nn[0] + h[1] * nn[1]) - (d[0] * nn[0] + d[1] * nn[1]); // no further into the rock than it hangs
    if (into > 0) d = [d[0] + nn[0] * into, d[1] + nn[1] * into, d[2]];
    const dl = Math.hypot(d[0], d[1], d[2]) || 1, v = [lerp(h[0], d[0] / dl, w), lerp(h[1], d[1] / dl, w), lerp(h[2], d[2] / dl, w)], l = Math.hypot(v[0], v[1], v[2]) || 1;
    const q = [p[0] + v[0] / l * L, p[1] + v[1] / l * L, p[2] + v[2] / l * L];
    out[i] = D.front ? [q[2], q[1]] : [q[0], q[1]];
  }
  return out;
}

/* ---------- figures (rig: 0_wall.js) ---------- */
function mixRig(a, b, u) {
  if (u <= 0) return a; if (u >= 1) return b;
  const o = {};
  for (const j in a) o[j] = j === 'ha' ? lerp(a.ha, b.ha, u) : mixp(a[j], b[j], u);
  return o;
}
function climberRig(D, st) {
  const H = st.H, s = st.s, face = (dd) => { const f = at(D.prof, D.sc + dd); return add(f.p, f.n, 0.03); }, th = rad(clamp(D.cf.ang, -80, 90));
  const wob = s < 0 ? Math.sin(clamp(s + 0.4, 0, 0.4) / 0.4 * Math.PI) : 0; // a slip just before letting go
  const climb = D.front // seen from behind, spread on the wall
    ? rig(D.start, 0.05 + wob * 0.08, -wob * 0.15, [add(D.start, [-0.36, 0.9 - wob * 0.02]), mixp(add(D.start, [0.4, 0.74]), add(D.start, [0.52, 0.36]), wob)],
      [add(D.start, [-0.34, -0.74]), mixp(add(D.start, [0.36, -0.5]), add(D.start, [0.24, -0.82]), wob * 0.6)], [1, -1, -1, 1])
    : rig(D.start, th * 0.6 - 0.1 + smooth((th - 0.3) / 1.0) * (th * 0.35 + 0.1) + wob * 0.1, -0.1 - wob * 0.2, // upright on a wall, flat under a roof
      [face(0.98 - wob * 0.02), mixp(face(0.68), add(D.start, [0.3, 0.42]), wob)], [face(-0.62), mixp(face(-0.24), add(D.start, [-0.05, -0.55]), wob * 0.6)], [1, 1, -1, -1]);
  if (st.phase === 'ready') return climb;
  const sf = Math.min(s, st.tff), u = sf / st.tff, w = Math.sin(sf * 17), w2 = Math.cos(sf * 13);
  const fallLean = 0.34 * smooth(u * 1.6);
  const nk = [H[0] + Math.sin(fallLean) * SEG.torso, H[1] + Math.cos(fallLean) * SEG.torso];
  const fall = rig(H, fallLean, 0.12,
    [add(nk, [-0.3 + 0.07 * w, 0.44 + 0.1 * u]), add(nk, [0.36 + 0.05 * w2, 0.36 + 0.1 * u - 0.06 * w])],
    [add(H, [-0.36 + 0.07 * w2, -0.6 + 0.14 * u]), add(H, [0.1 - 0.05 * w, -0.8 + 0.1 * u])], [1, -1, -1, -1]);
  if (st.phase !== 'caught') return mixRig(climb, fall, smooth(sf / 0.2));
  const t = st.t, j = Math.exp(-5 * t) * Math.cos(13 * t), sway = Math.exp(-1.6 * t) * Math.sin(5.2 * t);
  const lean = 0.3 + 0.32 * j + 0.05 * sway;
  const hang = D.front
    ? rig(H, 0.05 * sway, -0.25 * j, [add(H, [-0.05, 0.62]), add(H, [0.05, 0.46])],
      [add(H, [-0.27 + 0.06 * sway, -0.84 + 0.3 * Math.abs(j)]), add(H, [0.25 + 0.09 * sway, -0.86 + 0.22 * Math.abs(j)])], [1, -1, -1, 1], 0.1 * clamp(st.force / 4, 0, 1))
    : rig(H, lean, -0.4 * j - 0.08,
      [add(H, [0.01, 0.62]), add(H, [0.0, 0.46])],
      [add(H, [-0.6 + 0.26 * j + 0.05 * sway, -0.3 - 0.36 * j]), add(H, [-0.5 + 0.2 * j + 0.08 * sway, -0.54 - 0.26 * j])], [1, 1, -1, -1], 0.1 * clamp(st.force / 4, 0, 1));
  const hf = smooth((t - 0.06) / 0.34);
  const mid = mixRig(fall, hang, smooth(t / 0.16));
  if (hf < 1) { // arms arrive late: they are still flung up when the rope bites
    const up = rig(H, D.front ? 0 : lean, 0, [add(H, [-0.26, 1.02 + 0.1 * j]), add(H, [0.4, 0.92 + 0.1 * j])], [mid.fL, mid.fR], [1, -1, -1, -1]);
    mid.eL = mixp(up.eL, hang.eL, hf); mid.hL = mixp(up.hL, hang.hL, hf); mid.eR = mixp(up.eR, hang.eR, hf); mid.hR = mixp(up.hR, hang.hR, hf);
  }
  return mid;
}
function figSVG(r, col, o) {
  const k = cam.k, limb = Math.max(3.4, k * 0.125), torso = limb * 1.75, hr = k * 0.155, ol = o.ghost ? 0 : Math.max(2, k * 0.045);
  const q = (a) => a.map((p, i) => (i ? 'L' : 'M') + pt(p)).join('');
  const far = q([r.neck, r.eL, r.hL]) + q([r.hip, r.kL, r.fL]), near = q([r.neck, r.eR, r.hR]) + q([r.hip, r.kR, r.fR]), tor = q([r.hip, r.neck]);
  const hd = P2(r.head), hip = P2(r.hip);
  const lc = 'fill="none" stroke-linecap="round" stroke-linejoin="round"';
  let h = `<g${o.ghost ? ' opacity=".5"' : ''}>`;
  if (ol) h += `<g stroke="${INK}" ${lc}><path d="${far + near}" stroke-width="${n1(limb + ol * 2)}"/><path d="${tor}" stroke-width="${n1(torso + ol * 2)}"/></g><circle cx="${n1(hd[0])}" cy="${n1(hd[1])}" r="${n1(hr + ol)}" fill="${INK}"/>`;
  const dark = shade(col, -0.24);
  h += `<path d="${far}" stroke="${o.ghost ? col : dark}" stroke-width="${n1(limb)}" ${lc}/><path d="${tor}" stroke="${col}" stroke-width="${n1(torso)}" ${lc}/><circle cx="${n1(hd[0])}" cy="${n1(hd[1])}" r="${n1(hr)}" fill="${col}"/><path d="${near}" stroke="${col}" stroke-width="${n1(limb)}" ${lc}/>`;
  if (!o.ghost) {
    const a = r.ha * 180 / Math.PI;
    if (o.helmet) h += `<path transform="translate(${n1(hd[0])} ${n1(hd[1])}) rotate(${n1(a - 14)})" d="M${n1(-hr - 1.2)} ${n1(hr * 0.12)}A${n1(hr + 1.2)} ${n1(hr + 1.2)} 0 0 1 ${n1(hr + 1.2)} ${n1(hr * 0.12)}Z" fill="#fff" stroke="${INK}" stroke-width="${n1(ol * 0.85)}" stroke-linejoin="round"/>`;
    else h += `<path transform="translate(${n1(hd[0])} ${n1(hd[1])}) rotate(${n1(a + 8)})" d="M${n1(-hr * 0.2)} ${n1(-hr - 0.6)}A${n1(hr + 0.6)} ${n1(hr + 0.6)} 0 0 1 ${n1(hr + 0.6)} ${n1(hr * 0.1)}L${n1(hr * 0.3)} ${n1(-hr * 0.05)}Z" fill="${INK}"/>`;
    // harness and, on the climber, a chalk bag
    const nx = r.neck[0] - r.hip[0], ny = r.neck[1] - r.hip[1], nl = Math.hypot(nx, ny) || 1, px = -ny / nl, py = nx / nl;
    const hb = add(r.hip, [nx / nl, ny / nl], 0.07);
    h += `<path d="M${pt(add(hb, [px, py], torso / k * 0.5))}L${pt(add(hb, [px, py], -torso / k * 0.5))}" stroke="${INK}" stroke-width="${n1(Math.max(2.5, k * 0.06))}" stroke-linecap="butt"/>`;
    if (o.helmet) { const cb = add(r.hip, [-px, -py], torso / k * 0.5 + 0.05); h += `<circle cx="${n1(X(cb[0]))}" cy="${n1(Y(cb[1]) + 2)}" r="${n1(k * 0.075)}" fill="#fff" stroke="${INK}" stroke-width="${n1(ol * 0.8)}"/>`; }
  }
  return h + '</g>';
}

/* ---------- rope ---------- */
function bezLen(p0, p1, p2, p3) {
  let L = 0, pr = p0;
  for (let i = 1; i <= 20; i++) { const u = i / 20, v = 1 - u; const q = [v * v * v * p0[0] + 3 * v * v * u * p1[0] + 3 * v * u * u * p2[0] + u * u * u * p3[0], v * v * v * p0[1] + 3 * v * v * u * p1[1] + 3 * v * u * u * p2[1] + u * u * u * p3[1]]; L += dist(pr, q); pr = q; }
  return L;
}
function loopCtrl(B, C1, slack) {
  if (slack < 0.03) return null;
  const want = dist(B, C1) + slack;
  const make = (q) => {
    const y1 = B[1] - 1.15 * q, y2 = lerp(B[1], C1[1], 0.4) - 1.05 * q, o1 = Math.max(0, 0.07 - y1), o2 = Math.max(0, 0.07 - y2);
    return [[B[0] - 0.1 * q - 0.04 + 0.7 * o1, Math.max(0.07, y1)], [lerp(B[0], C1[0], 0.62) + 0.1 * q - 0.9 * o2, Math.max(0.07, y2)]];
  };
  let lo = 0, hi = 6;
  for (let i = 0; i < 16; i++) { const m = (lo + hi) / 2, c = make(m); if (bezLen(B, c[0], c[1], C1) < want) lo = m; else hi = m; }
  return make((lo + hi) / 2);
}
/* The rope as drawn, climber to belayer: straight from the climber to the last carabiner. Before the rope is loaded the
   rope below is laid over the corners it would cut through (the same search as for the model), so that it never runs
   through the rock; once caught it runs as the model has it, piece by piece. */
function ropePath(D, st) {
  const wrapOn = !D.front && st.phase !== 'caught', over = (a, sa, b, sb) => (wrapOn ? ropeOver(D.prof, [a[0], a[1], 0], sa, [b[0], b[1], 0], sb) : []);
  const n = st.path.length, top = st.path[n - 1];
  let d = 'M' + pt(st.H);
  if (st.spare > 0.03) {
    const c = dist(st.H, top), sag = Math.sqrt(3 * Math.max(c, 0.3) * st.spare / 8) * 1.5, mid = mixp(st.H, top, 0.5);
    d += 'Q' + pt([mid[0] + sag * 0.75 + 0.1, mid[1] - sag * 0.55]) + ' ' + pt(top);
  } else d += 'L' + pt(top);
  for (let i = n - 2; i >= 0; i--) { over(st.path[i + 1], st.pathS[i + 1], st.path[i], st.pathS[i]).forEach((c) => { d += 'L' + pt(c.p3); }); d += 'L' + pt(st.path[i]); }
  const low = over(st.path[0], st.pathS[0], st.B, 0); // a roof low over the belayer: the rope goes round its edge, with no loop
  low.forEach((c) => { d += 'L' + pt(c.p3); });
  const lc = low.length ? null : loopCtrl(st.B, st.C[0], st.loop);
  d += lc ? 'C' + pt(lc[1]) + ' ' + pt(lc[0]) + ' ' + pt(st.B) : 'L' + pt(st.B);
  return { d, lc };
}
function loopLow(st) { // lowest point of the slack loop, for its label and handle
  const lc = loopCtrl(st.B, st.C[0], st.loop);
  if (!lc) return mixp(st.B, st.C[0], 0.3);
  let best = st.B;
  for (let i = 1; i < 12; i++) { const u = i / 12, v = 1 - u; const q = [v * v * v * st.B[0] + 3 * v * v * u * lc[0][0] + 3 * v * u * u * lc[1][0] + u * u * u * st.C[0][0], v * v * v * st.B[1] + 3 * v * v * u * lc[0][1] + 3 * v * u * u * lc[1][1] + u * u * u * st.C[0][1]]; if (q[1] < best[1]) best = q; }
  return best;
}
/* Colour for a tension, from slack (pale) through yellow and orange to red at `full` kN. */
const HEAT = [[0, [223, 229, 255]], [0.25, [255, 210, 63]], [0.6, [255, 138, 40]], [1, [220, 60, 61]]];
function heat(kN, full) {
  const u = clamp(kN / full, 0, 1);
  let i = 1; while (i < HEAT.length - 1 && u > HEAT[i][0]) i++;
  const a = HEAT[i - 1], b = HEAT[i], f = (u - a[0]) / (b[0] - a[0]);
  return 'rgb(' + a[1].map((c, j) => Math.round(lerp(c, b[1][j], f))).join(',') + ')';
}
/* The scale for the rope's colours: the highest tension any fall on show reaches in any piece, rounded up. */
function heatFull() {
  let mx = 1;
  ready().forEach((r) => { mx = Math.max(mx, r.sc.summary.peak_climber_kN); });
  return Math.ceil(mx);
}
function ropeSVG(D, st, col, ghost) {
  const k = cam.k, rp = ropePath(D, st), w = Math.max(2.6, k * 0.07);
  if (ghost) return `<path d="${rp.d}" fill="none" stroke="${col}" stroke-width="${n1(w * 0.7)}" stroke-linecap="round" stroke-linejoin="round" opacity=".45"/>`;
  const thin = 1 - 0.22 * (st.phase === 'caught' ? clamp(st.force / 4, 0, 1) : 0);
  const edge = `<path d="${rp.d}" fill="none" stroke="${INK}" stroke-width="${n1(w * thin + 3.6)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  if (st.pieces && !rp.lc && st.spare <= 0.03) {
    // Caught: every piece between two quickdraws, or a quickdraw and the rock, carries its own tension, and is coloured by it.
    const n = st.path.length, full = heatFull(), pts = [st.B].concat(st.path, [st.H]);
    let h = edge;
    for (let i = 0; i <= n; i++) h += `<path d="M${pt(pts[i])}L${pt(pts[i + 1])}" fill="none" stroke="${heat(st.pieces[i], full)}" stroke-width="${n1(w * thin)}" stroke-linecap="round"/>`;
    return h;
  }
  return edge + `<path d="${rp.d}" fill="none" stroke="${col}" stroke-width="${n1(w * thin)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${rp.d}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="${n1(w * thin)}" stroke-dasharray="${n1(k * 0.11)} ${n1(k * 0.3)}" stroke-linejoin="round"/>`;
}
/* where the rope lies on the rock: a scuff mark on it */
function rubSVG(D) {
  const k = cam.k; let h = '';
  D.rocks.forEach((r) => { const c = P2(r.p), q = Math.max(5.5, k * 0.13); h += `<g class="rub"><circle cx="${n1(c[0])}" cy="${n1(c[1])}" r="${n1(q)}" fill="#ff8a1f" stroke="${INK}" stroke-width="2"/><path d="M${n1(c[0] - q * 0.45)} ${n1(c[1] - q * 0.45)}l${n1(q * 0.9)} ${n1(q * 0.9)}M${n1(c[0] - q * 0.45)} ${n1(c[1] + q * 0.45)}l${n1(q * 0.9)} ${n1(-q * 0.9)}" stroke="${INK}" stroke-width="1.6" stroke-linecap="round"/></g>`; });
  return h;
}
/* quickdraws: sling, bolt, carabiner; drawn small while the wall is being shaped (q), the dragged one's sling white */
function hardwareSVG(D, st, q, hot) {
  const k = cam.k; let h = ''; q = q || 1;
  st.C.forEach((c, i) => {
    const b = P2(st.bolts[i]), cc = P2(c);
    h += `<path d="M${n1(b[0])} ${n1(b[1])}L${n1(cc[0])} ${n1(cc[1])}" stroke="${INK}" stroke-width="${n1(q * Math.max(5, k * 0.13))}" stroke-linecap="round"/><path d="M${n1(b[0])} ${n1(b[1])}L${n1(cc[0])} ${n1(cc[1])}" stroke="${hot === i ? '#fff' : SUN}" stroke-width="${n1(q * Math.max(2.4, k * 0.07))}" stroke-linecap="round"/><circle cx="${n1(b[0])}" cy="${n1(b[1])}" r="${n1(q * Math.max(3, k * 0.075))}" fill="#dfe5ff" stroke="${INK}" stroke-width="${q < 1 ? 1.4 : 2}"/>`;
    h += `<circle cx="${n1(cc[0])}" cy="${n1(cc[1])}" r="${n1(q * Math.max(4.5, k * 0.11))}" fill="#fff" stroke="${INK}" stroke-width="${n1(q * Math.max(2.4, k * 0.06))}"/>`;
  });
  return h;
}
function tailSVG(D, st, br, col, ghost) {
  if (ghost) return '';
  const k = cam.k, w = Math.max(2.6, k * 0.07), pile = [D.belay[0] + 0.5, 0.05];
  const d = `M${pt(st.B)}L${pt(br.brake)}Q${pt([br.brake[0] + 0.12, lerp(br.brake[1], 0, 0.6)])} ${pt(pile)}`;
  return `<ellipse cx="${n1(X(pile[0] + 0.1))}" cy="${n1(Y(0.07))}" rx="${n1(k * 0.24)}" ry="${n1(k * 0.065)}" fill="none" stroke="${INK}" stroke-width="${n1(w + 3)}"/><ellipse cx="${n1(X(pile[0] + 0.1))}" cy="${n1(Y(0.07))}" rx="${n1(k * 0.24)}" ry="${n1(k * 0.065)}" fill="none" stroke="${col}" stroke-width="${n1(w)}"/><path d="${d}" fill="none" stroke="${INK}" stroke-width="${n1(w + 3.6)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${col}" stroke-width="${n1(w)}" stroke-linecap="round"/>`;
}
function actorSVG(D, run, s, o) {
  const st = stateAt(D, run, s), col = o.color, n = st.C.length;
  const lc = loopCtrl(st.B, st.C[0], st.loop), ropeTo = lc ? lc[0] : st.C[0];
  const br = belayerRig(st.B, lc ? slackHand(st.B) : ropeTo, D.front, D.hd[0], st), cr = climberRig(D, st);
  let h = '';
  if (!o.ghost) h += hardwareSVG(D, st, o.small, o.hot);
  h += tailSVG(D, st, br, col, o.ghost) + ropeSVG(D, st, col, o.ghost);
  if (!o.ghost) h += rubSVG(D);
  if (!o.ghost) { const q = o.small || 1; st.C.forEach((c) => { const cc = P2(c), r = q * cam.k * 0.11; h += `<path d="M${n1(cc[0] - r)} ${n1(cc[1])}a${n1(r)} ${n1(r)} 0 0 0 ${n1(2 * r)} 0" fill="none" stroke="${INK}" stroke-width="${n1(q * Math.max(2.4, cam.k * 0.06))}" stroke-linecap="round"/>`; }); }
  h += figSVG(br, col, { ghost: o.ghost }) + figSVG(cr, col, { ghost: o.ghost, helmet: true });
  return { h, st, cr, br };
}

/* The anchored catch: the sling from the belayer's harness to a ring on the ground where they stood, drawn as a strap,
   white with an ink edge. It hangs loose until they have moved as far as it lets them, then runs straight. */
function anchorSVG(D, st, br, sling) {
  const k = cam.k, taut = Math.hypot(st.along, st.up) >= sling - 0.01, r = Math.max(3.5, k * 0.08), w = Math.max(2.5, k * 0.05), ol = Math.max(1.5, k * 0.025);
  const a = [X(D.belay[0]), Y(0) - 2 * r], hb = P2(br.hip), sag = taut ? 0 : Math.max(5, k * 0.15);
  const d = `M${n1(a[0])} ${n1(a[1])}Q${n1((a[0] + hb[0]) / 2 + sag)} ${n1((a[1] + hb[1]) / 2)} ${n1(hb[0])} ${n1(hb[1])}`;
  return `<g class="anchor${taut ? ' taut' : ''}" fill="none" stroke-linecap="round"><path d="${d}" stroke="${INK}" stroke-width="${n1(w + 2 * ol)}"/><path d="${d}" stroke="#fff" stroke-width="${n1(w)}"/>` +
    `<circle cx="${n1(a[0])}" cy="${n1(a[1] + r)}" r="${n1(r)}" stroke="${INK}" stroke-width="${n1(ol * 1.6)}"/></g>`;
}

/* ---------- build mode: live dimensions drawn on the wall ---------- */
/* Where the climber falls to before the rope comes tight: a dotted line down and their shape there (the heights are on the
   rule at the left edge, ruleSVG); red, with a word, when they reach the ground first. When friction holds them on the
   rock before that: the line down the rock to where they stop, their shape there and a word. */
function fallDims(D) {
  const k = cam.k, rest = D.restY != null, hit = D.hitsGround;
  const P = rest ? stopAt(D) : [D.top[0], D.tightAt], from = rest ? D.start : D.top;
  const gr = rig(P, 0.3, -0.08, [[P[0] + 0.01, P[1] + 0.62], [P[0], P[1] + 0.46]], [[P[0] - 0.6, P[1] - 0.3], [P[0] - 0.5, P[1] - 0.54]], [1, 1, -1, -1]);
  const q = (a) => a.map((p, i) => (i ? 'L' : 'M') + pt(p)).join('');
  const h = `<g fill="none" stroke="${hit ? CRIT : INK}" stroke-width="2" stroke-dasharray="1 5.5" stroke-linecap="round" opacity=".75"><path d="M${pt(from)}L${pt(P)}"/><path d="${q([gr.neck, gr.eL, gr.hL]) + q([gr.hip, gr.kL, gr.fL]) + q([gr.neck, gr.eR, gr.hR]) + q([gr.hip, gr.kR, gr.fR]) + q([gr.hip, gr.neck])}"/><circle cx="${n1(X(gr.head[0]))}" cy="${n1(Y(gr.head[1]))}" r="${n1(k * 0.155)}"/></g>`;
  const xf = D.front ? WALL_HALF + 0.75 : D.top[0] + 1.25;
  if (rest) return { h, lab: pill(X(P[0]) + Math.max(0.9 * k, 30), Y(P[1]) + 30, 'stops on the rock', { anchor: 'start', bg: INK, fg: '#fff' }) };
  return { h, lab: hit ? pill(X(xf) + 12, Y(0) - 46, 'hits the ground first', { anchor: 'start', bg: CRIT, fg: '#fff' }) : '' };
}
/* the belayer's distance on the ground at screen height by: a bracket from x (the first bolt's plumb line) to the belayer */
const belayBracket = (D, x, by) => `<path d="M${n1(X(x))} ${n1(by - 5)}v10M${n1(X(x))} ${n1(by)}H${n1(X(D.belay[0]))}M${n1(X(D.belay[0]))} ${n1(by - 5)}v10" stroke="#fff" stroke-width="2" stroke-linecap="round" fill="none" opacity=".8"/>`;
/* right of the climber's grip, or left of the climber where the picture has no room */
const climbKnob = (D) => [X(D.start[0]) + Math.max(0.85 * cam.k, 30), Y(D.start[1])];
function buildLive(D) {
  const run = baseRun(), hot = drag && drag.kind === 'draw' && !drag.detached ? drag.i : -1;
  const act = actorSVG(D, run, -1, { color: run.color, small: S.tool === 'wall' ? 0.6 : 1, hot });
  const st = act.st;
  let h = '', lab = '';
  // rope turn at the first quickdraw, and where the rope turns most on the rock
  if (D.turns[0] >= 1) { const c0 = P2(st.C[0]); lab += gpill(c0[0] + Math.max(0.62 * cam.k, 18) + 6, c0[1] - 4, Math.round(D.turns[0]) + '°', { anchor: 'start', g: 'turn', m: 'turn' }); }
  const big = D.contacts.reduce((a, c) => (!a || c.turn > a.turn ? c : a), null), bp = big && D.rocks[big.idx[big.idx.length >> 1]].p;
  if (big && big.turn >= 3) lab += pill(X(bp[0]) + 16, Y(bp[1]) + 2, 'rope on rock ' + rockLen(big.len) + ', turns ' + Math.round(big.turn) + '°', { anchor: 'start', bg: '#ff8a1f', fg: INK });
  const fd = fallDims(D); h += fd.h;
  // belayer distance and slack
  // the belayer's distance: level, from under the first bolt (the first quickdraw hangs from it toward them when the rope pulls)
  const by = groundY(), fx = D.P[0][0];
  h += belayBracket(D, fx, by);
  lab += gpill(X(Math.max(D.belay[0], fx)) + 22, by, f1(D.belayOut) + ' m', { anchor: 'start', g: 'dist', m: 'dist', bg: drag && drag.kind === 'belayer' ? SUN : '#3c3f67', fg: drag && drag.kind === 'belayer' ? INK : '#fff' });
  const low = loopLow(st);
  lab += gpill(X(Math.max(low[0], D.belay[0]) + 0.75) + 8, Y(Math.max(low[1], 0.25)) - 2, f1(D.slack) + ' m', { anchor: 'start', g: 'slack', m: 'slack', bg: drag && drag.kind === 'slack' ? SUN : '#fff' });
  lab += fd.lab; // a fall that reaches the ground: its word on top
  lLive.innerHTML = h + act.h + lab;
  return { st, low };
}

/* ---------- build mode with the wall facing you: how far sideways, and how much the rope turns ---------- */
function buildLiveFront(D) {
  const run = baseRun(), hot = drag && drag.kind === 'draw' && !drag.detached ? drag.i : -1, act = actorSVG(D, run, -1, { color: run.color, hot });
  const st = act.st, n = D.P.length;
  let h = '', lab = '';
  for (let i = 0; i < n; i++) {
    const z = sideOf(i), on = hot === i, t = Math.round(D.turns[i]), parts = [], turn = i < n - 1 && t >= 1;
    if (Math.abs(z) >= 0.05) parts.push(f1(Math.abs(z)) + ' m ' + (z > 0 ? 'right' : 'left'));
    if (lenOf(i) != null) parts.push(Math.round(lenOf(i) * 100) + ' cm long');
    const out = z >= 0 ? 1 : -1, x = X(st.C[i][0]) + out * 20, y = Y(st.C[i][1]);
    let x2 = x; // the rope's turn: a number with its mark, beyond the quickdraw's own label
    if (parts.length || (on && !turn)) {
      const text = parts.join(', ') || 'in the middle', o = { anchor: out > 0 ? 'start' : 'end', ...(on ? PILL_LOOK.sun : PILL_LOOK.rock) };
      lab += pill(x, y, text, o); x2 = x + out * (pillBox(x, text, o).w + 6);
    }
    if (turn) lab += gpill(x2, y, t + '°', { anchor: out > 0 ? 'start' : 'end', g: 'turn', m: 'turn', bg: on ? SUN : '#fff' });
  }
  const fd = fallDims(D); h += fd.h; lab += fd.lab;
  // the belayer's distance sideways from the first bolt's plumb line, as in Side out from it; the slack is set in Side
  const by = groundY(), fz = D.P[0][0], hotB = drag && drag.kind === 'belayer';
  if (Math.abs(D.belaySide) >= 0.05) h += belayBracket(D, fz, by);
  lab += gpill(X(Math.max(D.belay[0], fz)) + 22, by, f1(Math.abs(D.belaySide)) + ' m', { anchor: 'start', g: 'dist', m: 'dist', bg: hotB ? SUN : '#3c3f67', fg: hotB ? INK : '#fff' });
  lLive.innerHTML = h + act.h + lab;
  return { st };
}

/* ---------- the film: the falls of the shown set, all at once ----------
   In the picture only numbers with their marks, no words (the key is under the i). The fall and the belayer's lift are bars
   on the rule at the left edge, as while the wall is built: the fall as the free fall's bar, from the start down to the
   lowest point so far; the lift yellow, from the ground up to the highest the belayer has been lifted so far; each with its
   number and a faint line across to the climber or the belayer. The forces on the climber, the belayer and the last quickdraw
   are numbers beside them: as they are while the film plays, their peaks once it has played to its end. A warning is a burst
   where it happens and its speed, amber or red. */
const FILM_LOOK = { fall: PILL_LOOK.ink, lift: PILL_LOOK.sun, slide: PILL_LOOK.ink, drop: PILL_LOOK.ink, angle: PILL_LOOK.rock };
/* the warnings at a body: the summary's field, at the climber (H) or the belayer (B), for how long after it happens (s), its
   mark and, for the key, what it means (the climber hitting the ground has its own) */
const FILM_HITS = [['climber_wall_hit', 'H', 'hitWall', 'Climber hits the wall at this speed'],
  ['belayer_hit_wall', 'B', 'hitWall', 'Belayer hits the wall at this speed'], ['belayer_hit', 'B', 'hitDraw', 'Belayer hits the first quickdraw at this speed']];
/* where the climber (H) or the belayer (B) was when an impact of the fall happened, in this view: worked out once */
const HIT_SPOTS = new WeakMap();
function hitSpot(D, run, f, at) {
  let m = HIT_SPOTS.get(run.sc); if (!m) HIT_SPOTS.set(run.sc, (m = new Map()));
  const key = f + (D.front ? ' front' : ' side');
  if (!m.has(key)) m.set(key, stateAt(D, run, run.sc.summary.free_fall_time_s + run.sc.summary[f].t_s)[at]);
  return m.get(key);
}
/* the colour of a warning: red, amber, or ink when there is none */
const lvl = (level) => (level === 'red' ? { bg: CRIT, fg: '#fff' } : level === 'amber' ? { bg: WARN, fg: INK } : PILL_LOOK.ink);
/* a warning in the fall: its speed with its mark g, dx px to the right of p and dy px down, and a burst at p while flash */
const warnAt = (p, dx, dy, g, text, level, tags, flash) => { tags.push([X(p[0]) + dx, Y(p[1]) + dy, text, { anchor: 'start', g, m: g, ...lvl(level) }]); return flash ? burst(P2(p), cam.k, lvl(level).bg) : ''; };
/* how long the lines of an impact flash, in s of the fall; its speed stays to the end */
const FLASH_S = 0.6;
const burst = (c, k, col = CRIT) => { let h = ''; for (let i = 0; i < 7; i++) { const an = Math.PI * (0.08 + i * 0.14), r1_ = Math.max(8, k * 0.5), r2 = Math.max(15, k * 0.85); h += `<path d="M${n1(c[0] + Math.cos(an) * r1_)} ${n1(c[1] - Math.sin(an) * r1_)}L${n1(c[0] + Math.cos(an) * r2)} ${n1(c[1] - Math.sin(an) * r2)}" stroke="${col}" stroke-width="4" stroke-linecap="round"/>`; } return h; };
/* the fall the film labels: the one drawn solid, or the first that has come in; none while the falls are on their way */
const filmFall = (tl = timeline()) => { if (tl.preview) return null; const fr = focusRun(); return fr.sc ? fr : ready()[0]; };
/* the rope came tight and held the climber: there are forces to show (not when they reach the ground or stop on the rock first) */
const ropeLoads = (sm) => sm.peak_climber_kN >= 0.05;
/* how far the climber slides down the rock before the rope comes tight, or before friction holds them (null: no slide) */
const slideOf = (sm) => (sm.climber_stops ? sm.climber_stops.after_m : sm.climber_slid_m >= 0.1 ? sm.climber_slid_m : null);
/* the lowest the climber and the highest the belayer have been, up to each sample of a fall: worked out once for each fall */
const EXTREMES = new WeakMap();
function extremes(sc) {
  let e = EXTREMES.get(sc);
  if (!e) {
    const run = (a, f) => { const o = new Float64Array(a.length); let m = a[0]; for (let i = 0; i < a.length; i++) o[i] = m = f(m, a[i]); return o; };
    e = { low: run(sc.series.climber_height_m, Math.min), high: run(sc.series.belayer_up_m, Math.max) };
    EXTREMES.set(sc, e);
  }
  return e;
}
/* the rule in the film: the fall and the lift, their bars, numbers and lines; and the boxes of its numbers */
function filmRule(D, st, fallen, lift) {
  const pills = []; let h = '';
  if (lift > 0.08) {
    h += ruleTo(D, lift, X(st.B[0]) - 6) + ruleBar(RULE.x, lift, 0, RULE.lift);
    pills.push([Math.min(Y(lift / 2), cam.gy - 13), f1(lift), 'lift']);
  }
  if (fallen > 0.15) {
    const low = D.yh - fallen, under = pills.length ? pills[0][0] - 24 : cam.gy - 13; // above the lift's number
    h += ruleTo(D, D.yh, X(D.start[0]) - 6) + ruleTo(D, low, X(st.H[0]) - 6) + ruleBar(RULE.x + 8, D.yh, low, RULE.free[ruleOnRock(D) ? 0 : 1]);
    pills.unshift([Math.max(Math.min((Y(D.yh) + Y(low)) / 2, under), (cam.rb != null ? cam.rb : -1e9) + 14), f1(fallen), 'fall']);
  }
  const o = (m) => ({ anchor: 'start', g: m, m, minX: RULE.px, ...FILM_LOOK[m] });
  pills.forEach(([y, t, m]) => { h += gpill(RULE.px, y, t, o(m)); });
  return { h: `<g class="hrule">${h}</g>`, boxes: pills.map(([y, t, m]) => gpillRect(RULE.px, y, t, o(m))) };
}
/* does box b come within a few px of box d (both { x0, x1, y0, y1 }) */
const covers = (b, d) => b.x0 < d.x1 + 4 && d.x0 < b.x1 + 4 && b.y0 < d.y1 + 3 && d.y0 < b.y1 + 3;
/* The whole wall's lean from foot to top, a number with its mark on the rock: below the top, left of the face and right of
   the rule's numbers, as far down as it must go for that, and clear of the controls; left out where it finds no room, in
   Front (each section has its own), in a close view and on a vertical wall. */
function angleTag(D) {
  const a = Math.round(leanOf(W.ctrl));
  if (D.front || zoomed() || Math.abs(a) < 1) return null;
  const t = Math.abs(a) + '°', o = { anchor: 'start', g: a > 0 ? 'over' : 'slab', m: 'angle', ...FILM_LOOK.angle }, w = gpillBox(0, t, o).w, k = cam.k, top = D.prof.top;
  const x0 = RULE.px + 72, mid = (SCALE_W + X(top[0])) / 2 - w / 2, low = Math.min(cam.gy - 30, cam.H - (cam.box ? cam.box.floor : 0));
  for (let y = Y(top[1]) + 18; y + 11 < low; y += 24) {
    const face = Math.min(X(faceAt(D.prof, (cam.gy - y + 11) / k)), X(faceAt(D.prof, (cam.gy - y - 11) / k))), x = Math.min(face - w - 8, Math.max(x0, mid));
    if (x >= x0 && !cam.ctl.some((c) => covers(gpillRect(x, y, t, o), c))) return [x, y, t, o];
  }
  return null;
}
/* it changes only with the wall, the picture's layout and the controls over it: worked out again only then */
let angleMemo = {};
const filmAngle = (D) => {
  const key = [cam.k, cam.ox, cam.gy, cam.W, cam.H, cam.box && cam.box.floor, zoomed()].join();
  if (angleMemo.D !== D || angleMemo.ctl !== cam.ctl || angleMemo.key !== key) angleMemo = { D, ctl: cam.ctl, key, tag: angleTag(D) };
  return angleMemo.tag;
};
/* The marks the film can draw for the shown fall in the view shown, for its key: [mark, example, look, what it means] */
function filmMarks() {
  const main = filmFall(), sm = main && main.sc.summary, ang = filmAngle(derive(S.geo, main && main.set)), slid = sm && slideOf(sm);
  const warn = (e, g, what) => (e ? [[g, kmh(e.speed_m_s) + ' km/h', lvl(e.level), what + (e.level === 'red' ? '. Red: a strong warning' : e.level === 'amber' ? '. Amber: a warning' : '')]] : []);
  return [['fall', '8.7', FILM_LOOK.fall, 'Fallen: from the start to the lowest point so far']]
    .concat(sm && sm.belayer_lift_m > 0.08 ? [['lift', '1.7', FILM_LOOK.lift, 'Belayer lifted off the ground: the highest so far']] : [])
    .concat(sm && ropeLoads(sm) ? [['force', '2.6 kN', {}, 'Force on the climber, the belayer or the last quickdraw; at the end, the peak']] : [])
    .concat(...(sm ? FILM_HITS.map(([f, , g, what]) => warn(sm[f], g, what)) : []))
    .concat(sm ? warn(sm.ground_hit, 'hitGround', sm.ground_hit && sm.ground_hit.ledge_m != null ? 'Climber lands on a ledge at this speed' : 'Climber hits the ground at this speed') : [])
    .concat(slid != null && slid >= 0.05 ? [['slide', f1(slid) + ' m', FILM_LOOK.slide, 'Climber slides this far down the rock']] : [])
    .concat(cam.pit > 0 ? [['drop', f1(cam.pit) + ' m', FILM_LOOK.drop, 'Drop below the rescue stance']] : [])
    .concat(ang ? [[ang[3].g, ang[2], FILM_LOOK.angle, ang[3].g === 'over' ? 'Wall angle: leaning out (overhang)' : 'Wall angle: leaning back (slab)']] : []);
}
/* The film's labels, laid out together: each in the order given keeps its place if it is free, and otherwise moves down
   (or up) by a label's height until it covers none placed before it and none of keep (the rule's numbers and the controls:
   boxes { x0, x1, y0, y1 }), inside the picture. */
function placeLabels(list, keep) {
  const done = keep.slice(), hits = (b) => b.y0 < 2 || b.y1 > cam.H - 2 || done.some((d) => covers(b, d));
  return list.map(([x, y, text, o]) => {
    const at = (yy) => gpillRect(x, yy, text, o), step = at(y).y1 - at(y).y0 + 4;
    let yy = y;
    for (let i = 1; i <= 24 && hits(at(yy)); i++) yy = y + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * step;
    if (hits(at(yy))) yy = y; // no room anywhere: where it belongs
    done.push(at(yy));
    return gpill(x, yy, text, o);
  }).join('');
}
/* the rule, the wall's angle and the labels (tags: [x, y, text, gpill options]) */
function filmLabels(D, st, fallen, lift, tags) {
  const r = filmRule(D, st, fallen, lift), ang = filmAngle(D);
  return r.h + placeLabels((ang ? [ang] : []).concat(tags), r.boxes.concat(cam.ctl));
}
/* a vertical measure with end ticks at x from height y1 to y2 (world coordinates) */
function dimV(x, y1, y2, col) {
  return `<path d="M${n1(X(x) - 5)} ${n1(Y(y1))}h10M${n1(X(x))} ${n1(Y(y1))}V${n1(Y(y2))}M${n1(X(x) - 5)} ${n1(Y(y2))}h10" stroke="${col}" stroke-width="2" stroke-linecap="round" fill="none"/>`;
}
function watchLive() {
  const k = cam.k, tl = timeline(), tags = []; // the labels, laid out together at the end so that none covers another
  if (tl.preview) { // the falls are on their way, or could not be simulated: the free fall alone
    const D = derive(S.geo), a = actorSVG(D, null, S.s, { color: baseRun().color });
    lLive.innerHTML = a.h + filmLabels(D, a.st, S.s <= 0 ? 0 : D.yh - a.st.H[1], 0, tags); return;
  }
  let h = '', ov = '';
  const main = filmFall(tl), D = fallGeo(main);
  if (cam.pit > 0) { // the drop the rescue belayer jumps off: the ground falls away on the far side of their stance, and how deep
    const w0 = D.front ? D.belay[0] - 0.7 : D.belay[0] + 0.02, x0 = X(w0), x1 = D.front ? X(D.belay[0] + 0.7) : cam.W, xd = w0 + 12 / k;
    h += `<rect x="${n1(x0)}" y="${cam.gy - 1}" width="${n1(x1 - x0)}" height="${n1(cam.pit * k + 1)}" fill="#e6ecff"/><path d="M${n1(x0)} ${cam.gy}V${n1(cam.gy + cam.pit * k)}H${n1(x1)}" fill="none" stroke="#8ea0ff" stroke-width="3"/>`;
    h += dimV(xd, 0, -cam.pit, INK); tags.push([X(xd) + 10, Y(-cam.pit / 2), f1(cam.pit) + ' m', { anchor: 'start', g: 'drop', m: 'drop', ...FILM_LOOK.drop }]);
  }
  ready().filter((r) => r !== main).forEach((r) => { h += actorSVG(fallGeo(r), r, S.s, { color: r.color, ghost: true }).h; });
  const a = actorSVG(D, main, S.s, { color: main.color }), st = a.st, sm = main.sc.summary;
  if (main.kind === 'anchored') ov += anchorSVG(D, st, a.br, main.set.sling); // over the belayer's legs, which would hide it
  // how far the climber has dropped and the belayer been lifted so far (upTo: the samples so far)
  const caught = st.phase === 'caught', ext = extremes(main.sc), upTo = Math.max(0, Math.round(st.t / DT));
  const fallen = D.yh - (S.s <= 0 ? D.yh : caught ? ext.low[Math.min(upTo, ext.low.length - 1)] : st.H[1]);
  const lift = Math.max(0, caught ? ext.high[Math.min(upTo, ext.high.length - 1)] : st.up);
  const off = Math.max(18, 0.6 * k); // a label beside a body: right of it, clear of its arms and legs
  // the climber hits the ground (or a ledge)
  const gh = sm.ground_hit;
  if (gh) { const at = sm.free_fall_time_s + Math.max(0, gh.t_s); if (S.s >= at - 1e-6) { const gl = gh.ledge_m || 0; if (S.s < at + FLASH_S) ov += burst([X(st.H[0]), Y(gl + 0.1)], k, lvl(gh.level).bg); tags.push([X(st.H[0]) + off, Y(gl + 1.9), kmh(gh.speed_m_s) + ' km/h', { anchor: 'start', g: 'hitGround', m: 'hitGround', ...lvl(gh.level) }]); } }
  // an impact: its speed where it happened, from then to the end; its lines flash
  FILM_HITS.forEach(([f, at, g]) => { const e = sm[f], when = e && sm.free_fall_time_s + e.t_s; if (e && S.s >= when - 1e-6) ov += warnAt(hitSpot(D, main, f, at), off, -22, g, kmh(e.speed_m_s) + ' km/h', e.level, tags, S.s < when + FLASH_S); });
  // on a slab the climber slides down the rock before the rope comes tight: how far, from the start to the end
  const slid = S.s > 0 ? slideOf(sm) : null;
  if (slid != null && slid >= 0.05) tags.push([X(st.H[0]) + off, Y(st.H[1]) - 6, f1(slid) + ' m', { anchor: 'start', g: 'slide', m: 'slide', ...FILM_LOOK.slide }]);
  // motion lines while dropping
  if (st.phase === 'fall' && st.vy < -2.5) { const L = clamp(-st.vy * 0.05, 0.1, 0.5); [-0.3, 0, 0.3].forEach((dx, i) => { ov += `<path d="M${pt([st.H[0] + dx, st.H[1] + 1.15 + (i === 1 ? 0.12 : 0)])}v${n1(-L * k)}" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity=".28"/>`; }); }
  if (caught) {
    const n = st.C.length, end = !S.playing && S.s >= tl.max - 1e-3; // played to its end: the peaks
    const pk = clamp(1 - Math.abs(st.t - sm.time_of_peak_s) / 0.12, 0, 1);
    if (pk > 0) { const c = P2(st.C[n - 1]); for (let i = 0; i < 5; i++) { const an = -0.3 + i * 0.42, r1_ = k * 0.34, r2 = k * (0.48 + 0.16 * pk); ov += `<path d="M${n1(c[0] + Math.cos(an) * r1_)} ${n1(c[1] - Math.sin(an) * r1_)}L${n1(c[0] + Math.cos(an) * r2)} ${n1(c[1] - Math.sin(an) * r2)}" stroke="${INK}" stroke-width="3" stroke-linecap="round" opacity="${n1(pk)}"/>`; } }
    if (ropeLoads(sm)) {
      const force = (kN, p, dx, dy, m, anchor) => tags.push([X(p[0]) + dx, Y(p[1]) + dy, f1(kN) + ' kN', { anchor, g: 'force', m }]);
      force(end ? sm.peak_climber_kN : st.force, st.H, off, 6, 'climber', 'start');
      force(end ? sm.peak_belayer_kN : sample(main.sc, 'belayer_force_kN', st.t), st.B, off, 4, 'belayer', 'start');
      force(end ? sm.peak_top_draw_kN : sample(main.sc, 'top_draw_load_kN', st.t), st.C[n - 1], -10, -12, 'draw', 'end');
    }
  }
  lLive.innerHTML = h + a.h + ov + filmLabels(D, st, fallen, lift, tags);
}
