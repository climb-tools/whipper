// Corner cases through the WebAssembly build, one line each: peaks, distances, warnings and how many
// steps the rope solver could not settle (uns). Read it for jumps between neighbours, NaN and large uns.
//   node tests/web/sweep.js
const loadPage = require('./pagecore');
let api; // the page's model code: loadModel, runLead, runRoute
const rad = (d) => d * Math.PI / 180;
const base = { bodyK: 8000, bodyC: 800, rope: 0, climberKg: 75, belayerKg: 85, catch: 0, slipN: 0, above: 1.5, slack: 0.5, friction: 0.17, exponent: 1 / 3, groundFriction: 0.6, drawLength: 0.25, jumpHeight: 0.5, jumpDelay: 0, reaction: 0.5, ledge: 3 };
const wall = (angle, draws, side, belayX, belayZ) => ({ wallDeg: angle, belay: [belayX, 1, belayZ || 0], draws: draws.map((d, i) => [d * Math.sin(rad(angle)), d * Math.cos(rad(angle)), (side && side[i]) || 0]) });
const std = [3.5, 5.5, 7.5, 9.5, 11.5, 13.5];
const show = (name, q) => {
  const r = api.runLead(q), rt = api.runRoute(q);
  if (r.error) { console.log(name.padEnd(44), 'REFUSED:', r.error); return; }
  const bad = [r.peakClimber, r.peakBelayer, r.totalFall, r.lowest, ...r.drawPeaks].some((x) => !Number.isFinite(x));
  console.log(name.padEnd(44), `cl ${r.peakClimber.toFixed(2)} be ${r.peakBelayer.toFixed(2)} top ${r.drawPeaks.at(-1).toFixed(2)} kN  ratio ${(r.peakClimber / r.peakBelayer).toFixed(2)}  fall ${r.totalFall.toFixed(1)} low ${r.lowest.toFixed(1)}  lift ${r.belayerLift.toFixed(2)} drag ${r.belayerDragged.toFixed(2)}  ff ${(rt.freeFall).toFixed(2)}/${rt.ropeOut.toFixed(1)}  uns ${r.unsettled}${r.belayerHitWall >= 2.5 ? '  WALL ' + r.belayerHitWall.toFixed(1) + ' m/s' : ''}${r.swings ? '  SWING into the wall ' + (r.wallHit ? (r.wallHit.speed * 3.6).toFixed(1) + ' km/h at ' + r.wallHit.t.toFixed(2) + ' s' : 'no') : ''}${r.groundHit ? '  GROUND ' + r.groundHit.speed.toFixed(1) + 'm/s' : ''}${r.belayerHitSpeed != null ? '  HITDRAW ' + r.belayerHitSpeed.toFixed(1) : ''}${bad ? '  NaN!' : ''}  turns ${rt.turns.map((a) => a.toFixed(0)).join(' ')}`);
};
loadPage({ model: true }).then((page) => {
  api = page;
  console.log('--- friction coefficient, default wall (10 deg, straight line)');
  for (const mu of [0.05, 0.10, 0.17, 0.25, 0.35]) show('mu ' + mu, { ...base, ...wall(10, std, null, 1.5), friction: mu });
  console.log('--- load exponent');
  for (const q of [0, 0.22, 0.4]) show('q ' + q, { ...base, ...wall(10, std, null, 1.5), exponent: q });
  console.log('--- zigzag sideways, 25 cm and 75 cm draws');
  for (const z of [0, 0.3, 0.6, 1.0, 1.5, 2.5]) for (const L of [0.25, 0.75]) show(`zigzag +-${z} m, draws ${L}`, { ...base, ...wall(10, std, std.map((_, i) => (i % 2 ? z : -z)), 1.5), drawLength: L });
  console.log('--- wall angle (same bolts along the wall)');
  for (const a of [-10, 0, 10, 25, 45]) show('angle ' + a, { ...base, ...wall(a, std, null, 1.5) });
  console.log('--- belayer position');
  for (const bx of [0.8, 1.5, 3, 5]) show('belayer out ' + bx, { ...base, ...wall(10, std, null, bx) });
  show('belayer 2.5 m to the side', { ...base, ...wall(10, std, null, 1.5, 2.5) });
  for (const bx of [10, 20, 30]) show('belayer out ' + bx + ' (simulated to the end of the slide)', { ...base, ...wall(10, std, null, bx) });
  console.log('--- kinked walls (outline foot to top; quickdraws along it)');
  const kinked = (ctrl, ds, extra) => { const at = (s) => { for (let i = 0; i + 1 < ctrl.length; i++) { const a = ctrl[i], b = ctrl[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (s <= l || i + 2 === ctrl.length) return [a[0] + (b[0] - a[0]) * s / l, a[1] + (b[1] - a[1]) * s / l, 0]; s -= l; } }; return { wall: ctrl, belay: [1.5, 1, 0], draws: ds.map(at), ...extra }; };
  const roof = [[0, 0], [4.29, 16], [6.29, 16], [7.87, 25]];
  show('roof 2 m at 16 m, climber on the headwall', { ...base, ...kinked(roof, [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3, 17.3, 19.3, 21.3]) });
  show('roof, last quickdraw under it, 3 m above', { ...base, ...kinked(roof, [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3]), above: 3 });
  show('ledge 2 m at 8 m under the climber', { ...base, ...kinked([[0, 0], [0, 8], [-2, 8], [-2, 25]], [3.3, 5.3, 7.3]), above: 4 });
  show('slab 20 deg then vertical', { ...base, ...kinked([[0, 0], [-3.28, 9], [-3.28, 25]], [3.3, 5.3, 7.3, 9.3, 11.3, 13.3]) });
  console.log('--- edges of the drawing');
  show('first bolt at 1.0 m, 45 deg (below belay)', { ...base, ...wall(45, [1.0, 3, 5, 7], null, 1.5), above: 1 });
  show('first bolt at 1.0 m, vertical', { ...base, ...wall(0, [1.0, 3, 5, 7], null, 1.5), above: 1 });
  show('bolts 0.6 m apart, 1.2 m slings', { ...base, ...wall(10, [3, 3.6, 4.2, 4.8, 5.4], [1, -1, 1, -1, 1], 1.5), drawLength: 1.2 });
  show('one bolt, 12 m runout', { ...base, ...wall(0, [3], null, 1.5), above: 12 });
  show('one bolt at 3 m, 1.2 m above it', { ...base, ...wall(0, [3], null, 1.5), above: 1.2 });
  show('second bolt, 3 m slack (clipping)', { ...base, ...wall(0, [3, 5], null, 1.5), above: 0.4, slack: 3 });
  show('10 bolts, 3 m slack', { ...base, ...wall(10, [2, 3.4, 4.8, 6.2, 7.6, 9, 10.4, 11.8, 13.2, 14.6], null, 1.5), slack: 3 });
  console.log('--- people and device');
  show('climber 119 on belayer 60', { ...base, ...wall(10, std, null, 1.5), climberKg: 119, belayerKg: 60 });
  show('climber 120 on belayer 60', { ...base, ...wall(10, std, null, 1.5), climberKg: 120, belayerKg: 60 });
  show('climber 40 on belayer 120', { ...base, ...wall(10, std, null, 1.5), climberKg: 40, belayerKg: 120 });
  show('tube 1.5 kN', { ...base, ...wall(10, std, null, 1.5), slipN: 1500 });
  for (const c of [0, 1, 2, 3]) show('catch ' + ['braced', 'soft', 'hard', 'rescue'][c], { ...base, ...wall(10, std, null, 1.5), catch: c });
  show('rescue with no drop (runs out)', { ...base, ...wall(10, std, null, 1.5), catch: 3, ledge: 0 });
  console.log('--- belayer near the point under the first bolt (25 deg: bolt 1.48 m out)');
  for (const bx of [1.0, 1.2, 1.3, 1.4, 1.45, 1.48, 1.5, 1.55, 1.6, 1.8, 2.2]) show('25 deg, belayer out ' + bx, { ...base, ...wall(25, std, null, bx) });
  for (const bx of [2.0, 2.4, 2.47, 2.5, 2.6, 3]) show('45 deg, belayer out ' + bx, { ...base, ...wall(45, std, null, bx) });
  show('vertical, belay 0.8, bolt off to the side', { ...base, ...wall(0, std, [0.8, 0, 0, 0, 0, 0], 0.8) });
  console.log('--- rigid weights instead of people, and no wall for the belayer');
  for (const a of [-10, 0, 10, 25]) show('rigid, angle ' + a, { ...base, ...wall(a, std, null, 1.5), bodyK: 0, bodyC: 0 });
  for (const a of [-10, 0, 10]) show('no wall, angle ' + a, { ...base, ...wall(a, std, null, 1.5), wallDeg: 90 });
  for (const c of [0, 1, 2, 3]) show('light belayer, catch ' + ['braced', 'soft', 'hard', 'rescue'][c], { ...base, ...wall(10, std, null, 1.5), climberKg: 90, belayerKg: 50, catch: c });
  console.log('--- tall walls: quickdraws evenly up to the top, the coarser step of the page (see pace in 0_model.js) and its 4 s');
  const evenly = (n, top) => Array.from({ length: n }, (_, i) => 3.5 + (top - 3.5) * i / (n - 1));
  for (const [n, top] of [[8, 17.5], [11, 23.5], [14, 28.5], [19, 38.5], [24, 48.5], [28, 58.5], [30, 78.5], [30, 97.4]]) for (const c of [0, 1, 2]) show(`${n} quickdraws to ${top} m, ${['braced', 'soft', 'hard'][c]}`, { ...base, ...wall(10, evenly(n, top), null, 1.5), standoff: 0.34, pushOff: 0.5, catch: c, time: 4 });
  for (const a of [-10, 0, 25, 45]) show('30 quickdraws to 97.4 m along, angle ' + a, { ...base, ...wall(a, evenly(30, 97.4), null, a === 45 ? 2.6 : 1.5), standoff: 0.34, pushOff: 0.5, time: 4 });
  show('100 m, 12 m runout, 3 m slack', { ...base, ...wall(10, evenly(30, 86), null, 1.5), standoff: 0.34, pushOff: 0.5, above: 12, slack: 3, time: 4 });
  show('100 m, light belayer', { ...base, ...wall(10, evenly(30, 97.4), null, 1.5), standoff: 0.34, pushOff: 0.5, climberKg: 90, belayerKg: 50, time: 4 });
  show('100 m, zigzag', { ...base, ...wall(10, evenly(30, 97.4), evenly(30, 97.4).map((_, i) => (i % 2 ? 0.5 : -0.5)), 1.5), standoff: 0.34, pushOff: 0.5, time: 4 });
  console.log('--- the climber swings: 0.34 m off the rock, by wall angle, by how they leave the wall, by catch');
  const names = ['braced', 'soft', 'hard', 'rescue'];
  for (const a of [0, 5, 10, 25, 45]) for (const push of [0, 0.5, 1.5]) for (const c of [0, 1, 2]) show(`swing, ${a} deg, off at ${push} m/s, ${names[c]}`, { ...base, ...wall(a, std, null, a === 45 ? 2.6 : 1.5), standoff: 0.34, pushOff: push, catch: c });
  for (const kg of [50, 60, 85, 120]) show('swing, 10 deg, belayer ' + kg + ' kg', { ...base, ...wall(10, std, null, 1.5), standoff: 0.34, pushOff: 0.5, belayerKg: kg });
  for (const sl of [0, 0.2, 1.5, 3]) show('swing, 10 deg, slack ' + sl, { ...base, ...wall(10, std, null, 1.5), standoff: 0.34, pushOff: 0.5, slack: sl });
  for (const ab of [0.4, 3, 6]) show('swing, 10 deg, above ' + ab, { ...base, ...wall(10, std, null, 1.5), standoff: 0.34, pushOff: 1.5, above: ab });
  show('swing, 10 deg, rescue catch', { ...base, ...wall(10, std, null, 1.5), standoff: 0.34, pushOff: 0.5, catch: 3 });
  show('swing asked for on a slab: left out', { ...base, ...wall(-10, std, null, 1.5), standoff: 0.34, pushOff: 0.5 });
  show('swing, zigzag route', { ...base, ...wall(10, std, std.map((_, i) => (i % 2 ? 1 : -1)), 1.5), standoff: 0.34, pushOff: 0.5 });
  return loadPage({ names: ['impactLevel'] }).then(ropeOnRock);
});
/* Rope on rock through the page's own code: where the model finds it and what it holds there (ROCK_ROUNDING in
   src/lead.rs). The walls are those of tests/web/friction-study.js, which prints the whole study. One line per check,
   ok or FAIL. */
function ropeOnRock(pg) {
  console.log('--- rope on rock: where the model finds it, and what the rock holds');
  const T = require('./friction-study').setup(pg), fails = [], mu = pg.rockById('limestone').mu;
  const ok = (good, text) => { console.log((good ? 'ok   ' : 'FAIL ') + text); if (!good) fails.push(text); };
  const nums = (r) => Object.values(r.falls).map((x) => [x.summary.peak_climber_kN, x.summary.peak_belayer_kN, x.summary.total_fall_m, x.summary.rope_out_m]).flat();
  // the same fall: forces within 1 N, lengths within 1 mm
  const same = (a, b) => { const x = nums(a), y = nums(b); return x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 1e-3); };
  const fmt = (r) => r.D.contacts.map((c) => `${c.turn.toFixed(1)}° L ${c.len.toFixed(2)} m mu ${c.mu.toFixed(3)} hold ${c.hold.toFixed(3)}`).join(' + ') || 'no contact';
  const run = (id, opt) => T.simulate(T.byId(id), opt);
  const straight = run('1');
  ok(!straight.D.contacts.length && Object.values(straight.falls).every((x) => !x.raw.rockLoads.length), 'straight wall: no rope on rock, before the fall or in it');
  const sharp = run('2'), sc = sharp.D.contacts[0];
  ok(sharp.D.contacts.length === 1 && Math.abs(sc.mu - mu) < 1e-9 && Math.abs(sc.hold - T.sharpHold(mu, sc.turn)) < 1e-3, `one sharp kink: one place, with the rock's own coefficient (${fmt(sharp)})`);
  ok(sharp.falls.braced.summary.total_fall_m < straight.falls.braced.summary.total_fall_m, `and it shortens the fall against the straight wall (${straight.falls.braced.summary.total_fall_m.toFixed(2)} -> ${sharp.falls.braced.summary.total_fall_m.toFixed(2)} m)`);
  for (const [id, a, u, what] of [['3d', 3, 0.5, 'between two touched kinks of a crown'], ['4', 2, 0.6, 'under a roof'], ['4', 1, 0.5, 'on the wall below a roof']]) {
    const was = run(id), more = run(id, { edit: T.addKink(a, a + 1, u) });
    ok(same(was, more) && fmt(was) === fmt(more), `a kink ${what} that does not bend the wall changes nothing (${fmt(more)})`);
  }
  for (const id of ['3a', '3b', '3d', '5', '9']) {
    const r = run(id), c = r.D.contacts[0], sharpHold = T.sharpHold(mu, c.turn);
    ok(r.D.contacts.length === 1 && c.hold > sharpHold + 0.01, `${id}: rope over a rounded crown is one place, and holds more than one sharp edge of the same turn (${c.hold.toFixed(3)} against ${sharpHold.toFixed(3)})`);
  }
  const lip = run('4b'), lip2 = run('4c');
  ok(lip.D.contacts.length === 1 && lip2.D.contacts.length === 1, `shape=lip: the rope lies on the lip's tip (${fmt(lip)}; without the quickdraw on the lip: ${fmt(lip2)})`);
  const below = run('6'); // the climber starts above the lip, and the rope comes tight with them under it
  ok(!below.D.contacts.length && Object.values(below.falls).every((x) => !x.raw.rockLoads.length), 'quickdraws only below a roof: no rope on rock');
  // smooth: a kink moved by 1 cm, a quickdraw by 5 cm
  for (const [id, edit, step, what] of [['3a', (d) => T.moveKink(3, d / 100), 1, 'middle kink of 3, 1 cm steps'], ['3b', (d) => T.moveKink(4, d / 100), 1, 'a kink of 6, 1 cm steps'], ['9', (d) => T.moveKink(3, d / 100), 1, 'a gentle kink, 1 cm steps'], ['3d', (d) => T.moveDraw(6, d / 100), 5, 'quickdraw above the bulge, 5 cm steps'], ['3b', (d) => T.moveDraw(5, d / 100), 5, 'quickdraw below the bulge, 5 cm steps']]) {
    const rs = [-3, -2, -1, 0, 1, 2, 3].map((k) => T.simulate(T.byId(id), { edit: edit(k * step), catches: ['braced'] }));
    const hold = rs.map((r) => r.D.contacts.reduce((a, c) => a * c.hold, 1)), fall = rs.map((r) => r.falls.braced.summary.total_fall_m);
    const dh = Math.max(...hold.slice(1).map((h, i) => Math.abs(h - hold[i]))), df = Math.max(...fall.slice(1).map((v, i) => Math.abs(v - fall[i])));
    ok(dh < 0.03 && df < 0.03 && rs.every((r) => r.falls.braced.raw.unsettled === 0), `${id}, ${what}: largest step ${dh.toFixed(3)} in what the rock holds, ${(df * 100).toFixed(1)} cm in the fall, no unsettled steps`);
  }
  let less = 0, uns = 0;
  for (const cs of T.CASES) {
    const r = run(cs.id);
    r.D.contacts.forEach((c) => { if (c.mu < mu - 1e-9 || c.hold < T.sharpHold(mu, c.turn) - 1e-3) less++; });
    uns += Object.values(r.falls).reduce((a, x) => a + x.raw.unsettled, 0);
  }
  ok(!less, 'no place holds less than one sharp edge of the same turn would'); ok(!uns, 'no unsettled steps in the study\'s walls');
  cornerSweep(pg, ok);
  wholeRope(pg, ok);
  impactScale(pg, ok);
  console.log(fails.length ? fails.length + ' rope-on-rock check(s) FAILED' : 'all rope-on-rock checks passed');
  if (fails.length) process.exitCode = 1;
}
/* A quickdraw moved past each outward corner of the ready-made walls in 1 cm steps (the user moving it back and forth): its
   carabiner never ends in the rock, and the rope between the carabiners never goes through the rock without a contact
   (5 mm allowed, as the search does not count less). The largest step of the contacts' turn and of the carabiner is
   printed, not checked: where the bolt rounds the corner and where the carabiner passes the corner's height, the bend
   moves at once between the carabiner and the rock (see docs/handover.md). */
function cornerSweep(pg, ok) {
  const { W, S, loadShape, derive, inRock, noGo } = pg;
  const deep = (prof, p, tol) => inRock(prof, p, 0) && pg.nearest(prof, p).dd > tol;
  for (const shape of ['roof', 'lip', 'ledge', 'tall']) {
    loadShape(shape);
    const base = W.draws.slice(), prof = derive(S.geo).prof, P = prof.pts, ng = noGo(prof);
    for (let j = 1; j < P.length - 1; j++) {
      const u0 = [P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]], u1 = [P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]];
      if (u0[0] * u1[1] - u0[1] * u1[0] <= 0) continue; // only edges the air wraps round
      const Sj = prof.S[j];
      let k = 0; base.forEach((s, i) => { if (Math.abs(s - Sj) < Math.abs(base[k] - Sj)) k = i; });
      const lo = Math.max(Sj - 0.5, k ? base[k - 1] + 0.2 : 1), hi = Math.min(Sj + 0.5, k + 1 < base.length ? base[k + 1] - 0.2 : prof.L - 0.75);
      const inside = [], cuts = [];
      let prev = null, turnStep = [0, 0], move = [0, 0];
      for (let s = Math.ceil(lo * 100) / 100; s <= hi + 1e-9; s += 0.01) {
        if (ng.some((l) => s > l[0] && s < l[1])) { prev = null; continue; }
        W.draws = base.slice(); W.draws[k] = +s.toFixed(4);
        const D = derive(S.geo);
        D.C3.forEach((c, i) => { if (deep(prof, [c[0], c[1]], 0.001)) inside.push(s.toFixed(2) + ' #' + (i + 1)); });
        const way = []; // from the first carabiner to the last, over the rock between them
        D.C3.forEach((c, i) => { way.push(c); if (i + 1 < D.C3.length) D.rocks.forEach((r) => { if (r.after === i) way.push(r.p3); }); });
        for (let i = 0; i + 1 < way.length; i++) {
          const a = way[i], b = way[i + 1], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.005);
          for (let t = 1; t < n; t++) { if (deep(prof, [a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n], 0.005)) { cuts.push(s.toFixed(2)); break; } }
        }
        const turn = D.contacts.reduce((x, c) => x + c.turn, 0), car = D.C3[k];
        if (prev) {
          const dt = Math.abs(turn - prev.turn), dm = Math.hypot(car[0] - prev.car[0], car[1] - prev.car[1]);
          if (dt > turnStep[0]) turnStep = [dt, s]; if (dm > move[0]) move = [dm, s];
        }
        prev = { turn, car };
      }
      W.draws = base.slice();
      const what = `shape=${shape}, quickdraw ${k + 1} past the corner at ${Sj.toFixed(2)} m`;
      ok(!inside.length, `${what}: no carabiner in the rock${inside.length ? ' (' + inside.slice(0, 5).join(', ') + ')' : ''}`);
      ok(!cuts.length, `${what}: no rope through the rock without a contact${cuts.length ? ' (at ' + cuts.slice(0, 5).join(', ') + ')' : ''}`);
      console.log(`note ${what}: largest step per cm ${turnStep[0].toFixed(1)}° in the contacts' turn (at ${turnStep[1].toFixed(2)}), ${(move[0] * 100).toFixed(1)} cm of the carabiner (at ${move[1].toFixed(2)})`);
    }
  }
}
/* Rope on rock over the catch: from the belayer to the climber, wherever everyone is at each instant (raw.rockLoads: the
   most the rope pressed on each edge). A bulge over the belayer holds the rope only when they stand close to it; a lip
   below the last quickdraw holds the rope that runs down to the climber; a wall with no rock in the way has none. */
function wholeRope(pg, ok) {
  const { W, S } = pg;
  const fall = (ctrl, draws, out, set, above) => {
    pg.loadShape('example'); W.ctrl = ctrl; pg.setDraws(pg.fitDraws(draws, pg.wprof()));
    if (out != null) W.belayX = pg.at(pg.wprof(), W.draws[0]).p[0] + out;
    if (above != null) W.above = above;
    pg.fixGeo(W);
    set = Object.assign(pg.newSet(), set); S.sets = [set];
    return pg.modelRun(set, 'braced');
  };
  const held = (r, before) => r.raw.rockLoads.filter((k) => k.before === before && k.kN > 0.05), text = (ks) => ks.map((k) => k.kN.toFixed(2) + ' kN, ' + k.turn.toFixed(0) + '°').join('; ');
  const bulge = [[0, 0], [1.5, 4], [1.5, 4.5], [0.5, 6], [1.5, 25]], heavy = { belayer_kg: 120, climber_kg: 50, slack_m: 0, grip: 1.2 };
  const near = fall(bulge, [6.9, 8.5, 10.5, 12.5, 14.5], 0.8, heavy), far = fall(bulge, [6.9, 8.5, 10.5, 12.5, 14.5], 4, heavy);
  ok(held(near, 0).length > 0 && !held(far, 0).length && near.summary.peak_rock_loads_kN.length > 0,
    `a bulge over the belayer holds the rope when they stand 0.8 m out (${text(held(near, 0))}), not 4 m out`);
  ok(near.summary.peak_belayer_kN < far.summary.peak_belayer_kN, `and the belayer feels less (${near.summary.peak_belayer_kN.toFixed(2)} against ${far.summary.peak_belayer_kN.toFixed(2)} kN)`);
  // the last quickdraw on a slab above a roof: the climber slides off the slab and falls past the lip
  const lip = fall([[0, 0], [4, 16], [7, 16], [2, 18], [2, 30]], [3, 5, 7, 9, 11, 13, 15, 21.5], null, null, 1), n = W.draws.length;
  ok(held(lip, n).length > 0 && lip.summary.peak_top_draw_kN === lip.summary.peak_draw_loads_kN[n - 1],
    `a lip below the last quickdraw holds the rope down to the climber (${text(held(lip, n))})`);
  const plain = fall(pg.SHAPES.example(), [3.3, 5.3, 7.3, 9.3]);
  ok(!plain.raw.rockLoads.length && !plain.summary.peak_rock_loads_kN.length && plain.raw.ways.every((w) => w.length === 2 * 4), 'no rock in the way: the rope runs through the quickdraws only');
}
/* One warning scale for every impact, by the speed as shown in whole km/h: none below 10 km/h, amber from 10, red from 15.
   A climber who touches down on the ground below 10 km/h gets no warning, and no wall impact speed. */
function impactScale(pg, ok) {
  const { W, loadShape, setDraws, newSet, modelRun, impactLevel: lv } = pg;
  ok(lv(9) === '' && lv(9.49) === '', 'an impact at 9 km/h gets no warning');
  ok(lv(10) === 'amber' && lv(9.5) === 'amber' && lv(14.49) === 'amber', 'an impact at 10 km/h is amber, and so is 9.5, shown as 10');
  ok(lv(15) === 'red' && lv(14.5) === 'red', 'an impact at 15 km/h is red, and so is 14.5, shown as 15');
  loadShape('example'); setDraws([3.6]); Object.assign(W, { above: 0.5, belayX: 1.5, belayZ: 0 });
  const s = modelRun(newSet(), 'braced').summary, g = s.ground_hit, v = g ? g.speed_m_s * 3.6 : NaN;
  ok(g && Math.round(v) < 10 && !g.level && !s.alerts.some((a) => a.level === 'red' || /ground/.test(a.text)) && s.climber_wall_km_h === null,
    `the climber touches down on the ground at ${v.toFixed(1)} km/h: no warning, no red, no wall impact speed`);
  loadShape('example');
}
