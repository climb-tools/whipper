/* ---------- the model: the Rust crate compiled to WebAssembly ----------
   Numbers go in and out through two buffers inside the module's memory.
   The other half of this contract is src/wasm.rs in the crate. */
const WASM_B64 = '/*__WASM__*/';
const MODEL_DT = 1e-4, SAMPLE_EVERY = 100, T_END = 2.5; // 10 ms between recorded samples
/* A long route costs more per step (more pieces of rope) and takes longer to play out (a long rope is a soft spring),
   so it gets a coarser step and more time: the step stays 30 times finer than where the peaks start to move, and the
   samples stay 10 ms apart. Up to ten points and 20 m it is the step and the 2.5 s everything was checked with.
   q.time, when given (the page's Simulation time), is the duration itself: the fall is simulated exactly that long. */
function pace(q) {
  const top = q.draws.length ? q.draws[q.draws.length - 1][1] : 0, long = q.draws.length > 10;
  return { dt: long ? 2.5e-4 : MODEL_DT, every: long ? 40 : SAMPLE_EVERY, end: q.time > 0 ? q.time : top <= 20 ? T_END : Math.min(4, Math.round((T_END + (top - 20) * 0.02) * 10) / 10) };
}
const OUT_HEADER = 27, OUT_SAMPLE = 13;
let MODEL = null, MODEL_BYTES = null;
function loadModel() {
  const bin = atob(WASM_B64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  MODEL_BYTES = bytes; // a worker makes its own instance from them
  return WebAssembly.instantiate(bytes, {}).then((m) => { MODEL = m.instance.exports; MODEL.rf_follow(0); }); // a fall ends at its duration, even while the belayer still slides
}
/* q: { time (s, the duration; leave out for the step's own), rope: 0 | 1, climberKg, belayerKg, catch: 0 braced | 1 soft | 2 hard | 3 rescue, slipN (0 = locks), above (the last bolt),
        slack, friction, exponent (how fast friction falls with load), groundFriction, drawLength,
        jumpHeight and jumpDelay (soft catch), reaction and ledge (rescue catch: seconds to react, height of the drop jumped off),
        wallDeg (the rock face for a belayer pulled into it: degrees past vertical, rising from x = 0; leave out for no wall),
        bodyK and bodyC (how the climber's and the belayer's body give in the harness, N/m and N s/m; leave out for rigid masses),
        standoff and pushOff (the climber swings: how far out from the rock their harness is, in m, and how fast they leave the wall,
        in m/s; leave standoff out and they fall straight down. Past an outline they slide down a slab; on a slab given as wallDeg nobody swings),
        slide (the friction between a sliding climber and the rock, 0.4 if left out),
        belay: [x, y, z], draws: [[x, y, z] of every bolt], lengths in m.
        wall: the rock's outline in the side view, [[x, y], ...] from the foot to the top (replaces wallDeg).
        Optional, one entry per bolt: drawLengths (each quickdraw's own length), and rock: null for a quickdraw, or
        { mu, out: [x, y, z] } where the point is no quickdraw but a place on the rock the loaded rope bends over. } */
function writeInput(q) {
  const n = 24 + 3 + 8 * q.draws.length, pc = pace(q);
  const points = q.draws.map((p, i) => {
    const rock = q.rock && q.rock[i];
    return rock ? [p[0], p[1], p[2], -1, rock.mu, rock.out[0], rock.out[1], rock.out[2]] : [p[0], p[1], p[2], q.drawLengths ? q.drawLengths[i] : q.drawLength, 0, 0, 0, 0];
  });
  const nw = q.wall ? 2 * q.wall.length : 0, wa = MODEL.rf_wall(nw); // the outline stays set until the next call; may grow the memory
  if (nw) new Float64Array(MODEL.memory.buffer, wa, nw).set(q.wall.flat());
  const at = MODEL.rf_input(n); // may grow the memory, so ask for the buffer only afterwards
  new Float64Array(MODEL.memory.buffer, at, n).set([q.rope, q.climberKg, q.belayerKg, q.catch, q.slipN, q.above, q.slack, q.friction, q.exponent,
    q.groundFriction, q.drawLength, q.jumpHeight, q.jumpDelay, q.reaction, q.ledge, pc.dt, pc.end, pc.every, q.wallDeg == null ? 90 : q.wallDeg, q.bodyK || 0, q.bodyC || 0, q.standoff == null ? -1 : q.standoff, q.pushOff || 0, q.slide == null ? 0.4 : q.slide, ...q.belay, ...points.flat()]);
}
const modelMessage = () => new TextDecoder().decode(new Uint8Array(MODEL.memory.buffer, MODEL.rf_message(), MODEL.rf_message_len()));
const modelOutput = () => new Float64Array(MODEL.memory.buffer, MODEL.rf_output(), MODEL.rf_output_len());
const modelExtra = () => Array.from(new Float64Array(MODEL.memory.buffer, MODEL.rf_extra(), MODEL.rf_extra_len()));
/* What the model makes of the drawing, without running a fall: where each quickdraw's carabiner settles under load,
   the angle the rope really turns through there (degrees), the tension ratio it can hold at 2 kN, and the lengths. */
function runRoute(q) {
  writeInput(q);
  if (MODEL.rf_route() !== 0) return { error: modelMessage() };
  const o = modelOutput(), x = modelExtra(), n = o[3], carabiners = [], turns = [], holds = [];
  for (let i = 0; i < n; i++) { const j = 5 + 5 * i; carabiners.push([o[j], o[j + 1], o[j + 2]]); turns.push(o[j + 3] * 180 / Math.PI); holds.push(o[j + 4]); }
  return { ropeOut: o[0], freeFall: o[1], startHeight: o[2], climbingDrag: o[4], carabiners, turns, holds, swings: x[0] > 0, startX: x[1], restY: x[2] > 0 ? x[3] : null }; // swings and startX: the climber swings, from their harness this far out; restY: friction holds them on the rock at this height before the rope comes tight
}
/* Runs one fall. Returns { error } if the model refuses the setup, otherwise forces in kN and lengths in m. */
function runLead(q) {
  writeInput(q);
  if (MODEL.rf_lead() !== 0) {
    return { error: modelMessage() };
  }
  const o = modelOutput(), x = modelExtra();
  const ns = o[0], nd = o[1], kN = (v) => v / 1000;
  // past an outline, the climber's way from letting go until the rope comes tight: time, out, up every 10 ms
  const fw = 4 + 5 * (nd + 1), nf = x[fw] || 0, way = (k) => Array.from({ length: nf }, (_, i) => x[fw + 1 + 3 * i + k]);
  // every recorded instant: OUT_SAMPLE numbers, then the tension in each piece of rope, belayer to climber
  const stride = OUT_SAMPLE + nd + 1;
  const col = (j, f) => { const a = new Array(ns); for (let i = 0; i < ns; i++) { const v = o[OUT_HEADER + nd + i * stride + j]; a[i] = f ? f(v) : v; } return a; };
  return {
    freeFall: o[2], impactSpeed: o[3], peakClimber: kN(o[4]), tPeak: o[5], peakBelayer: kN(o[6]), totalFall: o[7], lowest: o[8],
    belayerTravel: o[9], belayerLift: o[10], belayerAtLimit: o[11] > 0, deviceSlip: o[12], timeSlack: o[13], unsettled: o[14], ropeOut: o[15],
    groundHit: o[16] > 0 ? { t: o[17], speed: o[18] } : null, belayerHitSpeed: o[19] > 0 ? o[20] : null, belayerDragged: o[21], belayerRanIn: o[22], belayerHitWall: o[23],
    swings: o[24] > 0, wallHit: o[24] > 0 && o[26] > 0 ? { t: o[25], speed: o[26] } : null, // the climber meeting the wall on the swing
    flightT: way(0), flightX: way(1), flightY: way(2), slid: x[fw + 1 + 3 * nf] || 0, rests: x[fw + 2 + 3 * nf] > 0, // and how far they slid down the rock on the way; friction held them on it before the rope came tight
    followed: x[0] > 0, tEnd: x[1], ledge: x[2] > 0 ? x[3] : null, // simulated past its duration to follow a sliding belayer; the ground hit was on a ledge this high
    steps: Math.round(Math.max(pace(q).end, x[1] || 0) / pace(q).dt), dt: MODEL_DT * SAMPLE_EVERY,
    drawPeaks: Array.from(o.subarray(OUT_HEADER, OUT_HEADER + nd), kN),
    height: col(1), speed: col(2), climberForce: col(3, kN), belayerForce: col(4, kN), topDrawLoad: col(5, kN), belayerAlong: col(6), belayerUp: col(7), slipSeries: col(8), climberOut: col(9),
    firstAt: [col(10), col(11), col(12)], // the model's first route point (the first carabiner, unless the rope lies on rock below it): x, y, z
    pieces: Array.from({ length: nd + 1 }, (_, p) => col(OUT_SAMPLE + p, kN)),
    // each piece of rope, belayer to climber: at the climber's peak its tension (kN) and stretch (m), and the unstretched
    // rope in it (m) when the rope came tight, at that peak and at the end; only for studying the model
    atPeak: Array.from({ length: nd + 1 }, (_, p) => { const v = x.slice(4 + 5 * p, 9 + 5 * p); return { kN: kN(v[0]), stretch: v[1] * v[3], rope0: v[2], ropePeak: v[3], ropeEnd: v[4] }; }),
  };
}

/* ---------- the falls in a worker ----------
   On the page a fall is simulated in a worker of its own, so the picture never waits for one: the worker has its own
   instance of the model, made from the same bytes, with the same settings that stay between calls (rf_follow here,
   rf_wall with every fall). The page sends runLead's input and gets runLead's result back, its arrays moved, not copied.
   The worker is made from the code above (a Blob URL), so the page stays one file that also opens from disk. Where no
   worker can be made, or one fails, the falls are simulated on the page as before. Node (sweep.js, test-model.js) never
   starts one. */
const WORKER_SRC = `const MODEL_DT = ${MODEL_DT}, SAMPLE_EVERY = ${SAMPLE_EVERY}, T_END = ${T_END}, OUT_HEADER = ${OUT_HEADER}, OUT_SAMPLE = ${OUT_SAMPLE};
let MODEL = null;
${pace}
${writeInput}
${runLead}
const modelMessage = ${modelMessage}, modelOutput = ${modelOutput}, modelExtra = ${modelExtra};
const typed = (v, moved) => (!Array.isArray(v) ? v : typeof v[0] === 'number' ? (moved.push((v = Float64Array.from(v)).buffer), v) : v.map((x) => typed(x, moved)));
onmessage = (e) => {
  const d = e.data;
  if (d.bytes) { WebAssembly.instantiate(d.bytes, {}).then((m) => { MODEL = m.instance.exports; MODEL.rf_follow(0); postMessage({ ready: true }); }); return; }
  let r; try { r = runLead(d.q); } catch (err) { postMessage({ id: d.id, failed: true }); return; }
  const moved = [], out = {};
  for (const k in r) out[k] = typed(r[k], moved);
  postMessage({ id: d.id, r: out }, moved);
};`;
let WORKER = null, leadN = 0;
const LEADS = new Map(); // what was sent to the worker and not yet answered: id -> { q, done }
const untyped = (v) => (v instanceof Float64Array ? Array.from(v) : Array.isArray(v) ? v.map(untyped) : v);
function startWorker() {
  let w, url;
  const fail = () => { if (w) w.terminate(); WORKER = null; LEADS.forEach((j) => j.done(runLead(j.q))); LEADS.clear(); }; // the falls on their way are simulated here
  try {
    url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    w = new Worker(url);
  } catch (_) { return; }
  w.onmessage = (e) => {
    const d = e.data;
    if (d.ready) { URL.revokeObjectURL(url); WORKER = w; return; }
    const j = LEADS.get(d.id); if (!j) return;
    if (d.failed) { fail(); return; }
    LEADS.delete(d.id);
    const r = {}; for (const k in d.r) r[k] = untyped(d.r[k]);
    j.done(r);
  };
  w.onerror = fail;
  w.postMessage({ bytes: MODEL_BYTES });
}
/* runLead, in the worker: a promise of the same result */
function runLeadOff(q) {
  return new Promise((done) => { const id = ++leadN; LEADS.set(id, { q, done }); WORKER.postMessage({ id, q }); });
}
