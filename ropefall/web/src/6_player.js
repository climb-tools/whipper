/* ---------- player ---------- */
let lastT = 0;
const SPEED_MIN = 0.1;
const speedLabel = (v) => (v >= 0.995 ? 'Real time' : (Math.round(v * 100) / 100) + ' × speed');
function frame(now) {
  if (!S.playing) return;
  const tl = timeline(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  S.s += dt * S.speed;
  if (S.s >= tl.max) { S.s = tl.max; S.playing = false; renderDockWatch(); reveal(); }
  paintPlayhead();
  if (S.playing) requestAnimationFrame(frame);
}
function play() { const tl = timeline(); if (S.s >= tl.max - 1e-3) S.s = tl.min; S.playing = true; lastT = performance.now(); renderDockWatch(); renderOver(); requestAnimationFrame(frame); }
function pause() { if (!S.playing) return; S.playing = false; renderDockWatch(); }
function seek(s) { const tl = timeline(); S.s = clamp(s, tl.min, tl.max); paintPlayhead(); if (S.s >= tl.max - 1e-3) reveal(); }
/* The fall has played to its end, or the time line was dragged there: the results get their numbers, which come in softly. */
function reveal() {
  if (S.shown) return;
  S.shown = true;
  const el = $('#results'); el.classList.add('in'); setTimeout(() => el.classList.remove('in'), 900);
  refreshAll();
}
function paintPlayhead() {
  if (stageEl.dataset.mode !== 'watch') return;
  watchLive(); paintCharts(); renderOver();
  const tl = timeline(), th = $('#thumb'), cap = $('#cap'); if (!th) return;
  th.style.left = ((S.s - tl.min) / (tl.max - tl.min) * 100).toFixed(2) + '%';
  const f = focusRun(), tf = runTff(f, derive(S.geo, f.set));
  cap.innerHTML = S.s <= 0 ? '<b>Ready</b><span>on the wall</span>' : S.s < tf ? `<b>${f2(S.s)} s</b><span>free fall</span>` : `<b>${f2(S.s - tf)} s</b><span>after the rope comes tight</span>`;
}
function renderDockWatch() {
  const tl = timeline(), f = focusRun(), span = tl.max - tl.min, xs = (s) => (s - tl.min) / span * 100;
  let sil = '', marks = '';
  if (f.sc) {
    const tf = f.sc.summary.free_fall_time_s, a = f.sc.series.climber_force_kN, mx = Math.max(...a) || 1; // a fall that lands before the rope pulls has no force at all
    sil = `M${xs(tf).toFixed(2)} 34`; for (let i = 0; i < a.length; i += 2) sil += `L${xs(tf + i * DT).toFixed(2)} ${(34 - a[i] / mx * 26).toFixed(1)}`; sil += `L${xs(tl.max).toFixed(2)} 34Z`;
    marks = [0, tf, tf + f.sc.summary.time_of_peak_s].map((s) => `<path d="M${xs(s).toFixed(2)} 4V36" stroke="#171a4a" stroke-width="2" vector-effect="non-scaling-stroke" stroke-dasharray="2 3"/>`).join('');
  }
  $('#dockWatch').innerHTML = `<button class="playb" data-act="play" aria-label="${S.playing ? 'Pause' : 'Start the fall'}">${S.playing ? IC.pause : S.s >= tl.max - 1e-3 ? IC.replay : IC.play}</button>
  <div class="scrub"><div class="trk" id="trk" role="slider" tabindex="0" aria-label="Time in the fall" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 100 40" preserveAspectRatio="none"><rect x="0" y="14" width="100" height="20" rx="3" fill="#f1f4fd"/><path d="${sil}" fill="${f.color}" opacity=".85"/>${marks}</svg><div class="th" id="thumb"></div></div><div class="cap" id="cap"></div></div>
  <label class="spd"><span id="spdl">${speedLabel(S.speed)}</span><input type="range" id="spd" min="${SPEED_MIN}" max="1" step="0.05" value="${S.speed}" aria-label="Playback speed"></label>`;
  // the slider only sets a number and its label; redrawing the dock would take it out of the hand
  $('#spd').addEventListener('input', (e) => { S.speed = clamp(+e.target.value, SPEED_MIN, 1); $('#spdl').textContent = speedLabel(S.speed); });
  const trk = $('#trk'); let down = false;
  const at = (e) => { const r = trk.getBoundingClientRect(); seek(tl.min + clamp((e.clientX - r.left) / r.width, 0, 1) * span); };
  trk.addEventListener('pointerdown', (e) => { down = true; try { trk.setPointerCapture(e.pointerId); } catch (_) {} pause(); at(e); });
  trk.addEventListener('pointermove', (e) => { if (down) at(e); });
  trk.addEventListener('pointerup', () => { down = false; }); trk.addEventListener('pointercancel', () => { down = false; });
  trk.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); pause(); seek(S.s + d * 0.02); } });
}

/* ---------- boot ---------- */
const EXAMPLE_SETS = [{ rope: 'joker' }, { belayer_kg: 60 }, { slack_m: 1.5 }, { rope: 'joker', belayer_kg: 60, draw_m: 0.75 }, { device: 'tube', climber_kg: 90 }]; // what #sets= adds to the example
function boot() {
  const q = location.hash;
  if (/view=front/.test(q)) S.view = 'front';
  const sd = q.match(/side=([-\d.,]+)/); if (sd) sd[1].split(',').forEach((v, i) => { if (i < S.geo.side.length) S.geo.side[i] = clamp(+v, -SIDE_MAX, SIDE_MAX); });
  const ou = q.match(/out=([-\d.,]+)/); if (ou) ou[1].split(',').forEach((v, i) => { if (i < S.geo.draws.length) S.geo.out[i] = clamp(+v, -OUT_MAX, OUT_MAX); });
  const bz = q.match(/belayz=(-?[\d.]+)/); if (bz) S.geo.belayZ = clamp(+bz[1], -SIDE_MAX, SIDE_MAX);
  const num = (k) => { const m = q.match(new RegExp('[#&]' + k + '=(-?[\\d.]+)')); return m ? +m[1] : null; };
  if (num('wall') != null) setWall(clamp(Math.round(num('wall')), WALLS[0], WALLS[WALLS.length - 1]));
  const zm = q.match(/zoom=(wall|near)/); if (zm) S.zoom = zm[1];
  const dr = q.match(/draws=([\d.,]+)/); if (dr) { S.geo.draws = dr[1].split(',').map(Number); S.geo.side = S.geo.draws.map((_, i) => S.geo.side[i] || 0); S.geo.out = S.geo.draws.map((_, i) => S.geo.out[i] || 0); }
  const ln = q.match(/len=([\d.,]+)/); if (ln) S.geo.len = S.geo.draws.map((_, i) => { const v = ln[1].split(',')[i]; return v ? clamp(+v, LEN_MIN, LEN_MAX) : null; });
  else S.geo.len = S.geo.draws.map((_, i) => (S.geo.len[i] == null ? null : S.geo.len[i]));
  // settings in the address go to set A
  const A = S.sets[0];
  const rk = q.match(/rock=(\w+)/); if (rk && ROCKS.some((r) => r.id === rk[1])) A.rock = rk[1];
  const pu = q.match(/push=([\d.]+)/); if (pu && PUSHES.some((p) => p.v === +pu[1])) A.push = +pu[1];
  if (num('belayx') != null) S.geo.belayX = num('belayx');
  if (num('above') != null) S.geo.above = num('above');
  ['drawlen:draw_m', 'ledge', 'reaction', 'climber:climber_kg', 'belayer:belayer_kg'].forEach((o) => { const [name, k] = o.split(':'), v = num(name); if (v != null) setValue(k || name, v); });
  // catches=soft,rescue: the catches of set A
  const ca = q.match(/catches=([\w,]+)/), cs = ca ? CATCHES.map((c) => c.v).filter((c) => ca[1].split(',').includes(c)) : [];
  if (cs.length) A.catches = cs;
  // sets=4: the example and three sets that each differ from it, to look at the page with several; set=C: which one is shown
  const ns = num('sets'); if (ns > 1) EXAMPLE_SETS.slice(0, Math.min(ns, MAX_SETS) - 1).forEach((d) => S.sets.push(Object.assign(newSet(A), d)));
  const st = q.match(/[#&]set=([A-F])/); if (st) S.cur = Math.min(LETTER.indexOf(st[1]), S.sets.length - 1);
  if (num('angle') != null) setAngle(num('angle')); else fixGeo(S.geo);
  if (/tab=results/.test(q)) { S.tab = 'results'; S.hasRun = true; S.shown = true; }
  if (/detailed/.test(q)) S.depth = 'detailed';
  // look=bars: how the results are drawn (cards, bars or table); group=catch: what they are grouped by (set, catch or a setting's key, as rope)
  const lk = q.match(/[#&]look=(cards|bars|table)/); if (lk) S.look = lk[1];
  const gb = q.match(/[#&]group=(\w+)/); if (gb && (gb[1] === 'set' || gb[1] === 'catch' || fieldOf(gb[1]))) S.group = gb[1];
  // open=gear: the shown set's settings unfolded at that group (catch, gear, people or fine)
  const op = q.match(/open=(\w+)/); if (op && GROUPS.some((g) => g[0] === op[1])) { S.bar = true; S.facet = op[1]; }
  if (/bar=0/.test(q)) { S.bar = false; S.facet = null; }
  const m = q.match(/[#&]s=([\d.]+)/); if (m) S.s = +m[1];
  camLayout(true); refreshAll();
}
window.addEventListener('resize', () => { camLayout(true); refreshAll(); });
/* The top bar changes height when the settings row folds, and the picture fills what is left below it. */
if (window.ResizeObserver) {
  const barEl = $('#bar'); let seen = '', raf = 0;
  new ResizeObserver(() => { document.documentElement.style.setProperty('--barh', barEl.offsetHeight + 'px'); }).observe(barEl);
  new ResizeObserver(() => {
    const r = stageEl.getBoundingClientRect(), now = Math.round(r.width) + 'x' + Math.round(r.height);
    if (now === seen || !MODEL) { seen = now; return; }
    seen = now; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { camLayout(true); refreshAll(); });
  }).observe(stageEl);
}
const fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready.catch(() => {}) : Promise.resolve();
Promise.all([loadModel(), fontsReady]).then(boot, (e) => {
  $('#setup').innerHTML = '<div class="notice"><div><b>Whipper could not start</b><p>The model did not load in this browser (' + esc(e && e.message || e) + '). Reload the page or try another browser.</p></div></div>';
});
