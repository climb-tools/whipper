'use strict';
/* ---------- helpers ---------- */
const $ = (s, r) => (r || document).querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
const rad = (d) => d * Math.PI / 180;
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const add = (a, b, k) => [a[0] + b[0] * (k == null ? 1 : k), a[1] + b[1] * (k == null ? 1 : k)];
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l]; };
const mixp = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1).replace('-', '−');
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2).replace('-', '−');
const r1 = (v) => Math.round(v * 10) / 10;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the example setup and fixed facts ---------- */
/* The wall is as long as the user says, plus the 10 cm of its rounded top; WALL_LEN follows S.geo.wall (see fixGeo). */
const WALLS = Array.from({ length: 19 }, (_, i) => 10 + 5 * i), WALL_M = 25, MAX_DRAWS = 30, TALL = 25; // 10, 15 … 100 m; the example is 25 m, and anything higher counts as tall (see viewWindow)
let WALL_LEN = WALL_M + 0.1;
const G = 9.81, HX = 0.34, DOG = 0.27, VIEW_M = 16.6, BELAY_Y = 1.0;
const HARNESS_M = 1.0; // the climber is on the ground when their tie-in point is this high, as in the model
/* A bolt can sit a little out of the wall, on a bulge, or in it, in a dimple. OUT_MAX is how far,
   BUMP how far from the bolt the surface is back on the plane. Quickdraws are at least 0.6 m apart,
   so one bolt's bulge never reaches the next bolt. */
const OUT_MAX = 0.3, BUMP = 0.55;
const LEN_MIN = 0.1, LEN_MAX = 1.2; // how short and how long a quickdraw can be made
const bell = (t) => (Math.abs(t) >= 1 ? 0 : Math.cos(Math.PI * t / 2) ** 2);
/* how far the surface stands out of the plane, d metres up the wall, on the line through the bolts */
const bulge = (geo, d) => geo.draws.reduce((s, di, i) => s + (geo.out[i] || 0) * bell((d - di) / BUMP), 0);
/* the same over the whole face: a bulge or dimple is round, centred on its bolt */
const surface = (geo, d, z) => geo.draws.reduce((s, di, i) => { const o = geo.out[i] || 0; return o ? s + o * bell(Math.hypot(d - di, z - (geo.side[i] || 0)) / BUMP) : s; }, 0);
/* Rope on rock. Where the loaded rope would cut through a bulge or the rim of a dimple it lies on the rock
   instead and rubs there, about twice as hard as in a carabiner. Manning (Rescue System Mechanics, 2000) measured
   nylon kernmantle rope at rest under a light load: 0.5 to 0.9 on limestone, the same on granite, 0.6 to 0.8 on
   sandstone; how weathered, polished or crystalline the piece of rock is matters more than what it is called, and
   gneiss was not measured. Attaway (The Mechanics of Friction in Rope Rescue) works with 0.4 to 0.45 for a loaded
   rope over a rock edge. The values here are meant at 2 kN, like the carabiners', and rise on a slacker rope the
   same way: they come to 0.6 to 0.9 at 100 N, inside what Manning measured. So the three are steps from a
   smooth rock to a rough one more than three measured rocks. */
const ROCKS = [
  { id: 'limestone', name: 'Limestone', mu: 0.30, note: 'Smooth, often polished' },
  { id: 'gneiss', name: 'Gneiss', mu: 0.38, note: 'Banded, medium rough' },
  { id: 'granite', name: 'Granite', mu: 0.45, note: 'Coarse crystals, rough' }];
const rockById = (id) => ROCKS.find((r) => r.id === id) || ROCKS[0];
const ROCK_TOL = 0.01, ROCK_STEP = 0.05, ROCK_JOIN = 0.3; // how deep the straight rope must cut in to count, how finely the face is felt, how close two touches are one
/* Where the rope between loaded carabiners touches the rock: the straight line from one carabiner to the next
   is laid over the surface like a taut string, and every place it bends over becomes one point. C3 are the
   carabiners in space; the answer is [{ after: index of the quickdraw below, p3 }]. */
function rockContacts(geo, C3, sn, cs) {
  if (!geo.out.some((o) => Math.abs(o) >= 0.025)) return [];
  const turn = (p) => [p[0] * sn + p[1] * cs, p[0] * cs - p[1] * sn, p[2]]; // space to [up the wall, out of it, sideways] and back
  const found = [];
  for (let k = 0; k + 1 < C3.length; k++) {
    const a = turn(C3[k]), b = turn(C3[k + 1]), run = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (run < 2 * ROCK_STEP) continue;
    const m = Math.ceil(run / ROCK_STEP), pts = [];
    let deepest = 0;
    for (let j = 0; j <= m; j++) {
      const t = j / m, rock = surface(geo, lerp(a[0], b[0], t), lerp(a[2], b[2], t)), line = lerp(a[1], b[1], t), end = j === 0 || j === m;
      if (!end) deepest = Math.max(deepest, rock - line);
      pts.push([t * run, end ? Math.max(line, rock) : rock]);
    }
    if (deepest < ROCK_TOL) continue;
    const hull = []; // the string from above: only the points it bends down over stay
    pts.forEach((q) => {
      while (hull.length >= 2) { const o = hull[hull.length - 2], h = hull[hull.length - 1]; if ((h[0] - o[0]) * (q[1] - o[1]) - (h[1] - o[1]) * (q[0] - o[0]) >= -1e-9) hull.pop(); else break; }
      hull.push(q);
    });
    for (let i = 1; i < hull.length - 1;) {
      let j = i;
      while (j + 1 < hull.length - 1 && hull[j + 1][0] - hull[j][0] < ROCK_JOIN) j++;
      // a rounded crown counts as one point, where the two straight strands would meet
      const P = hull[i - 1], Q = hull[j], r = [hull[i][0] - P[0], hull[i][1] - P[1]], t2 = [hull[j + 1][0] - Q[0], hull[j + 1][1] - Q[1]], den = r[0] * t2[1] - r[1] * t2[0];
      let at = [(hull[i][0] + hull[j][0]) / 2, (hull[i][1] + hull[j][1]) / 2];
      if (j > i && Math.abs(den) > 1e-9) { const u = ((Q[0] - P[0]) * t2[1] - (Q[1] - P[1]) * t2[0]) / den; at = [clamp(P[0] + u * r[0], hull[i][0], hull[j][0]), P[1] + u * r[1]]; }
      if (Math.abs(Math.atan2(den, r[0] * t2[0] + r[1] * t2[1])) > 0.01) { const t = at[0] / run; found.push({ after: k, p3: turn([lerp(a[0], b[0], t), at[1], lerp(a[2], b[2], t)]) }); }
      i = j + 1;
    }
  }
  return found;
}
const outText = (o) => (Math.abs(o) < 0.025 ? 'flush' : f2(Math.abs(o)).replace(/0$/, '') + ' m ' + (o > 0 ? 'bulge' : 'dimple'));
const SIDE_MAX = 2.5, WALL_HALF = 3.1; // how far sideways a quickdraw may sit, and half the width of the wall drawn from the front
const EXAMPLE_DRAWS = [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3, 17.3, 19.3, 21.3]; // ten quickdraws 2 m apart; the first bolt 3.3 m along the wall, so that its carabiner, where the rope runs, is 3 m above the ground; room above the last to move the climber
const EXAMPLE = { wall: WALL_M, angle: 10, draws: EXAMPLE_DRAWS, side: EXAMPLE_DRAWS.map(() => 0), out: EXAMPLE_DRAWS.map(() => 0), len: EXAMPLE_DRAWS.map(() => null), belayX: 1.5, belayZ: 0, above: 1.5 };
/* What a new set holds: the example's people and gear. A soft catch is timed at the moment the rope comes tight; a rescue
   belayer drops off their stance half a second into the fall. */
const BASE = { catches: ['braced', 'soft'], rope: 'cobra', device: 'locks', slack_m: 0.5, draw_m: 0.25, climber_kg: 70, belayer_kg: 70, push: 0.5, body: true,
  jumpHeight: 0.3, jumpDelay: 0, reaction: 0.5, ledge: 3, rock: 'limestone', friction: 0.17, grip: 0.6 };
const EXPONENT = 0.22; // how fast the friction in a carabiner falls as the load rises; measured, not a setting
const MAX_SETS = 6, LETTER = 'ABCDEF';
const ROPES = [
  { id: 'cobra', n: 0, name: 'Edelrid Cobra 10.3 mm', impact_force_kN: 9.2 },
  { id: 'joker', n: 1, name: 'Beal Joker 9.1 mm', impact_force_kN: 8.1 }];
const TUBE_SLIP_KN = 1.5;
/* How a person gives in the harness: a spring and a damper between rope and mass, fitted to the falls Petzl measured with people. */
const BODY = { k: 10000, c: 800 };
/* How the climber comes off the wall: the speed they leave it at. They start with the harness HX out from the rock, swing on the
   rope, and the model reports how fast they meet the wall again. Assumed values, not measurements. */
const PUSHES = [
  { v: 0, name: 'Slips', note: 'Straight down' },
  { v: 0.5, name: 'Lets go', note: 'Falls clear, 2 km/h' },
  { v: 1.5, name: 'Jumps off', note: 'Pushes clear, 5 km/h' }];
/* When a fall gets a warning, and of which of the two kinds. Amber: hard, to be looked at. Red: someone can get hurt, or the
   fall ended on the ground. Speeds in m/s; a judgement, not a measurement. The climber meets the wall feet first and
   expecting it: amber from 13 km/h (like jumping down 0.7 m), red from 20 km/h (1.6 m). The belayer has the rope in their
   hands and does not expect it: amber from 9 km/h, red from 15 km/h (0.9 m). */
const WALL_HARD = 3.5, WALL_RED = 20 / 3.6, BEL_WARN = 2.5, BEL_RED = 15 / 3.6;
const wallLevel = (v) => (v >= WALL_RED ? 'red' : v >= WALL_HARD ? 'amber' : '');
const WALL_STANDOFF = 0.25; // how close to the rock the model lets the belayer's harness come
const DT = MODEL_DT * SAMPLE_EVERY;
/* One colour per catch, the same in every set. */
const COL = { braced: '#f04a3a', soft: '#00a98b', hard: '#6a4ce2', rescue: '#30364f' };
const ropeById = (id) => ROPES.find((r) => r.id === id);

/* ---------- settings sets ----------
   The wall is one: its angle and height, the quickdraws, where climber and belayer are. Everything else is in a SET, and
   there can be up to six of them, each run on that wall. A set holds one value for every setting; the one exception is
   the catch, of which a set can have several, and each is its own fall. A second rope or a lighter belayer is a second
   set, made by copying one. */
const CATCHES = [
  { v: 'braced', name: 'Static belayer', short: 'Static', note: 'Stands still, moved only by the rope' },
  { v: 'soft', name: 'Soft catch', short: 'Soft', note: 'Jumps as the rope comes tight' },
  { v: 'hard', name: 'Hard catch', short: 'Hard', note: 'Sits down just before the rope comes tight', prov: true },
  { v: 'rescue', name: 'Rescue catch', short: 'Rescue', note: 'Drops off their stance', prov: true }];
const catchOf = (v) => CATCHES.find((c) => c.v === v);
const ropeShort = (id) => ropeById(id).name.replace(/ [\d.]+ mm$/, '').split(' ').pop();
const cm = (v) => Math.round(v * 100) + ' cm';
const secs = (v) => (v > 0 ? '+' : '') + f2(v) + ' s';
/* Every setting of a set but its catches, in the order they are listed. g: the group it is in. opts: a choice of a few, or
   num: a number on a slider. name: how a value reads in a set's name. only: the one catch it matters to. */
const FIELDS = [
  { k: 'jumpHeight', g: 'catch', only: 'soft', label: 'Soft catch: jump height', num: { min: 0.1, max: 0.8, step: 0.05 }, fmt: (v) => f2(v) + ' m', name: (v) => f2(v) + ' m jump' },
  { k: 'jumpDelay', g: 'catch', only: 'soft', label: 'Soft catch: timing', num: { min: -0.15, max: 0.3, step: 0.05 }, fmt: secs, name: (v) => 'jump at ' + secs(v), help: 'When the belayer jumps. 0 s is just as the rope comes tight; minus is early, plus is late.' },
  { k: 'reaction', g: 'catch', only: 'rescue', label: 'Rescue catch: reaction', num: { min: 0.1, max: 1, step: 0.05 }, fmt: (v) => f2(v) + ' s', name: (v) => 'reacts in ' + f2(v) + ' s', help: 'How long after the climber comes off the belayer drops off their stance.' },
  { k: 'ledge', g: 'catch', only: 'rescue', label: 'Rescue catch: drop', num: { min: 0, max: 5, step: 0.5 }, fmt: (v) => (v > 0 ? f1(v) + ' m' : 'none'), name: (v) => (v > 0 ? f1(v) + ' m drop' : 'no drop'), help: 'How far the belayer can fall below the stance.' },
  { k: 'rope', g: 'gear', label: 'Rope', opts: ROPES.map((r) => ({ v: r.id, t: r.name, note: 'Impact force ' + f1(r.impact_force_kN) + ' kN' })), name: ropeShort },
  { k: 'device', g: 'gear', label: 'Belay device', opts: [{ v: 'locks', t: 'Assisted braking', note: 'No slip' }, { v: 'tube', t: 'Tube', note: 'Slips above ' + f1(TUBE_SLIP_KN) + ' kN' }], name: (v) => (v === 'tube' ? 'tube' : 'assisted braking') },
  { k: 'slack_m', g: 'gear', label: 'Slack', num: { min: 0, max: 3, step: 0.1 }, fmt: (v) => f1(v) + ' m', name: (v) => f1(v) + ' m slack' },
  { k: 'draw_m', g: 'gear', label: 'Quickdraw length', num: { min: LEN_MIN, max: LEN_MAX, step: 0.05 }, fmt: cm, name: (v) => cm(v) + ' quickdraws', help: 'Measured from bolt to rope. A sport quickdraw is about 25 cm, an extended one 75 cm.' },
  { k: 'climber_kg', g: 'people', label: 'Climber', num: { min: 40, max: 120, step: 1 }, fmt: (v) => v + ' kg', name: (v) => v + ' kg climber' },
  { k: 'belayer_kg', g: 'people', label: 'Belayer', num: { min: 40, max: 120, step: 1 }, fmt: (v) => v + ' kg', name: (v) => v + ' kg belayer' },
  { k: 'push', g: 'people', label: 'Coming off', opts: PUSHES.map((p) => ({ v: p.v, t: p.name, note: p.note })), name: (v) => PUSHES.find((p) => p.v === v).name.toLowerCase(), help: 'How the climber leaves the wall. The speeds are guesses.' },
  { k: 'body', g: 'people', label: 'Bodies', opts: [{ v: true, t: 'People', note: 'Give in the harness' }, { v: false, t: 'Rigid weights', note: 'As in a drop test' }], name: (v) => (v ? 'people' : 'rigid weights') },
  { k: 'rock', g: 'fine', label: 'Rock', opts: ROCKS.map((r) => ({ v: r.id, t: r.name, note: 'Friction ' + f2(r.mu) })), name: (v) => rockById(v).name.toLowerCase(), help: 'Only counts where the rope lies on the rock: over a bulge or the rim of a dimple.' },
  { k: 'friction', g: 'fine', label: 'Carabiner friction', num: { min: 0.05, max: 0.35, step: 0.01 }, fmt: f2, name: (v) => 'carabiners ' + f2(v), help: f2(BASE.friction) + ' fits measured falls.' },
  { k: 'grip', g: 'fine', label: 'Grip on the ground', num: { min: 0.2, max: 1.2, step: 0.05 }, fmt: f2, name: (v) => 'grip ' + f2(v), help: 'How well the belayer’s feet hold. ' + f2(BASE.grip) + ' is assumed.' },
];
const GROUPS = [['catch', 'Catch'], ['gear', 'Gear'], ['people', 'People'], ['fine', 'Friction']];
const fieldOf = (k) => FIELDS.find((f) => f.k === k);
const inUse = (f, set) => !f.only || set.catches.includes(f.only); // what only the soft or the rescue catch needs counts only with that catch

/* ---------- state ---------- */
let UID = 0;
const newSet = (from) => Object.assign({}, from || BASE, { catches: (from || BASE).catches.slice(), uid: ++UID });
const freshGeo = () => ({ wall: EXAMPLE.wall, angle: EXAMPLE.angle, draws: EXAMPLE.draws.slice(), side: EXAMPLE.side.slice(), out: EXAMPLE.out.slice(), len: EXAMPLE.len.slice(), belayX: EXAMPLE.belayX, belayZ: EXAMPLE.belayZ, above: EXAMPLE.above });
const S = {
  tab: 'setup', depth: 'simple', view: 'side', zoom: null, // 'near' once the zoom button on a tall wall is pressed (see viewWindow)
  bar: true, facet: null, // is the row of sets shown, and which group of the shown set's settings is unfolded
  geo: freshGeo(),
  sets: [newSet()], cur: 0, // the settings sets, and which of them is on the wall
  focus: null, // the selected fall
  group: 'set', look: 'cards', // what the results are grouped by ('set', 'catch' or a setting's key), and how they are drawn ('cards', 'bars' or 'table')
  s: -0.4, playing: false, speed: 1, hasRun: false, shown: false, // shown: the fall has played to its end, so the results say what they hold // speed: 1 is real time, down to a tenth of it
};
const curSet = () => S.sets[S.cur];
/* Has anything been changed from the example? Only decides whether "Reset" is offered. */
const isChanged = () => {
  const g = S.geo, same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6), a = S.sets[0];
  return !(g.wall === EXAMPLE.wall && g.angle === EXAMPLE.angle && same(g.draws, EXAMPLE.draws) && same(g.side, EXAMPLE.side) && same(g.out, EXAMPLE.out) && !(g.len || []).some((l) => l != null) && g.belayX === EXAMPLE.belayX &&
    g.belayZ === EXAMPLE.belayZ && Math.abs(g.above - EXAMPLE.above) < 1e-6 && S.sets.length === 1 && a.catches.join() === BASE.catches.join() && FIELDS.every((f) => a[f.k] === BASE[f.k]));
};
/* A set is called by its letter and by what makes it different from set A; set A, which the others are measured against,
   by its rope and belayer. The catches are part of the name on the page and not in a file, where each fall names its own. */
const catchText = (set) => set.catches.map((c) => catchOf(c).short.toLowerCase()).join(' & ') + (set.catches.length === 1 ? ' only' : '');
function setParts(i, noCatch) {
  const s = S.sets[i], a = S.sets[0];
  const p = (i ? FIELDS.filter((f) => inUse(f, s) && s[f.k] !== a[f.k]) : [fieldOf('rope'), fieldOf('belayer_kg')]).map((f) => f.name(s[f.k]));
  if (i && !noCatch && s.catches.join() !== a.catches.join()) p.push(catchText(s));
  if (!p.length) p.push('same as A');
  p[0] = p[0].charAt(0).toUpperCase() + p[0].slice(1);
  return p;
}
const setName = (i) => setParts(i).join(' · ');
/* one setting of the shown set; a number is kept on its slider's steps */
function setValue(k, v) {
  const f = fieldOf(k);
  if (f.num) v = clamp(+(Math.round(v / f.num.step) * f.num.step).toFixed(2), f.num.min, f.num.max);
  curSet()[k] = v;
}
/* a catch more or one fewer in the shown set, kept in the order they are listed; the last one stays */
function toggleCatch(v) {
  const set = curSet();
  if (!set.catches.includes(v)) set.catches = CATCHES.map((c) => c.v).filter((c) => c === v || set.catches.includes(c));
  else if (set.catches.length > 1) set.catches = set.catches.filter((c) => c !== v);
  else return false;
  return true;
}
function cloneSet(i) {
  if (S.sets.length >= MAX_SETS) return false;
  S.sets.push(newSet(S.sets[i])); S.cur = S.sets.length - 1; S.focus = null;
  return true;
}
function removeSet(i) {
  if (S.sets.length < 2) return;
  const shown = curSet().uid;
  S.sets.splice(i, 1);
  const at = S.sets.findIndex((s) => s.uid === shown);
  S.cur = at < 0 ? Math.min(i, S.sets.length - 1) : at; S.focus = null;
}
/* ---------- running the model ---------- */
const CATCH_N = { braced: 0, soft: 1, hard: 2, rescue: 3 };
const kmh = (v) => Math.round(v * 3.6);
function modelRun(set, kind) {
  const g = S.geo, D = derive(g, set);
  const r = runLead({ rope: ropeById(set.rope).n, climberKg: set.climber_kg, belayerKg: set.belayer_kg, catch: CATCH_N[kind],
    slipN: set.device === 'tube' ? TUBE_SLIP_KN * 1000 : 0, above: g.above, slack: set.slack_m, friction: set.friction, exponent: EXPONENT, groundFriction: set.grip, drawLength: set.draw_m, jumpHeight: set.jumpHeight, jumpDelay: set.jumpDelay, reaction: set.reaction, ledge: set.ledge,
    wallDeg: g.angle, bodyK: set.body ? BODY.k : 0, bodyC: set.body ? BODY.c : 0, standoff: HX, pushOff: set.push, belay: D.belay3, draws: D.route.draws, drawLengths: D.route.drawLengths, rock: D.route.rock });
  if (r.error) return { error: r.error };
  // the model counts every point the rope bends at; here the quickdraws and the places on the rock are told apart again
  const drawPeaks = D.qIdx.map((i) => r.drawPeaks[i]), rockPeaks = D.rocks.map((k) => r.drawPeaks[k.idx]);
  // The two ways a fall goes wrong. The model ends a fall on the ground, so a series can be short.
  let ground = null, hitDraw = null, ranIn = null, hitWall = null, swung = null;
  // the climber swinging back into the wall: a result on every fall, and a warning when it is hard
  if (r.wallHit && r.wallHit.speed >= 0.3) {
    const v = r.wallHit.speed, like = v * v / (2 * G);
    swung = { level: wallLevel(v), speed_m_s: v, t_s: r.wallHit.t, like_m: like,
      text: 'the climber swings into the wall at ' + kmh(v) + ' km/h, ' + f1(r.wallHit.t) + ' s after the rope comes tight. That is like jumping down ' + f2(like) + ' m and landing feet first on the rock' };
  }
  if (r.groundHit) {
    const before = r.groundHit.t < 0, v = r.groundHit.speed;
    ground = { level: 'red', before, t_s: r.groundHit.t, speed_m_s: v, like_m: v * v / (2 * G),
      text: 'the climber hits the ground at ' + kmh(v) + ' km/h, ' + (before ? 'before the rope comes tight' : f2(r.groundHit.t) + ' s after the rope comes tight') +
        '. That is ' + (before ? 'a ' : 'as hard as a ') + f1(v * v / (2 * G)) + ' m fall with no rope. The numbers stop at the ground' };
  }
  if (r.belayerHitSpeed != null) {
    const i = r.belayerAlong.findIndex((al, j) => Math.hypot(D.reach - al, D.rise - r.belayerUp[j]) < 0.32);
    hitDraw = { level: r.belayerHitSpeed >= BEL_RED ? 'red' : 'amber', speed_m_s: r.belayerHitSpeed, t_s: Math.max(0, i) * r.dt,
      text: 'the belayer is pulled into the first quickdraw at ' + kmh(r.belayerHitSpeed) + ' km/h. After that they cannot give any more, so the catch gets harder. A belayer who hits the wall may also let go' };
  }
  if (r.belayerHitWall >= BEL_WARN) { // runs into the rock faster than a brisk walk
    const i = r.belayerAlong.findIndex((al, j) => D.belay3[0] + D.hdx * al - (D.belay3[1] + r.belayerUp[j]) * D.tn < WALL_STANDOFF + 0.02);
    hitWall = { level: r.belayerHitWall >= BEL_RED ? 'red' : 'amber', speed_m_s: r.belayerHitWall, t_s: Math.max(0, i) * r.dt,
      text: 'the belayer is pulled ' + f1(r.belayerAlong[Math.max(0, i)]) + ' m to the wall and hits it at ' + kmh(r.belayerHitWall) + ' km/h. A belayer who hits the wall may let go' };
  }
  if (!hitDraw && !hitWall && r.belayerRanIn >= BEL_WARN) { // arrives under the first quickdraw faster than a brisk walk
    const i = r.belayerAlong.findIndex((al) => al >= D.reach - 1e-3);
    ranIn = { level: r.belayerRanIn >= BEL_RED ? 'red' : 'amber', speed_m_s: r.belayerRanIn, t_s: Math.max(0, i) * r.dt,
      text: 'the belayer is pulled ' + f1(D.reach) + ' m, to below the first quickdraw, at ' + kmh(r.belayerRanIn) + ' km/h. In the model they stop there' };
  }
  // every warning of the fall with its kind, the red ones first; the fall itself is of the worst kind among them
  const alerts = [ground, swung && swung.level && !ground ? swung : null, hitDraw, hitWall, ranIn].filter(Boolean).map((w) => ({ level: w.level, text: w.text }));
  if (r.unsettled > r.steps / 1000) alerts.push({ level: 'amber', text: 'the rope went slack again during the fall. The model is rough there, so these numbers are approximate' });
  alerts.sort((a, b) => (a.level === 'red' ? 0 : 1) - (b.level === 'red' ? 0 : 1));
  const warnings = alerts.map((w) => w.text), warning_level = alerts.length ? alerts[0].level : '';
  const two = (a) => (a.length > 1 ? a : [a[0], a[0]]); // a fall that lands in free fall has a single sample
  const tff = ground && ground.before ? Math.sqrt(2 * (D.yh - HARNESS_M) / G) : Math.sqrt(2 * r.freeFall / G);
  return {
    setup: { rope: ropeById(set.rope).name, climber_kg: set.climber_kg, belayer_kg: set.belayer_kg, slack_m: set.slack_m, draw_m: set.draw_m, above_last_draw_m: g.above, catch: kind, device: set.device,
      bodies: set.body ? 'people' : 'rigid', carabiner_friction: set.friction, grip: set.grip, jump_m: kind === 'soft' ? set.jumpHeight : null, jump_delay_s: kind === 'soft' ? set.jumpDelay : null, reaction_s: kind === 'rescue' ? set.reaction : null },
    summary: {
      free_fall_m: ground && ground.before ? D.yh - HARNESS_M : r.freeFall, free_fall_time_s: tff, impact_speed_m_s: r.impactSpeed,
      peak_climber_kN: r.peakClimber, peak_climber_g: r.peakClimber * 1000 / (set.climber_kg * G), time_of_peak_s: r.tPeak,
      peak_belayer_kN: r.peakBelayer, peak_top_draw_kN: drawPeaks[drawPeaks.length - 1], peak_draw_loads_kN: drawPeaks, peak_rock_loads_kN: rockPeaks, rock: rockPeaks.length ? rockById(set.rock).name : null,
      climber_start_height_m: D.yh, lowest_height_m: r.lowest, total_fall_m: r.totalFall, rest_height_m: r.height[r.height.length - 1],
      belayer_travel_m: r.belayerTravel, belayer_lift_m: r.belayerLift, belayer_dragged_m: r.belayerDragged, belayer_travel_min_m: Math.min(...r.belayerAlong), belayer_drop_start_m: -Math.min(0, r.belayerUp[0]), belayer_drop_m: -Math.min(0, ...r.belayerUp),
      ledge_m: kind === 'rescue' ? set.ledge : 0,
      climber_swings: r.swings, climber_wall_hit: ground ? null : swung, climber_wall_km_h: swung && !ground ? swung.speed_m_s * 3.6 : 0, push_off_m_s: set.push,
      device_slip_m: r.deviceSlip, rope_out_m: r.ropeOut, ground_hit: ground, belayer_hit: hitDraw, belayer_hit_wall: hitWall, belayer_ran_in: ranIn, alerts, warning_level, warnings, notes: [],
    },
    series: { dt_s: r.dt, climber_height_m: two(r.height), belayer_along_m: two(r.belayerAlong), belayer_up_m: two(r.belayerUp), climber_force_kN: two(r.climberForce),
      belayer_force_kN: two(r.belayerForce), top_draw_load_kN: two(r.topDrawLoad), device_slip_m: two(r.slipSeries), climber_out_m: two(r.climberOut),
      piece_kN: r.pieces.map(two) }, // tension in each piece of rope, belayer to climber
  };
}
/* The falls: every set with each of its catches.
   ALL    every fall, the sets in their order, the catches in theirs.
   RUNS   the falls of the set that is shown: these are on the wall, in the cards and in the charts.
   The model only runs while the results are on show; the wall alone needs nothing but the drawing. The shown set's
   falls are worked out at once and the others between frames, so the first numbers are there without waiting for all.
   Results are kept per wall, set and catch, so a change only runs what is new. */
let RUNS = [], ALL = [], pumpT = 0, lastPaint = 0;
const MEMO = new Map();
const STAT = { t0: 0, busy: false, first_ms: 0, all_ms: 0, falls: 0 }; // how long the last falls took, for measuring; nothing on the page reads it
window.ropefall = { stat: STAT, state: () => S, falls: () => ALL.map((r) => ({ id: r.id, name: r.full, set: r.si, catch: r.kind, pending: r.pending, error: r.error })) };
/* what only one catch uses does not count for the others, so moving the soft catch's jump leaves the other falls as they are */
const fallKey = (set, kind) => FIELDS.filter((f) => !f.only || f.only === kind).map((f) => set[f.k]).join('|') + '|' + kind;
function solve(r) {
  if (!r.pending) return;
  const res = modelRun(r.set, r.kind);
  if (MEMO.size > 240) { let n = 0; for (const k of MEMO.keys()) { MEMO.delete(k); if (++n >= 100) break; } }
  MEMO.set(r.key, res);
  r.pending = false; r.sc = res.error ? null : res; r.error = res.error || null; STAT.falls++;
}
function computeRuns() {
  const live = S.tab === 'results', g = S.geo, t0 = performance.now();
  const wall = [g.angle, g.draws, g.side, g.out, g.len, g.belayX, g.belayZ, g.above].join(';') + '#';
  S.cur = clamp(S.cur, 0, S.sets.length - 1);
  ALL = [];
  S.sets.forEach((set, si) => {
    const name = setName(si), file = LETTER[si] + ': ' + setParts(si, true).join(' + ').replace(/−/g, '-');
    set.catches.forEach((kind) => {
      const c = catchOf(kind), key = wall + fallKey(set, kind), res = live ? MEMO.get(key) : null;
      ALL.push({ id: 'r' + set.uid + '_' + kind, set, si, kind, key, sc: res && !res.error ? res : null, error: res && res.error || null, pending: live && !res,
        name: c.name, short: c.short, color: COL[kind], prov: !!c.prov, title: LETTER[si] + ' · ' + name + ': ' + c.name, full: file + ' - ' + c.name });
    });
  });
  RUNS = ALL.filter((r) => r.si === S.cur);
  if (live) {
    if (ALL.some((r) => r.pending) && !STAT.busy) Object.assign(STAT, { busy: true, t0, first_ms: 0, all_ms: 0 });
    RUNS.forEach(solve);
    if (STAT.busy && !STAT.first_ms) STAT.first_ms = performance.now() - STAT.t0;
  }
  if (!RUNS.some((r) => r.id === S.focus && (r.sc || !live))) S.focus = (RUNS.find((r) => r.sc) || RUNS[0]).id;
  if (live) pump();
}
/* work out what is still missing between frames, the sets next to the shown one first */
function pump() {
  clearTimeout(pumpT);
  if (S.tab !== 'results') return;
  if (!ALL.some((r) => r.pending)) { if (STAT.busy) { STAT.busy = false; STAT.all_ms = performance.now() - STAT.t0; } return; }
  pumpT = setTimeout(() => {
    if (S.tab !== 'results') return;
    const left = ALL.filter((r) => r.pending).sort((a, b) => Math.abs(a.si - S.cur) - Math.abs(b.si - S.cur) || a.si - b.si), t0 = performance.now();
    let i = 0;
    do solve(left[i++]); while (i < left.length && performance.now() - t0 < 12);
    if (i >= left.length || performance.now() - lastPaint > 140) { lastPaint = performance.now(); renderResults(); }
    pump();
  }, 0);
}
const ready = () => RUNS.filter((r) => r.sc);
const focusRun = () => RUNS.find((r) => r.id === S.focus) || RUNS[0];
const baseRun = () => RUNS[0];
/* put a set on the wall; the catch that was selected stays selected if the set has it */
function showSet(i) {
  const f = focusRun(), set = S.sets[i]; if (!set) return;
  S.cur = i; S.focus = 'r' + set.uid + '_' + (f && set.catches.includes(f.kind) ? f.kind : set.catches[0]);
}
/* select a fall, whichever set it belongs to */
function showFall(id) { const r = ALL.find((x) => x.id === id); if (r) { S.cur = r.si; S.focus = r.id; } }

/* ---------- geometry ---------- */
/* Everything measured off the drawing. Points with a 3 are in space, in metres:
   [out from the foot of the wall, up, sideways along the wall]. The bolts and the belayer go to the
   model as they are; the model lets every quickdraw swing to where a loaded rope holds it and reads the
   rope's length and its turn at each one off that. Those are the numbers shown, so what you see is what
   the fall is run with. The two-number points are the same things as drawn in the current view. */
const DERIVED = new Map();
function derive(geo, set) {
  const s = set || curSet(); // the wall as the shown set has it, unless another set is asked for
  const key = [!!MODEL, S.view, geo.angle, geo.draws, geo.side, geo.out, geo.len, geo.belayX, geo.belayZ, geo.above, s.slack_m, s.draw_m, s.friction, s.grip, s.rock, s.push].join(';');
  if (!DERIVED.has(key)) { if (DERIVED.size > 80) DERIVED.clear(); DERIVED.set(key, measure(geo, s)); }
  return DERIVED.get(key);
}
function measure(geo, set) {
  const slack = set.slack_m, L = set.draw_m;
  const th = rad(geo.angle), sn = Math.sin(th), cs = Math.cos(th), tn = Math.tan(th), n = geo.draws.length, front = S.view === 'front';
  const lens = geo.draws.map((_, i) => (geo.len && geo.len[i] != null ? geo.len[i] : L)); // each quickdraw's length: its own, or the one set for all
  // a bolt on a bulge or in a dimple stands off the plane along the wall's normal, which points out and, on an overhang, down
  const P3 = geo.draws.map((d, i) => { const o = geo.out[i] || 0; return [d * sn + o * cs, d * cs - o * sn, geo.side[i] || 0]; });
  const belay3 = [geo.belayX, BELAY_Y, geo.belayZ || 0], top3 = P3[n - 1];
  const yh = top3[1] + geo.above;
  // masses, rope and catch do not change the geometry, so any valid ones will do here
  const survey = (pts) => runRoute({ rope: 0, climberKg: 80, belayerKg: 80, catch: 0, slipN: 0, above: geo.above, slack, friction: set.friction, exponent: EXPONENT,
    groundFriction: set.grip, drawLength: L, jumpHeight: 0, jumpDelay: 0, reaction: 0.3, ledge: 0, wallDeg: geo.angle, standoff: HX, pushOff: set.push, belay: belay3, draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len), rock: pts.map((p) => p.rock) });
  const bare = P3.map((p, i) => ({ p, len: lens[i], rock: null }));
  let pts = bare, m = MODEL ? survey(bare) : { error: 'not loaded' };
  // The rope is laid over the rock: where the straight line between two loaded carabiners would cut into a bulge or a
  // rim, a point on the rock goes into the route, and the quickdraws settle again around it. Twice is enough.
  const mu = rockById(set.rock).mu, outward = [cs, -sn, 0];
  for (let pass = 0; pass < 3 && !m.error; pass++) {
    const C = m.carabiners.filter((_, i) => !pts[i].rock), found = rockContacts(geo, C, sn, cs);
    const was = pts.filter((p) => p.rock);
    if (!found.length || (found.length === was.length && found.every((f, i) => Math.hypot(f.p3[0] - was[i].p[0], f.p3[1] - was[i].p[1], f.p3[2] - was[i].p[2]) < 0.02))) break;
    const next = [];
    bare.forEach((q, i) => { next.push(q); found.filter((f) => f.after === i).forEach((f) => next.push({ p: f.p3, len: 0, rock: { mu, out: outward }, after: i })); });
    const m2 = survey(next);
    if (m2.error) break;
    pts = next; m = m2;
  }
  // a touch the rope hardly bends over is no touch
  if (!m.error && pts.some((p, i) => p.rock && m.turns[i] < 0.5)) {
    const firm = pts.filter((p, i) => !p.rock || m.turns[i] >= 0.5), m2 = survey(firm);
    if (!m2.error) { pts = firm; m = m2; }
  }
  const qIdx = [], rocks = [];
  pts.forEach((p, i) => { if (p.rock) rocks.push({ idx: i, after: p.after, p3: p.p, turn: m.error ? 0 : m.turns[i], hold: m.error ? 1 : m.holds[i] }); else qIdx.push(i); });
  const hang = P3.map((p, i) => [p[0], p[1] - lens[i], p[2]]);
  const C3 = m.error ? hang : qIdx.map((i) => m.carabiners[i]);
  const turns = m.error ? P3.map(() => 0) : qIdx.map((i) => m.turns[i]), holds = m.error ? P3.map(() => 1) : qIdx.map((i) => m.holds[i]);
  const freeFall = m.error ? 2 * (geo.above + lens[n - 1]) + slack : m.freeFall, ropeOut = m.error ? NaN : m.ropeOut;
  const gaps = geo.draws.map((d, i) => d - (i ? geo.draws[i - 1] : 0));
  const pr = front ? (p) => [p[2], p[1]] : (p) => [p[0], p[1]];
  // the belayer runs over the ground toward the point under the first quickdraw
  const reach = Math.hypot(C3[0][0] - belay3[0], C3[0][2] - belay3[2]), hr = Math.hypot(P3[0][0] - belay3[0], P3[0][2] - belay3[2]);
  const hd = hr > 1e-9 ? [(P3[0][0] - belay3[0]) / hr, 0, (P3[0][2] - belay3[2]) / hr] : [0, 0, 0];
  const P = P3.map(pr), onWall = front ? [top3[2], yh] : [yh * tn, yh];
  rocks.forEach((k) => { k.p = pr(k.p3); });
  return { front, th, sn, cs, tn, L, lens, P3, C3, belay3, P, swing: geo.angle >= 0, // on a slab nobody swings: there the climber falls straight down
    CL: C3.map(pr), HG: hang.map(pr), top: pr(C3[n - 1]), belay: pr(belay3), yh, onWall, start: front ? onWall : [yh * tn + HX, yh],
    // what goes to the model, and which of its points are quickdraws (qIdx) and which lie on the rock (rocks)
    route: { draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len), rock: pts.map((p) => p.rock) }, qIdx, rocks,
    ropeOut, freeFall, ff: freeFall / ropeOut, tff: Math.sqrt(2 * freeFall / G), tightY: yh - freeFall, turns, holds, drag: m.error ? 1 : m.climbingDrag, gaps, slack,
    reach, rise: C3[0][1] - belay3[1], hd: pr(hd), hdx: hd[0], u: front ? [0, 1] : [sn, cs], n: front ? [0, 0] : [cs, -sn], faceOff: front ? 0 : -DOG * Math.tan(Math.max(th, 0)) };
}
const maxAbove = (geo) => {
  const cs = Math.cos(rad(geo.angle));
  return Math.max(0.4, Math.min(12, (WALL_LEN - 0.75) * cs - geo.draws[geo.draws.length - 1] * cs)); // a long runout is allowed, up to the top of the wall
};
const maxTopDraw = (geo) => WALL_LEN - 0.75 - 0.4 / Math.cos(rad(geo.angle));
function fixGeo(geo) {
  geo.wall = clamp(Math.round(geo.wall || WALL_M), WALLS[0], WALLS[WALLS.length - 1]);
  WALL_LEN = geo.wall + 0.1;
  const n = geo.draws.length, mt = maxTopDraw(geo);
  geo.draws[n - 1] = Math.min(geo.draws[n - 1], r1(mt - 0.05));
  for (let i = n - 2; i >= 0; i--) geo.draws[i] = Math.min(geo.draws[i], r1(geo.draws[i + 1] - 0.6));
  geo.draws[0] = Math.max(geo.draws[0], 1.0);
  for (let i = 1; i < n; i++) geo.draws[i] = Math.max(geo.draws[i], r1(geo.draws[i - 1] + 0.6));
  geo.above = clamp(geo.above, 0.4, Math.floor(maxAbove(geo) * 10) / 10);
  while (geo.side.length < n) geo.side.push(0);
  geo.side.length = n;
  geo.side = geo.side.map((z) => clamp(z, -SIDE_MAX, SIDE_MAX));
  if (!geo.out) geo.out = [];
  while (geo.out.length < n) geo.out.push(0);
  geo.out.length = n;
  geo.out = geo.out.map((o) => clamp(o, -OUT_MAX, OUT_MAX));
  if (!geo.len) geo.len = [];
  while (geo.len.length < n) geo.len.push(null);
  geo.len.length = n;
  geo.len = geo.len.map((l) => (l == null ? null : clamp(l, LEN_MIN, LEN_MAX)));
}

/* value of a stored series at time t after the rope comes tight */
function sample(sc, key, t) {
  const a = sc.series[key], x = clamp(t / DT, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(x));
  return lerp(a[i], a[i + 1], x - i);
}
const runTff = (run, D) => (run.sc ? run.sc.summary.free_fall_time_s : D.tff);
function timeline() {
  const rd = ready();
  if (!rd.length) { const D = derive(S.geo); return { min: -0.4, max: D.tff, preview: true }; }
  let mx = 0;
  rd.forEach((r) => { mx = Math.max(mx, r.sc.summary.free_fall_time_s + (r.sc.series.climber_height_m.length - 1) * DT); });
  return { min: -0.4, max: mx, preview: false };
}
