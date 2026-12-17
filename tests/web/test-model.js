// Runs the WebAssembly build under Node and compares it with the native program.
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const root = path.join(__dirname, '../..');
const wasm = fs.readFileSync(path.join(root, 'out/ropefall.wasm')).toString('base64');
const src = fs.readFileSync(path.join(root, 'web/src/0_model.js'), 'utf8').replace('/*__WASM__*/', wasm);
const api = new Function(src + '; return { loadModel, runLead, runRoute, exportsOf: () => MODEL };')();
api.loadModel().then(() => {
  const draws = [0, 0.2, -0.1, 0.25, 0, 0.15].map((x, i) => [x, 3 + 2 * i, i % 2 ? 0.4 : -0.3]);
  const q = { rope: 0, climberKg: 80, belayerKg: 80, catch: 0, slipN: 0, above: 1.5, slack: 0.5, friction: 0.17, exponent: 0.22, groundFriction: 0.6, drawLength: 0.25, jumpHeight: 0.5, jumpDelay: 0, reaction: 0.3, ledge: 0, wallDeg: 0, bodyK: 10000, bodyC: 800, belay: [1, 1, 0.5], draws };
  const t0 = process.hrtime.bigint(); let r;
  for (let i = 0; i < 20; i++) r = api.runLead(q);
  const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 20;
  const args = ['lead', '--climber', '80', '--belayer', '80', '--belay', '1,1,0.5', '--above', '1.5', '--slack', '0.5', '--duration', '2.5', '--wall', '0'];
  draws.forEach((d) => args.push('--draw', d.join(',')));
  const native = execFileSync(path.join(root, 'target/release/ropefall'), args, { encoding: 'utf8' });
  console.log(native.trim());
  console.log('wasm: climber %s kN, belayer %s kN, top quickdraw %s kN, fall %s m, lowest %s m, %s ms per fall, imports: %s',
    r.peakClimber.toFixed(3), r.peakBelayer.toFixed(3), r.drawPeaks[5].toFixed(3), r.totalFall.toFixed(3), r.lowest.toFixed(3), ms.toFixed(1),
    JSON.stringify(WebAssembly.Module.imports(new WebAssembly.Module(Buffer.from(wasm, 'base64')))));
  const rt = api.runRoute(q);
  console.log('route: rope out %s m, free fall %s m, turns %s deg, leader drag x%s', rt.ropeOut.toFixed(2), rt.freeFall.toFixed(2), rt.turns.map((a) => a.toFixed(0)).join(' '), rt.climbingDrag.toFixed(2));
  // the same fall with a climber who swings: 0.3 m out from the rock, leaving it at 1 m/s
  const qs = Object.assign({}, q, { standoff: 0.3, pushOff: 1 });
  const t1 = process.hrtime.bigint(); let rs;
  for (let i = 0; i < 20; i++) rs = api.runLead(qs);
  const msSwing = Number(process.hrtime.bigint() - t1) / 1e6 / 20;
  const nativeSwing = execFileSync(path.join(root, 'target/release/ropefall'), args.concat('--push-off', '1'), { encoding: 'utf8' });
  console.log(nativeSwing.split('\n').filter((l) => /climber  |total fall|into the wall/.test(l)).join('\n'));
  console.log('wasm, swinging: climber %s kN, fall %s m, into the wall at %s m/s after %s s, climber ends %s m out, %s ms per fall',
    rs.peakClimber.toFixed(3), rs.totalFall.toFixed(3), rs.wallHit ? rs.wallHit.speed.toFixed(2) : '-', rs.wallHit ? rs.wallHit.t.toFixed(2) : '-', rs.climberOut[rs.climberOut.length - 1].toFixed(2), msSwing.toFixed(1));
  const bad = api.runLead(Object.assign({}, q, { climberKg: 170 }));
  console.log('refused setup ->', bad.error);
});
