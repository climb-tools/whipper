// What the page hands the model for one fall, as a file the native program can simulate again:
//   node tests/web/dump-input.js <a fuzz seed, or a case as the fuzz prints it: 'kinks=…&draws=…'> <catch> <file>
//   cargo run --release --example replay -- <file> [times] [step in s]
// For profiling a slow fall (perf on the native program) and for looking into one setup. The file holds two lines of
// numbers: the wall's outline, and the input of rf_lead as src/wasm.rs documents it.
const fs = require('fs'), F = require('./fuzz.js');
const [what, kind, out] = process.argv.slice(2);
if (!out) { console.error('usage: node tests/web/dump-input.js <fuzz seed | case as the fuzz prints it> <braced|soft|hard|rescue> <file>'); process.exit(2); }
// every array the page writes into the module's memory for a fall: the wall first, when there is one, the input last
const tail = `const __wi = writeInput; writeInput = function (q) { const sets = [], set = Float64Array.prototype.set;
  Float64Array.prototype.set = function (a) { sets.push(Array.from(a)); return set.apply(this, arguments); };
  try { __wi(q); } finally { Float64Array.prototype.set = set; }
  globalThis.__written = { wall: q.wall ? sets[0] : [], input: sets[sets.length - 1] }; }; const lastLead = () => null;`;
require('./pagecore')({ names: ['lastLead'], tail }).then((pg) => {
  const c = /^\d+$/.test(what) ? F.randomCase(pg, +what) : F.fromHash(what), set = F.makeRunner(pg).place(c);
  const r = pg.modelRun(set, kind), w = globalThis.__written;
  if (r.error) { console.error('the model refuses it: ' + r.error); process.exit(1); }
  fs.writeFileSync(out, w.wall.join(' ') + '\n' + w.input.join(' ') + '\n');
  console.log(`${c.draws.length} quickdraws, ${w.wall.length / 2} outline points, ${kind}: climber ${r.summary.peak_climber_kN.toFixed(3)} kN; written to ${out}`);
});
