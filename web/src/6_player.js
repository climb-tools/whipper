/* ---------- player ---------- */
let lastT = 0, atEnd = false; // atEnd: the fall stands at its end and stays there as the shown set's falls come in
function frame(now) {
  if (!S.playing) return;
  const tl = timeline(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  S.s += dt * S.speed;
  const f = focusRun(); if (f.pending) S.s = Math.min(S.s, derive(S.geo, f.set).tff); // the rope comes tight when its fall is there
  if (S.s >= tl.max && !RUNS.some((r) => r.pending)) { S.s = tl.max; S.playing = false; renderDockWatch(); if (reveal()) toResults(); }
  paintPlayhead();
  if (S.playing) requestAnimationFrame(frame);
}
function play() { atEnd = false; const tl = timeline(); if (S.s >= tl.max - 1e-3) S.s = tl.min; S.playing = true; lastT = performance.now(); renderDockWatch(); renderOver(); requestAnimationFrame(frame); }
function pause() { if (!S.playing) return; S.playing = false; renderDockWatch(); }
function seek(s) { atEnd = false; const tl = timeline(); S.s = clamp(s, tl.min, tl.max); paintPlayhead(); if (S.s >= tl.max - 1e-3 && !RUNS.some((r) => r.pending)) reveal(); }
/* The fall has played to its end, or the time line was dragged there: the results get their numbers, which come in softly.
   The dock is not drawn again while the time line is held (refreshAll), which would take it out of the hand. */
function reveal() {
  if (S.shown) return false;
  S.shown = true;
  const el = $('#results'); el.classList.add('in'); setTimeout(() => el.classList.remove('in'), 900);
  refreshAll();
  return true;
}
/* A fall has come in from the worker. One of the shown set is drawn at once (the film plays the free fall meanwhile,
   which needs no results). Shown results are drawn again a few times a second while they fill in; results waiting under
   the shimmer only when the shown set, or every set, is complete, so that their boxes stand where the numbers will be. */
let resT = 0;
function fallIn(shown) {
  if (S.tab !== 'results') return;
  if (shown) {
    if (!S.playing) { const tl = timeline(); S.s = atEnd ? tl.max : clamp(S.s, tl.min, tl.max); }
    renderDockWatch(); renderStageTop(); renderOver();
    cam.rb = resetBottom(); cam.ctl = ctlBoxes(); // the set and the catch may have come into the top row: the labels keep clear of them
    paintPlayhead();
    if ($('#stagetop').offsetHeight !== cam.topH) renderScene(); // the falls' names have come into the top row: the picture makes room for them now, not when the film ends
  }
  const whole = !ALL.some((r) => r.pending) || (shown && !RUNS.some((r) => r.pending));
  if ((S.shown || whole) && !resT) resT = setTimeout(() => { resT = 0; if (S.tab === 'results') renderResults(); }, S.shown ? 120 : 0);
}
/* On a phone the results lie below the picture: when the fall has played, the page moves down to them. Side by side, on a
   desk, they are in view already and nothing moves. Not while the time line is dragged, which would take it out of the hand. */
function toResults() {
  const r = $('#results').getBoundingClientRect();
  if (r.top < window.innerHeight / 2) return; // their top is in the upper half of the screen: in view
  window.scrollTo({ top: window.scrollY + r.top - $('#bar').offsetHeight - 8, behavior: reduced ? 'auto' : 'smooth' });
}
function paintPlayhead() {
  if (stageEl.dataset.mode !== 'watch') return;
  watchLive(); paintCharts(); renderOver();
  const tl = timeline(), th = $('#thumb'), cap = $('#cap'); if (!th) return;
  th.style.left = ((S.s - tl.min) / (tl.max - tl.min) * 100).toFixed(2) + '%';
  const f = focusRun(), tf = runTff(f, derive(S.geo, f.set));
  const stops = f.sc && f.sc.summary.climber_stops; // friction holds the climber on the rock: the rope never comes tight
  const after = S.s < tf ? null : stops ? [f2(S.s) + ' s', 'on the rock'] : [f2(S.s - tf) + ' s', 'after the rope comes tight'];
  cap.innerHTML = S.s <= 0 ? '<b>Ready</b><span>on the wall</span>' : !after ? `<b>${f2(S.s)} s</b><span>free fall</span>` : `<b>${after[0]}</b><span>${after[1]}</span>`;
  const trk = $('#trk'); trk.setAttribute('aria-valuenow', S.s.toFixed(2)); trk.setAttribute('aria-valuetext', S.s <= 0 ? 'Ready, on the wall' : !after ? f2(S.s) + ' s, free fall' : after.join(' '));
}
function renderDockWatch() {
  const kept = document.activeElement && document.activeElement.id === 'trk', tl = timeline(), f = focusRun(), span = tl.max - tl.min, xs = (s) => (s - tl.min) / span * 100;
  let sil = '', marks = '';
  if (f.sc) {
    const tf = f.sc.summary.free_fall_time_s, a = f.sc.series.climber_force_kN, mx = Math.max(...a) || 1; // a fall that lands before the rope pulls has no force at all
    sil = `M${xs(tf).toFixed(2)} 34`; for (let i = 0; i < a.length; i += 2) sil += `L${xs(tf + i * DT).toFixed(2)} ${(34 - a[i] / mx * 26).toFixed(1)}`; sil += `L${xs(tl.max).toFixed(2)} 34Z`;
    marks = [0, tf, tf + f.sc.summary.time_of_peak_s].map((s) => `<path d="M${xs(s).toFixed(2)} 4V36" stroke="${INK}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-dasharray="2 3"/>`).join('');
  }
  $('#dockWatch').innerHTML = `<button class="playb" data-act="play" aria-label="${S.playing ? 'Pause' : 'Start the fall'}">${S.playing ? IC.pause : S.s >= tl.max - 1e-3 ? IC.replay : IC.play}</button>
  <div class="scrub"><div class="trk" id="trk" role="slider" tabindex="0" aria-label="Time in the fall" aria-valuemin="${tl.min.toFixed(2)}" aria-valuemax="${tl.max.toFixed(2)}"><svg viewBox="0 0 100 40" preserveAspectRatio="none"><rect x="0" y="14" width="100" height="20" rx="3" fill="#f1f4fd"/><path d="${sil}" fill="${f.color}" opacity=".85"/>${marks}</svg><div class="th" id="thumb"></div></div><div class="cap" id="cap"></div></div>
  ${simControls()}`;
  const trk = $('#trk');
  if (kept) trk.focus({ preventScroll: true });
  const at = (e) => { const r = trk.getBoundingClientRect(); seek(tl.min + clamp((e.clientX - r.left) / r.width, 0, 1) * span); };
  trk.addEventListener('pointerdown', (e) => { scrubbing = true; try { trk.setPointerCapture(e.pointerId); } catch (_) {} pause(); at(e); });
  trk.addEventListener('pointermove', (e) => { if (scrubbing) at(e); });
  const up = () => { if (!scrubbing) return; scrubbing = false; renderDockWatch(); }; // let go: the dock catches up with what was revealed meanwhile
  trk.addEventListener('pointerup', up); trk.addEventListener('pointercancel', up);
  trk.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); pause(); seek(S.s + d * 0.02); } });
}

/* ---------- boot ---------- */
const EXAMPLE_SETS = [{ rope: 'joker' }, { belayer_kg: 60 }, { slack_m: 1.5 }, { rope: 'joker', belayer_kg: 60, draw_m: 0.75 }, { device: 'tube', climber_kg: 90 }]; // what #sets= adds to the example
function boot() {
  // every option is name=value after # or &, the whole value matching re (so len= is not read inside drawlen=); a flag is a name alone
  const q = location.hash, has = (k, re) => q.match(new RegExp('[#&]' + k + (re == null ? '' : '=(' + re + ')') + '(?=&|$)'));
  const opt = (k, re) => { const m = has(k, re); return m ? m[1] : null; };
  const num = (k) => { const v = opt(k, '-?[\\d.]+'); return v == null ? null : +v; };
  const list = (k, re) => { const v = opt(k, re); return v == null ? [] : v.split(','); };
  if (opt('view', 'front')) S.view = 'front';
  // the wall: shape=roof (a ready-made one: example, slab, roof, lip, ledge, tall), or kinks=x,y;x,y;… (every point of its
  // outline after the foot, in metres, the last the top); then wall=40 stretches it to that height, angle=15 turns it
  const sh = opt('shape', '\\w+'); if (sh && SHAPES[sh]) loadShape(sh);
  const kk = opt('kinks', '[-\\d.,;]+');
  if (kk) { const c = [[0, 0]].concat(kk.split(';').filter(Boolean).map((p) => p.split(',').map(Number))); if (c.every((p) => p.length === 2 && p.every(isFinite)) && !validate(c)) { W.ctrl = c; W.sel = -1; setDraws(fitDraws(W.draws, wprof()) || fitDraws([LOW_BOLT], wprof())); } }
  if (num('wall') != null) setHeightTo(clamp(num('wall'), H_MIN, H_MAX));
  if (num('angle') != null) turnTo(wallEdit(), W.ctrl.map((p) => p.slice()), Math.round(num('angle')));
  const dr = opt('draws', '[\\d.,]+'); if (dr) { const f = fitDraws(dr.split(',').map(Number).slice(0, MAX_DRAWS), wprof()); if (f) setDraws(f); }
  list('side', '[-\\d.,]+').forEach((v, i) => { if (i < W.ids.length) W.zs[W.ids[i]] = clamp(+v, -SIDE_MAX, SIDE_MAX); });
  if (num('belayz') != null) W.belayZ = clamp(num('belayz'), -SIDE_MAX, SIDE_MAX);
  list('len', '[\\d.,]+').forEach((v, i) => { if (v && i < W.ids.length) W.ls[W.ids[i]] = clamp(+v, LEN_MIN, LEN_MAX); });
  // settings in the address go to set A
  const A = S.sets[0];
  const rk = opt('rock', '\\w+'); if (rk && ROCKS.some((r) => r.id === rk)) A.rock = rk;
  const pu = opt('push', '[\\d.]+'); if (pu && PUSHES.some((p) => p.v === +pu)) A.push = +pu;
  if (num('belayx') != null) S.geo.belayX = num('belayx');
  if (num('above') != null) S.geo.above = num('above');
  ['drawlen:draw_m', 'ledge', 'reaction', 'sling', 'climber:climber_kg', 'belayer:belayer_kg'].forEach((o) => { const [name, k] = o.split(':'), v = num(name); if (v != null) setValue(k || name, v); });
  // catches=soft,rescue: the catches of set A
  const ca = list('catches', '[\\w,]+'), cs = CATCHES.map((c) => c.v).filter((c) => ca.includes(c));
  if (cs.length) A.catches = cs;
  // sets=4: the example and three sets that each differ from it, to look at the page with several; set=C: which one is shown
  const ns = num('sets'); if (ns > 1) EXAMPLE_SETS.slice(0, Math.min(ns, MAX_SETS) - 1).forEach((d) => S.sets.push(Object.assign(newSet(A), d)));
  const st = opt('set', '[A-F]'); if (st) S.cur = Math.min(LETTER.indexOf(st), S.sets.length - 1);
  fixGeo(S.geo);
  if (opt('tab', 'results')) { S.tab = 'results'; S.shown = true; }
  if (has('detailed')) S.depth = 'detailed';
  // look=bars: how the results are drawn (cards, bars or table); group=catch: what they are grouped by (set, catch or a setting's key, as rope)
  const lk = opt('look', 'cards|bars|table'); if (lk) S.look = lk;
  const gb = opt('group', '\\w+'); if (gb && (gb === 'set' || gb === 'catch' || fieldOf(gb))) S.group = gb;
  // open=gear: the shown set's settings unfolded at that group (catch, gear, people or fine)
  const op = opt('open', '\\w+'); if (op && GROUPS.some((g) => g[0] === op)) { S.bar = true; S.facet = op; }
  if (opt('bar', '1')) S.bar = true; // the page opens with the settings closed
  if (opt('bar', '0')) { S.bar = false; S.facet = null; }
  const m = opt('s', '[\\d.]+'); if (m) S.s = +m;
  // time=10: the simulation time in s, for the whole page (4 to 60); speed=0.5: how fast the film plays (2, 1, 0.5 or 0.25)
  if (num('time') != null) S.time = S.simTime = clamp(Math.round(num('time')), TIME_MIN, TIME_MAX);
  if (SPEEDS.includes(num('speed'))) S.speed = num('speed');
  cam.recenter = true; refreshAll();
  startWorker();
  booted = true; window.whipper.booted = true; // for the UI test: the page has set itself up
}
let seen = ''; // the picture's size when it was last laid out for it: a resize redraws once, not again for the observer below
const stageSize = () => { const r = stageEl.getBoundingClientRect(); return Math.round(r.width) + 'x' + Math.round(r.height); };
let booted = false; // a page that could not set itself up keeps its message: nothing draws over it
window.addEventListener('resize', () => { if (!booted) return; cam.recenter = true; refreshAll(); seen = stageSize(); });
/* The top bar changes height when the settings row folds, and the picture fills what is left below it. */
if (window.ResizeObserver) {
  const barEl = $('#bar'); let raf = 0;
  new ResizeObserver(() => { document.documentElement.style.setProperty('--barh', barEl.offsetHeight + 'px'); }).observe(barEl);
  new ResizeObserver(() => {
    const now = stageSize();
    if (now === seen || !booted) { seen = now; return; }
    seen = now; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { cam.recenter = true; refreshAll(); });
  }).observe(stageEl);
}
const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready.catch(() => {}) : Promise.resolve();
let loaded = false; // an error after the model has loaded is the page's own
Promise.all([loadModel(), fontsReady]).then(() => { loaded = true; boot(); }).catch((e) => {
  const el = $('#setup'); el.hidden = false;
  el.innerHTML = '<div class="notice"><div><b>Whipper could not start</b><p>' + (loaded ? 'The page could not set itself up' : 'The model did not load in this browser') + ' (' + esc(e && e.message || e) + '). Reload the page or try another browser.</p></div></div>';
});
/* The name in the top bar starts the page again: a fresh page, without the address's options. */
$('#brand').addEventListener('click', (e) => { e.preventDefault(); history.replaceState(null, '', location.pathname + location.search); location.reload(); });
