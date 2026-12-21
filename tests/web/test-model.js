// Runs the WebAssembly build under Node through the page's own model code and checks it against the native program:
// the same falls must agree to the native program's printed decimals. Exits 1 on a disagreement.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '../..');
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
// a number the native program prints, by the pattern around it; NaN (and a failed check) when it is not there
const read = (text, re) => { const m = text.match(re); return m ? +m[1] : NaN; };
// wasm and native agree to the native program's decimals (d), with room for its rounding
// (a tenth of the last decimal more: a number that happens to end in a 5 rounds either way)
const agree = (what, wasm, native, d) => check(Math.abs(wasm - native) <= 0.6 * 10 ** -d, `${what}: wasm ${wasm.toFixed(3)}, native ${native}`);
require('./pagecore')({ model: true }).then((api) => {
  const draws = [0, 0.2, -0.1, 0.25, 0, 0.15].map((x, i) => [x, 3 + 2 * i, i % 2 ? 0.4 : -0.3]);
  const q = { rope: 0, climberKg: 80, belayerKg: 80, catch: 0, slipN: 0, above: 1.5, slack: 0.5, friction: 0.17, exponent: 1 / 3, groundFriction: 0.6, drawLength: 0.25, jumpHeight: 0.5, jumpDelay: 0, reaction: 0.3, ledge: 0, wallDeg: 0, bodyK: 8000, bodyC: 800, belay: [1, 1, 0.5], draws };
  const t0 = process.hrtime.bigint(); let r;
  for (let i = 0; i < 20; i++) r = api.runLead(q);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 20;
  const args = ['lead', '--climber', '80', '--belayer', '80', '--belay', '1,1,0.5', '--above', '1.5', '--slack', '0.5', '--duration', '2.5', '--wall', '0'];
  draws.forEach((d) => args.push('--draw', d.join(',')));
  const native = execFileSync(path.join(root, 'target/release/whipper'), args, { encoding: 'utf8' });
  console.log(native.trim());
  const wasm = fs.readFileSync(path.join(root, 'out/whipper.wasm'));
  console.log('wasm: climber %s kN, belayer %s kN, last quickdraw %s kN, fall %s m, lowest %s m, %s ms per fall',
    r.peakClimber.toFixed(3), r.peakBelayer.toFixed(3), r.drawPeaks[5].toFixed(3), r.totalFall.toFixed(3), r.lowest.toFixed(3), ms.toFixed(1));
  agree('peak on the climber, kN', r.peakClimber, read(native, /climber\s+([\d.]+) kN peak/), 2);
  agree('peak on the belayer, kN', r.peakBelayer, read(native, /belayer\s+([\d.]+) kN peak/), 2);
  agree('peak on the last quickdraw, kN', r.drawPeaks[5], read(native, /quickdraws\s+(?:[\d.]+\s+){5}([\d.]+) kN/), 2);
  agree('fall, m', r.totalFall, read(native, /total fall\s+([\d.]+) m/), 2);
  agree('lowest point, m', r.lowest, read(native, /lowest point ([\d.]+) m/), 2);
  agree('free fall, m', r.freeFall, read(native, /free fall\s+([\d.]+) m/), 2);
  check(WebAssembly.Module.imports(new WebAssembly.Module(wasm)).length === 0, 'the wasm imports nothing');
  const rt = api.runRoute(q);
  console.log('route: rope out %s m, free fall %s m, turns %s deg, leader drag x%s', rt.ropeOut.toFixed(2), rt.freeFall.toFixed(2), rt.turns.map((a) => a.toFixed(0)).join(' '), rt.climbingDrag.toFixed(2));
  agree('route: rope out, m', rt.ropeOut, read(native, /([\d.]+) m of rope out/), 1);
  agree('route: free fall, m', rt.freeFall, read(native, /free fall\s+([\d.]+) m/), 2);
  // the same fall with a climber who swings: 0.3 m out from the rock, leaving it at 1 m/s
  const qs = Object.assign({}, q, { standoff: 0.3, pushOff: 1 });
  const t1 = process.hrtime.bigint(); let rs;
  for (let i = 0; i < 20; i++) rs = api.runLead(qs);
  const msSwing = Number(process.hrtime.bigint() - t1) / 1e6 / 20;
  const nativeSwing = execFileSync(path.join(root, 'target/release/whipper'), args.concat('--push-off', '1'), { encoding: 'utf8' });
  console.log(nativeSwing.split('\n').filter((l) => /climber  |total fall|into the wall/.test(l)).join('\n'));
  console.log('wasm, swinging: climber %s kN, fall %s m, into the wall at %s m/s after %s s, climber ends %s m out, %s ms per fall',
    rs.peakClimber.toFixed(3), rs.totalFall.toFixed(3), rs.wallHit ? rs.wallHit.speed.toFixed(2) : '-', rs.wallHit ? rs.wallHit.t.toFixed(2) : '-', rs.climberOut[rs.climberOut.length - 1].toFixed(2), msSwing.toFixed(1));
  agree('swinging: peak on the climber, kN', rs.peakClimber, read(nativeSwing, /climber\s+([\d.]+) kN peak/), 2);
  agree('swinging: fall, m', rs.totalFall, read(nativeSwing, /total fall\s+([\d.]+) m/), 2);
  check(!!rs.wallHit, 'swinging: the wasm has the climber meet the wall');
  if (rs.wallHit) {
    agree('swinging: into the wall, m/s', rs.wallHit.speed, read(nativeSwing, /into the wall ([\d.]+) m\/s/), 1);
    agree('swinging: into the wall after, s', rs.wallHit.t, read(nativeSwing, /([\d.]+) s after the rope comes taut/), 2);
  }
  const bad = api.runLead(Object.assign({}, q, { climberKg: 170 }));
  console.log('refused setup ->', bad.error);
  check(typeof bad.error === 'string' && bad.error.length > 0, 'a setup the model refuses comes back with its reason');
  console.log(fails ? `${fails} check(s) failed` : 'the wasm agrees with the native program');
  process.exit(fails ? 1 : 0);
});
