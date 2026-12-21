// Rope on rock: what the rock under the rope does to a fall, on walls made for it.
//   node tests/web/friction-study.js      everything (a few seconds)
//   node tests/web/friction-study.js quick the cases on limestone only, no sensitivity
// It runs the page's own code (web/src/0_model.js, 0_wall.js, 1_core.js through pagecore.js) on the built
// out/whipper.wasm. The model finds where the rope lies on the rock and how hard the rock holds it there: a place
// holds with the rock's coefficient x (effective radius / 0.05 m)^0.22, the radius from the length of rope on rock
// (ROCK_ROUNDING in src/lead.rs). SHARP below is what the same turn would hold over one sharp edge, with the rock's
// own coefficient: the model's law before the rope's length on the rock counted.
// 70 kg climber on a 70 kg belayer, the page's other defaults, static and soft catch.
// Slip: rope that slid through each quickdraw toward the climber (negative: toward the belayer), by the climber's peak
// and by the end of the fall; it is worked out from the rope each piece holds, which the engine reports (rf_extra).
/* The walls and the running, also used by sweep.js for its checks. pg: the page, from pagecore.js. */
function setup(pg) {
  const { W, ROCKS, DERIVED } = pg;
  const rad = (d) => d * Math.PI / 180;

  /* ---------- walls ---------- */
  const ANG = 10, H = 25, L = H / Math.cos(rad(ANG)), U = [Math.sin(rad(ANG)), Math.cos(rad(ANG))], N = [U[1], -U[0]];
  const P = (s, v) => [s * U[0] + (v || 0) * N[0], s * U[1] + (v || 0) * N[1]]; // the example wall: s along it, v out of it
  const bump = (c, prof) => [[0, 0], ...prof.map(([du, v]) => P(c + du, v)), P(L)];
  const sharp = (h, b) => [[-b, 0], [0, h], [b, 0]];
  // a bulge b either side of c, h high, its crown an arc through the top drawn with n kinks spread over S (beta: half the arc's angle)
  const crown = (h, b, S, n, beta) => { beta = beta || Math.atan(h / b); const R = S / (2 * beta), o = [[-b, 0]]; for (let i = 0; i < n; i++) { const t = -beta + 2 * beta * i / (n - 1); o.push([R * Math.sin(t), h - R + R * Math.cos(t)]); } o.push([b, 0]); return o; };
  // a corner of an outline rounded by an arc of radius R drawn with n kinks
  const roundCorner = (ctrl, j, R, n) => {
    const a = ctrl[j - 1], c = ctrl[j], b = ctrl[j + 1], u0 = norm2([c[0] - a[0], c[1] - a[1]]), u1 = norm2([b[0] - c[0], b[1] - c[1]]);
    const turn = Math.acos(u0[0] * u1[0] + u0[1] * u1[1]), t = R * Math.tan(turn / 2), p0 = [c[0] - u0[0] * t, c[1] - u0[1] * t], into = [-u0[1], u0[0]]; // the arc's centre lies in the rock
    const ctr = [p0[0] + into[0] * R, p0[1] + into[1] * R], a0 = Math.atan2(p0[1] - ctr[1], p0[0] - ctr[0]), pts = [];
    for (let i = 0; i < n; i++) { const g = a0 + turn * i / (n - 1); pts.push([ctr[0] + R * Math.cos(g), ctr[1] + R * Math.sin(g)]); }
    return ctrl.slice(0, j).concat(pts, ctrl.slice(j + 1));
  };
  function norm2(v) { const l = Math.hypot(v[0], v[1]); return [v[0] / l, v[1] / l]; }
  const D4 = [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 17.3, 19.3, 21.3]; // the example's quickdraws without the one at 15.3: 4 m free for a bulge
  const BUMP = 15.3, BH = 0.8, BB = 1.5;
  const roof = pg.SHAPES.roof(), lip = pg.SHAPES.lip();
  /* A case: the outline, the quickdraws as points in the side view (each is put on the outline where it is nearest, so a
     rounded corner moves nobody), the climber's height above the last bolt. */
  const onLine = (ss) => ss.map((s) => P(s));
  const CASES = [
    { id: '1', name: 'Straight wall, no contact', ctrl: [[0, 0], P(L)], draws: onLine(D4) },
    { id: '2', name: 'Bulge 0.8 m high, 3 m wide, between the quickdraws at 13.3 and 17.3 m, drawn as one sharp kink', ctrl: bump(BUMP, sharp(BH, BB)), draws: onLine(D4) },
    { id: '3a', name: 'The same bulge, its crown round: 3 kinks over 0.55 m', ctrl: bump(BUMP, crown(BH, BB, 0.55, 3)), draws: onLine(D4) },
    { id: '3b', name: 'The same bulge, its crown round: 6 kinks over 0.55 m', ctrl: bump(BUMP, crown(BH, BB, 0.55, 6)), draws: onLine(D4) },
    { id: '3c', name: 'The same bulge, its crown round: 3 kinks over 2 m', ctrl: bump(BUMP, crown(BH, BB, 2, 3)), draws: onLine(D4) },
    { id: '3d', name: 'The same bulge, its crown round: 6 kinks over 2 m', ctrl: bump(BUMP, crown(BH, BB, 2, 6)), draws: onLine(D4) },
    { id: '4', name: 'shape=roof: level roof 2 m deep at 16 m, quickdraws below and above the lip', ctrl: roof, shape: 'roof' },
    { id: '4b', name: 'shape=lip: the lip hangs 0.8 m, a quickdraw on its inside face', ctrl: lip, shape: 'lip' },
    { id: '4c', name: 'shape=lip without the quickdraw on the lip: under the roof, then the headwall', ctrl: lip, drawsFn: () => { const pg2 = pg.makeProf(lip); return [3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3, 19.3, 21.3].map((s) => pg.at(pg2, s).p); } },
    { id: '5', name: 'The roof of 4 with its lip rounded: 5 kinks on a 0.3 m radius', ctrl: roundCorner(roof, 2, 0.3, 5), drawsFn: () => EX(roof) },
    { id: '6', name: 'The roof, quickdraws only below it, climber 3 m above the last, over the lip', ctrl: roof, drawsFn: () => EX(roof).slice(0, 7), above: 3 },
    { id: '7', name: 'shape=ledge: a ledge 1 m deep at 8 m between two quickdraws', ctrl: pg.SHAPES.ledge(), shape: 'ledge' },
    { id: '8', name: 'shape=tall: 60 m, two roofs, two contacts', ctrl: pg.SHAPES.tall(), shape: 'tall' },
    { id: '9', name: 'Long gentle bulge: crown 2 m long drawn with 6 kinks, the rope turns about 12°', ctrl: bump(BUMP, crown(0.42, BB, 2, 6, 0.105)), draws: onLine(D4) },
  ];
  function EX(ctrl) { const prof = pg.makeProf(ctrl); return pg.fitDraws([3.3, 5.3, 7.3, 9.3, 11.3, 13.3, 15.3, 17.3, 19.3, 21.3], prof).map((s) => pg.at(prof, s).p); }

  /* ---------- running ---------- */
  function place(cs, edit) {
    if (cs.shape) pg.loadShape(cs.shape);
    W.ctrl = cs.ctrl.map((p) => p.slice()); if (edit && edit.ctrl) W.ctrl = edit.ctrl(W.ctrl);
    const prof = pg.wprof(W.ctrl);
    if (!cs.shape) pg.setDraws((cs.drawsFn ? cs.drawsFn() : cs.draws).map((p) => pg.nearest(prof, p, (a) => a >= -80).s));
    if (edit && edit.draws) W.draws = edit.draws(W.draws.slice());
    Object.assign(W, { above: cs.above || 1.5, belayX: 1.5, belayZ: 0 });
    const bad = pg.validate(W.ctrl); if (bad) throw new Error(cs.id + ': the wall is refused: ' + bad);
  }
  function simulate(cs, opt) {
    opt = opt || {};
    const rock = opt.rock || 'limestone', scale = opt.muScale || 1, saved = ROCKS.map((r) => r.mu);
    ROCKS.forEach((r) => { r.mu *= scale; }); DERIVED.clear();
    try {
      place(cs, opt.edit);
      const set = pg.newSet(); set.rock = rock;
      const D = pg.derive(W, set), falls = {};
      for (const kind of opt.catches || ['braced', 'soft']) falls[kind] = pg.modelRun(set, kind);
      return { D, falls, mu: pg.rockById(rock).mu };
    } finally { ROCKS.forEach((r, i) => { r.mu = saved[i]; }); DERIVED.clear(); }
  }
  const byId = (id) => CASES.find((c) => c.id === id);
  // small changes: a kink moved out of the wall by dv m, a quickdraw moved along it by ds m, a kink put on the straight rock
  const moveKink = (j, dv) => ({ ctrl: (c) => { const q = c.map((p) => p.slice()); q[j] = [q[j][0] + N[0] * dv, q[j][1] + N[1] * dv]; return q; } });
  const moveDraw = (i, ds) => ({ draws: (d) => { d[i] += ds; return d; } });
  const addKink = (a, b, u) => ({ ctrl: (c) => { const q = c.map((p) => p.slice()); q.splice(b, 0, [q[a][0] + (q[b][0] - q[a][0]) * u, q[a][1] + (q[b][1] - q[a][1]) * u]); return q; } });
  // rope slid through quickdraw k (counted from 1, the belay device is 0) toward the climber: the growth of every piece above it
  const slipAt = (pieces, k, when) => pieces.slice(k).reduce((a, p) => a + p[when] - p.rope0, 0);
  // what a turn of `deg` degrees holds over one sharp edge of rock with coefficient mu, at 2 kN
  const sharpHold = (mu, deg) => Math.pow(1 + pg.EXPONENT * mu * deg * Math.PI / 180, 1 / pg.EXPONENT);
  return { CASES, byId, simulate, N, moveKink, moveDraw, addKink, slipAt, sharpHold };
}
module.exports = { setup };
if (require.main === module) require('./pagecore')().then((pg) => {
  const quick = process.argv.includes('quick'), { ROCKS } = pg, { CASES, byId, simulate, moveKink, moveDraw, addKink, slipAt, sharpHold } = setup(pg);
  const f = (v, d) => (v == null || !Number.isFinite(v) ? '—' : v.toFixed(d == null ? 2 : d)), pad = (s, n) => String(s).padEnd(n);
  const place = (D, c, n) => {
    const ks = c.idx.map((i) => D.rocks[i]), ys = ks.map((k) => k.p3[1]);
    return `R${n + 1} above ${c.after < 0 ? 'the belayer' : 'Q' + (c.after + 1)}, ${f(Math.min(...ys), 1)}${ks.length > 1 ? '–' + f(Math.max(...ys), 1) : ''} m up, ${ks.length} edge${ks.length > 1 ? 's' : ''}: turn ${f(c.turn, 1)}°, L ${f(c.len)} m`;
  };
  const ROWS = [['fall distance m', (s) => s.total_fall_m], ['climber peak kN', (s) => s.peak_climber_kN], ['belayer peak kN', (s) => s.peak_belayer_kN],
    ['last quickdraw kN', (s) => s.peak_top_draw_kN], ['belayer lift m', (s) => s.belayer_lift_m], ['rope paid out m', (s) => s.rope_out_m]];
  const STATS = { worstHold: null, lessThanSharp: [], unsettled: 0, falls: 0 };
  function note(r, label) {
    for (const kind in r.falls) { STATS.falls++; STATS.unsettled += r.falls[kind].raw ? r.falls[kind].raw.unsettled : 0; }
    r.D.contacts.forEach((c, i) => {
      if (!STATS.worstHold || c.hold > STATS.worstHold.hold) STATS.worstHold = { hold: c.hold, mu: c.mu, turn: c.turn, label };
      if (c.mu < r.mu - 1e-9 || c.hold < sharpHold(r.mu, c.turn) - 1e-3) STATS.lessThanSharp.push(label + ' R' + (i + 1));
    });
  }

  /* ---------- one case ---------- */
  function report(cs, rock, full) {
    const r = simulate(cs, { rock }), D = r.D;
    note(r, cs.id + ' ' + rock);
    console.log(`\n== ${cs.id}. ${cs.name} — ${rock}${full ? '' : ' (summary)'}`);
    if (!D.contacts.length) console.log('  rope on rock as the rope comes tight: none');
    D.contacts.forEach((c, i) => { const sh = sharpHold(r.mu, c.turn); console.log(`  ${place(D, c, i)};  mu ${f(r.mu, 3)} → ${f(c.mu, 3)}, holds at 2 kN ${f(c.hold, 3)} (sharp ${f(sh, 3)}; ${Math.round((1 - 1 / c.hold) * 100)} % of the pull, sharp ${Math.round((1 - 1 / sh) * 100)} %)`); });
    console.log('  ' + pad('', 22) + pad('static', 12) + 'soft');
    for (const [label, get] of ROWS) console.log('  ' + pad(label, 22) + pad(f(get(r.falls.braced.summary)), 12) + f(get(r.falls.soft.summary)));
    console.log('  ' + pad('unsettled steps', 22) + r.falls.braced.raw.unsettled + '/' + r.falls.soft.raw.unsettled);
    for (const kind of ['braced', 'soft']) {
      const loads = r.falls[kind].raw.rockLoads;
      console.log(`  ${kind === 'braced' ? 'static' : 'soft'} catch, the most the rope pressed on the rock: ` + (loads.length ? pg.rockPlaces(loads).map((c) => `${c.after < 0 ? 'above the belayer' : c.after + 1 === D.C3.length ? 'above the last quickdraw' : 'above Q' + (c.after + 1)} ${f(Math.max(...c.idx.map((i) => loads[i].kN)))} kN`).join(', ') : 'nowhere'));
      if (!full) continue;
      const at = r.falls[kind].raw.atPeak, np = at.length;
      console.log('    ' + pad('piece', 15) + pad('tension kN', 12) + pad('stretch cm', 12) + pad('| quickdraw', 13) + pad('slip by peak cm', 17) + 'slip by end cm');
      for (let i = 0; i < np; i++) {
        if (np > 14 && i > 1 && i < np - 2 && !D.contacts.some((c) => Math.abs(c.after + 1 - i) <= 1)) continue;
        const lo = i ? 'Q' + i : 'belayer', hi = i < np - 1 ? 'Q' + (i + 1) : 'climber', on = D.contacts.some((c) => c.after + 1 === i) ? ' on rock' : '';
        console.log('    ' + pad(lo + '–' + hi + on, 15) + pad(f(at[i].kN), 12) + pad(f(at[i].stretch * 100, 1), 12) + (i < np - 1 ? `| ${pad('Q' + (i + 1), 10)} ${pad(f(slipAt(at, i + 1, 'ropePeak') * 100, 1), 17)}${f(slipAt(at, i + 1, 'ropeEnd') * 100, 1)}` : ''));
      }
    }
    return r;
  }

  console.log(`Rope on rock. Exponent ${pg.EXPONENT}; rocks ${ROCKS.map((r) => r.id + ' ' + r.mu).join(', ')}.`);
  const results = {};
  for (const cs of CASES) results[cs.id] = report(cs, 'limestone', true);
  console.log('\n--- 2 against 1: what the sharp bulge alone does');
  for (const kind of ['braced', 'soft']) { const a = results['1'].falls[kind].summary, b = results['2'].falls[kind].summary; console.log(`  ${kind === 'braced' ? 'static' : 'soft  '}  ` + ROWS.map(([l, g]) => `${l.replace(/ (kN|m)$/, '')} ${f(g(a))} → ${f(g(b))}`).join(', ')); }
  if (!quick) {
    console.log('\n--- 10. The same cases on granite');
    for (const cs of CASES) report(cs, 'granite', false);
  }

  /* ---------- does anything jump? ---------- */
  console.log('\n--- Small changes must change the results a little, not jump (limestone, static catch)');
  const line = (label, r) => {
    const D = r.D, s = r.falls.braced.summary, cs = D.contacts.map((c) => `${f(c.turn, 1)}° L ${f(c.len)} mu ${f(c.mu, 3)} hold ${f(c.hold, 3)}`).join(' + ') || 'no contact';
    return '  ' + pad(label, 26) + pad(cs, 58) + `climber ${f(s.peak_climber_kN)} belayer ${f(s.peak_belayer_kN)} fall ${f(s.total_fall_m)} uns ${r.falls.braced.raw.unsettled}`;
  };
  const one = (cs, edit) => simulate(cs, { edit, catches: ['braced'] });
  for (const [id, j, what] of [['2', 2, 'the sharp tip'], ['3a', 3, 'the middle kink of 3'], ['3b', 4, 'the 3rd of 6 kinks'], ['3d', 2, 'the 1st of 6 kinks'], ['9', 3, 'the 2nd of 6 gentle kinks']]) {
    console.log(`  ${id}: ${what} moved out of the wall, in 1 cm steps`);
    for (let dv = -3; dv <= 3; dv++) console.log(line(`${dv > 0 ? '+' : ''}${dv} cm`, one(byId(id), moveKink(j, dv / 100))));
  }
  for (const [id, i, what] of [['3d', 6, 'the quickdraw above the bulge'], ['3b', 5, 'the quickdraw below the bulge'], ['4', 7, 'the quickdraw under the roof'], ['4c', 6, 'the quickdraw under the roof']]) {
    console.log(`  ${id}: ${what} moved along the wall, in 5 cm steps`);
    for (let ds = -25; ds <= 25; ds += 5) console.log(line(`${ds > 0 ? '+' : ''}${ds} cm`, one(byId(id), moveDraw(i, ds / 100))));
  }
  console.log('  A kink that does not bend the wall must change next to nothing:');
  for (const [id, a, u, what] of [['3d', 3, 0.5, 'between two touched kinks of the crown'], ['3a', 2, 0.5, 'between the first two kinks of the crown'], ['4', 1, 0.5, 'on the wall below the roof'], ['4', 2, 0.6, 'under the roof'], ['9', 4, 0.5, 'on the gentle crown']]) {
    const base = one(byId(id)), more = one(byId(id), addKink(a, a + 1, u)), sb = base.falls.braced.summary, sm = more.falls.braced.summary;
    const same = Math.abs(sb.peak_climber_kN - sm.peak_climber_kN) < 1e-3 && Math.abs(sb.total_fall_m - sm.total_fall_m) < 1e-3 && base.D.contacts.length === more.D.contacts.length;
    console.log(`    ${id}, ${what}: ${same ? 'the same' : 'CHANGED'}`); console.log('  ' + line('without', base)); console.log('  ' + line('with', more));
  }

  if (!quick) {
    console.log('\n--- Sensitivity to the rock\'s coefficient (limestone; static / soft)');
    for (const id of ['3b', '3d', '4', '9']) {
      console.log(`  ${id}. ${byId(id).name}`);
      for (const [label, opt] of [['rock mu as it is', {}], ['rock mu ×1.5', { muScale: 1.5 }], ['rock mu ×2', { muScale: 2 }]]) {
        const r = simulate(byId(id), opt), b = r.falls.braced.summary, s = r.falls.soft.summary, cs = r.D.contacts.map((c) => `mu ${f(c.mu, 3)} hold ${f(c.hold, 3)}`).join(' + ');
        const pieces = r.falls.braced.raw.atPeak, k = r.D.contacts.length ? r.D.contacts[0].after + 1 : -1;
        note(r, id + ' ' + label);
        console.log('    ' + pad(label, 20) + pad(cs, 40) + `climber ${f(b.peak_climber_kN)}/${f(s.peak_climber_kN)} belayer ${f(b.peak_belayer_kN)}/${f(s.peak_belayer_kN)} fall ${f(b.total_fall_m)}/${f(s.total_fall_m)} slip at the quickdraw below the rock ${k > 0 ? f(slipAt(pieces, k, 'ropeEnd') * 100, 1) + ' cm' : '—'}`);
      }
    }
  }
  console.log(`\n--- Checks: ${STATS.falls} falls. Unsettled steps in all of them: ${STATS.unsettled}. Places that hold less than one sharp edge would: ${STATS.lessThanSharp.length ? STATS.lessThanSharp.join(', ') : 'none'}.`);
  if (STATS.worstHold) console.log(`  Largest hold of any place at 2 kN: ${f(STATS.worstHold.hold, 3)} (mu ${f(STATS.worstHold.mu, 3)}, turn ${f(STATS.worstHold.turn, 1)}°, ${STATS.worstHold.label}).`);
});
