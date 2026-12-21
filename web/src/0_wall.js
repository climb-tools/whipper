/* ---------- the wall: an outline with kinks, and the quickdraws on it ----------
   The wall, W.ctrl: a line of points in the side view from the foot (on the ground, at x = 0) to the top, straight between
   them (the kinks); x out towards the belayer, y up, the rock to the left walking up it. The quickdraws, W.draws: distances
   along that line, in order, each with an id in W.ids; W.zs[id] is how far it sits sideways (the front view) and W.ls[id]
   its own length (none: the set's), both of which belong to the quickdraw and survive every change of the wall.
   Changing the wall never adds or removes a quickdraw. Each one keeps its section and its place along it; where a section
   grows too short for its quickdraws they are pushed closer, down to MIN_GAP, before the change stops.
   Nothing here is drawn; 1_core.js keeps W as S.geo. Nothing at the top level runs code from the later files. */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const dgr = (r) => r * 180 / Math.PI;
const H_MIN = 10, H_MAX = 100, GAP = 0.6, MIN_GAP = 0.2, ROOF_DEG = 60, MIN_SEC = 0.1, MAX_KINKS = 30; // 30 kinks, the foot and the top: 32 points, what the model takes
/* GAP: the room a new quickdraw gets; MIN_GAP: how close quickdraws may come when dragged or carried by the wall */
const SIDE_MAX = 9.7, WALL_HALF = 10; // in Front the wall is 20 m wide; quickdraws and the belayer keep 0.3 m in from its edges
const W = {};
/* the climber: at least ABOVE_MIN above the last bolt and TOP_ROOM below the top; quickdraws stay DRAW_ROOM below the top */
const LOW_BOLT = 1.0; // the lowest a bolt goes, m along the wall
const ABOVE_MIN = 0.4, TOP_ROOM = 0.35, DRAW_ROOM = 0.75;
const aboveMax = (prof, boltY) => Math.max(ABOVE_MIN, Math.floor((prof.top[1] - TOP_ROOM - boltY) * 10) / 10);

/* ---------- a wall profile ---------- */
function makeProf(ctrl) {
  const pts = [], Sa = [];
  ctrl.forEach((p) => { if (pts.length) { const l = dist(pts[pts.length - 1], p); if (l < 1e-9) return; Sa.push(Sa[Sa.length - 1] + l); } else Sa.push(0); pts.push(p); });
  return { ctrl, pts, S: Sa, L: Sa[Sa.length - 1], top: ctrl[ctrl.length - 1], foot: ctrl[0] };
}
let profMemo = null;
const wprof = (c) => { c = c || W.ctrl; if (!profMemo || profMemo.ctrl !== c) profMemo = makeProf(c); return profMemo; };
const angOf = (a, b) => dgr(Math.atan2(b[0] - a[0], b[1] - a[1])); // degrees past vertical: + leans out over the belayer, 90 is a flat roof, −90 a flat ledge
function segAt(prof, s) { const Sa = prof.S; let lo = 0, hi = Sa.length - 1; s = clamp(s, 0, prof.L); while (hi - lo > 1) { const m = (lo + hi) >> 1; if (Sa[m] <= s) lo = m; else hi = m; } return lo; }
function at(prof, s) {
  const i = segAt(prof, s), a = prof.pts[i], b = prof.pts[i + 1] || a, l = (prof.S[i + 1] - prof.S[i]) || 1, u = norm(sub(b, a));
  const p = mixp(a, b, clamp((clamp(s, 0, prof.L) - prof.S[i]) / l, 0, 1));
  return { p, u, n: [u[1], -u[0]], ang: angOf(a, b), i };
}
/* the point of the face nearest to w, optionally only on sections ok(angle) allows; d > 0 is out in the air */
function nearest(prof, w, ok) {
  let best = null;
  for (let i = 0; i < prof.pts.length - 1; i++) {
    const a = prof.pts[i], b = prof.pts[i + 1], ab = sub(b, a), l2 = dot(ab, ab) || 1e-9;
    if (ok && !ok(angOf(a, b))) continue;
    const t = clamp(dot(sub(w, a), ab) / l2, 0, 1), p = add(a, ab, t), d = dist(w, p);
    if (!best || d < best.dd) { const u = norm(ab); best = { s: prof.S[i] + t * Math.sqrt(l2), p, dd: d, d: dot(sub(w, p), [u[1], -u[0]]) }; }
  }
  return best;
}
/* the nearest point of the wall between a and b along it */
function nearestIn(prof, w, ok, a, b) {
  let best = null;
  for (let i = 0; i < prof.pts.length - 1; i++) {
    const s0 = Math.max(a, prof.S[i]), s1 = Math.min(b, prof.S[i + 1]); if (s1 <= s0 || (ok && !ok(angOf(prof.pts[i], prof.pts[i + 1])))) continue;
    const p0 = at(prof, s0).p, p1 = at(prof, s1).p, ab = sub(p1, p0), l2 = dot(ab, ab) || 1e-9, t = clamp(dot(sub(w, p0), ab) / l2, 0, 1), p = add(p0, ab, t), dd = dist(w, p);
    if (!best || dd < best.dd) best = { s: s0 + t * (s1 - s0), p, dd };
  }
  return best;
}
/* the distance along the wall at height y, the one nearest to near (a roof or a hanging lip has several) */
function frontS(prof, y, near) {
  const P = prof.pts, Sa = prof.S; let best = null, bd = 1e9;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
    if (y < lo - 1e-9 || y > hi + 1e-9) continue;
    const s = hi - lo < 1e-9 ? clamp(near, Sa[i], Sa[i + 1]) : Sa[i] + (y - a[1]) / (b[1] - a[1]) * (Sa[i + 1] - Sa[i]), d = Math.abs(s - near);
    if (d < bd) { bd = d; best = s; }
  }
  return best == null ? (y <= 0 ? 0 : prof.L) : best;
}
/* where a level line at height y leaves the rock farthest out, as the model has it (below the foot and above the top the
   first and the last section go on) */
function faceAt(prof, y) {
  const P = prof.pts, last = P.length - 2; let best = -1e9;
  for (let i = 0; i <= last; i++) {
    const a = P[i], b = P[i + 1]; if (Math.abs(b[1] - a[1]) < 1e-12) continue;
    const t = (y - a[1]) / (b[1] - a[1]); if ((t < 0 && i) || (t > 1 && i !== last)) continue;
    best = Math.max(best, a[0] + t * (b[0] - a[0]));
  }
  return best > -1e8 ? best : 0;
}
/* where the outline P crosses the level line at height y: the x of each crossing (a point at exactly y counts with the
   section above it) */
const levelXs = (P, y) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1]; if ((a[1] > y) !== (b[1] > y)) o.push(a[0] + (y - a[1]) / (b[1] - a[1]) * (b[0] - a[0])); } return o; };
const kindOf = (ang) => (ang > ROOF_DEG ? 'roof' : ang < -ROOF_DEG ? 'ledge' : Math.abs(ang) < 2.5 ? 'vertical' : ang > 0 ? 'overhang' : 'slab');
function secLabel(a, b) {
  const ang = angOf(a, b), k = kindOf(ang);
  if (k === 'roof' && ang > 95) return 'lip ' + f1(a[1] - b[1]) + ' m down'; // a roof's edge hanging lower than its back
  if (k === 'roof' || k === 'ledge') return k + ' ' + f1(Math.abs(b[0] - a[0])) + ' m';
  return k === 'vertical' ? 'vertical' : Math.round(Math.abs(ang)) + '° ' + k;
}
/* sections of the outline, neighbours of (nearly) the same angle joined */
function runs(ctrl, join) {
  const out = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const ang = angOf(ctrl[i], ctrl[i + 1]), last = out[out.length - 1];
    if (join && last && Math.abs(angOf(last.a, ctrl[i + 1]) - ang) < 2 && Math.abs(last.ang - ang) < 2) { last.b = ctrl[i + 1]; last.i1 = i + 1; }
    else out.push({ a: ctrl[i], b: ctrl[i + 1], ang, i0: i, i1: i + 1 });
  }
  out.forEach((r) => { r.ang = angOf(r.a, r.b); r.kind = kindOf(r.ang); r.label = secLabel(r.a, r.b); });
  return out;
}
const segX = (p1, p2, p3, p4) => { const d1 = cross(sub(p2, p1), sub(p3, p1)), d2 = cross(sub(p2, p1), sub(p4, p1)), d3 = cross(sub(p4, p3), sub(p1, p3)), d4 = cross(sub(p4, p3), sub(p2, p3)); return d1 * d2 < -1e-12 && d3 * d4 < -1e-12; };
/* What the picture and the model need, and the user's own figures. Returns what is wrong, or null. The rock may turn
   downwards (a level roof, a lip that hangs lower than its back, a ledge that slopes down), as long as the top stays the
   highest point. */
function validate(ctrl) {
  const n = ctrl.length, top = ctrl[n - 1];
  if (n > MAX_KINKS + 2) return 'kinks';
  if (Math.abs(ctrl[0][1]) > 1e-9) return 'foot';
  if (top[1] < H_MIN - 1e-6 || top[1] > H_MAX + 1e-6) return 'height';
  for (let i = 0; i < n - 1; i++) {
    const a = ctrl[i], b = ctrl[i + 1];
    if (b[1] < 0.05) return 'ground'; // the wall touches the ground only at its foot
    if (b[1] > top[1] + 1e-6) return 'top';
    if (dist(a, b) < MIN_SEC - 1e-6) return 'close';
    if (i > 0 && dot(norm(sub(a, ctrl[i - 1])), norm(sub(b, a))) < -0.985) return 'fold';
    for (let j = 0; j < i - 1; j++) if (segX(ctrl[j], ctrl[j + 1], a, b)) return 'cross';
  }
  if (belayAt(makeProf(ctrl), ctrl[0][0]) == null) return 'belayer'; // only a roof reaching past BELAY_MAX: there is always ground further out
  return null;
}
/* rock lying within 10° of level, or sloping down into the wall: a quickdraw there would lie on the rock */
const FLAT_DEG = 80;
const ledgesOf = (prof) => { const o = []; for (let i = 0; i < prof.pts.length - 1; i++) if (angOf(prof.pts[i], prof.pts[i + 1]) < -FLAT_DEG) o.push([prof.S[i], prof.S[i + 1]]); return o; };
const maxTop = (prof) => prof.L - DRAW_ROOM;
const nextHeight = (h, dir) => clamp(dir > 0 ? Math.floor(h / 5 + 1e-6) * 5 + 5 : Math.ceil(h / 5 - 1e-6) * 5 - 5, H_MIN, H_MAX);
/* the outline f times as high with the same lean: each point keeps how far it lies off the line from the foot to the top
   (a roof keeps its depth), and its height is stretched */
const stretch = (ctrl, f) => { const t = ctrl[ctrl.length - 1], k = (t[0] - ctrl[0][0]) / t[1]; return ctrl.map((p, i) => (i ? [p[0] + p[1] * (f - 1) * k, p[1] * f] : p.slice())); };

/* ---------- the belayer's place ----------
   The belayer stands on the ground anywhere from the foot of the wall out to BELAY_MAX m from the first bolt, level (the
   base: its x; the foot of the wall where there are no quickdraws to go by), under an overhang too, wherever the figure
   as drawn is clear of the rock by BELAY_PAD: under the first bolt as well. W.belayX is where they stand; a change of the wall leaves them there
   unless the figure would be in the rock, and then moves them the least way outwards that frees it (in steps of 10 cm),
   inwards only if nothing is free outwards. They do not go back by themselves. BELAY_MAX is a cap with no word at it. */
const BELAY_MAX = 30, BELAY_PAD = 0.1;
function belayerClear(prof, x) {
  const B = [x, BELAY_Y], r = belayerRig(B, slackHand(B), false, 0, STILL); // as drawn, with the slack loop
  const segs = [[r.hip, r.neck], [r.neck, r.eL], [r.eL, r.hL], [r.neck, r.eR], [r.eR, r.hR], [r.hip, r.kL], [r.kL, r.fL], [r.hip, r.kR], [r.kR, r.fR]];
  if (inRock(prof, r.head, 0.16 + BELAY_PAD)) return false;
  return segs.every(([a, b]) => [0, 0.5, 1].every((t) => { const p = mixp(a, b, t); return !inRock(prof, [p[0], Math.max(p[1], 0.06)], 0.07 + BELAY_PAD); }));
}
/* where the belayer stands: x if the figure is clear there, else the nearest clear place in range; null if there is none */
function belayAt(prof, x, base) {
  const f = base == null ? prof.foot[0] : base, lo = Math.round(Math.min(prof.foot[0], f) * 10), hi = Math.round((f + BELAY_MAX) * 10), x0 = clamp(Math.round(x * 10), lo, hi);
  for (let v = x0; v <= hi; v++) if (belayerClear(prof, v / 10)) return v / 10; // outwards first, never through the rock into a pocket
  for (let v = x0 - 1; v >= lo; v--) if (belayerClear(prof, v / 10)) return v / 10;
  return null;
}
/* ---------- figures: two-bone limbs so hands and feet land where they should (the picture draws them, 2_scene.js) ---------- */
const SEG = { torso: 0.5, neck: 0.2, ua: 0.29, fa: 0.29, th: 0.47, sh: 0.47 };
function ik(A, T, l1, l2, sgn) {
  const dx = T[0] - A[0], dy = T[1] - A[1], d = clamp(Math.hypot(dx, dy), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004);
  const b = Math.atan2(dy, dx), a = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1));
  return [[A[0] + l1 * Math.cos(b + sgn * a), A[1] + l1 * Math.sin(b + sgn * a)], [A[0] + d * Math.cos(b), A[1] + d * Math.sin(b)]];
}
function rig(hip, lean, tilt, hands, feet, sg, squash) {
  const tl = SEG.torso * (1 - (squash || 0));
  const neck = [hip[0] + Math.sin(lean) * tl, hip[1] + Math.cos(lean) * tl];
  const head = [neck[0] + Math.sin(lean + tilt) * SEG.neck, neck[1] + Math.cos(lean + tilt) * SEG.neck];
  const aL = ik(neck, hands[0], SEG.ua, SEG.fa, sg[0]), aR = ik(neck, hands[1], SEG.ua, SEG.fa, sg[1]);
  const gL = ik(hip, feet[0], SEG.th, SEG.sh, sg[2]), gR = ik(hip, feet[1], SEG.th, SEG.sh, sg[3]);
  return { hip, neck, head, eL: aL[0], hL: aL[1], eR: aR[0], hR: aR[1], kL: gL[0], fL: gL[1], kR: gR[0], fR: gR[1], ha: lean + tilt };
}
/* The belayer, one figure for the picture and for the wall's rules: standing at B, the guide hand towards ropeTo (a slack
   loop takes it to slackHand(B)); front: seen face on. m is how they move in the fall (stateAt, 2_scene.js): pulled
   along towards the wall (hdx: which way that is), lifted at vb, swaying once caught, over the ground at floorY. */
const slackHand = (B) => add(B, [-0.25, 0.5]);
const STILL = { along: 0, floorY: 0, vb: 0, t: 0, phase: 'ready' };
function belayerRig(B, ropeTo, front, hdx, m) {
  const hip = add(B, front ? [0, -0.07] : [0.07, -0.07]);
  // feet stay under the belayer and take strides while they are pulled over the ground
  const stride = Math.sin(m.along * 6.5), bx = B[0], reachX = hdx * 0.24 * stride;
  const fy = m.floorY;
  const plant = front ? [[bx + 0.2 + reachX, fy + Math.max(0, 0.1 * stride)], [bx - 0.2 - reachX, fy + Math.max(0, -0.1 * stride)]]
    : [[bx + 0.21 + reachX, fy + Math.max(0, 0.1 * stride)], [bx - 0.1 - reachX, fy + Math.max(0, -0.1 * stride)]];
  const need = Math.max(dist(hip, plant[0]), dist(hip, plant[1])), air = smooth((need - 0.9) / 0.1);
  const t = m.t, lag = clamp(m.vb * 0.07, -0.3, 0.3), sw = m.phase === 'caught' ? Math.exp(-1.8 * t) * Math.sin(7 * t) * 0.1 : 0;
  const feet = [mixp(plant[0], add(hip, [0.13 + lag * 0.8 + sw, -0.86 + Math.abs(lag) * 0.2]), air), mixp(plant[1], add(hip, [-0.07 + lag + sw * 1.4, -0.9 + Math.abs(lag) * 0.25]), air)];
  const guide = add(B, norm(sub(ropeTo, B)), 0.42), brake = add(B, [0.2, -0.17]);
  const lean = 0.1 + 0.1 * air - lag * 0.3;
  const r = front ? rig(hip, -lag * 0.3, 0, [guide, brake], feet, [1, -1, -1, 1]) : rig(hip, lean, 0.3, [guide, brake], feet, [1, 1, -1, -1]);
  r.brake = r.hR; return r;
}
/* is the point inside the rock (or closer to it than pad)? */
function inRock(prof, p, pad) {
  const nr = nearest(prof, p); if (nr.dd < (pad || 0)) return true;
  if (p[1] < 0) return true;
  if (p[1] > prof.top[1]) return false;
  return levelXs(prof.pts, p[1]).filter((x) => x < p[0]).length % 2 === 0; // the rock is everything left of the face at that height: crossings of a ray to the left
}

/* ---------- rope on rock ----------
   The wall is a prism: every corner of the outline runs straight across it. So the loaded rope between two points is laid
   over the outline like a taut string in the side view, and sideways it goes on in proportion to the way it has come.
   wrap: the corners (from cand, in order) that the straight rope from A to B would pass on the wrong side of. With ends
   false, only rock alongside the piece of rope counts; with ends true, also rock beyond its ends, which the rope must go
   round when it cuts through the rock (a lip hanging lower than both quickdraws, which the rope wraps from below). */
function wrap(A, B, cand, ends) {
  const ab = sub(B, A), l = Math.hypot(ab[0], ab[1]) || 1;
  let best = -1, bd = 0.004;
  cand.forEach((p, i) => { const t = dot(sub(p, A), ab) / (l * l), d = -cross(ab, sub(p, A)) / l; if ((ends || (t > 0.002 && t < 0.998)) && d > bd) { bd = d; best = i; } });
  if (best < 0) return [];
  const P = cand[best];
  return wrap(A, P, cand.slice(0, best), ends).concat([P], wrap(P, B, cand.slice(best + 1), ends));
}
/* Where the rope from a (at sa along the wall) to b (at sb) lies on the rock: the corners between the two along the wall, each
   as { p3: the point in space, j: the corner's index in the outline, out: the direction out of the rock there }. a and b in
   space: [x, y, z]. For the picture of the slack rope only: the model lays the loaded rope for itself. */
function ropeOver(prof, a, sa, b, sb) {
  if (sa > sb) return ropeOver(prof, b, sb, a, sa).reverse(); // asked downwards (the picture does): the search works upwards, or it would take the inside corners
  const s0 = Math.min(sa, sb), s1 = Math.max(sa, sb), cand = [], idx = [];
  prof.pts.forEach((p, j) => { if (j && j < prof.pts.length - 1 && prof.S[j] > s0 && prof.S[j] < s1) { cand.push(p); idx.push(j); } });
  if (!cand.length) return [];
  // does the straight rope cut through the rock? Then it goes round whatever sticks out between the bolts, even past its ends
  const A = [a[0], a[1]], B = [b[0], b[1]], P = prof.pts;
  let cuts = false;
  for (let i = 0; i + 1 < P.length && !cuts; i++) cuts = segX(A, B, P[i], P[i + 1]);
  const mid = wrap(A, B, cand, cuts);
  if (!mid.length) return [];
  const way = [[a[0], a[1]]].concat(mid, [[b[0], b[1]]]), run = [0];
  for (let i = 1; i < way.length; i++) run.push(run[i - 1] + dist(way[i - 1], way[i]));
  return mid.map((p, i) => {
    const j = idx[cand.indexOf(p)], P = prof.pts, u0 = norm(sub(P[j], P[j - 1])), u1 = norm(sub(P[j + 1], P[j])), o = norm([u0[1] + u1[1], -u0[0] - u1[0]]);
    return { p3: [p[0], p[1], lerp(a[2], b[2], run[i + 1] / (run[run.length - 1] || 1))], j, out: [o[0], o[1], 0] };
  });
}

/* ---------- where quickdraws can go ---------- */
/* stretches of the wall where no quickdraw goes: the top of a ledge, where it would lie on the rock */
function noGo(prof) {
  const o = [];
  ledgesOf(prof).forEach((l) => { const a = l[0] - 0.05, b = l[1] + 0.05, last = o[o.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else o.push([a, b]); });
  return o;
}
const inNoGo = (ng, s) => ng.find((l) => s > l[0] + 1e-9 && s < l[1] - 1e-9);
/* The quickdraws at (or as near as they can get to) the wanted distances: 1 m up at least, MIN_GAP apart, 0.75 m below the
   top (room for the climber), never on a ledge. Keeps their number and order; null if they do not all fit. */
function fitDraws(want, prof) {
  const lo = LOW_BOLT, hi = maxTop(prof), ng = noGo(prof), n = want.length;
  const ds = want.map((s) => { s = clamp(s, lo, hi); const l = inNoGo(ng, s); return l ? (s - l[0] < l[1] - s && l[0] >= lo ? l[0] : l[1]) : s; });
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < n; i++) { let s = Math.max(ds[i], i ? ds[i - 1] + MIN_GAP : lo); const l = inNoGo(ng, s); if (l) s = l[1]; ds[i] = s; }
    for (let i = n - 1; i >= 0; i--) { let s = Math.min(ds[i], i < n - 1 ? ds[i + 1] - MIN_GAP : hi); const l = inNoGo(ng, s); if (l) s = l[0]; ds[i] = s; }
  }
  for (let i = 0; i < n; i++) {
    ds[i] = round(ds[i], 1e-6);
    if (ds[i] < lo - 1e-6 || ds[i] > hi + 1e-6 || inNoGo(ng, ds[i]) || (i && ds[i] - ds[i - 1] < MIN_GAP - 1e-6)) return null;
  }
  return ds;
}
/* where a quickdraw could go: stretches gap clear of the others, off ledges, from 1 m up to 0.75 m below the top */
function freeStretches(prof, ds, gap) {
  const g = gap || GAP, bars = [LOW_BOLT - g].concat(ds, [maxTop(prof) + g]), ng = noGo(prof), out = [];
  for (let i = 0; i < bars.length - 1; i++) {
    let segs = [[bars[i] + g, bars[i + 1] - g]];
    ng.forEach((l) => { segs = segs.flatMap(([u, v]) => (l[1] <= u || l[0] >= v ? [[u, v]] : [[u, l[0]], [l[1], v]])); });
    segs.filter((q) => q[1] - q[0] > -1e-9).forEach((q) => out.push({ a: q[0], b: q[1], i }));
  }
  return out;
}
/* a new quickdraw at s, sideways at z or between its neighbours */
function putDraw(s, z) {
  let i = W.draws.findIndex((x) => x > s); if (i < 0) i = W.draws.length;
  const id = W.nextId++, zz = (j) => W.zs[W.ids[j]] || 0, y = climberY(); // the climber keeps their place, see removeDraw
  W.zs[id] = z != null ? z : round(i === 0 ? zz(0) : i >= W.draws.length ? zz(i - 1) : (zz(i - 1) + zz(i)) / 2, 0.1);
  W.draws.splice(i, 0, round(s, 0.001)); W.ids.splice(i, 0, id); W.added.push(id);
  holdClimber(y);
  return i;
}
/* the Quickdraws +: the middle of the longest free stretch */
function addDrawGap() {
  if (W.draws.length >= MAX_DRAWS) return -1;
  const fs = freeStretches(wprof(), W.draws);
  if (!fs.length) return -1; // no room: nothing happens (the + is shown disabled)
  const f = fs.reduce((m, q) => (q.b - q.a > m.b - m.a + 1e-9 ? q : m));
  return putDraw(clamp(round((f.a + f.b) / 2, 0.1), f.a, f.b));
}
/* a new quickdraw where the wall is pressed, or as near as there is room (within 0.5 m) */
function addDrawAt(s, z) {
  if (W.draws.length >= MAX_DRAWS) return -1;
  const fs = freeStretches(wprof(), W.draws);
  let best = null, bd = 0.5 + 1e-9;
  fs.forEach((f) => { const c = clamp(s, f.a, f.b), d = Math.abs(c - s); if (d < bd) { bd = d; best = c; } });
  if (best == null) return -1; // no room there: nothing happens
  const c = round(best, 0.1);
  return putDraw(fs.some((f) => c >= f.a - 1e-9 && c <= f.b + 1e-9) ? c : best, z);
}
/* The climber keeps their place when a quickdraw goes: with the last one gone, the height above the last quickdraw grows
   by what that one stood above the next. climberY() before the change, holdClimber(y) after it. */
const climberY = () => at(wprof(), W.draws[W.draws.length - 1]).p[1] + W.above;
const holdClimber = (y) => { W.above = Math.max(ABOVE_MIN, round(y - at(wprof(), W.draws[W.draws.length - 1]).p[1], 0.01)); };
/* a dragged quickdraw is off the wall (the climber stays), or on it again (the height above is what it was) */
function drawOff(d) { W.draws = d.base.slice(); W.ids = d.ids.slice(); holdClimber(d.y); d.held = true; }
function drawOn(d) { if (d.held) { W.above = d.above0; d.held = false; } }
function removeDraw(i) {
  if (W.draws.length <= 1) return false;
  const y = climberY();
  const id = W.ids[i]; W.draws.splice(i, 1); W.ids.splice(i, 1); W.added = W.added.filter((x) => x !== id); delete W.zs[id]; delete W.ls[id];
  holdClimber(y);
  return true;
}
/* the Quickdraws −: the one added last, while it is there; otherwise the top one */
function removeOne() {
  while (W.added.length && !W.ids.includes(W.added[W.added.length - 1])) W.added.pop();
  const i = W.added.length ? W.ids.indexOf(W.added[W.added.length - 1]) : W.draws.length - 1;
  return removeDraw(i);
}
function setDraws(ds) { W.draws = ds; W.ids = ds.map(() => W.nextId++); W.added = []; W.zs = {}; W.ls = {}; W.ids.forEach((id) => { W.zs[id] = 0; }); }

/* ---------- what a quickdraw keeps when the wall changes: its section and how far along it ---------- */
function tie(ctrl, ds) {
  const prof = makeProf(ctrl);
  return ds.map((s) => { const j = clamp(segAt(prof, s), 0, ctrl.length - 2), l = prof.S[j + 1] - prof.S[j]; return { j, t: clamp((s - prof.S[j]) / (l || 1), 0, 1) }; });
}
function untie(an, ctrl) { const prof = makeProf(ctrl), m = ctrl.length - 2; return an.map((a) => { const j = Math.min(a.j, m); return prof.S[j] + a.t * (prof.S[j + 1] - prof.S[j]); }); }
/* an edit of the wall: remembers the quickdraws as they were, so that a drag carries them from there and never loses one */
function wallEdit() { return { an: tie(W.ctrl, W.draws), ids: W.ids.slice() }; }
/* the wall becomes ctrl, if it may; returns why not, or null */
function tryWall(E, ctrl) {
  const bad = validate(ctrl); if (bad) return bad;
  const ord = untie(E.an, ctrl).map((s, i) => [s, E.ids[i]]).sort((a, b) => a[0] - b[0]);
  const ds = fitDraws(ord.map((o) => o[0]), makeProf(ctrl)); if (!ds) return 'fit';
  W.ctrl = ctrl; W.draws = ds; W.ids = ord.map((o) => o[1]); return null;
}
/* is kink i back in line with its neighbours? within 15 cm, or within near m (a kink just made: 12 px on the screen) */
const inLine = (c, i, near) => { const a = c[i - 1], b = c[i + 1], p = c[i], ab = sub(b, a); return Math.abs(cross(ab, sub(p, a))) / (Math.hypot(ab[0], ab[1]) || 1) < Math.max(0.15, near) && dot(sub(p, a), ab) > 0 && dot(sub(b, p), ab) > 0; };
/* move a kink (or the top) towards a point, as far as the wall allows; returns why it stopped short, or null */
function movePoint(E, i, want) {
  const c = W.ctrl, top = i === c.length - 1, yHi = top ? H_MAX : c[c.length - 1][1], yLo = top ? H_MIN : 0.05;
  const held = want[1] < yLo || want[1] > yHi ? 'held' : null; // up and down it slides along the ground, the top or the height limits
  const goal = [round(want[0], 0.1), clamp(round(want[1], 0.1), yLo, yHi)];
  const was = c[i].slice(), tryAt = (p) => { const cc = W.ctrl.map((q) => q.slice()); cc[i] = [round(p[0], 0.01), round(p[1], 0.01)]; return tryWall(E, cc); };
  const why = tryAt(goal); if (!why) return held;
  let lo = 0, hi = 1;
  for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (!tryAt(mixp(was, goal, m))) lo = m; else hi = m; }
  return why;
}
/* a kink on the straight wall at s (nothing moves); returns its index, or -1 */
function insertKink(s) {
  const c = W.ctrl;
  if (c.length - 2 >= MAX_KINKS) return -1;
  const prof = wprof(), j = clamp(segAt(prof, s), 0, c.length - 2), p = at(prof, s).p, cc = c.map((q) => q.slice());
  cc.splice(j + 1, 0, [p[0], p[1]]); // exactly on the line, so nothing moves
  if (validate(cc)) return -1; // within 10 cm of another kink
  W.ctrl = cc;
  if (W.sel > j) W.sel++;
  return j + 1;
}
/* the two sections either side of kink i become one; each quickdraw keeps its place, moved onto the new straight rock */
function removeKink(i) {
  const c = W.ctrl; if (i <= 0 || i >= c.length - 1) return false;
  const cc = c.map((q) => q.slice()); cc.splice(i, 1);
  if (validate(cc)) return false;
  const prof0 = wprof(), np = makeProf(cc), pts = W.draws.map((s) => at(prof0, s).p);
  const ord = pts.map((p, k) => [nearest(np, p, (a) => a >= -FLAT_DEG).s, W.ids[k]]).sort((a, b) => a[0] - b[0]);
  const ds = fitDraws(ord.map((o) => o[0]), np);
  if (!ds) return false;
  W.ctrl = cc; W.draws = ds; W.ids = ord.map((o) => o[1]);
  if (W.sel >= i) W.sel = Math.max(0, W.sel - 1);
  return true;
}
/* a section's angle: degree by degree up to 45, then in fives, to 150 (a roof whose lip hangs low); the rock above moves rigidly */
function setSecAngle(j, d) {
  const c = W.ctrl, a = c[j], b = c[j + 1], ang = angOf(a, b), mag = Math.abs(ang), outward = ang === 0 || Math.sign(d) === Math.sign(ang);
  const step = mag > 45.5 || (mag >= 44.5 && outward) ? 5 : 1;
  const na = clamp(Math.round(ang / step) * step + d * step, -180, 180);
  if (Math.abs(na - ang) < 0.01) return false; // not past straight down
  let nb;
  if (Math.abs(na) > ROOF_DEG) { const dx = Math.max(0.5, Math.abs(b[0] - a[0])); nb = [a[0] + Math.sign(na) * dx, a[1] + dx / Math.tan(rad(Math.abs(na)))]; } // a roof or a ledge keeps its depth
  else { const ry = b[1] - a[1] < 0.3 ? 1 : b[1] - a[1]; nb = [a[0] + ry * Math.tan(rad(na)), a[1] + ry]; } // anything else keeps its height
  return shiftAbove(j, sub(nb, b));
}
/* the points above section j move by v, the quickdraws on them with them */
function shiftAbove(j, v) {
  const cc = W.ctrl.map((p, k) => (k > j ? [round(p[0] + v[0], 0.001), round(p[1] + v[1], 0.001)] : p.slice()));
  return !tryWall(wallEdit(), cc);
}
/* ---------- the whole wall's angle ----------
   The lean of the line from the foot to the top, at most LEAN_MAX either way (out over the belayer, or back as a slab: the
   top then lies at most 2.7 times the wall's height out from the foot). Turning the wall keeps its height and the height
   of every kink: each point moves sideways by the change of lean times its height (a shear), so a level roof stays level
   and as deep, and only how far the wall reaches out changes. Each quickdraw keeps its section and its place along it.
   Where the wall would leave its limits, it stops. */
const LEAN_MAX = 70;
const leanOf = (c) => angOf(c[0], c[c.length - 1]);
function turned(c, d) {
  const f = c[0], t = c[c.length - 1], h = t[1] - f[1], lean = leanOf(c), k = Math.tan(rad(lean + d)) - Math.tan(rad(lean));
  return c.map((p, i) => (i ? [i === c.length - 1 ? f[0] + h * Math.tan(rad(lean + d)) : p[0] + (p[1] - f[1]) * k, p[1]] : p.slice())); // the heights stay exactly
}
/* turn the wall from the outline c0 (as it was when the turn began) to the lean want; returns why it stopped short, or null */
function turnTo(E, c0, want) {
  const now = leanOf(c0), lo0 = Math.min(-LEAN_MAX, now), hi0 = Math.max(LEAN_MAX, now); // a wall dragged past the limit may only come back
  const held = want < lo0 || want > hi0 ? 'held' : null; want = clamp(want, lo0, hi0);
  const d = want - now; if (Math.abs(d) < 1e-6) return held; // at the limit: nothing changes
  const why = tryWall(E, turned(c0, d)); if (!why) return held;
  let lo = 0, hi = 1;
  for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (!tryWall(E, turned(c0, d * m))) lo = m; else hi = m; }
  if (Math.abs(lo * d) < 0.1) tryWall(E, c0); // already at the limit: no slivers of a turn
  return why;
}
function leanBy(dir) {
  const c0 = W.ctrl.map((p) => p.slice());
  return !turnTo(wallEdit(), c0, Math.round(leanOf(c0)) + dir);
}
/* Wall height: the wall is stretched to nh, its lean staying; the quickdraws are bolted afresh (the first stays, the last keeps its distance
   to the top, the rest evenly). Their number and what each has of its own stay. */
function setHeightTo(nh) {
  const c = W.ctrl, h = c[c.length - 1][1], was = wprof();
  if (Math.abs(nh - h) < 1e-9) return false;
  const cc = stretch(c, nh / h); if (validate(cc)) return false;
  const np = makeProf(cc), ds = W.draws, n = ds.length, gapTop = Math.max(0, maxTop(was) - ds[n - 1]);
  const top = Math.max(LOW_BOLT + MIN_GAP * (n - 1), maxTop(np) - gapTop), first = n > 1 ? clamp(ds[0], LOW_BOLT, top - MIN_GAP * (n - 1)) : top;
  const fit = fitDraws(Array.from({ length: n }, (_, i) => (n > 1 ? first + (top - first) * i / (n - 1) : top)), np);
  if (!fit) return false;
  W.ctrl = cc; W.draws = fit; return true;
}
const setHeight = (dir) => setHeightTo(nextHeight(W.ctrl[W.ctrl.length - 1][1], dir));

/* ---------- dragging a quickdraw ---------- */
function drawDown(i) { const base = W.draws.slice(), ids = W.ids.slice(), id = ids[i]; base.splice(i, 1); ids.splice(i, 1); return { kind: 'draw', i, base, ids, qid: id, s: W.draws[i], y: climberY(), above0: W.above }; }
/* the dragged quickdraw at s, or the nearest free place to it (it may pass the others) */
function slideTo(d, s, prof) {
  const fs = freeStretches(prof, d.base, MIN_GAP); let best = null, bd = 1e9;
  fs.forEach((f) => { const c = clamp(round(s, 0.1), f.a, f.b), c2 = clamp(s, f.a, f.b), dd = Math.abs(c2 - s); if (dd < bd - 1e-9) { bd = dd; best = c >= f.a - 1e-9 && c <= f.b + 1e-9 ? c : c2; } });
  if (best == null) return;
  const k = d.base.findIndex((x) => x > best), i = k < 0 ? d.base.length : k;
  W.draws = d.base.slice(); W.draws.splice(i, 0, round(best, 0.001)); W.ids = d.ids.slice(); W.ids.splice(i, 0, d.qid); d.i = i; d.s = W.draws[i];
}
/* Dragging a quickdraw in Side: it follows the wall under the pointer; pulled away from the rock far enough it comes off:
   1.5 m on a wall drawn at 40 px a metre or closer, the same 60 px of finger travel when the wall is drawn smaller; once off,
   it comes back within 1.0 m. While the pointer is level with the quickdraw's own section, the distance is to that section,
   so a pull down from under a roof takes it off even where the wall below is near; past the section's ends it moves on to
   the next rock. The last quickdraw stays. zoom: how much of that, reach() in 3_interact.js. */
function drawMove(d, w, zoom) {
  const prof = wprof(), ok = (a) => a >= -FLAT_DEG, lim = (d.detached ? 1.0 : 1.5) / zoom;
  const j = clamp(segAt(prof, d.s), 0, prof.pts.length - 2), A = prof.pts[j], B = prof.pts[j + 1], ab = sub(B, A), l2 = dot(ab, ab) || 1e-9;
  const t = dot(sub(w.w, A), ab) / l2; // where the pointer is along its own section
  let s, dd;
  if (t >= 0 && t <= 1 && ok(angOf(A, B))) { s = prof.S[j] + t * Math.sqrt(l2); dd = dist(w.w, add(A, ab, t)); } // level with it: on it, off by the distance from it
  else { let nr = nearest(prof, w.w, ok); if (Math.abs(nr.s - d.s) > 1.5) { const loc = nearestIn(prof, w.w, ok, d.s - 1.5, d.s + 1.5); if (loc && loc.dd < lim) nr = loc; } s = nr.s; dd = nr.dd; } // past its ends: on to the next rock
  const off = dd > lim && d.base.length > 0; // the last quickdraw stays
  d.detached = off;
  if (off) { drawOff(d); return; }
  drawOn(d); slideTo(d, s, prof);
}
function drawNudge(i, dir) { const d = drawDown(i), s = W.draws[i]; slideTo(d, s + dir * 0.1, wprof()); if (Math.abs(W.draws[d.i] - s) < 1e-6) slideTo(d, s + dir * (MIN_GAP * 2 + 0.1), wprof()); } // hops over a neighbour
/* a stepper looks off when its step would change nothing: the step tried on the wall, then the wall put back */
function wouldAct(fn) {
  const was = { ctrl: W.ctrl, draws: W.draws, ids: W.ids, sel: W.sel }, c0 = JSON.stringify(W.ctrl), d0 = JSON.stringify(W.draws);
  try { fn(); return JSON.stringify(W.ctrl) !== c0 || JSON.stringify(W.draws) !== d0; } finally { Object.assign(W, was); }
}

/* ---------- ready-made walls, 25 m high: the example, and by the address only (#shape=roof) the others ---------- */
const EX_H = 25, EX_ANG = 10;
const SHAPES = {
  example: () => { const L = EX_H / Math.cos(rad(EX_ANG)); return [[0, 0], [L * Math.sin(rad(EX_ANG)), EX_H]]; },
  slab: () => { const x1 = -9 * Math.tan(rad(20)); return [[0, 0], [x1, 9], [x1, 25]]; },
  roof: () => { const x1 = 16 * Math.tan(rad(15)), x2 = x1 + 2; return [[0, 0], [x1, 16], [x2, 16], [x2 + 9 * Math.tan(rad(10)), 25]]; }, // a dead-level roof 2 m deep
  lip: () => { const x1 = 14 * Math.tan(rad(10)), x2 = x1 + 2.5; return [[0, 0], [x1, 14], [x2, 14], [x2 + 0.4, 13.2], [x2 + 0.4 + 11.8 * Math.tan(rad(5)), 25]]; }, // a level roof whose lip hangs 0.8 m below it
  ledge: () => { const x1 = 8 * Math.tan(rad(5)), x2 = x1 - 1.0; return [[0, 0], [x1, 8], [x2, 8], [x2 + 17 * Math.tan(rad(15)), 25]]; },
  tall: () => [[0, 0], [3, 18], [5, 18.35], [6.9, 40], [9.4, 40.44], [13.6, 60]], // 60 m with two roofs
};
/* the wall becomes a ready-made one with the example's quickdraws, as near their places as it allows */
function loadShape(name, want) {
  W.ctrl = SHAPES[name](); W.sel = -1;
  const prof = wprof(); want = want || (name === 'tall' ? Array.from({ length: 28 }, (_, i) => 3.3 + i * 2.2) : EXAMPLE_DRAWS.slice());
  setDraws(fitDraws(want, prof) || fitDraws(want.slice(0, 5), prof));
}
