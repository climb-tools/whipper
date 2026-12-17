// Fuzz test of the whole fall through the page's own code: random but valid walls, quickdraws, people and settings,
// seeded and reproducible, each checked for faults (exceptions, NaN, unsettled steps, physics wrong on its face, rope
// through rock, contacts where the rope does not touch, jumps under tiny changes, slow falls). Finds, does not fix.
//   node tests/web/fuzz.js [--seed 1] [--cases 500] [--minutes 0] [--out file.jsonl] [--src DIR]
//        --src DIR: load web/src/0_model.js, 0_wall.js, 1_core.js and out/ropefall.wasm from DIR instead (another checkout's page)
//   node tests/web/fuzz.js replay '<case>'      one case, every check, the falls' numbers
//   node tests/web/fuzz.js shrink '<case>' CLASS   the smallest input that still shows CLASS
// A case is written as the page's address options where it has them (kinks= draws= side= len= above= belayx= belayz=
// climber= belayer= catches= rock= push= drawlen= ledge= reaction=) and fuzz-only ones for the rest (rope= device=
// slack= cfric= grip= jump= delay= rigid= rc=rMin,rMax,near mus= the rocks' coefficients scaled).
'use strict';
const fs = require('fs'), path = require('path');

/* ---------- the page's code in node (as pagecore.js, with more of its names) ---------- */
const NAMES = ['loadModel', 'runLead', 'runRoute', 'W', 'S', 'SHAPES', 'loadShape', 'wprof', 'makeProf', 'at', 'nearest', 'derive', 'modelRun',
  'rockContacts', 'ropeOver', 'contactRuns', 'ROCK_CONTACT', 'ROCKS', 'rockById', 'BASE', 'newSet', 'EXPONENT', 'DERIVED', 'fitDraws',
  'setDraws', 'validate', 'fixGeo', 'inRock', 'faceAt', 'maxTop', 'MIN_GAP', 'SIDE_MAX', 'BELAY_Y', 'HARNESS_M', 'HX', 'FIELDS', 'segX', 'belayAt'];
function loadPage(dir) {
  dir = dir || path.join(__dirname, '../..');
  const src = (f) => fs.readFileSync(path.join(dir, 'web/src', f), 'utf8');
  const wasm = fs.readFileSync(path.join(dir, 'out/ropefall.wasm')).toString('base64');
  const code = [src('0_model.js').replace('/*__WASM__*/', wasm), src('0_wall.js'), src('1_core.js')].join('\n');
  const window = { matchMedia: () => ({ matches: false }) };
  // the belayer's figure as the picture draws it (2_scene.js: SEG, ik, rig), which validate() and belayAt() measure against the rock
  const scene = src('2_scene.js'), seg = scene.match(/const SEG = [^\n]*\n/), a = scene.indexOf('function ik('), b = scene.indexOf('function mixRig(');
  const figure = seg && a >= 0 && b > a ? seg[0] + scene.slice(a, b) : "const rig = (hip) => Object.fromEntries(['head', 'hip', 'neck', 'eL', 'hL', 'eR', 'hR', 'kL', 'fL', 'kR', 'fR'].map((k) => [k, hip]));";
  const ret = '{' + NAMES.map((n) => `${n}: typeof ${n} === 'undefined' ? undefined : ${n}`).join(',') + '}';
  const pg = new Function('window', 'performance', figure + '\n' + code + '\n;let LAST_LEAD = null; const __rl = runLead; runLead = function (q) { return (LAST_LEAD = __rl(q)); };\nreturn Object.assign(' + ret + ', { lastLead: () => LAST_LEAD });')(window, { now: () => Number(process.hrtime.bigint()) / 1e6 });
  return pg.loadModel().then(() => pg);
}

/* ---------- seeded random ---------- */
function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.u = (lo, hi) => lo + (hi - lo) * r();
  r.i = (lo, hi) => Math.floor(r.u(lo, hi + 1));
  r.pick = (a) => a[Math.floor(r() * a.length)];
  r.end = (lo, hi, p) => (r() < (p == null ? 0.25 : p) ? (r() < 0.5 ? lo : hi) : r.u(lo, hi)); // often at a slider's end
  return r;
}
const rad = (d) => d * Math.PI / 180, R3 = (v) => Math.round(v * 1000) / 1000, R2 = (v) => Math.round(v * 100) / 100;

/* ---------- walls ---------- */
// polyline from section list [[angle past vertical (deg), length]]
function fromSecs(secs) { const c = [[0, 0]]; for (const [a, l] of secs) { const p = c[c.length - 1]; c.push([R3(p[0] + l * Math.sin(rad(a))), R3(p[1] + l * Math.cos(rad(a)))]); } return c; }
function topTo(c, H) { const p = c[c.length - 1]; if (p[1] < H) c.push([R3(p[0] + (H - p[1]) * Math.tan(rad(5))), R3(H)]); return c; }
const WALLS = {
  straight: (r) => fromSecs([[r.end(-40, 70, 0.3), r.u(10, 100)]]),
  slabVert: (r) => topTo(fromSecs([[r.u(-45, -5), r.u(2, 15)], [r.u(-5, 20), r.u(5, 40)]]), r.u(10, 60)),
  roof: (r) => { const h = r.u(3, 40); return topTo(fromSecs([[r.u(-5, 30), h], [r.u(80, 100), r.u(0.5, 5)], [r.u(0, 40), r.u(5, 30)]]), h + 6); },
  lip: (r) => { const h = r.u(4, 40); return topTo(fromSecs([[r.u(-5, 20), h], [90, r.u(1, 4)], [r.u(120, 175), r.u(0.2, 1.5)], [r.u(0, 30), r.u(8, 30)]]), h + 8); },
  ledge: (r) => { const h = r.u(2, 30); return topTo(fromSecs([[r.u(-10, 20), h], [r.u(-100, -80), r.u(0.3, 3)], [r.u(-10, 30), r.u(8, 40)]]), h + 8); },
  steep: (r) => topTo(fromSecs([[r.u(0, 20), r.u(2, 10)], [r.u(45, 89), r.u(5, 30)], [r.u(0, 30), r.u(3, 20)]]), 10),
  tinyKinks: (r) => { const s = [[r.u(-10, 20), r.u(3, 15)]]; const n = r.i(5, 28), a0 = r.u(-20, 60); for (let i = 0; i < n; i++) s.push([a0 + r.u(-25, 25), r.pick([0.1, 0.1, 0.12, 0.15, r.u(0.1, 0.4)])]); s.push([r.u(-5, 30), r.u(8, 30)]); return topTo(fromSecs(s), 10); },
  crown: (r) => { const s = [[r.u(-5, 15), r.u(5, 20)]], n = r.i(4, 26), from = r.u(-20, 10), to = r.u(30, 120), seg = r.u(0.1, 0.5); for (let i = 0; i < n; i++) s.push([from + (to - from) * i / (n - 1), seg]); s.push([r.u(0, 40), r.u(6, 25)]); return topTo(fromSecs(s), 10); },
  bulge: (r) => { const s = [[r.u(-5, 15), r.u(5, 20)]], n = r.i(3, 15), w = r.u(-60, -10), seg = r.u(0.1, 0.6); for (let i = 0; i < n; i++) s.push([w + (r.u(20, 140) * i / Math.max(1, n - 1)), seg]); s.push([r.u(-10, 20), r.u(5, 25)]); return topTo(fromSecs(s), 10); },
  zigzag: (r) => { const s = [], n = r.i(3, 30), a = r.u(10, 85), l = r.u(0.1, 3); for (let i = 0; i < n; i++) s.push([(i % 2 ? -1 : 1) * a + r.u(-5, 5), l * r.u(0.7, 1.3)]); s.push([r.u(-5, 10), r.u(10, 30)]); return topTo(fromSecs(s), 10); },
  // a deep pocket: out under a roof, a long lip down, then back toward the wall nearly touching what is below
  pocket: (r) => { const h = r.u(6, 30), d = r.u(1, 4), down = r.u(1, h - 3), gap = r.pick([0.12, 0.2, 0.5, 1]); const x0 = h * Math.tan(rad(5)); return topTo([[0, 0], [R3(x0), R3(h)], [R3(x0 + d), R3(h)], [R3(x0 + d), R3(h - down)], [R3(x0 + gap + (h - down) * Math.tan(rad(5))), R3(h - down + 0.01)], [R3(x0 + gap + (h - down) * Math.tan(rad(5)) + 0.05), R3(h - down + 0.12)], [R3(x0 + d + 0.3), R3(h + r.u(0.3, 2))], [R3(x0 + d + 0.5), R3(h + 8)]], 10); },
  lowRoof: (r) => { const h = r.u(1.6, 4); return topTo(fromSecs([[r.u(-5, 10), h], [90, r.u(1, 8)], [r.u(0, 30), r.u(10, 40)]]), 10); },
  overhangBeyond: (r) => topTo(fromSecs([[r.u(0, 10), r.u(3, 10)], [r.u(60, 89), r.u(5, 20)], [r.u(100, 150), r.u(0.3, 2)], [r.u(20, 60), r.u(5, 20)]]), 10),
  random: (r) => { const n = r.i(1, 31), s = []; for (let i = 0; i < n; i++) s.push([r.u(-90, 150), r.end(0.1, 8, 0.2)]); return topTo(fromSecs(s), r.u(10, 100)); },
  tall: (r) => { const s = [], n = r.i(2, 12); for (let i = 0; i < n; i++) s.push([r.u(-20, 95), r.u(1, 15)]); return topTo(fromSecs(s), r.u(60, 100)); },
};
// walls the page must refuse
const BAD = {
  cross: () => [[0, 0], [0, 10], [3, 10], [3, 5], [-1, 6], [-1, 15]],
  fold: () => [[0, 0], [0, 10], [0, 5.5], [0.0001, 15]],
  below: () => [[0, 0], [1, -1], [1, 15]],
  lowPoint: () => [[0, 0], [1, 0.02], [1, 15]],
  short: () => [[0, 0], [0, 10], [0.05, 10], [0.05, 15]],
  low: () => [[0, 0], [0, 9.9]],
  high: () => [[0, 0], [0, 100.1]],
  many: () => Array.from({ length: 33 }, (_, i) => [i % 2 ? 0.2 : 0, i * 0.5 + (i === 32 ? 10 : 0)]),
  notTop: () => [[0, 0], [0, 20], [2, 21], [2, 15]],
  roofOverBelay: () => [[0, 0], [0, 1.5], [40, 1.5], [40, 12]],
};

/* ---------- a random case ---------- */
function randomCase(pg, seed) {
  const r = rng(seed), fam = r.pick(Object.keys(WALLS));
  let ctrl = null;
  for (let t = 0; t < 40 && !ctrl; t++) { const c = WALLS[fam](r); if (!pg.validate(c)) ctrl = c; }
  if (!ctrl) return { seed, fam, invalid: 'no valid wall' };
  const prof = pg.makeProf(ctrl), hi = pg.maxTop(prof), n = r.pick([1, 1, 2, 3, r.i(1, 30), r.i(4, 12), r.i(4, 12), 30]);
  const mode = r.pick(['even', 'even', 'random', 'kinks', 'lastTop', 'dense']);
  let want;
  if (mode === 'even') { const a = r.u(1, Math.min(4, hi)), b = r.u(a, hi); want = Array.from({ length: n }, (_, i) => (n > 1 ? a + (b - a) * i / (n - 1) : b)); }
  else if (mode === 'random') want = Array.from({ length: n }, () => r.u(1, hi)).sort((a, b) => a - b);
  else if (mode === 'kinks') { // quickdraws within a centimetre of kinks, either side
    const ks = prof.S.slice(1, -1); want = Array.from({ length: n }, () => (ks.length ? r.pick(ks) + r.pick([-0.01, 0.01, -0.005, 0.03, 0]) : r.u(1, hi))).sort((a, b) => a - b);
  } else if (mode === 'lastTop') { want = Array.from({ length: n }, (_, i) => hi - (n - 1 - i) * r.u(0.2, 2.5)); }
  else { const a = r.u(1, hi); want = Array.from({ length: n }, (_, i) => a + i * 0.2); }
  const ds = pg.fitDraws(want.map((s) => R3(s)), prof) || pg.fitDraws([R3(Math.min(hi, r.u(1, hi)))], prof);
  if (!ds) return { seed, fam, invalid: 'no room for a quickdraw' };
  const side = r() < 0.25 ? ds.map((_, i) => R2(r() < 0.5 ? (i % 2 ? 1 : -1) * r.end(0, pg.SIDE_MAX, 0.3) : r.u(-pg.SIDE_MAX, pg.SIDE_MAX))) : null;
  const len = r() < 0.25 ? ds.map(() => R2(r.end(0.1, 1.2, 0.4))) : null;
  const top = pg.at(prof, ds[ds.length - 1]).p[1], aboveMax = Math.max(0.4, prof.top[1] - 0.35 - top);
  const above = R2(r() < 0.3 ? r.pick([0.4, aboveMax]) : r.u(0.4, Math.min(aboveMax, r() < 0.7 ? 4 : aboveMax)));
  const belayx = R2(r() < 0.6 ? r.end(0.8, 4, 0.3) : r.end(0.8, 30, 0.3)), belayz = r() < 0.15 ? R2(r.u(-pg.SIDE_MAX, pg.SIDE_MAX)) : 0;
  let belayer = r() < 0.1 ? 0 : r.i(40, 120), climber = r.i(40, 120);
  if (belayer && climber >= 2 * belayer) climber = Math.min(climber, 2 * belayer - 1);
  const catches = r() < 0.3 ? ['braced', 'soft', 'hard', 'rescue'] : [...new Set([r.pick(['braced', 'soft', 'hard', 'rescue']), r.pick(['braced', 'soft', 'hard', 'rescue'])])];
  const set = { rope: r.pick(['cobra', 'joker']), device: r.pick(['locks', 'locks', 'tube']), slack_m: R2(r.end(0, 3)), draw_m: R2(r.end(0.1, 1.2)), climber_kg: climber, belayer_kg: belayer,
    push: r.pick([0, 0.5, 1.5]), body: r() < 0.7, rock: r.pick(['limestone', 'gneiss', 'granite']), friction: R2(r.end(0.05, 0.35)), grip: R2(r.end(0.2, 1.2)),
    jumpHeight: R2(r.end(0.1, 0.8)), jumpDelay: R2(r.end(-0.15, 0.3)), reaction: R2(r.end(0.1, 1)), ledge: r() < 0.3 ? r.pick([0, 5]) : Math.round(r.u(0, 10)) / 2 };
  const rc = r() < 0.6 ? null : [R3(r.end(0.01, 0.2)), R2(r.end(0.2, 5)), 0.05];
  const mus = r() < 0.7 ? 1 : R2(r.end(0.5, 3));
  return { seed, fam, mode, ctrl, draws: ds, side, len, above, belayx, belayz, set, catches, rc, mus };
}

/* ---------- a case as text and back ---------- */
function toHash(c) {
  const s = c.set, o = [];
  o.push('kinks=' + c.ctrl.slice(1).map((p) => R3(p[0]) + ',' + R3(p[1])).join(';'));
  o.push('draws=' + c.draws.map(R3).join(','));
  if (c.side) o.push('side=' + c.side.join(','));
  if (c.len) o.push('len=' + c.len.join(','));
  o.push('above=' + c.above, 'belayx=' + c.belayx); if (c.belayz) o.push('belayz=' + c.belayz);
  o.push('climber=' + s.climber_kg, 'belayer=' + s.belayer_kg, 'catches=' + c.catches.join(','), 'rock=' + s.rock, 'push=' + s.push, 'drawlen=' + s.draw_m, 'ledge=' + s.ledge, 'reaction=' + s.reaction);
  o.push('rope=' + s.rope, 'device=' + s.device, 'slack=' + s.slack_m, 'cfric=' + s.friction, 'grip=' + s.grip, 'jump=' + s.jumpHeight, 'delay=' + s.jumpDelay);
  if (!s.body) o.push('rigid=1');
  if (c.rc) o.push('rc=' + c.rc.join(','));
  if (c.mus !== 1) o.push('mus=' + c.mus);
  return o.join('&');
}
function fromHash(h) {
  const g = (k) => { const m = h.match(new RegExp('(?:^|[#&])' + k + '=([^&]*)')); return m ? m[1] : null; }, n = (k, d) => (g(k) == null ? d : +g(k)), list = (k) => (g(k) == null ? null : g(k).split(',').map(Number));
  const ctrl = [[0, 0]].concat(g('kinks').split(';').filter(Boolean).map((p) => p.split(',').map(Number)));
  return { ctrl, draws: list('draws'), side: list('side'), len: list('len'), above: n('above', 1.5), belayx: n('belayx', 1.5), belayz: n('belayz', 0), catches: (g('catches') || 'braced').split(','),
    set: { rope: g('rope') || 'cobra', device: g('device') || 'locks', slack_m: n('slack', 0.5), draw_m: n('drawlen', 0.25), climber_kg: n('climber', 70), belayer_kg: n('belayer', 70), push: n('push', 0.5), body: !g('rigid'),
      rock: g('rock') || 'limestone', friction: n('cfric', 0.17), grip: n('grip', 0.6), jumpHeight: n('jump', 0.3), jumpDelay: n('delay', 0), reaction: n('reaction', 0.5), ledge: n('ledge', 3) },
    rc: list('rc'), mus: n('mus', 1) };
}

/* ---------- putting a case on the page ---------- */
function makeRunner(pg) {
  const { W, ROCK_CONTACT, ROCKS, DERIVED } = pg;
  const NEW = Object.assign({}, ROCK_CONTACT || {}), MU0 = ROCKS.map((r) => r.mu);
  function place(c, model) {
    if (ROCK_CONTACT) { Object.assign(ROCK_CONTACT, NEW); if (c.rc) Object.assign(ROCK_CONTACT, { rMin: c.rc[0], rMax: c.rc[1], near: c.rc[2] }); if (model) Object.assign(ROCK_CONTACT, model); }
    ROCKS.forEach((r, i) => { r.mu = MU0[i] * (c.mus || 1); });
    DERIVED.clear();
    W.ctrl = c.ctrl.map((p) => p.slice()); W.sel = -1;
    pg.setDraws(c.draws.slice());
    W.ids.forEach((id, i) => { W.zs[id] = c.side ? c.side[i] || 0 : 0; if (c.len && c.len[i] != null) W.ls[id] = c.len[i]; });
    Object.assign(W, { above: c.above, belayX: c.belayx, belayZ: c.belayz || 0 });
    pg.fixGeo(W);
    const set = Object.assign(pg.newSet(), c.set, { catches: c.catches.slice() });
    return set;
  }
  function restore() { if (ROCK_CONTACT) Object.assign(ROCK_CONTACT, NEW); ROCKS.forEach((r, i) => { r.mu = MU0[i]; }); DERIVED.clear(); }
  return { place, restore, NEW };
}

/* ---------- the checks ---------- */
const G = 9.81, ROPE = { cobra: [8.6, 4.5], joker: [7.1, 3.7] };
// the highest tension a piece of rope L m long can reach while storing at most E joules (elastic part of the rope law)
function staticBound(rope, L, E) {
  const [w1, w3] = ROPE[rope], EA1 = 80 * w1 * w1 * 2.6, EA3 = 80 * w3 * w3 * 2.6 ** 3;
  const U = (e) => L * (EA1 * e * e / 2 + EA3 * e ** 4 / 4);
  let lo = 0, hi = 5; for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (U(m) < E) lo = m; else hi = m; }
  return (EA1 * hi + EA3 * hi ** 3) / 1000;
}
// how deep into the rock the 2D segment a-b goes (m; 0 if it stays out)
function depthIn(pg, prof, a, b, skipEnds) {
  let worst = 0; const N = 60;
  for (let i = 1; i < N; i++) {
    const t = i / N; if (skipEnds && (t < 0.02 || t > 0.98)) continue;
    const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    if (p[1] <= 0 || p[1] >= prof.top[1]) continue;
    if (pg.inRock(prof, p, 0)) { const d = pg.nearest(prof, p).dd; if (d > worst) worst = d; }
  }
  return worst;
}
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
function runCase(pg, runner, c, opt) {
  opt = opt || {};
  const out = { fails: [], falls: [], slowest: 0 };
  const fail = (cls, detail) => out.fails.push({ cls, detail });
  let set;
  try { set = runner.place(c); } catch (e) { fail('exception', 'place: ' + e.message); return out; }
  const W = pg.W, prof = pg.wprof(W.ctrl);
  // the geometry and the contact search
  let D, t0 = now();
  try { D = pg.derive(W, set); } catch (e) { fail('exception', 'derive: ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); runner.restore(); return out; }
  out.deriveMs = now() - t0; out.contacts = (D.contacts || []).length; out.rockPts = (D.rocks || []).length;
  if (!finite(D.ropeOut) || !finite(D.freeFall)) fail('route-nan', `ropeOut ${D.ropeOut} freeFall ${D.freeFall}`);
  (D.holds || []).forEach((h, i) => { if (!(h >= 1 - 1e-9)) fail('hold-below-1', `quickdraw ${i + 1} hold ${h}`); });
  (D.contacts || []).forEach((k, i) => {
    if (!(k.hold >= 1 - 1e-9)) fail('hold-below-1', `contact ${i + 1} hold ${k.hold}`);
    if (!finite(k.mu) || !finite(k.r) || !finite(k.len)) fail('contact-nan', `contact ${i + 1} mu ${k.mu} r ${k.r} len ${k.len}`);
  });
  // the final rope in the side view: belayer, every point of the route (carabiners as the model settled them), climber
  if (D.route && D.C3) {
    const path = [[D.belay3[0], D.belay3[1]]], kinds = ['belay'];
    let q = 0; D.route.draws.forEach((p, i) => { if (D.route.rock[i]) { path.push([p[0], p[1]]); kinds.push('rock'); } else { const cp = D.C3[q++]; path.push([cp[0], cp[1]]); kinds.push('draw'); } });
    path.push([D.start[0], D.yh]); kinds.push('climber');
    out.minSpan = Infinity; { let prev = D.belay3, q2 = 0; D.route.draws.forEach((p, i) => { const cp = D.route.rock[i] ? p : D.C3[q2++]; out.minSpan = Math.min(out.minSpan, Math.hypot(cp[0] - prev[0], cp[1] - prev[1], cp[2] - prev[2])); prev = cp; }); }
    if (D.route.rock[0] || D.route.rock[D.route.rock.length - 1]) fail('contact-outside-draws', 'rock point first or last in the route');
    for (let i = 0; i + 1 < path.length; i++) {
      const d = depthIn(pg, prof, path[i], path[i + 1], kinds[i] === 'rock' || kinds[i + 1] === 'rock');
      if (d > 0.03) {
        const where = i === 0 ? 'below-first' : i === path.length - 2 ? 'above-last' : 'between';
        fail('rope-through-rock-' + where, `piece ${i} (${kinds[i]}→${kinds[i + 1]}) ${R2(d * 100)} cm deep`);
      }
    }
    D.C3.forEach((cp, i) => { if (cp[1] > 0 && cp[1] < prof.top[1] && pg.inRock(prof, [cp[0], cp[1]], 0)) { const nr = pg.nearest(prof, [cp[0], cp[1]]), d = nr.dd; if (d > 0.03) fail('carabiner-in-rock', `quickdraw ${i + 1} carabiner ${R2(d * 100)} cm in the rock, nearest rock ${Math.round(pg.at(prof, nr.s).ang)}° past vertical, its bolt's ${Math.round(pg.at(prof, W.draws[i]).ang)}°`); } });
    // a contact of several corners goes to the model as one point where the rope in and out meet: how much longer is the rope that way?
    (D.contacts || []).forEach((k, n) => {
      if (k.at == null || k.idx.length < 2) return;
      const i = k.at + 1, a = path[i - 1], X = path[i], b = path[i + 1], cs = k.idx.map((x) => D.rocks[x].p3);
      let over = 0, prev = a; for (const c3 of cs.concat([b])) { over += Math.hypot(c3[0] - prev[0], c3[1] - prev[1]); prev = c3; }
      const via = Math.hypot(X[0] - a[0], X[1] - a[1]) + Math.hypot(b[0] - X[0], b[1] - X[1]);
      if (via - over > 0.05) fail('contact-rope-too-long', `contact ${n + 1} of ${k.idx.length} corners: ${R2((via - over) * 100)} cm more rope through its one point than over its corners`);
    });
    // each rock point must lie on the rock, and the rope without it must cut the rock
    path.forEach((p, i) => {
      if (kinds[i] !== 'rock') return;
      const nr = pg.nearest(prof, p), inside = pg.inRock(prof, p, 0);
      if (nr.dd > 0.03) fail(inside ? 'contact-point-in-rock' : 'contact-point-in-air', `route point ${i} ${R2(nr.dd * 100)} cm ${inside ? 'inside' : 'off'} the rock`);
      const a = path[i - 1], b = path[i + 1];
      let clear = 1e9; for (let t = 0.01; t < 1; t += 0.01) { const q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; clear = Math.min(clear, pg.inRock(prof, q, 0) ? 0 : pg.nearest(prof, q).dd); }
      if (clear > 0.01) fail('contact-not-touching', `route point ${i}: the rope from ${kinds[i - 1]} to ${kinds[i + 1]} clears the rock by ${R2(clear * 100)} cm without it`);
    });
  }
  // old against new: each contact holds at least as much as with every radius rMin
  let Dold = null;
  if (pg.ROCK_CONTACT && (D.contacts || []).length) {
    runner.place(c, { rMax: 0 }); Dold = pg.derive(W, set);
    if (Dold.contacts.length !== D.contacts.length) fail('old-new-contacts-differ', `${Dold.contacts.length} old, ${D.contacts.length} new`);
    else D.contacts.forEach((k, i) => { if (k.hold < Dold.contacts[i].hold - 1e-9) fail('new-holds-less', `contact ${i + 1} ${k.hold} < ${Dold.contacts[i].hold}`); });
    set = runner.place(c); D = pg.derive(W, set);
  }
  for (const kind of c.catches) {
    let res; t0 = now();
    try { res = pg.modelRun(set, kind); } catch (e) { fail('exception', kind + ': ' + (e.stack || e.message).split('\n').slice(0, 3).join(' | ')); continue; }
    const ms = now() - t0; out.slowest = Math.max(out.slowest, ms);
    if (res.error) {
      const legit = /twice as heavy|too short for this catch|never comes onto the rope/.test(res.error);
      fail(legit ? 'refused-by-rule' : 'refused-unexpected', kind + ': ' + res.error); out.falls.push({ kind, error: res.error }); continue;
    }
    const s = res.summary, se = res.series, raw = res.raw || pg.lastLead(); // an older page keeps no raw: the model's last answer
    out.falls.push({ kind, ms, s, raw });
    if (ms > 500) fail('slow', `${kind} ${Math.round(ms)} ms, ${raw.steps} steps`);
    const nums = ['free_fall_m', 'impact_speed_m_s', 'peak_climber_kN', 'peak_belayer_kN', 'peak_top_draw_kN', 'total_fall_m', 'lowest_height_m', 'rope_out_m', 'belayer_travel_m', 'belayer_lift_m', 'time_of_peak_s'];
    const bad = nums.filter((k) => !finite(s[k])).concat(s.peak_draw_loads_kN.some((v) => !finite(v)) ? ['peak_draw_loads'] : [], s.peak_rock_loads_kN.some((v) => !finite(v)) ? ['peak_rock_loads'] : []);
    if (bad.length) fail('nan-summary', kind + ': ' + bad.map((k) => k + '=' + s[k]).join(' '));
    const neg = ['peak_climber_kN', 'peak_belayer_kN', 'peak_top_draw_kN', 'free_fall_m', 'total_fall_m', 'rope_out_m'].filter((k) => s[k] < -1e-9);
    if (s.peak_draw_loads_kN.some((v) => v < -1e-9) || s.peak_rock_loads_kN.some((v) => v < -1e-9)) neg.push('draw/rock loads');
    if (neg.length) fail('negative', kind + ': ' + neg.join(' '));
    for (const k in se) { if (k === 'dt_s') continue; const arrs = k === 'piece_kN' ? se[k] : [se[k]]; for (const a of arrs) { if (!a.length) fail('empty-series', kind + ' ' + k); else if (a.some((v) => !finite(v))) { fail('nan-series', kind + ' ' + k); break; } } }
    if (se.climber_force_kN.some((v) => v < -1e-6) || se.belayer_force_kN.some((v) => v < -1e-6) || se.piece_kN.some((a) => a.some((v) => v < -1e-6))) fail('negative-series', kind);
    if (raw.unsettled > 0) fail('unsettled', `${kind}: ${raw.unsettled} of ${raw.steps} steps, shortest piece ${R3(out.minSpan)} m, ${out.contacts} contacts, ${set.body ? 'people' : 'rigid'}`);
    const ground = !!s.ground_hit;
    if (!ground && s.total_fall_m < s.free_fall_m - 1e-3) fail('fall-shorter-than-free-fall', `${kind}: fall ${s.total_fall_m} < free fall ${s.free_fall_m}`);
    if (!ground && s.lowest_height_m < pg.HARNESS_M - 0.05) fail('below-ground-no-hit', `${kind}: lowest ${s.lowest_height_m}`);
    // rope paid out at least the taut way through the carabiners to the climber
    if (kind === 'braced' && D.C3 && !ground) {
      let way = 0, prev = D.belay3, q = 0;
      D.route.draws.forEach((p, i) => { const cp = D.route.rock[i] ? p : D.C3[q++]; way += Math.hypot(cp[0] - prev[0], cp[1] - prev[1], cp[2] - prev[2]); prev = cp; });
      way += Math.max(0, D.yh - prev[1]) + set.slack_m;
      if (s.rope_out_m < way - 0.02) fail('rope-out-short', `${kind}: rope out ${R3(s.rope_out_m)} < taut way ${R3(way)}`);
    }
    // the climber's force against a static rope that takes all the energy in its last piece
    if (raw.atPeak && raw.atPeak.length && !ground && !s.followed_s) {
      const last = raw.atPeak[raw.atPeak.length - 1], L = Math.max(last.rope0, last.ropePeak), mc = set.climber_kg, mb = set.belayer_kg || 0;
      const E = mc * G * s.total_fall_m + 0.5 * mc * set.push * set.push + mb * G * (s.belayer_drop_m + (kind === 'hard' ? 0.5 : 0) + (kind === 'soft' ? set.jumpHeight : 0)) + (kind === 'rescue' ? 0.5 * mb * 9 : 0);
      const B = staticBound(set.rope, L, E);
      if (s.peak_climber_kN > B * 1.05 + 0.05) fail('above-static-bound', `${kind}: climber ${R2(s.peak_climber_kN)} kN at ${raw.tPeak} s > ${R2(B)} kN (last piece ${R2(L)} m, ${Math.round(E)} J), ${raw.unsettled} unsettled`);
    }
    const vEnd = raw.speed && raw.speed.length ? raw.speed[raw.speed.length - 1] : 0;
    if (!ground && vEnd > 0.5) fail('ends-while-falling', `${kind}: the climber still comes down at ${R2(vEnd)} m/s when the simulation ends at ${R2(raw.tEnd || 0)} s (belayer lifted ${R2(s.belayer_lift_m)} m, followed ${R2(s.followed_s)} s)`);
    if (s.peak_top_draw_kN < s.peak_climber_kN * 0.99 - 0.02 && !ground) fail('top-draw-below-climber', `${kind}: top draw ${R2(s.peak_top_draw_kN)} < climber ${R2(s.peak_climber_kN)}`);
    // the climber and the belayer against the rock
    let deepC = 0, deepB = 0, belowB = 0;
    if (D.C3) se.climber_height_m.forEach((y, i) => { const p = [se.climber_out_m[i], y]; if (y > 0.05 && y < prof.top[1] && pg.inRock(prof, p, 0)) deepC = Math.max(deepC, pg.nearest(prof, p).dd); });
    se.belayer_along_m.forEach((al, i) => { const p = [D.belay3[0] + D.hdx * al, pg.BELAY_Y + se.belayer_up_m[i]]; if (p[1] > 0.05 && p[1] < prof.top[1] && pg.inRock(prof, p, 0)) deepB = Math.max(deepB, pg.nearest(prof, p).dd); if (p[1] < -0.01) belowB = Math.min(belowB, p[1]); });
    if (deepC > 0.05) fail('climber-in-rock', `${kind}: ${R2(deepC * 100)} cm into the rock, ${s.climber_swings ? 'swinging' : 'not swinging (slab at the start)'}`);
    const smax = Math.max(...se.climber_force_kN);
    if (s.peak_climber_kN > smax * 1.3 + 0.3) fail('peak-spike', `${kind}: peak ${R2(s.peak_climber_kN)} kN at ${raw.tPeak} s, the series' highest ${R2(smax)} kN, ${raw.unsettled} unsettled`);
    if (!s.belayer_hit && !s.belayer_hit_wall && !ground && s.peak_belayer_kN > s.peak_climber_kN * 1.05 + 0.05) fail('belayer-above-climber', `${kind}: belayer ${R2(s.peak_belayer_kN)} > climber ${R2(s.peak_climber_kN)} kN, ${raw.unsettled} unsettled`);
    if (deepB > 0.05) fail('belayer-in-rock', `${kind}: ${R2(deepB * 100)} cm into the rock`);
    if (belowB < 0 && kind !== 'rescue') fail('belayer-below-ground', `${kind}: ${R2(belowB)} m`);
    // old against new on the fall: more rock friction may not let more force through to the belayer
    if (Dold && opt.oldFalls !== false && kind === c.catches[0]) {
      runner.place(c, { rMax: 0 }); const ro = pg.modelRun(set, kind); set = runner.place(c); pg.derive(W, set);
      if (!ro.error && ro.summary.peak_belayer_kN < s.peak_belayer_kN * 0.98 - 0.02) fail('new-belayer-more', `${kind}: belayer ${R2(s.peak_belayer_kN)} new > ${R2(ro.summary.peak_belayer_kN)} old`);
      out.old = ro.error ? null : { climber: ro.summary.peak_climber_kN, belayer: ro.summary.peak_belayer_kN };
    }
  }
  runner.restore();
  return out;
}
function now() { return Number(process.hrtime.bigint()) / 1e6; }

/* ---------- tiny changes ---------- */
function perturb(c, r) {
  const k = JSON.parse(JSON.stringify(c)), what = r.pick(['kink', 'kink', 'slack', 'climber', 'draw', 'belayx', 'above']);
  if (what === 'kink' && k.ctrl.length > 2) { const j = r.i(1, k.ctrl.length - 2), a = k.ctrl[j - 1], b = k.ctrl[j + 1], t = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(t[0], t[1]) || 1, sg = r() < 0.5 ? -1 : 1; k.ctrl[j] = [R3(k.ctrl[j][0] + sg * 0.01 * t[1] / l), R3(k.ctrl[j][1] - sg * 0.01 * t[0] / l)]; return [k, `kink ${j} ${sg > 0 ? 'out' : 'in'} 1 cm`]; }
  if (what === 'slack' || what === 'kink') { k.set.slack_m = R2(k.set.slack_m + (k.set.slack_m >= 2.99 ? -0.01 : 0.01)); return [k, 'slack ±1 cm']; }
  if (what === 'climber') { k.set.climber_kg += k.set.climber_kg >= 120 || (k.set.belayer_kg && k.set.climber_kg + 1 >= 2 * k.set.belayer_kg) ? -1 : 1; return [k, 'climber ±1 kg']; }
  if (what === 'draw') { const i = r.i(0, k.draws.length - 1); k.draws[i] = R3(k.draws[i] + (r() < 0.5 ? -0.01 : 0.01)); return [k, `quickdraw ${i + 1} ±1 cm`]; }
  if (what === 'belayx') { k.belayx = R2(k.belayx + 0.01); return [k, 'belayer +1 cm out']; }
  k.above = R2(k.above + (k.above > 0.5 ? -0.01 : 0.01)); return [k, 'above ±1 cm'];
}

/* ---------- the run ---------- */
async function main() {
  const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i < 0 ? d : argv[i + 1]; };
  const pg = await loadPage(arg('src')), runner = makeRunner(pg);
  if (argv[0] === 'replay') return replay(pg, runner, argv[1]);
  if (argv[0] === 'shrink') return shrink(pg, runner, argv[1], argv[2]);
  const seed0 = +arg('seed', 1), cases = +arg('cases', 300), minutes = +arg('minutes', 0), outFile = arg('out'), t0 = Date.now();
  const stats = { cases: 0, valid: 0, falls: 0, classes: {}, slow: [], jumps: [], unsettled: [], badWallsOk: 0, badWallsBad: [] };
  const write = (o) => { if (outFile) fs.appendFileSync(outFile, JSON.stringify(o) + '\n'); };
  // walls the page must refuse, and what the engine says to them
  for (const [name, mk] of Object.entries(BAD)) {
    const c = mk(), why = pg.validate(c);
    const q = { rope: 0, climberKg: 70, belayerKg: 70, catch: 0, slipN: 0, above: 1, slack: 0.5, friction: 0.17, exponent: 0.22, groundFriction: 0.6, drawLength: 0.25, jumpHeight: 0.3, jumpDelay: 0, reaction: 0.5, ledge: 0, wall: c, standoff: 0.34, pushOff: 0.5, belay: [1.5, 1, 0], draws: [[0.3, 5, 0]] };
    let eng; try { eng = pg.runLead(q); } catch (e) { eng = { error: 'EXCEPTION ' + e.message }; }
    const rec = { bad: name, page: why, engine: eng.error || 'accepted' };
    if (!why) stats.badWallsBad.push(rec); else stats.badWallsOk++;
    write(rec);
  }
  for (let n = 0; n < cases || (minutes && Date.now() - t0 < minutes * 60000); n++) {
    if (minutes && Date.now() - t0 > minutes * 60000) break;
    const seed = seed0 + n, c = randomCase(pg, seed);
    stats.cases++;
    if (c.invalid) continue;
    stats.valid++;
    const r = rng(seed ^ 0x9e3779b9);
    // a few cases on purpose too heavy for their belayer: must be refused
    if (r() < 0.03 && c.set.belayer_kg) { c.set.climber_kg = Math.min(240, 2 * c.set.belayer_kg + r.i(0, 3)); }
    const res = runCase(pg, runner, c);
    stats.falls += res.falls.length;
    const heavy = c.set.belayer_kg && c.set.climber_kg >= 2 * c.set.belayer_kg;
    if (heavy) { res.fails = res.fails.filter((f) => !(f.cls === 'refused-by-rule' && /twice/.test(f.detail))); if (res.falls.some((f) => !f.error)) res.fails.push({ cls: 'accepted-should-refuse', detail: 'climber ≥ 2× belayer accepted' }); }
    for (const f of res.fails) { (stats.classes[f.cls] = stats.classes[f.cls] || { n: 0, cases: new Set(), first: null }).n++; stats.classes[f.cls].cases.add(seed); if (!stats.classes[f.cls].first) stats.classes[f.cls].first = { seed, hash: toHash(c), detail: f.detail }; }
    res.falls.forEach((f) => { if (f.raw) stats.unsettled.push({ seed, fam: c.fam, kind: f.kind, n: f.raw.unsettled, steps: f.raw.steps, hitDraw: !!f.s.belayer_hit, ranIn: !!f.s.belayer_ran_in, hitWall: !!f.s.belayer_hit_wall, ground: !!f.s.ground_hit, minSpan: res.minSpan, contacts: res.contacts, body: c.set.body, draws: c.draws.length, ms: f.ms, len: c.len ? Math.max(...c.len) : c.set.draw_m }); });
    stats.slow.push({ seed, ms: res.slowest, fam: c.fam, draws: c.draws.length }); stats.slow.sort((a, b) => b.ms - a.ms); stats.slow.length = Math.min(stats.slow.length, 10);
    if (res.fails.length) write({ seed, fam: c.fam, hash: toHash(c), fails: res.fails, contacts: res.contacts });
    // a tiny change must change the results a little
    if (!heavy && r() < 0.35 && res.falls[0] && res.falls[0].s) {
      const [k, what] = perturb(c, r), base = res.falls[0];
      k.catches = [base.kind];
      if (!pg.validate(k.ctrl) && pg.fitDraws(k.draws, pg.makeProf(k.ctrl))) {
        const res2 = runCase(pg, runner, k, { oldFalls: false }), f2 = res2.falls[0];
        if (f2 && f2.s) {
          const a = base.s, b = f2.s, dP = Math.abs(b.peak_climber_kN - a.peak_climber_kN) / Math.max(0.5, a.peak_climber_kN), dB = Math.abs(b.peak_belayer_kN - a.peak_belayer_kN) / Math.max(0.5, a.peak_belayer_kN), dF = Math.abs(b.total_fall_m - a.total_fall_m);
          const j = { seed, what, kind: base.kind, dP, dB, dF, a: [R2(a.peak_climber_kN), R2(a.peak_belayer_kN), R2(a.total_fall_m)], b: [R2(b.peak_climber_kN), R2(b.peak_belayer_kN), R2(b.total_fall_m)],
            contacts: [res.contacts, res2.contacts], ground: [!!a.ground_hit, !!b.ground_hit], hitDraw: [!!a.belayer_hit, !!b.belayer_hit], wall: [!!a.belayer_hit_wall, !!b.belayer_hit_wall], swing: [a.climber_swings, b.climber_swings], uns: [base.raw.unsettled, f2.raw.unsettled], hash: toHash(c), hash2: toHash(k) };
          if (dP > 0.1 || dB > 0.1 || dF > 0.3) { const cj = stats.classes.jump = stats.classes.jump || { n: 0, cases: new Set(), first: null }; cj.n++; cj.cases.add(seed); if (!cj.first) cj.first = { seed, hash: toHash(c), detail: what + ' (' + base.kind + ')' }; write(Object.assign({ jump: true }, j)); }
          stats.jumps.push(j); stats.jumps.sort((x, y) => Math.max(y.dP, y.dB, y.dF / 3) - Math.max(x.dP, x.dB, x.dF / 3)); stats.jumps.length = Math.min(stats.jumps.length, 12);
        }
      }
    }
    if (stats.cases % 50 === 0) process.stderr.write(`${stats.cases} cases, ${stats.falls} falls, ${Math.round((Date.now() - t0) / 1000)} s\n`);
  }
  console.log(`cases ${stats.cases}, valid ${stats.valid}, falls ${stats.falls}, ${Math.round((Date.now() - t0) / 1000)} s; refused walls: ${stats.badWallsOk} of ${Object.keys(BAD).length} by the page`);
  stats.badWallsBad.forEach((b) => console.log('  NOT REFUSED by the page:', JSON.stringify(b)));
  for (const [k, v] of Object.entries(stats.classes).sort((a, b) => b[1].cases.size - a[1].cases.size)) console.log(`${k.padEnd(32)} ${String(v.n).padStart(6)} times in ${String(v.cases.size).padStart(5)} cases; first: seed ${v.first.seed}: ${v.first.detail}\n    ${v.first.hash}`);
  console.log('slowest:', stats.slow.map((s) => `${s.seed} ${Math.round(s.ms)} ms (${s.fam}, ${s.draws} draws)`).join('; '));
  console.log('largest jumps:'); stats.jumps.forEach((j) => console.log('  ' + JSON.stringify(j)));
  const fams = {}; stats.unsettled.filter((u) => u.n).forEach((u) => { fams[u.fam + '/' + u.kind] = (fams[u.fam + '/' + u.kind] || 0) + 1; });
  console.log('unsettled by wall family/catch:', JSON.stringify(fams));
  if (outFile) fs.appendFileSync(outFile, JSON.stringify({ summary: true, cases: stats.cases, valid: stats.valid, falls: stats.falls, classes: Object.fromEntries(Object.entries(stats.classes).map(([k, v]) => [k, { n: v.n, cases: v.cases.size, first: v.first }])), slow: stats.slow, jumps: stats.jumps }) + '\n');
  if (outFile) fs.writeFileSync(outFile.replace(/\.jsonl$/, '') + '.falls.json', JSON.stringify(stats.unsettled));
}
function replay(pg, runner, hash) {
  const c = fromHash(hash), res = runCase(pg, runner, c);
  console.log(`contacts ${res.contacts}, rock points ${res.rockPts}, derive ${R2(res.deriveMs)} ms`);
  res.falls.forEach((f) => { if (f.error) { console.log(f.kind, 'REFUSED', f.error); return; } const s = f.s; console.log(`${f.kind.padEnd(7)} climber ${R2(s.peak_climber_kN)} belayer ${R2(s.peak_belayer_kN)} top ${R2(s.peak_top_draw_kN)} kN, fall ${R2(s.total_fall_m)} free ${R2(s.free_fall_m)} low ${R2(s.lowest_height_m)} out ${R2(s.rope_out_m)} m, uns ${f.raw.unsettled}/${f.raw.steps}, ${Math.round(f.ms)} ms${s.ground_hit ? ', GROUND' : ''}${s.belayer_hit ? ', HITDRAW' : ''}${s.belayer_hit_wall ? ', HITWALL' : ''}${s.followed_s ? ', followed ' + R2(s.followed_s) + ' s' : ''}`); });
  if (res.old) console.log('old model (rMax 0), first catch: climber', R2(res.old.climber), 'belayer', R2(res.old.belayer));
  res.fails.forEach((f) => console.log('FAIL', f.cls, f.detail));
  return res;
}
/* the smallest case that still shows the class: fewer catches, quickdraws, kinks, plainer settings */
function shrink(pg, runner, hash, cls) {
  let c = fromHash(hash);
  const shows = (k) => { if (pg.validate(k.ctrl) || !pg.fitDraws(k.draws, pg.makeProf(k.ctrl))) return false; try { return runCase(pg, runner, k, { oldFalls: /belayer-more/.test(cls) }).fails.some((f) => f.cls === cls); } catch (e) { return false; } };
  if (!shows(c)) { console.log('does not show', cls); return; }
  const tries = (k) => { const out = [];
    if (k.catches.length > 1) k.catches.forEach((x) => out.push(Object.assign({}, k, { catches: [x] })));
    if (k.side) out.push(Object.assign({}, k, { side: null })); if (k.len) out.push(Object.assign({}, k, { len: null }));
    if (k.rc) out.push(Object.assign({}, k, { rc: null })); if (k.mus !== 1) out.push(Object.assign({}, k, { mus: 1 }));
    for (let i = 0; i < k.draws.length && k.draws.length > 1; i++) { const d = k.draws.slice(); d.splice(i, 1); const sd = k.side && k.side.slice(), ln = k.len && k.len.slice(); if (sd) sd.splice(i, 1); if (ln) ln.splice(i, 1); out.push(Object.assign({}, k, { draws: d, side: sd, len: ln })); }
    for (let j = 1; j < k.ctrl.length - 1; j++) { const cc = k.ctrl.slice(); cc.splice(j, 1); out.push(Object.assign({}, k, { ctrl: cc })); }
    const D = { rope: 'cobra', device: 'locks', slack_m: 0.5, draw_m: 0.25, climber_kg: 70, belayer_kg: 70, push: 0.5, body: true, rock: 'limestone', friction: 0.17, grip: 0.6, jumpHeight: 0.3, jumpDelay: 0, reaction: 0.5, ledge: 3 };
    for (const f in D) if (k.set[f] !== D[f]) out.push(Object.assign({}, k, { set: Object.assign({}, k.set, { [f]: D[f] }) }));
    if (k.belayz) out.push(Object.assign({}, k, { belayz: 0 }));
    if (k.belayx !== 1.5) out.push(Object.assign({}, k, { belayx: 1.5 }));
    if (k.above !== 1.5) out.push(Object.assign({}, k, { above: 1.5 }));
    return out; };
  let progress = true;
  while (progress) { progress = false; for (const k of tries(c)) if (shows(k)) { c = k; progress = true; break; } }
  console.log(toHash(c)); replay(pg, runner, toHash(c));
}
if (require.main === module) main().catch((e) => { console.error(e); process.exit(1); });
module.exports = { loadPage, randomCase, toHash, fromHash, runCase, makeRunner };
