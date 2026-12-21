/* ---------- the model: the Rust crate compiled to WebAssembly ----------
   Numbers go in and out through two buffers inside the module's memory.
   The other half of this contract is src/wasm.rs in the crate. */
const WASM_B64 = '/*__WASM__*/';
const MODEL_DT = 5e-4, SAMPLE_EVERY = 20, T_END = 2.5; // 10 ms between recorded samples
/* The step: 0.5 ms. Against a step of 0.01 ms, over the fuzz's setups, the climber's peak force is off by 0.004 % in the
   middle fall and by 0.2 % in the worst of a hundred, and the fall's length by under 4 mm; a fall takes a third of the
   time it takes at 0.1 ms. q.time is the duration (the page's Simulation time); left out, it is T_END, the 2.5 s
   everything was checked with. */
function pace(q) {
  return { dt: MODEL_DT, every: SAMPLE_EVERY, end: q.time > 0 ? q.time : T_END };
}
const OUT_HEADER = 26, OUT_SAMPLE = 10;
let MODEL = null, MODEL_BYTES = null;
function loadModel() {
  const bin = atob(WASM_B64), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  MODEL_BYTES = bytes; // a worker makes its own instance from them
  return WebAssembly.instantiate(bytes, {}).then((m) => { MODEL = m.instance.exports; });
}
/* q: { time (s, the duration; leave out for the step's own), rope: 0 | 1, climberKg, belayerKg, catch: 0 braced (also anchored, with tether) | 1 soft | 2 hard | 3 rescue, slipN (0 = locks), above (the last bolt),
        slack, friction, exponent (how fast friction falls with load), groundFriction, drawLength,
        jumpHeight and jumpDelay (soft catch), reaction and ledge (rescue catch: seconds to react, height of the drop jumped off),
        wallDeg (the rock face for a belayer pulled into it: degrees past vertical, rising from x = 0; leave out for no wall),
        bodyK and bodyC (how the climber's and the belayer's body give in the harness, N/m and N s/m; leave out for rigid masses),
        standoff and pushOff (the climber swings: how far out from the rock their harness is, in m, and how fast they leave the wall,
        in m/s; leave standoff out and they fall straight down. Past an outline they slide down a slab; on a slab given as wallDeg nobody swings),
        slide (the friction between a sliding climber and the rock, 0.4 if left out),
        tether (anchored catch: how far the belayer can move from where they stood before a ground anchor holds them, m; leave out for none),
        belay: [x, y, z], draws: [[x, y, z] of every bolt], lengths in m.
        wall: the rock's outline in the side view, [[x, y], ...] from the foot to the top (replaces wallDeg).
        Optional, one entry per bolt: drawLengths (each quickdraw's own length), and rock: null for a quickdraw, or
        { mu, out: [x, y, z] } where the point is no quickdraw but a place on the rock the loaded rope bends over. } */
function writeInput(q) {
  const n = 26 + 3 + 8 * q.draws.length, pc = pace(q);
  const points = q.draws.map((p, i) => {
    const rock = q.rock && q.rock[i];
    return rock ? [p[0], p[1], p[2], -1, rock.mu, rock.out[0], rock.out[1], rock.out[2]] : [p[0], p[1], p[2], q.drawLengths ? q.drawLengths[i] : q.drawLength, 0, 0, 0, 0];
  });
  const nw = q.wall ? 2 * q.wall.length : 0, wa = MODEL.rf_wall(nw); // the outline stays set until the next call; may grow the memory
  if (nw) new Float64Array(MODEL.memory.buffer, wa, nw).set(q.wall.flat());
  const at = MODEL.rf_input(n); // may grow the memory, so ask for the buffer only afterwards
  new Float64Array(MODEL.memory.buffer, at, n).set([q.rope, q.climberKg, q.belayerKg, q.catch, q.slipN, q.above, q.slack, q.friction, q.exponent,
    q.groundFriction, q.drawLength, q.jumpHeight, q.jumpDelay, q.reaction, q.ledge, pc.dt, pc.end, pc.every, q.wallDeg == null ? 90 : q.wallDeg, q.bodyK || 0, q.bodyC || 0, q.standoff == null ? -1 : q.standoff, q.pushOff || 0, q.slide == null ? 0.4 : q.slide, q.tether || 0, q.rockMu == null ? 0.3 : q.rockMu, ...q.belay, ...points.flat()]);
}
const modelMessage = () => new TextDecoder().decode(new Uint8Array(MODEL.memory.buffer, MODEL.rf_message(), MODEL.rf_message_len()));
const modelOutput = () => new Float64Array(MODEL.memory.buffer, MODEL.rf_output(), MODEL.rf_output_len());
const modelExtra = () => Array.from(new Float64Array(MODEL.memory.buffer, MODEL.rf_extra(), MODEL.rf_extra_len()));
/* What the model makes of the drawing, without running a fall: where each quickdraw's carabiner settles under load,
   the angle the rope really turns through there (degrees), the tension ratio it can hold at 2 kN, and the lengths.
   rock: every edge of the wall's outline the loaded rope lies on, from the belayer's end: j, which point of the outline;
   p3, where; before, the quickdraw the rope comes to next (as many as there are: the climber); its turn there (degrees)
   and the ratio it holds at 2 kN; mu and len, the friction coefficient and the length of rope on rock (m) of the place
   it is part of; place, that place (edges with rock under the rope all the way between them are one). */
function runRoute(q) {
  writeInput(q);
  if (MODEL.rf_route() !== 0) return { error: modelMessage() };
  const o = modelOutput(), x = modelExtra(), n = o[3], carabiners = [], turns = [], holds = [];
  for (let i = 0; i < n; i++) { const j = 5 + 5 * i; carabiners.push([o[j], o[j + 1], o[j + 2]]); turns.push(o[j + 3] * 180 / Math.PI); holds.push(o[j + 4]); }
  const rock = Array.from({ length: x[4] || 0 }, (_, i) => { const v = x.slice(5 + 10 * i, 15 + 10 * i); return { j: v[0], p3: [v[1], v[2], v[3]], before: v[4], turn: v[5] * 180 / Math.PI, hold: v[6], mu: v[7], len: v[8], place: v[9] }; });
  return { ropeOut: o[0], freeFall: o[1], climbingDrag: o[4], carabiners, turns, holds, rock, swings: x[0] > 0, startX: x[1], restY: x[2] > 0 ? x[3] : null }; // swings and startX: the climber swings, from their harness this far out; restY: friction holds them on the rock at this height before the rope comes tight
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
  // every recorded instant: OUT_SAMPLE numbers, the tension in each piece of rope, belayer to climber, and where each point is
  const stride = OUT_SAMPLE + 4 * nd + 1;
  // the rope on the rock of the outline: the most each edge had to hold, and the rope's way at every recorded instant
  let xk = fw + 3 + 3 * nf;
  const rockLoads = Array.from({ length: x[xk++] || 0 }, () => { const v = x.slice(xk, xk += 8); return { j: v[0], p3: [v[1], v[2], v[3]], before: v[4], kN: kN(v[5]), turn: v[6] * 180 / Math.PI, place: v[7] }; });
  const ways = Array.from({ length: xk < x.length ? ns : 0 }, () => { const c = x[xk++] || 0; return x.slice(xk, xk += 2 * c); });
  const col = (j, f) => { const a = new Array(ns); for (let i = 0; i < ns; i++) { const v = o[OUT_HEADER + nd + i * stride + j]; a[i] = f ? f(v) : v; } return a; };
  return {
    freeFall: o[2], impactSpeed: o[3], peakClimber: kN(o[4]), tPeak: o[5], peakBelayer: kN(o[6]), totalFall: o[7], lowest: o[8],
    belayerTravel: o[9], belayerLift: o[10], deviceSlip: o[12], unsettled: o[14], ropeOut: o[15],
    groundHit: o[16] > 0 ? { t: o[17], speed: o[18] } : null, belayerHitSpeed: o[19] > 0 ? o[20] : null, belayerDragged: o[21], belayerHitWall: o[22],
    swings: o[23] > 0, wallHit: o[23] > 0 && o[25] > 0 ? { t: o[24], speed: o[25] } : null, // the climber meeting the wall on the swing
    flightT: way(0), flightX: way(1), flightY: way(2), slid: x[fw + 1 + 3 * nf] || 0, rests: x[fw + 2 + 3 * nf] > 0, // and how far they slid down the rock on the way; friction held them on it before the rope came tight
    groundLedge: x[2] > 0 ? x[3] : null, // the ground hit was on a ledge this high
    steps: Math.round(pace(q).end / pace(q).dt), dt: MODEL_DT * SAMPLE_EVERY,
    drawPeaks: Array.from(o.subarray(OUT_HEADER, OUT_HEADER + nd), kN),
    height: col(1), speed: col(2), climberForce: col(3, kN), belayerForce: col(4, kN), topDrawLoad: col(5, kN), belayerAlong: col(6), belayerUp: col(7), slipSeries: col(8), climberOut: col(9),
    // where each point of the route is, from the bottom: x, y, z. The quickdraws' carabiners swing under load; a belayer
    // pulled into the first pushes it up the rope; rock stays put
    pointsAt: Array.from({ length: nd }, (_, p) => [0, 1, 2].map((d) => col(OUT_SAMPLE + nd + 1 + 3 * p + d))),
    pieces: Array.from({ length: nd + 1 }, (_, p) => col(OUT_SAMPLE + p, kN)),
    // rockLoads: every edge of the outline the rope lay on in the fall, from the belayer's end, as runRoute's rock, with
    // kN, the most the rope pressed on it. ways: at each instant, what the rope runs through and over from the belayer
    // to the climber, two numbers each: which (a quickdraw's number from 0; an edge of the outline as -1 - its point),
    // and how far sideways along the wall the rope is there
    rockLoads, ways,
    // each piece of rope, belayer to climber: at the climber's peak its tension (kN) and stretch (m), and the unstretched
    // rope in it (m) when the rope came tight, at that peak and at the end; only for studying the model
    atPeak: Array.from({ length: nd + 1 }, (_, p) => { const v = x.slice(4 + 5 * p, 9 + 5 * p); return { kN: kN(v[0]), stretch: v[1] * v[3], rope0: v[2], ropePeak: v[3], ropeEnd: v[4] }; }),
  };
}

/* ---------- the falls in a worker ----------
   On the page a fall is simulated in a worker of its own, so the picture never waits for one: the worker has its own
   instance of the model, made from the same bytes. The page sends runLead's input (the wall's outline with it)
   and gets runLead's result back, its arrays moved, not copied. The worker is made from the code above (a Blob URL), so
   the page stays one file that also opens from disk. Where no worker can be made, or one fails, the falls are simulated
   on the page. Node (sweep.js, test-model.js) never starts one. */
const WORKER_SRC = `const MODEL_DT = ${MODEL_DT}, SAMPLE_EVERY = ${SAMPLE_EVERY}, T_END = ${T_END}, OUT_HEADER = ${OUT_HEADER}, OUT_SAMPLE = ${OUT_SAMPLE};
let MODEL = null;
${pace}
${writeInput}
${runLead}
const modelMessage = ${modelMessage}, modelOutput = ${modelOutput}, modelExtra = ${modelExtra};
const typed = (v, moved) => (!Array.isArray(v) ? v : typeof v[0] === 'number' ? (moved.push((v = Float64Array.from(v)).buffer), v) : v.map((x) => typed(x, moved)));
onmessage = (e) => {
  const d = e.data;
  if (d.bytes) { WebAssembly.instantiate(d.bytes, {}).then((m) => { MODEL = m.instance.exports; postMessage({ ready: true }); }); return; }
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
