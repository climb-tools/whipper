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
   there, about twice as hard as in a carabiner. Manning (Rescue System Mechanics, 2000) measured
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
   expecting it: amber from 3.5 m/s (12.6 km/h, like jumping down 0.6 m), red from 20 km/h (1.6 m). The belayer has the
   rope in their hands and does not expect it: amber from 2.5 m/s (9 km/h), red from 15 km/h (0.9 m). */
const WALL_HARD = 3.5, WALL_RED = 20 / 3.6, BEL_WARN = 2.5, BEL_RED = 15 / 3.6;
const wallLevel = (v) => (v >= WALL_RED ? 'red' : v >= WALL_HARD ? 'amber' : '');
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
/* lead: runLead by default; runLeadOff to simulate the fall in the worker, and then a promise of the same result */
function modelRun(set, kind, lead) {
  const g = S.geo, D = derive(g, set), above = g.above;
  set = Object.assign({}, set); // as it is now: it may change before the worker answers
  const ask = (G) => ({ time: S.simTime, rope: ropeById(set.rope).n, climberKg: set.climber_kg, belayerKg: set.belayer_kg, catch: CATCH_N[kind],
    slipN: set.device === 'tube' ? TUBE_SLIP_KN * 1000 : 0, above: g.above, slack: set.slack_m, friction: set.friction, exponent: EXPONENT, groundFriction: set.grip, drawLength: set.draw_m, jumpHeight: set.jumpHeight, jumpDelay: set.jumpDelay, reaction: set.reaction, ledge: set.ledge, tether: kind === 'anchored' ? set.sling : 0,
    wall: g.ctrl, bodyK: set.body ? BODY.k : 0, bodyC: set.body ? BODY.c : 0, standoff: HX, pushOff: set.push, slide: set.slide, belay: G.belay3, draws: G.route.draws, drawLengths: G.route.drawLengths, rock: G.route.rock });
  // pass 1 with the contacts as everyone starts; pass 2 with those of the whole fall, if they differ (rockMean). Should
  // the model refuse pass 2's route, pass 1 is the fall. route2, pass 2's route, is kept off the result's own keys, so
  // that copies of a result do not carry it along
  const run = lead || runLead, sync = !lead, then = (v, f) => (sync ? f(v) : v.then(f));
  return then(run(ask(D)), (r) => {
    const R = r.error ? null : rockMean(g, D, set, r);
    if (!R) return leadResult(set, kind, D, above, r);
    const D2 = withRoute(D, R);
    return then(run(ask(D2)), (r2) => (r2.error ? leadResult(set, kind, D, above, r) : Object.defineProperty(leadResult(set, kind, D2, above, Object.assign(r2, { passes: 2 })), 'route2', { value: R })));
  });
}
function leadResult(set, kind, D, above, r) {
  if (r.error) return { error: r.error };
  // the model counts every point the rope bends at; here the quickdraws and the places on the rock are told apart again
  const drawPeaks = D.qIdx.map((i) => r.drawPeaks[i]), rockPeaks = D.contacts.map((c) => r.drawPeaks[c.at]);
  // What can go wrong in a fall, each a warning when it does. The model ends a fall on the ground, so a series can be short.
  let ground = null, hitDraw = null, hitWall = null, swung = null;
  // the climber swinging back into the wall: a result on every fall, and a warning when it is hard. On a slab the climber
  // starts against the rock and slides down it: that is no impact (the model counts one only where they come onto it)
  if (r.wallHit && r.wallHit.speed >= 0.3) {
    const v = r.wallHit.speed, like = v * v / (2 * G);
    swung = { level: wallLevel(v), speed_m_s: v, t_s: r.wallHit.t, like_m: like,
      text: 'the climber ' + (r.wallHit.t < 0 ? 'meets the rock at ' + kmh(v) + ' km/h, before the rope comes tight' : 'swings into the wall at ' + kmh(v) + ' km/h, ' + f1(r.wallHit.t) + ' s after the rope comes tight') + '. That is like jumping down ' + f2(like) + ' m and landing feet first on the rock' };
  }
  if (r.groundHit) { // the ground, or a ledge of the wall, which counts as ground
    const before = r.groundHit.t < 0, v = r.groundHit.speed, ledge = r.groundLedge;
    ground = { level: 'red', before, t_s: r.groundHit.t, speed_m_s: v, like_m: v * v / (2 * G), ledge_m: ledge,
      text: 'the climber ' + (ledge != null ? 'lands on a ledge ' + f1(ledge) + ' m up' : 'hits the ground') + ' at ' + kmh(v) + ' km/h, ' + (before ? 'before the rope comes tight' : f1(r.groundHit.t) + ' s after the rope comes tight') +
        '. That is ' + (before ? 'a ' : 'as hard as a ') + f1(v * v / (2 * G)) + ' m fall with no rope. The numbers stop at the ' + (ledge != null ? 'ledge' : 'ground') };
  }
  if (r.belayerHitSpeed != null) {
    // stopped 0.3 m short of the first carabiner, which they have pushed up the rope until its sling is taut (rock below
    // it stops them only as the wall's outline)
    const q = D.route.rock.findIndex((k) => !k), b0 = D.route.draws[q], L0 = D.route.drawLengths[q], [fx, fy, fz] = r.pointsAt[q];
    const i = r.belayerAlong.findIndex((al, j) => {
      const c = [fx[j], fy[j], fz[j]], B = [D.belay3[0] + D.hd3[0] * al, D.belay3[1] + r.belayerUp[j], D.belay3[2] + D.hd3[2] * al];
      return Math.hypot(c[0] - b0[0], c[1] - b0[1], c[2] - b0[2]) >= L0 - 1e-3 && Math.hypot(c[0] - B[0], c[1] - B[1], c[2] - B[2]) < 0.32;
    });
    hitDraw = { level: r.belayerHitSpeed >= BEL_RED ? 'red' : 'amber', speed_m_s: r.belayerHitSpeed, t_s: Math.max(0, i) * r.dt,
      text: 'the belayer is pulled into the first quickdraw at ' + kmh(r.belayerHitSpeed) + ' km/h. After that they cannot give any more, so the catch gets harder. A belayer who hits the wall may also let go' };
  }
  if (r.belayerHitWall >= BEL_WARN) { // runs into the rock faster than a brisk walk
    // when they reach the rock: the model keeps them a little clear of it, by more on a slab than WALL_STANDOFF level, so the
    // first moment they are as close to it as they come, after they were away from it (one who stands behind the first bolt,
    // under an overhang, may start close to it, and swings out from it and back)
    const gaps = r.belayerAlong.map((al, j) => D.belay3[0] + D.hdx * al - faceAt(D.prof, D.belay3[1] + r.belayerUp[j])), close = Math.max(Math.min(...gaps), WALL_STANDOFF) + 0.02;
    const away = Math.max(0, gaps.findIndex((g) => g >= close)), i = gaps.findIndex((g, j) => j >= away && g < close);
    hitWall = { level: r.belayerHitWall >= BEL_RED ? 'red' : 'amber', speed_m_s: r.belayerHitWall, t_s: Math.max(0, i) * r.dt,
      text: (D.hdx > 0 ? 'the belayer swings into the wall' : 'the belayer is pulled ' + f1(r.belayerAlong[Math.max(0, i)]) + ' m to the wall') + ' and hits it at ' + kmh(r.belayerHitWall) + ' km/h. A belayer who hits the wall may let go' };
  }
  // every warning of the fall with its kind, the red ones first; the fall itself is of the worst kind among them
  const onSlab = r.swings && !swung && !ground && (r.slid >= 0.05 || r.rests); // slides down the rock and never hits it
  // friction holds the climber on the rock before the rope comes tight: nothing is caught, so there are no forces to show
  const stops = r.rests ? { after_m: r.slid, height_m: r.lowest } : null;
  const alerts = [ground, swung && swung.level && !ground ? swung : null, hitDraw, hitWall].filter(Boolean).map((w) => ({ level: w.level, text: w.text }));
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
      climber_swings: r.swings, climber_wall_hit: ground ? null : swung, climber_wall_km_h: swung && !ground ? swung.speed_m_s * 3.6 : onSlab ? null : 0, push_off_m_s: set.push,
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
  const key = [!!MODEL, S.view, geo.ctrl.join(' '), geo.draws, sides(), lens0(), geo.belayX, geo.belayZ, geo.above, s.slack_m, s.draw_m, s.friction, s.grip, s.rock, s.push, ...Object.values(ROCK_CONTACT)].join(';');
  if (!DERIVED.has(key)) { if (DERIVED.size > DERIVED_MAX) DERIVED.clear(); DERIVED.set(key, measure(geo, s)); }
  return DERIVED.get(key);
}
/* Rope on rock: the one place that decides where the loaded rope touches the rock. Between two neighbouring points the
   rope runs through, every outward corner of the outline the taut rope would cut through (ropeOver in 0_wall.js) becomes
   a point of the route after the first of the two (after: its index), with the set's rock friction (see measure).
   C3: those points in space, in order: the loaded carabiners, and in rockMean also the belayer and the climber at either
   end; ss: their distances along the wall. */
function rockContacts(prof, C3, ss) {
  const found = [];
  for (let k = 0; k + 1 < C3.length; k++) ropeOver(prof, C3[k], ss[k], C3[k + 1], ss[k + 1]).forEach((c) => found.push(Object.assign(c, { after: k })));
  return found;
}
/* How hard rope on rock holds. No corner of real rock is sharp: seen close, each is rounded to at least rMin, so the rope
   always has some rock under it. A CONTACT is the corners the rope lies on in a row between the same two quickdraws. Its length L is rMin times its turn, plus the rock between and beside its
   corners that lies under the rope (below). Its effective radius is L ÷ (its whole turn), at least rMin, at most rMax.
   Spread over more rock the rope presses less on each part of it, and friction rises as the pressure falls, by the same
   exponent the carabiners' friction falls with the load (EXPONENT): the contact's coefficient is the rock's ×
   (radius ÷ rMin)^EXPONENT. So a single sharp corner holds what the rock's coefficient gives, and rope lying over a
   stretch of rock holds more.
   A contact goes to the model as one point with its whole turn and that coefficient (oneBend). The model's holding
   ratio adds up over bends exactly (T^q grows by q·μ·θ·T0^q at each), so that is what its corners would hold one by one
   with the same coefficient, and the model is spared the short pieces of rope between them.
   Which rock lies under the rope: each corner of the outline between the two quickdraws counts in full where the rope
   touches it, less the further it lies below the rope, and not at all from `near` down; a piece of rock between two
   corners counts as much as the less of the two. A corner that sags `near` or more under the rope ends a contact. So the
   length grows and shrinks smoothly as corners come to touch or leave the rope. rMin, rMax and near are guesses; rMax
   keeps the coefficient within ×1.9 of the rock's, as far as the load exponent is stretched here. */
const ROCK_CONTACT = { rMin: 0.05, rMax: 1.0, near: 0.05 };
/* The contacts of the route. rk: the rock points in route order, { after, j, p3, turn (degrees) }; C3: the loaded
   carabiners and ss their bolts' distances along the wall; mu: the rock's coefficient. Each contact: the indices into rk,
   its turn (degrees), length len, radius r, coefficient mu, and hold, the tension ratio it holds at 2 kN. */
function contactRuns(prof, rk, C3, ss, mu) {
  const C = ROCK_CONTACT, P = prof.pts, out = [];
  for (let k = 0; k + 1 < C3.length; k++) {
    const mine = rk.map((x, i) => i).filter((i) => rk[i].after === k);
    if (!mine.length) continue;
    // the rope between the two carabiners in the side view, and how much longer it is in space
    const way = [C3[k]].concat(mine.map((i) => rk[i].p3), [C3[k + 1]]), js = [-1].concat(mine.map((i) => rk[i].j), [1e9]);
    let l2 = 0, l3 = 0;
    for (let i = 1; i < way.length; i++) { l2 += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1]); l3 += Math.hypot(way[i][0] - way[i - 1][0], way[i][1] - way[i - 1][1], way[i][2] - way[i - 1][2]); }
    const scale = l2 > 0 ? l3 / l2 : 1, s0 = Math.min(ss[k], ss[k + 1]), s1 = Math.max(ss[k], ss[k + 1]);
    const corners = [];
    for (let j = 1; j < P.length - 1; j++) {
      if (prof.S[j] <= s0 || prof.S[j] >= s1) continue;
      const t = mine.findIndex((i) => rk[i].j === j);
      let w = 1;
      if (t < 0) { // not touched: how far below the piece of rope that passes it
        let g = 1; while (g < js.length - 1 && js[g] < j) g++;
        const A = way[g - 1], B = way[g], ab = [B[0] - A[0], B[1] - A[1]], gap = cross(ab, [P[j][0] - A[0], P[j][1] - A[1]]) / (Math.hypot(ab[0], ab[1]) || 1);
        w = clamp(1 - gap / C.near, 0, 1);
      }
      corners.push({ j, w, t: t < 0 ? -1 : mine[t] });
    }
    // contacts: corners in a row with rock under the rope between them, holding at least one touched corner
    let cur = null;
    corners.forEach((c, n) => {
      const prev = corners[n - 1], link = prev && prev.j === c.j - 1 ? Math.min(prev.w, c.w) : 0;
      if (!cur || link <= 0) { if (cur && cur.idx.length) out.push(cur); cur = { idx: [], way: 0, after: k }; }
      else cur.way += link * scale * (prof.S[c.j] - prof.S[prev.j]);
      if (c.t >= 0) cur.idx.push(c.t);
    });
    if (cur && cur.idx.length) out.push(cur);
  }
  out.forEach((c) => {
    const turn = c.idx.reduce((a, i) => a + rad(rk[i].turn), 0);
    c.turn = dgr(turn);
    c.len = C.rMin * turn + c.way;
    contactLaw(c, turn, mu);
  });
  return out.sort((a, b) => a.idx[0] - b.idx[0]);
}
/* the contact law: from a contact's length c.len and whole turn th (radians), its radius r, its coefficient mu with the
   rock's mu, and hold, the tension ratio it holds at 2 kN */
function contactLaw(c, th, mu) {
  const C = ROCK_CONTACT;
  c.r = clamp(th > 0 ? c.len / th : C.rMin, C.rMin, Math.max(C.rMin, C.rMax));
  c.mu = mu * Math.pow(c.r / C.rMin, EXPONENT);
  c.hold = Math.pow(1 + EXPONENT * c.mu * th, 1 / EXPONENT);
  return c;
}
/* What derive and rockMean keep of a route of points { p, len, rock } and the model's survey m of it: the route as it
   goes to the model, which of its points are quickdraws (qIdx), their carabiners C3, turns and holds, and every point
   where the loaded rope has it (loadedPos, for the film's quickdraws) */
function routeOf(pts, m) {
  const qIdx = [];
  pts.forEach((p, i) => { if (!p.rock) qIdx.push(i); });
  const C3 = qIdx.map((i) => m.carabiners[i]), loadedPos = pts.map((p) => p.p);
  qIdx.forEach((q, i) => { loadedPos[q] = C3[i]; });
  return { route: { draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len), rock: pts.map((p) => p.rock) }, qIdx, C3,
    turns: qIdx.map((i) => m.turns[i]), holds: qIdx.map((i) => m.holds[i]), loadedPos };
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
/* A contact of several corners as one point for the model: where the rope coming in and the rope going out would meet,
   so that it turns there by the contact's whole turn, with the contact's coefficient. The rope is a little longer than
   over the corners (under a centimetre on the walls of tests/web/friction-study.js). ks: the contact's points;
   a, b: where the rope comes from and goes to. */
function oneBend(ks, a, b, mu) {
  const f = ks[0].p, l = ks[ks.length - 1].p, u = [f[0] - a[0], f[1] - a[1]], v = [b[0] - l[0], b[1] - l[1]], den = cross(u, v);
  let x = null;
  if (ks.length > 1 && Math.abs(den) > 1e-9) {
    const t = cross([l[0] - f[0], l[1] - f[1]], v) / den, X = [f[0] + u[0] * t, f[1] + u[1] * t];
    if (t >= 0 && dist(X, f) <= dist(f, l) + 1e-9 && dist(X, l) <= dist(f, l) + 1e-9) x = X; // between the two, as it must be over a convex run
  }
  const mid = ks[ks.length >> 1].p, at3 = x ? [x[0], x[1], lerp(f[2], l[2], dist(x, f) / (dist(x, f) + dist(x, l) || 1))] : mid;
  const o = ks.reduce((s, k) => [s[0] + k.rock.out[0], s[1] + k.rock.out[1], s[2] + k.rock.out[2]], [0, 0, 0]), ol = Math.hypot(o[0], o[1], o[2]) || 1;
  return { p: at3, len: 0, rock: { mu, out: [o[0] / ol, o[1] / ol, o[2] / ol] }, after: ks[0].after, j: ks[0].j };
}
/* The model's measure of a route of points { p, len, rock }, without a fall. Masses, rope and catch do not change the
   geometry, so any valid ones will do here. */
const surveyOf = (geo, set, belay3) => (pts) => runRoute({ rope: 0, climberKg: 80, belayerKg: 80, catch: 0, slipN: 0, above: geo.above, slack: set.slack_m, friction: set.friction, exponent: EXPONENT,
  groundFriction: set.grip, drawLength: set.draw_m, jumpHeight: 0, jumpDelay: 0, reaction: 0.3, ledge: 0, wall: geo.ctrl, standoff: HX, pushOff: set.push, belay: belay3, draws: pts.map((p) => p.p), drawLengths: pts.map((p) => p.len), rock: pts.map((p) => p.rock) });
function measure(geo, set) {
  const slack = set.slack_m, L = set.draw_m, prof = wprof(geo.ctrl), n = geo.draws.length, front = S.view === 'front';
  const lens = geo.draws.map((_, i) => (lenOf(i) != null ? lenOf(i) : L)); // each quickdraw's length: its own, or the one set for all
  const P3 = geo.draws.map((d, i) => { const p = at(prof, d).p; return [p[0], p[1], sideOf(i)]; });
  const belay3 = [geo.belayX, BELAY_Y, geo.belayZ || 0], top3 = P3[n - 1];
  const yh = top3[1] + geo.above;
  const survey = surveyOf(geo, set, belay3);
  const bare = P3.map((p, i) => ({ p, len: lens[i], rock: null }));
  let pts = bare, m = MODEL ? survey(bare) : { error: 'not loaded' };
  // where the climber starts: as the model has them (out from the rock at their height), or on a slab beside it
  const sc = frontS(prof, yh, geo.draws[n - 1]), startX = m.error || !m.swings ? faceAt(prof, yh) + HX : m.startX;
  // The rope is laid over the rock: where the straight line between two loaded carabiners would cut through a corner, a
  // point on the rock goes into the route, and the quickdraws settle again around it. At most three passes; it stops once the contacts stay within 2 cm.
  const mu = rockById(set.rock).mu;
  for (let pass = 0; pass < 3 && !m.error; pass++) {
    const C = m.carabiners.filter((_, i) => !pts[i].rock), found = rockContacts(prof, C, geo.draws);
    const was = pts.filter((p) => p.rock);
    if (!found.length && !was.length) break;
    if (found.length === was.length && found.every((f, i) => Math.hypot(f.p3[0] - was[i].p[0], f.p3[1] - was[i].p[1], f.p3[2] - was[i].p[2]) < 0.02)) break;
    const next = [];
    bare.forEach((q, i) => { next.push(q); found.filter((f) => f.after === i).forEach((f) => next.push({ p: f.p3, len: 0, rock: { mu, out: f.out }, after: i, j: f.j })); });
    const m2 = survey(next);
    if (m2.error) break;
    pts = next; m = m2;
  }
  const rocks = [];
  pts.forEach((p, i) => { if (p.rock) rocks.push({ idx: i, after: p.after, j: p.j, p3: p.p, turn: m.error ? 0 : m.turns[i] }); });
  // how hard each contact holds (contactRuns), and the contact as the model gets it: one point with its whole turn
  const contacts = m.error ? [] : contactRuns(prof, rocks, routeOf(pts, m).C3, geo.draws, mu);
  if (contacts.length) {
    const one = [];
    pts.forEach((p, i) => {
      const k = rocks.findIndex((r) => r.idx === i), c = k < 0 ? null : contacts.find((x) => x.idx.includes(k));
      if (!c) { one.push(p); return; }
      if (c.idx[0] === k) { c.at = one.length; one.push(oneBend(c.idx.map((x) => pts[rocks[x].idx]), m.carabiners[rocks[c.idx[0]].idx - 1], m.carabiners[rocks[c.idx[c.idx.length - 1]].idx + 1], c.mu)); }
      rocks[k].contact = contacts.indexOf(c);
    });
    const m2 = survey(one);
    if (!m2.error) { pts = one; m = m2; rocks.forEach((r) => { r.idx = contacts[r.contact].at; }); }
    else { // not expected: the corners stay as they were, each with its contact's coefficient
      contacts.forEach((c) => { c.at = rocks[c.idx[0]].idx; c.idx.forEach((k) => { const p = pts[rocks[k].idx]; pts[rocks[k].idx] = Object.assign({}, p, { rock: { mu: c.mu, out: p.rock.out } }); }); });
      const m3 = survey(pts); if (!m3.error) m = m3;
    }
  }
  const hang = P3.map((p, i) => { const q = hangOf(prof, geo.draws[i], p, lens[i]); return [q[0], q[1], p[2]]; });
  // without the model the quickdraws hang, and the route has no rock
  const rt = routeOf(pts, m.error ? { carabiners: hang, turns: P3.map(() => 0), holds: P3.map(() => 1) } : m), C3 = rt.C3;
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
  // rt: what goes to the model, which of its points are quickdraws (qIdx), and the route's points as loaded, for the
  // film's quickdraws (loadedPos: the carabiners, and the rope on rock); rocks: which points lie on the rock
  return { ...rt, front, prof, L, lens, P3, belay3, ss: geo.draws.slice(), pr, P, swing: !m.error && m.swings, sc, cf, // the climber swings, and on a slab slides down the rock
    HG: hang.map(pr), top: pr(C3[n - 1]), belay: pr(belay3), yh, start: front ? [top3[2], yh] : [startX, yh], rocks, contacts,
    restY, // friction holds the climber on the rock at this height, before the rope comes tight
    ropeOut, freeFall, modelFall, ff: freeFall / ropeOut, tff: Math.sqrt(2 * freeFall / G), tightY, slack,
    hitsGround: restY == null && tightY <= HARNESS_M, // the climber reaches the ground before the rope comes tight
    tightAt: restY != null ? restY : Math.max(tightY, HARNESS_M), // harness height where friction holds them, or the rope comes tight (or the ground)
    hd: pr(hd), hdx: hd[0],
    // the belayer's place, from the first bolt: level out from the wall (Side; below 0 behind the bolt, nearer the wall) and sideways from its plumb line (Front)
    belayOut: belay3[0] - P3[0][0], belaySide: belay3[2] - P3[0][2],
    // for the film's quickdraws (stateAt): in space, how they hang, the bolt's way out of the rock, and which model point each is
    hang3: hang, hd3: hd, N3: geo.draws.map((d) => { const nn = at(prof, d).n; return [nn[0], nn[1], 0]; }) };
}
/* Rope on rock over the catch. The contacts of derive are found once, with everyone where they start. In the fall the
   belayer is pulled in and lifted, the quickdraws swing and the climber drops past the rock, so the rope can come onto
   rock it was clear of, or lift off it, anywhere from the belayer to the climber. So a fall with rock is simulated twice.
   The first (pass 1) with derive's contacts; then, at every recorded instant from the rope coming tight to the climber's
   peak force, the whole rope is laid over the rock: belayer, every carabiner where the model has it then, the climber.
   Each corner it touches is averaged over that time: its turn, its share of its contact's length and, weighted by the
   turn, its place; while the rope is clear of it, it counts as zero. Corners that were in one contact at any instant are
   one contact, with the contact law of contactRuns (one the rope hardly bends over holds next to nothing). The second
   fall (pass 2) has those contacts as points of the route; the model measures the turn at each anew every step, and
   none where the rope lifts off. When the contacts are those of pass 1, pass 1 is the fall: what the model gets of
   each, its place, its coefficient and its way out of the rock, is the same within MEAN_SAME. Returns the geometry of
   pass 2 (as derive's, see measure), or null for none. geo: the wall; D: derive's of it; r: pass 1 (runLead). */
const LOADED_KN = 0.05; // the rope holds the climber from this tension on
const MEAN_SAME = { m: 0.02, mu: 0.01, deg: 1 }; // place in m, coefficient relative, way out of the rock in degrees
function rockMean(geo, D, set, r) {
  const prof = D.prof, n = D.C3.length, mu = rockById(set.rock).mu;
  if (prof.pts.length < 3 || r.groundHit && r.groundHit.t < 0) return null; // a straight wall, or no rope tight
  const from = r.climberForce.findIndex((f) => f > LOADED_KN), to = Math.min(r.height.length - 1, Math.round(r.tPeak / r.dt));
  if (from < 0 || from > to) return null;
  const acc = new Map(), mB = [0, 0, 0], mH = [0, 0, 0], mC = D.C3.map(() => [0, 0, 0]), z = D.C3[n - 1][2];
  let N = 0;
  for (let i = from; i <= to; i++) {
    N++;
    const al = r.belayerAlong[i], B = [D.belay3[0] + D.hd3[0] * al, D.belay3[1] + r.belayerUp[i], D.belay3[2] + D.hd3[2] * al];
    // where along the wall the climber is (a hair past it, so that a corner nearest to them is searched too), and the carabiners
    const H = [r.climberOut[i], r.height[i], z], sn = nearest(prof, H).s, sH = sn + (sn < D.ss[n - 1] ? -1e-6 : 1e-6), cs = D.qIdx.map((q) => r.pointsAt[q].map((a) => a[i]));
    const ends = [B].concat(cs, [H]), es = [0].concat(D.ss, [sH]);
    for (let d = 0; d < 3; d++) { mB[d] += B[d]; mH[d] += H[d]; cs.forEach((c, k) => { mC[k][d] += c[d]; }); }
    // the rope's way, belayer to climber, over the corners it would cut through, and the turn at each. A corner the rope
    // pulls away from (as the model has it: it turns there out of the rock) does not hold it: the way is laid again
    // without the one it pulls away from most, until none is left. at: where each stretch starts on the way
    let hit = rockContacts(prof, ends, es), way, at;
    for (;;) {
      way = []; at = [];
      for (let k = 0, h = 0; k <= n; k++) { at.push(way.length); way.push(ends[k]); for (; h < hit.length && hit[h].after === k; h++) { hit[h].w = way.length; way.push(hit[h].p3); } }
      way.push(ends[n + 1]);
      let worst = null;
      hit.forEach((c) => { c.turn = turn3(way[c.w - 1], way[c.w], way[c.w + 1]); c.off = pullOff(way[c.w - 1], way[c.w], way[c.w + 1], c.out); if (c.off >= 0 && (!worst || c.off > worst.off)) worst = c; });
      if (!worst) break;
      hit = hit.filter((c) => c !== worst);
    }
    if (!hit.length) continue;
    // how far along the rope from the start of its stretch each corner is
    const run = [0];
    for (let w = 1; w < way.length; w++) run.push(run[w - 1] + Math.hypot(way[w][0] - way[w - 1][0], way[w][1] - way[w - 1][1], way[w][2] - way[w - 1][2]));
    hit.forEach((c) => { c.along = run[c.w] - run[at[c.after]]; });
    // the contacts of each stretch that has any, each over its corners from low to high along the wall
    for (let k = 0; k <= n; k++) {
      let mine = hit.filter((c) => c.after === k);
      if (!mine.length) continue;
      const up = es[k] <= es[k + 1], a = up ? ends[k] : ends[k + 1], b = up ? ends[k + 1] : ends[k];
      if (!up) mine = mine.reverse();
      contactRuns(prof, mine.map((c) => Object.assign({}, c, { after: 0 })), [a, b], up ? [es[k], es[k + 1]] : [es[k + 1], es[k]], mu).forEach((ct) => {
        const total = ct.idx.reduce((x, m) => x + mine[m].turn, 0) || 1;
        let first = null;
        ct.idx.forEach((m) => {
          const c = mine[m], key = k * 1000 + c.j;
          let e = acc.get(key);
          if (!e) acc.set(key, e = { after: k, j: c.j, out: c.out, turn: 0, len: 0, along: 0, p: [0, 0, 0], up: null });
          e.turn += c.turn; e.len += ct.len * c.turn / total; e.along += c.along * c.turn;
          for (let d = 0; d < 3; d++) e.p[d] += c.p3[d] * c.turn;
          if (first) join(first, e); else first = e;
        });
      });
    }
  }
  for (let d = 0; d < 3; d++) { mB[d] /= N; mH[d] /= N; mC.forEach((c) => { c[d] /= N; }); }
  // the mean contacts, their corners in the rope's order: by stretch, then by how far along it they lie on average
  const corners = [...acc.values()].filter((e) => e.turn > 0).sort((a, b) => a.after - b.after || a.along / a.turn - b.along / b.turn), mc = [], of = new Map();
  corners.forEach((e) => {
    const k = { j: e.j, p3: e.p.map((v) => v / e.turn), out: e.out, turn: e.turn / N, len: e.len / N }, top = root(e);
    if (!of.has(top)) { of.set(top, { after: e.after, ks: [] }); mc.push(of.get(top)); }
    of.get(top).ks.push(k);
  });
  const kept = mc.map((c) => {
    c.turn = c.ks.reduce((x, k) => x + k.turn, 0); c.len = c.ks.reduce((x, k) => x + k.len, 0);
    contactLaw(c, rad(c.turn), mu);
    const a = c.after ? mC[c.after - 1] : mB, b = c.after < n ? mC[c.after] : mH;
    c.pt = oneBend(c.ks.map((k) => ({ p: k.p3, rock: { out: k.out }, after: c.after, j: k.j })), a, b, c.mu);
    return c;
  });
  // the same as pass 1: nothing to do
  const was = D.contacts, same = (c, w) => {
    const p = D.route.draws[w.at], rk = D.route.rock[w.at], o = c.pt.rock.out;
    return c.after === w.after + 1 && Math.hypot(c.pt.p[0] - p[0], c.pt.p[1] - p[1], c.pt.p[2] - p[2]) < MEAN_SAME.m && Math.abs(c.mu / rk.mu - 1) < MEAN_SAME.mu &&
      o[0] * rk.out[0] + o[1] * rk.out[1] + o[2] * rk.out[2] > Math.cos(rad(MEAN_SAME.deg));
  };
  if (kept.length === was.length && kept.every((c, i) => same(c, was[i]))) return null;
  // pass 2's route: the quickdraws, and the contacts between them and at either end
  const pts = [];
  for (let k = 0; k <= n; k++) {
    if (k) pts.push({ p: D.P3[k - 1], len: D.lens[k - 1], rock: null });
    kept.filter((c) => c.after === k).forEach((c) => { c.at = pts.length; pts.push({ p: c.pt.p, len: 0, rock: c.pt.rock }); });
  }
  const m = surveyOf(geo, set, D.belay3)(pts);
  if (m.error) return null;
  const rocks = [], contacts = [];
  kept.forEach((c, ci) => {
    const idx = c.ks.map((k) => rocks.push({ idx: c.at, after: c.after - 1, j: k.j, p3: k.p3, turn: k.turn, contact: ci }) - 1);
    contacts.push({ idx, after: c.after - 1, turn: c.turn, len: c.len, r: c.r, mu: c.mu, hold: c.hold, at: c.at });
  });
  return Object.assign(routeOf(pts, m), { rocks, contacts, modelFall: m.freeFall });
}
/* derive's geometry D with the route of pass 2 (rockMean) in its place, as drawn in D's view */
const withRoute = (D, R) => Object.assign({}, D, R, { rocks: R.rocks.map((k) => Object.assign({}, k, { p: D.pr(k.p3) })), top: D.pr(R.C3[R.C3.length - 1]) });
/* the geometry a fall was simulated with, in the view shown; FALL_GEO keeps it for each route of pass 2, with the D it
   was made from */
const FALL_GEO = new WeakMap();
function fallGeo(run) {
  const D = derive(S.geo, run.set), R = run.sc && run.sc.route2;
  if (!R) return D;
  let g = FALL_GEO.get(R);
  if (!g || g.D !== D) FALL_GEO.set(R, g = { D, G: withRoute(D, R) });
  return g.G;
}
/* corners that were ever in one contact are one: a union of sets, each corner pointing up to the one that stands for it */
const root = (e) => { while (e.up) e = e.up; return e; };
const join = (a, b) => { a = root(a); b = root(b); if (a !== b) b.up = a; };
/* how far the rope coming from a and going on to b turns at p toward out, the way out of the rock there: 0 or more, it
   pulls away from the rock (Route::lifts_off in the model) */
function pullOff(a, p, b, out) {
  const u = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], v = [b[0] - p[0], b[1] - p[1], b[2] - p[2]], lu = Math.hypot(...u) || 1, lv = Math.hypot(...v) || 1;
  return (v[0] / lv - u[0] / lu) * out[0] + (v[1] / lv - u[1] / lu) * out[1] + (v[2] / lv - u[2] / lu) * out[2];
}
/* the angle the rope turns through at p, coming from a and going on to b, in degrees */
function turn3(a, p, b) {
  const u = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], v = [b[0] - p[0], b[1] - p[1], b[2] - p[2]];
  const c = (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / ((Math.hypot(...u) * Math.hypot(...v)) || 1);
  return dgr(Math.acos(clamp(c, -1, 1)));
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
