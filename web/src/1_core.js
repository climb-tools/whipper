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
const round = (v, step) => { const n = Math.round(1 / step); return Math.round(v * n) / n; }; // to a multiple of step (0.1, 0.01 …)
const f1 = (v) => round(v, 0.1).toFixed(1).replace('-', '−');
const f2 = (v) => round(v, 0.01).toFixed(2).replace('-', '−');
const fl = (v) => (Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? f1(v) : f2(v)); // a length: one decimal when that says all of it
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the example setup and fixed facts ---------- */
const MAX_DRAWS = 30;
const G = 9.81, HX = 0.34, BELAY_Y = 1.0;
const HARNESS_M = 1.0; // the climber is on the ground when their tie-in point is this high, as in the model
const LEN_MIN = 0.1, LEN_MAX = 1.2; // how short and how long a quickdraw can be made
/* Rope on rock. Where the loaded rope would cut through a corner of the wall it lies on the rock instead and rubs
   there. Manning (Rescue System Mechanics, 2000) pulled a rope over edges under 111 N: sandstone held with a
   coefficient of 0.60, aluminium with 0.48. Friction falls as the load rises, as the load to the power of a
   third (EXPONENT), which takes the aluminium to 0.18 at 2 kN, what a used rope has in a carabiner in fall tests,
   and the sandstone to 0.23. Manning's rope at rest under a light load held with 0.6 to 0.8 on sandstone and 0.5 to
   0.9 on limestone and on granite: how weathered, polished or crystalline the piece of rock is matters more than
   what it is called, and gneiss was not measured. So the three are steps from a smooth rock to a rough one, the
   middle one the measured edge and the others as far from it as the smoothest and the roughest piece were, more
   than three measured rocks. The values are meant at 2 kN, like the carabiners'. */
const ROCKS = [
  { id: 'limestone', name: 'Limestone', mu: 0.16, note: 'Smooth, often polished' },
  { id: 'gneiss', name: 'Gneiss', mu: 0.23, note: 'Banded, medium rough' },
  { id: 'granite', name: 'Granite', mu: 0.30, note: 'Coarse crystals, rough' }];
const rockById = (id) => ROCKS.find((r) => r.id === id) || ROCKS[0];
const EXAMPLE_DRAWS = [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3, 17.3, 19.3, 21.3]; // ten quickdraws 2 m apart; the first bolt 3.3 m along the wall, so that its carabiner, where the rope runs, is 3 m above the ground; room above the last to move the climber
/* the example: a straight wall 25 m high leaning 10°, the quickdraws above, the climber 1.5 m above the last bolt (in height,
   as the model has it), the belayer 1.5 m out in the middle */
const EXAMPLE_GEO = { belayX: 1.5, belayZ: 0, above: 1.5 };
function resetGeo() { Object.assign(W, EXAMPLE_GEO, { nextId: W.nextId || 1 }); loadShape('example'); }
const sideOf = (i) => W.zs[W.ids[i]] || 0;
const lenOf = (i) => (W.ls[W.ids[i]] == null ? null : W.ls[W.ids[i]]);
const sides = () => W.ids.map((id) => W.zs[id] || 0), lens0 = () => W.ids.map((id) => (W.ls[id] == null ? null : W.ls[id]));
/* What a new set holds: the example's people and gear. A soft catch is timed at the moment the rope comes tight; a rescue
   belayer drops off their stance half a second into the fall. */
const BASE = { catches: ['braced', 'soft'], rope: 'cobra', device: 'locks', slack_m: 0.5, draw_m: 0.25, climber_kg: 70, belayer_kg: 70, push: 0.5, body: true,
  jumpHeight: 0.3, jumpDelay: 0, reaction: 0.5, ledge: 3, sling: 0.3, rock: 'limestone', friction: 0.17, grip: 0.6, slide: 0.4 };
const EXPONENT = 1 / 3; // how fast the friction in a carabiner falls as the load rises; measured, not a setting
const MAX_SETS = 6, LETTER = 'ABCDEF';
const ROPES = [
  { id: 'cobra', n: 0, name: 'Edelrid Cobra 10.3 mm', impact_force_kN: 9.2 },
  { id: 'joker', n: 1, name: 'Beal Joker 9.1 mm', impact_force_kN: 8.1 }];
const TUBE_SLIP_KN = 1.5;
/* How a person gives in the harness: a spring and a damper between rope and mass, fitted to the falls Petzl measured with people. */
const BODY = { k: 8000, c: 800 };
/* How the climber comes off the wall: the speed they leave it at. They start with the harness HX out from the rock, swing on the
   rope, and the model reports how fast they meet the wall again. Assumed values, not measurements. */
const PUSHES = [
  { v: 0, name: 'Slips', note: 'Straight down' },
  { v: 0.5, name: 'Lets go', note: 'Falls clear, 2 km/h' },
  { v: 1.5, name: 'Jumps off', note: 'Pushes clear, 5 km/h' }];
/* The warning for every impact, climber or belayer, into the wall, the first quickdraw, a ledge or the ground: amber from
   10 km/h (like jumping down 0.4 m), red from 15 km/h (0.9 m). A judgement. It goes by the speed as shown, in whole km/h. */
const AMBER_KMH = 10, RED_KMH = 15;
const impactLevel = (kmhv) => { const k = Math.round(kmhv); return k >= RED_KMH ? 'red' : k >= AMBER_KMH ? 'amber' : ''; };
const WALL_STANDOFF = 0.25; // how close to the rock the model lets the belayer's harness come, at its height
const DT = MODEL_DT * SAMPLE_EVERY;
/* One colour per catch, the same in every set. */
const COL = { braced: '#f04a3a', soft: '#00a98b', hard: '#6a4ce2', rescue: '#30364f', anchored: '#d0357f' };
const ropeById = (id) => ROPES.find((r) => r.id === id);

/* ---------- settings sets ----------
   The wall is one: its angle and height, the quickdraws, where climber and belayer are. Everything else is in a SET, and
   there can be up to six of them, each run on that wall. A set holds one value for every setting; the one exception is
   the catch, of which a set can have several, and each is its own fall. A second rope or a lighter belayer is a second
   set, made by copying one. */
const CATCHES = [
  { v: 'braced', name: 'Static catch', short: 'Static', note: 'Stands still, moved only by the rope' },
  { v: 'soft', name: 'Soft catch', short: 'Soft', note: 'Jumps as the rope comes tight' },
  { v: 'hard', name: 'Hard catch', short: 'Hard', note: 'Sits down just before the rope comes tight', guess: true },
  { v: 'rescue', name: 'Rescue catch', short: 'Rescue', note: 'Drops off their stance', guess: true },
  { v: 'anchored', name: 'Anchored catch', short: 'Anchored', note: 'Tied to a ground anchor' }];
const catchOf = (v) => CATCHES.find((c) => c.v === v);
const ropeShort = (id) => ropeById(id).name.replace(/ [\d.]+ mm$/, '').split(' ').pop();
const cm = (v) => Math.round(v * 100) + ' cm';
const rockLen = (v) => (v < 0.995 ? f2(v) : f1(v)) + ' m'; // the length of rope on rock at a contact
const secs = (v) => (v > 0 ? '+' : '') + f2(v) + ' s';
/* Every setting of a set but its catches, in the order they are listed. g: the group it is in. opts: a choice of a few, or
   num: a number on a slider. name: how a value reads in a set's name. only: the one catch it matters to. */
const FIELDS = [
  { k: 'jumpHeight', g: 'catch', only: 'soft', label: 'Soft catch: jump height', sub: 'Jump height', num: { min: 0.1, max: 0.8, step: 0.05 }, fmt: (v) => fl(v) + ' m', name: (v) => fl(v) + ' m jump' },
  { k: 'jumpDelay', g: 'catch', only: 'soft', label: 'Soft catch: timing', sub: 'Timing', num: { min: -0.15, max: 0.3, step: 0.05 }, fmt: secs, name: (v) => 'jump at ' + secs(v), help: '0 s is just as the rope comes tight; minus is early, plus late.' },
  { k: 'reaction', g: 'catch', only: 'rescue', label: 'Rescue catch: reaction', sub: 'Reaction', num: { min: 0.1, max: 1, step: 0.05 }, fmt: (v) => f2(v) + ' s', name: (v) => 'reacts in ' + f2(v) + ' s', help: 'How long after the climber comes off the belayer drops.' },
  { k: 'ledge', g: 'catch', only: 'rescue', label: 'Rescue catch: drop', sub: 'Drop', num: { min: 0, max: 5, step: 0.5 }, fmt: (v) => (v > 0 ? f1(v) + ' m' : 'none'), name: (v) => (v > 0 ? f1(v) + ' m drop' : 'no drop'), help: 'How far below their stance the belayer can fall.' },
  { k: 'sling', g: 'catch', only: 'anchored', label: 'Anchored catch: anchor sling', sub: 'Anchor sling', num: { min: 0.1, max: 2, step: 0.1 }, fmt: (v) => f1(v) + ' m', name: (v) => f1(v) + ' m anchor sling', help: 'How far the belayer can move before the anchor holds them.' },
  { k: 'rope', g: 'gear', label: 'Rope', opts: ROPES.map((r) => ({ v: r.id, t: r.name, s: r.name.replace(/^\S+ /, ''), note: 'Impact force ' + f1(r.impact_force_kN) + ' kN' })), name: ropeShort },
  { k: 'device', g: 'gear', label: 'Belay device', opts: [{ v: 'locks', t: 'Assisted braking', s: 'Assisted', note: 'No slip' }, { v: 'tube', t: 'Tube', note: 'Slips above ' + f1(TUBE_SLIP_KN) + ' kN' }], name: (v) => (v === 'tube' ? 'tube' : 'assisted braking') },
  { k: 'slack_m', g: 'gear', label: 'Slack', num: { min: 0, max: 3, step: 0.1 }, fmt: (v) => f1(v) + ' m', name: (v) => f1(v) + ' m slack' },
  { k: 'draw_m', g: 'gear', label: 'Quickdraw length', num: { min: LEN_MIN, max: LEN_MAX, step: 0.05 }, fmt: cm, name: (v) => cm(v) + ' quickdraws', help: 'Bolt to rope: a sport quickdraw is about 25 cm, an extended one 75 cm.' },
  { k: 'climber_kg', g: 'people', label: 'Climber', num: { min: 40, max: 120, step: 1 }, fmt: (v) => v + ' kg', name: (v) => v + ' kg climber' },
  { k: 'belayer_kg', g: 'people', label: 'Belayer', num: { min: 40, max: 120, step: 1 }, fmt: (v) => v + ' kg', name: (v) => v + ' kg belayer' },
  { k: 'push', g: 'people', label: 'Coming off', opts: PUSHES.map((p) => ({ v: p.v, t: p.name, note: p.note })), name: (v) => PUSHES.find((p) => p.v === v).name.toLowerCase(), help: 'How the climber leaves the wall. The speeds are guesses.' },
  { k: 'body', g: 'people', label: 'Bodies', opts: [{ v: true, t: 'People', note: 'Give in the harness' }, { v: false, t: 'Rigid weights', s: 'Rigid', note: 'As in a drop test' }], name: (v) => (v ? 'people' : 'rigid weights') },
  { k: 'rock', g: 'fine', label: 'Rock', opts: ROCKS.map((r) => ({ v: r.id, t: r.name, note: 'Friction ' + f2(r.mu) })), name: (v) => rockById(v).name.toLowerCase(), help: 'Counts only where the rope lies on the rock.' },
  { k: 'friction', g: 'fine', label: 'Carabiner friction', num: { min: 0.05, max: 0.35, step: 0.01 }, fmt: f2, name: (v) => 'carabiners ' + f2(v), help: f2(BASE.friction) + ' fits measured falls.' },
  { k: 'grip', g: 'fine', label: 'Grip on the ground', num: { min: 0.2, max: 1.2, step: 0.05 }, fmt: f2, name: (v) => 'grip ' + f2(v), help: 'How well the belayer’s feet hold. ' + f2(BASE.grip) + ' is a guess.' },
  { k: 'slide', g: 'fine', label: 'Climber on rock', num: { min: 0.2, max: 0.6, step: 0.05 }, fmt: f2, name: (v) => 'climber on rock ' + f2(v), help: 'How much the rock holds back a climber sliding down a slab. ' + f2(BASE.slide) + ' is a guess.' },
];
const GROUPS = [['catch', 'Catch'], ['gear', 'Gear'], ['people', 'People'], ['fine', 'Friction']];
const fieldOf = (k) => FIELDS.find((f) => f.k === k);
const inUse = (f, set) => !f.only || set.catches.includes(f.only); // what only the soft or the rescue catch needs counts only with that catch

/* ---------- state ---------- */
const TIME_MIN = 4, TIME_MAX = 60, TIME_DEF = 4, SPEEDS = [2, 1, 0.5, 0.25]; // the simulation time in s, and the film's speeds
let UID = 0;
const newSet = (from) => Object.assign({}, from || BASE, { catches: (from || BASE).catches.slice(), uid: ++UID });
resetGeo();
const S = {
  tab: 'setup', depth: 'simple', view: 'side', tool: 'wall', zoomOn: false, // tool: what reacts in the side view, the wall or the quickdraws; zoomOn: scroll to zoom
  bar: false, facet: null, // is the row of sets shown, and which group of the shown set's settings is unfolded
  geo: W, // the wall, its quickdraws and where climber and belayer are (see 0_wall.js); one object, never replaced
  sets: [newSet()], cur: 0, // the settings sets, and which of them is on the wall
  focus: null, // the selected fall
  group: 'set', look: 'cards', // what the results are grouped by ('set', 'catch' or a setting's key), and how they are drawn ('cards', 'bars' or 'table')
  time: TIME_DEF, simTime: TIME_DEF, // the simulation time, s after the rope comes tight, one for the whole page: the setting, and what the
  // falls are simulated with. The setting takes effect only with Simulate, or with play when it differs (simTime is then set to it)
  s: -0.4, playing: false, speed: 1, shown: false, // s: the film's time; speed: how fast it plays, one of SPEEDS; shown: the fall has played to its end, so the results say what they hold
};
const curSet = () => S.sets[S.cur];
/* Has anything been changed from the example? Only decides whether "Reset" is offered. */
const EXAMPLE_TOP = SHAPES.example()[1];
const isChanged = () => {
  const g = S.geo, same = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 1e-6), a = S.sets[0], ex = EXAMPLE_GEO;
  return !(g.ctrl.length === 2 && same(g.ctrl[1], EXAMPLE_TOP) && same(g.draws, EXAMPLE_DRAWS) && sides().every((z) => !z) && !lens0().some((l) => l != null) && g.belayX === ex.belayX &&
    g.belayZ === ex.belayZ && Math.abs(g.above - ex.above) < 1e-6 && S.time === TIME_DEF && S.sets.length === 1 && a.catches.join() === BASE.catches.join() && FIELDS.every((f) => a[f.k] === BASE[f.k]));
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
const CATCH_N = { braced: 0, soft: 1, hard: 2, rescue: 3, anchored: 0 }; // the anchored catch is the static one, tied to the ground
const kmh = (v) => Math.round(v * 3.6);
/* lead: runLead by default; runLeadOff to simulate the fall in the worker, and then a promise of the same result.
   The model gets the bolts, the quickdraws' lengths and the wall's outline; where the rope lies on the rock, and how the
   quickdraws swing, it finds for itself at every step. */
function modelRun(set, kind, lead) {
  const g = S.geo, D = derive(g, set), above = g.above;
  set = Object.assign({}, set); // as it is now: it may change before the worker answers
  const q = { time: S.simTime, rope: ropeById(set.rope).n, climberKg: set.climber_kg, belayerKg: set.belayer_kg, catch: CATCH_N[kind],
    slipN: set.device === 'tube' ? TUBE_SLIP_KN * 1000 : 0, above: g.above, slack: set.slack_m, friction: set.friction, exponent: EXPONENT, groundFriction: set.grip, drawLength: set.draw_m, jumpHeight: set.jumpHeight, jumpDelay: set.jumpDelay, reaction: set.reaction, ledge: set.ledge, tether: kind === 'anchored' ? set.sling : 0,
    wall: g.ctrl, rockMu: rockById(set.rock).mu, bodyK: set.body ? BODY.k : 0, bodyC: set.body ? BODY.c : 0, standoff: HX, pushOff: set.push, slide: set.slide, belay: D.belay3, draws: D.route.draws, drawLengths: D.route.drawLengths };
  const done = (r) => leadResult(set, kind, D, above, r);
  return lead ? lead(q).then(done) : done(runLead(q));
}
function leadResult(set, kind, D, above, r) {
  if (r.error) return { error: r.error };
  // the most the rope pressed on each place it lay on the rock in the fall (they come and go as everyone moves)
  const drawPeaks = r.drawPeaks, loads = r.rockLoads || [], rockPeaks = rockPlaces(loads).map((c) => Math.max(...c.idx.map((i) => loads[i].kN)));
  // What can go wrong in a fall, each a warning when it does. The model ends a fall on the ground, so a series can be short.
  let ground = null, hitDraw = null, hitWall = null, swung = null;
  // the climber swinging back into the wall: a result on every fall, and a warning when it is hard. On a slab the climber
  // starts against the rock and slides down it: that is no impact (the model counts one only where they come onto it)
  if (r.wallHit && r.wallHit.speed >= 0.3) {
    const v = r.wallHit.speed, like = v * v / (2 * G);
    swung = { level: impactLevel(v * 3.6), speed_m_s: v, t_s: r.wallHit.t, like_m: like,
      text: 'the climber ' + (r.wallHit.t < 0 ? 'meets the rock at ' + kmh(v) + ' km/h, before the rope comes tight' : 'swings into the wall at ' + kmh(v) + ' km/h, ' + f1(r.wallHit.t) + ' s after the rope comes tight') + '. That is like jumping down ' + f2(like) + ' m and landing feet first on the rock' };
  }
  if (r.groundHit) { // the ground, or a ledge of the wall, which counts as ground
    const before = r.groundHit.t < 0, v = r.groundHit.speed, ledge = r.groundLedge;
    ground = { level: impactLevel(v * 3.6), before, t_s: r.groundHit.t, speed_m_s: v, like_m: v * v / (2 * G), ledge_m: ledge,
      text: 'the climber ' + (ledge != null ? 'lands on a ledge ' + f1(ledge) + ' m up' : 'hits the ground') + ' at ' + kmh(v) + ' km/h, ' + (before ? 'before the rope comes tight' : f1(r.groundHit.t) + ' s after the rope comes tight') +
        '. That is ' + (before ? 'a ' : 'as hard as a ') + f1(v * v / (2 * G)) + ' m fall with no rope. The numbers stop at the ' + (ledge != null ? 'ledge' : 'ground') };
  }
  if (r.belayerHitSpeed != null) {
    // stopped 0.3 m short of the first carabiner, which they have pushed up the rope until its sling is taut (rock below
    // it stops them only as the wall's outline)
    const b0 = D.route.draws[0], L0 = D.route.drawLengths[0], [fx, fy, fz] = r.pointsAt[0];
    const i = r.belayerAlong.findIndex((al, j) => {
      const c = [fx[j], fy[j], fz[j]], B = [D.belay3[0] + D.hd3[0] * al, D.belay3[1] + r.belayerUp[j], D.belay3[2] + D.hd3[2] * al];
      return Math.hypot(c[0] - b0[0], c[1] - b0[1], c[2] - b0[2]) >= L0 - 1e-3 && Math.hypot(c[0] - B[0], c[1] - B[1], c[2] - B[2]) < 0.32;
    });
    hitDraw = { level: impactLevel(r.belayerHitSpeed * 3.6), speed_m_s: r.belayerHitSpeed, t_s: Math.max(0, i) * r.dt,
      text: 'the belayer is pulled into the first quickdraw at ' + kmh(r.belayerHitSpeed) + ' km/h. After that they cannot give any more, so the catch gets harder. A belayer who hits the wall may also let go' };
  }
  if (impactLevel(r.belayerHitWall * 3.6)) { // hits the rock hard enough for a warning
    // when they reach the rock: the model keeps them a little clear of it, by more on a slab than WALL_STANDOFF level, so the
    // first moment they are as close to it as they come, after they were away from it (one who stands behind the first bolt,
    // under an overhang, may start close to it, and swings out from it and back)
    const gaps = r.belayerAlong.map((al, j) => D.belay3[0] + D.hdx * al - faceAt(D.prof, D.belay3[1] + r.belayerUp[j])), close = Math.max(Math.min(...gaps), WALL_STANDOFF) + 0.02;
    const away = Math.max(0, gaps.findIndex((g) => g >= close)), i = gaps.findIndex((g, j) => j >= away && g < close);
    hitWall = { level: impactLevel(r.belayerHitWall * 3.6), speed_m_s: r.belayerHitWall, t_s: Math.max(0, i) * r.dt,
      text: (D.hdx > 0 ? 'the belayer swings into the wall' : 'the belayer is pulled ' + f1(r.belayerAlong[Math.max(0, i)]) + ' m to the wall') + ' and hits it at ' + kmh(r.belayerHitWall) + ' km/h. A belayer who hits the wall may let go' };
  }
  // every warning of the fall with its kind, the red ones first; the fall itself is of the worst kind among them
  const onSlab = r.swings && !swung && !ground && (r.slid >= 0.05 || r.rests); // slides down the rock and never hits it
  // friction holds the climber on the rock before the rope comes tight: nothing is caught, so there are no forces to show
  const stops = r.rests ? { after_m: r.slid, height_m: r.lowest } : null;
  const alerts = [ground, ground ? null : swung, hitDraw, hitWall].filter((w) => w && w.level).map((w) => ({ level: w.level, text: w.text }));
  if (r.unsettled > r.steps / 1000) alerts.push({ level: 'amber', text: 'the rope went slack again during the fall. The model is rough there, so these numbers are approximate' });
  alerts.sort((a, b) => (a.level === 'red' ? 0 : 1) - (b.level === 'red' ? 0 : 1));
  const warnings = alerts.map((w) => w.text), warning_level = alerts.length ? alerts[0].level : '';
  const atLeastTwo = (a) => (a.length > 1 ? a : [a[0], a[0]]); // a fall that lands in free fall has a single sample
  const floor = HARNESS_M + (ground && ground.ledge_m != null ? ground.ledge_m : 0); // where a fall that lands before the rope comes tight stops
  const before = ground && ground.before ? Math.max(0, D.yh - floor) : null; // a climber who starts less than that above it falls nothing
  // past the wall's outline the model gives the climber's way until the rope comes tight: on a slab they slide, which takes longer than falling
  const way = r.flightT && r.flightT.length > 1 ? r.flightT.length : 0, landsAt = way ? r.flightY.findIndex((y) => y <= floor) : -1;
  const flown = !way ? null : before != null && landsAt > 0 ? r.flightT[landsAt] : r.flightT[way - 1]; // landing in the free fall: when they reach the ground or the ledge
  const tff = flown != null ? flown : before != null ? Math.sqrt(2 * before / G) : Math.sqrt(2 * r.freeFall / G);
  return Object.defineProperty({
    setup: { rope: ropeById(set.rope).name, climber_kg: set.climber_kg, belayer_kg: set.belayer_kg, slack_m: set.slack_m, draw_m: set.draw_m, draw_lengths_m: D.lens.slice(), above_last_bolt_m: above, belayer_out_m: D.belayOut, belayer_sideways_m: D.belaySide, catch: kind, device: set.device,
      bodies: set.body ? 'people' : 'rigid', carabiner_friction: set.friction, grip: set.grip, climber_on_rock: set.slide, jump_m: kind === 'soft' ? set.jumpHeight : null, jump_delay_s: kind === 'soft' ? set.jumpDelay : null, reaction_s: kind === 'rescue' ? set.reaction : null, sling_m: kind === 'anchored' ? set.sling : null },
    summary: {
      free_fall_m: before != null ? before : stops ? Math.max(0, r.totalFall) : r.freeFall, free_fall_time_s: tff, impact_speed_m_s: r.impactSpeed,
      peak_climber_kN: r.peakClimber, peak_climber_g: r.peakClimber * 1000 / (set.climber_kg * G), time_of_peak_s: r.tPeak,
      peak_belayer_kN: r.peakBelayer, peak_top_draw_kN: drawPeaks[drawPeaks.length - 1], peak_draw_loads_kN: drawPeaks, peak_rock_loads_kN: rockPeaks, rock: rockPeaks.length ? rockById(set.rock).name : null,
      climber_start_height_m: D.yh, lowest_height_m: r.lowest, total_fall_m: Math.max(0, r.totalFall), rest_height_m: r.height[r.height.length - 1],
      belayer_travel_m: r.belayerTravel, belayer_lift_m: r.belayerLift, belayer_dragged_m: r.belayerDragged, belayer_travel_min_m: Math.min(...r.belayerAlong), belayer_drop_m: -Math.min(0, ...r.belayerUp),
      ledge_m: kind === 'rescue' ? set.ledge : 0,
      climber_swings: r.swings, climber_wall_hit: ground ? null : swung, climber_wall_km_h: swung && !ground ? swung.speed_m_s * 3.6 : onSlab || ground ? null : 0, push_off_m_s: set.push,
      climber_slid_m: ground ? 0 : r.slid, climber_on_slab: onSlab, climber_stops: stops,
      device_slip_m: r.deviceSlip, rope_out_m: r.ropeOut, ground_hit: ground, belayer_hit: hitDraw, belayer_hit_wall: hitWall, alerts, warning_level, warnings,
    },
    series: { dt_s: r.dt, climber_height_m: atLeastTwo(r.height), belayer_along_m: atLeastTwo(r.belayerAlong), belayer_up_m: atLeastTwo(r.belayerUp), climber_force_kN: atLeastTwo(r.climberForce),
      belayer_force_kN: atLeastTwo(r.belayerForce), top_draw_load_kN: atLeastTwo(r.topDrawLoad), device_slip_m: atLeastTwo(r.slipSeries), climber_out_m: atLeastTwo(r.climberOut),
      piece_kN: r.pieces.map(atLeastTwo) }, // tension in each piece of rope, belayer to climber
  }, 'raw', { value: r }); // what the model gave, for scripts that study it; not in a download
}
/* The falls: every set with each of its catches.
   ALL    every fall, the sets in their order, the catches in theirs.
   RUNS   the falls of the set that is shown: these are on the wall and in the charts.
   The model only runs while the results are on show; the wall alone needs nothing but the drawing. In the worker
   (0_model.js) the falls are worked out one after another, the shown set's first (solveOff); without one the shown set's
   are worked out at once and the others between frames, so the first numbers are there without waiting for all.
   Results are kept per wall, set and catch, so a change only runs what is new. */
let RUNS = [], ALL = [], pumpT = 0, lastPaint = 0;
const MEMO = new Map(), MEMO_MAX = 240, MEMO_DROP = 100; // the falls simulated, the oldest MEMO_DROP dropped past MEMO_MAX
// STAT and window.whipper are there for the test (tests/web/uitest.mjs) only: nothing on the page reads them
const STAT = { t0: 0, busy: false, first_ms: 0, all_ms: 0, falls: 0 }; // how long the last falls took, for measuring
window.whipper = { stat: STAT, state: () => S, all: () => ALL, derived: () => derive(S.geo), cam: () => cam, falls: () => ALL.map((r) => ({ id: r.id, name: r.full, set: r.si, catch: r.kind, pending: r.pending, error: r.error })) };
/* what only one catch uses does not count for the others, so moving the soft catch's jump leaves the other falls as they are */
const fallKey = (set, kind) => FIELDS.filter((f) => !f.only || f.only === kind).map((f) => set[f.k]).join('|') + '|' + kind;
function keep(key, res) {
  if (MEMO.size > MEMO_MAX) { let n = 0; for (const k of MEMO.keys()) { MEMO.delete(k); if (++n >= MEMO_DROP) break; } }
  MEMO.set(key, res);
}
function solve(r) {
  if (!r.pending) return;
  const res = modelRun(r.set, r.kind);
  keep(r.key, res);
  r.pending = false; r.sc = res.error ? null : res; r.error = res.error || null; STAT.falls++;
}
/* With the worker: one fall at a time, the one needed first: the fall drawn solid, the rest of the shown set, then the
   sets next to it. The answer goes to every fall that is still waiting for it (ALL may have been made anew meanwhile). */
let sent = null;
const nearShown = (a, b) => Math.abs(a.si - S.cur) - Math.abs(b.si - S.cur) || a.si - b.si; // the sets next to the shown one first
function solveOff() {
  if (sent) return;
  const f = focusRun(), r = f && f.pending ? f : RUNS.find((x) => x.pending) || ALL.filter((x) => x.pending).sort(nearShown)[0];
  const key = sent = r.key;
  modelRun(r.set, r.kind, runLeadOff).then((res) => {
    sent = null; keep(key, res); STAT.falls++;
    let shown = false;
    ALL.forEach((x) => { if (x.key === key && x.pending) { x.pending = false; x.sc = res.error ? null : res; x.error = res.error || null; shown = shown || x.si === S.cur; } });
    if (STAT.busy && !STAT.first_ms && !RUNS.some((x) => x.pending)) STAT.first_ms = performance.now() - STAT.t0;
    if (shown) focusOn(true);
    fallIn(shown);
    pump();
  });
}
function computeRuns() {
  const live = S.tab === 'results', g = S.geo, t0 = performance.now();
  const wall = [g.ctrl.join(' '), g.draws, sides(), lens0(), g.belayX, g.belayZ, g.above, S.simTime].join(';') + '#';
  S.cur = clamp(S.cur, 0, S.sets.length - 1);
  ALL = [];
  S.sets.forEach((set, si) => {
    const name = setName(si), file = LETTER[si] + ': ' + setParts(si, true).join(' + ').replace(/−/g, '-');
    set.catches.forEach((kind) => {
      const c = catchOf(kind), key = wall + fallKey(set, kind), res = live ? MEMO.get(key) : null;
      ALL.push({ id: 'r' + set.uid + '_' + kind, set, si, kind, key, sc: res && !res.error ? res : null, error: res && res.error || null, pending: live && !res,
        name: c.name, short: c.short, color: COL[kind], guess: !!c.guess, title: LETTER[si] + ' · ' + name + ': ' + c.name, full: file + ' - ' + c.name });
    });
  });
  RUNS = ALL.filter((r) => r.si === S.cur);
  if (live) {
    if (ALL.some((r) => r.pending) && !STAT.busy) Object.assign(STAT, { busy: true, t0, first_ms: 0, all_ms: 0 });
    if (!WORKER) RUNS.forEach(solve); // with the worker the shown set comes in while its free fall plays
    if (STAT.busy && !STAT.first_ms && !RUNS.some((r) => r.pending)) STAT.first_ms = performance.now() - STAT.t0;
  }
  focusOn(live);
  if (live) pump();
}
/* the fall drawn solid: one that is simulated, or still on its way */
const focusOn = (live) => { if (!RUNS.some((r) => r.id === S.focus && (r.sc || r.pending || !live))) S.focus = (RUNS.find((r) => r.sc) || RUNS[0]).id; };
/* work out what is still missing between frames, the sets next to the shown one first */
function pump() {
  clearTimeout(pumpT);
  if (S.tab !== 'results') return;
  if (!ALL.some((r) => r.pending)) { if (STAT.busy) { STAT.busy = false; STAT.all_ms = performance.now() - STAT.t0; } return; }
  if (WORKER) { solveOff(); return; }
  pumpT = setTimeout(() => {
    if (S.tab !== 'results') return;
    const left = ALL.filter((r) => r.pending).sort(nearShown), t0 = performance.now();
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
   [out from the foot of the wall, up, sideways along the wall]. The bolts, the wall's outline and the belayer go to the
   model as they are; the model lets every quickdraw swing to where a loaded rope holds it and reads the rope's length and
   its turn at each one off that. Those are the numbers shown, so what you see is what the fall is simulated with. The
   two-number points are the same things as drawn in the current view. */
const DERIVED = new Map(), DERIVED_MAX = 80; // the measures of the last walls, until there are more than DERIVED_MAX
function derive(geo, set) {
  const s = set || curSet(); // the wall as the shown set has it, unless another set is asked for
  const key = [!!MODEL, S.view, geo.ctrl.join(' '), geo.draws, sides(), lens0(), geo.belayX, geo.belayZ, geo.above, s.slack_m, s.draw_m, s.friction, s.grip, s.rock, s.push].join(';');
  if (!DERIVED.has(key)) { if (DERIVED.size > DERIVED_MAX) DERIVED.clear(); DERIVED.set(key, measure(geo, s)); }
  return DERIVED.get(key);
}
/* Rope on rock. The model finds where the loaded rope lies on the wall's outline, for itself and anew at every step of a
   fall, and how hard the rock holds it there: more the more rock the rope lies on (ROCK_ROUNDING in src/lead.rs). It
   names the place each edge is part of; the edges are gathered here into those places, as shown. rock: the model's
   edges (runRoute's rock, runLead's rockLoads). Returns for each place { idx: its edges in rock; after: the quickdraw
   it comes after, -1 for the belayer }, from the belayer's end. */
function rockPlaces(rock) {
  const out = [];
  rock.forEach((k, i) => {
    const c = out.find((o) => o.after === k.before - 1 && o.place === k.place);
    if (c) c.idx.push(i); else out.push({ idx: [i], after: k.before - 1, place: k.place });
  });
  return out;
}
/* What derive keeps of a route of points { p, len } and the model's survey m of it: the route as it goes to the model,
   and its quickdraws' carabiners C3, turns and holds */
function routeOf(pts, m) {
  return { route: { draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len) }, C3: m.carabiners, turns: m.turns, holds: m.holds };
}
/* how a quickdraw hangs when nothing pulls on it: straight down, or as near down as the rock lets it (on a slab it lies on it) */
function hangOf(prof, s, p, len) {
  const f = at(prof, s); let g = [0, -1]; const c = dot(g, f.n); if (c < 0.12) g = norm(add(g, f.n, 0.12 - c));
  const side = cross(g, f.n) >= 0 ? 1 : -1;
  for (let a = 0; a <= 180; a += 10) {
    const t = rad(a * side), d = [g[0] * Math.cos(t) - g[1] * Math.sin(t), g[0] * Math.sin(t) + g[1] * Math.cos(t)], q = add(p, d, len);
    if (!inRock(prof, q, 0.04)) return q;
  }
  return add(p, f.n, len);
}
/* The model's measure of a route of points { p, len }, without a fall. Masses, rope and catch do not change the
   geometry, so any valid ones will do here. */
const surveyOf = (geo, set, belay3) => (pts) => runRoute({ rope: 0, climberKg: 80, belayerKg: 80, catch: 0, slipN: 0, above: geo.above, slack: set.slack_m, friction: set.friction, exponent: EXPONENT,
  groundFriction: set.grip, drawLength: set.draw_m, jumpHeight: 0, jumpDelay: 0, reaction: 0.3, ledge: 0, wall: geo.ctrl, rockMu: rockById(set.rock).mu, standoff: HX, pushOff: set.push, belay: belay3, draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len) });
function measure(geo, set) {
  const slack = set.slack_m, L = set.draw_m, prof = wprof(geo.ctrl), n = geo.draws.length, front = S.view === 'front';
  const lens = geo.draws.map((_, i) => (lenOf(i) != null ? lenOf(i) : L)); // each quickdraw's length: its own, or the one set for all
  const P3 = geo.draws.map((d, i) => { const p = at(prof, d).p; return [p[0], p[1], sideOf(i)]; });
  const belay3 = [geo.belayX, BELAY_Y, geo.belayZ || 0], top3 = P3[n - 1];
  const yh = top3[1] + geo.above;
  const survey = surveyOf(geo, set, belay3);
  const bare = P3.map((p, i) => ({ p, len: lens[i] }));
  const m = MODEL ? survey(bare) : { error: 'not loaded' };
  // where the climber starts: as the model has them (out from the rock at their height), or on a slab beside it
  const sc = frontS(prof, yh, geo.draws[n - 1]), startX = m.error || !m.swings ? faceAt(prof, yh) + HX : m.startX;
  // The rope on the rock, as the model lays the loaded rope with everyone where they start. rocks: every edge of the
  // outline it lies on, from the belayer's end: after, the quickdraw it comes after (-1: the belayer); j, the outline's
  // point; p3, where; turn, in degrees; contact, which place it is part of. contacts: the places (rockPlaces), each with
  // its whole turn, the tension ratio it holds at 2 kN, its friction coefficient and the length of rope on rock there
  const found = m.error ? [] : m.rock, rocks = found.map((k) => ({ after: k.before - 1, j: k.j, p3: k.p3, turn: k.turn }));
  const contacts = rockPlaces(found).map((c, ci) => {
    const ks = c.idx.map((i) => { rocks[i].contact = ci; return found[i]; });
    return Object.assign(c, { turn: ks.reduce((a, k) => a + k.turn, 0), hold: ks.reduce((a, k) => a * k.hold, 1), mu: ks[0].mu, len: ks[0].len });
  });
  const hang = P3.map((p, i) => { const q = hangOf(prof, geo.draws[i], p, lens[i]); return [q[0], q[1], p[2]]; });
  // without the model the quickdraws hang
  const rt = routeOf(bare, m.error ? { carabiners: hang, turns: P3.map(() => 0), holds: P3.map(() => 1) } : m), C3 = rt.C3;
  // The free fall shown before simulating: straight down, twice the height above the last bolt and the last quickdraw's
  // length, plus the slack, so that it adds up by hand. The simulated fall has the model's own (shorter when the climber
  // swings out). modelFall: what the model's survey gives, for the film while the belayer takes in.
  const freeFall = 2 * (geo.above + lens[n - 1]) + slack, modelFall = m.error ? freeFall : m.freeFall, ropeOut = m.error ? NaN : m.ropeOut;
  const pr = front ? (p) => [p[2], p[1]] : (p) => [p[0], p[1]];
  // the belayer is pulled over the ground toward the first bolt, or out from the wall when they stand behind it
  const hr = Math.hypot(P3[0][0] - belay3[0], P3[0][2] - belay3[2]);
  const hd = hr > 1e-9 ? [(P3[0][0] - belay3[0]) / hr, 0, (P3[0][2] - belay3[2]) / hr] : [0, 0, 0];
  const P = P3.map(pr), cf = at(prof, sc), restY = m.error ? null : m.restY, tightY = yh - freeFall;
  rocks.forEach((k) => { k.p = pr(k.p3); });
  // rt: what goes to the model, and the quickdraws as it settles them under load
  return { ...rt, front, prof, L, lens, P3, belay3, ss: geo.draws.slice(), pr, P, swing: !m.error && m.swings, sc, cf, // the climber swings, and on a slab slides down the rock
    HG: hang.map(pr), top: pr(C3[n - 1]), belay: pr(belay3), yh, start: front ? [top3[2], yh] : [startX, yh], startX, rocks, contacts,
    restY, // friction holds the climber on the rock at this height, before the rope comes tight
    ropeOut, freeFall, modelFall, ff: freeFall / ropeOut, tff: Math.sqrt(2 * freeFall / G), tightY, slack,
    hitsGround: restY == null && tightY <= HARNESS_M, // the climber reaches the ground before the rope comes tight
    tightAt: restY != null ? restY : Math.max(tightY, HARNESS_M), // harness height where friction holds them, or the rope comes tight (or the ground)
    hd: pr(hd), hdx: hd[0],
    // the belayer's place, from the first bolt: level out from the wall (Side; below 0 behind the bolt, nearer the wall) and sideways from its plumb line (Front)
    belayOut: belay3[0] - P3[0][0], belaySide: belay3[2] - P3[0][2],
    // for the film's quickdraws (stateAt): in space, how they hang, and the bolt's way out of the rock
    hang3: hang, hd3: hd, N3: geo.draws.map((d) => { const nn = at(prof, d).n; return [nn[0], nn[1], 0]; }) };
}
/* The climber is between 0.4 m above the last bolt and 0.35 m below the top; the belayer clear of the rock, as the
   picture draws them; sideways within the wall. Limits hold without a word. */
function fixGeo(geo) {
  const prof = wprof(geo.ctrl), top = at(prof, geo.draws[geo.draws.length - 1]).p[1];
  geo.above = clamp(geo.above, ABOVE_MIN, aboveMax(prof, top));
  const bx = belayAt(prof, geo.belayX, at(prof, geo.draws[0]).p[0]); if (bx != null) geo.belayX = bx; // out from the first bolt
  geo.belayZ = clamp(geo.belayZ, -SIDE_MAX, SIDE_MAX);
}

/* a series sampled every DT, at time t: straight between its samples, held at its ends */
function interp(a, t) {
  if (a.length < 2) return a[0];
  const x = clamp(t / DT, 0, a.length - 1), i = Math.min(a.length - 2, Math.floor(x));
  return lerp(a[i], a[i + 1], x - i);
}
/* value of a stored series at time t after the rope comes tight */
const sample = (sc, key, t) => interp(sc.series[key], t);
/* where the climber is s seconds after letting go and before the rope comes tight, [out, up], on the way the model gives past
   the wall's outline (flying, then sliding down a slab); null where it gives none, and the free fall is a parabola */
function flightAt(sc, s) {
  const r = sc && sc.raw, T = r && r.flightT;
  if (!T || T.length < 2) return null;
  let i = 0;
  while (i < T.length - 2 && T[i + 1] < s) i++;
  const u = clamp((s - T[i]) / ((T[i + 1] - T[i]) || 1), 0, 1);
  return [lerp(r.flightX[i], r.flightX[i + 1], u), lerp(r.flightY[i], r.flightY[i + 1], u)];
}
const runTff = (run, D) => (run.sc ? run.sc.summary.free_fall_time_s : D.tff);
function timeline() {
  const rd = ready();
  if (!rd.length) { const D = derive(S.geo); return { min: -0.4, max: D.tff + (RUNS.some((r) => r.pending) ? S.simTime : 0), preview: true }; } // while the falls are on their way: about how long they will be
  let mx = 0;
  rd.forEach((r) => { mx = Math.max(mx, r.sc.summary.free_fall_time_s + (r.sc.series.climber_height_m.length - 1) * DT); });
  return { min: -0.4, max: mx, preview: false };
}
