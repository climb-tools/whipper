/* the small print in one line; the whole of it is the tooltip and is written out under the fold on the results */
function resetAll() {
  S.geo = freshGeo(); fixGeo(S.geo); S.zoom = null;
  UID = 0; S.sets = [newSet()]; S.cur = 0; S.focus = null; S.facet = null;
  handleCount = -1; S.s = -0.4; S.playing = false;
  camLayout(); camSettle(); refreshAll();
}

/* ---------- toast ---------- */
let toastT = 0;
function flash(title, text, icon) {
  const t = $('#toast');
  t.innerHTML = (icon || IC.plug) + `<div><b>${esc(title)}</b>${esc(text || '')}</div>`;
  t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 6500);
}

/* ---------- set-up panel ---------- */
function measHTML(D) {
  const hit = D.tightY <= HARNESS_M;
  return `<div class="m"><div class="v">${f1(D.ropeOut)}<small>m</small></div><div class="l">Rope paid out</div><div class="f">belayer to climber, with slack</div></div>
  <div class="m"><div class="v">${f1(D.freeFall)}<small>m</small></div><div class="l">Free fall</div><div class="f">twice the ${f2((D.freeFall - D.slack) / 2)} m above the last carabiner, plus ${f1(D.slack)} m slack</div></div>
  <div class="m"><div class="v">${f2(D.ff)}</div><div class="l">Fall factor</div><div class="f">free fall ÷ rope paid out</div></div>
  <div class="m${hit ? ' bad' : ''}"><div class="v">${f1(Math.max(0, D.tightY - HARNESS_M))}<small>m</small></div><div class="l">${hit ? 'Hits the ground' : 'Left to the ground'}</div><div class="f">${hit ? 'the climber lands before the rope comes tight' : 'when the rope comes tight'}</div></div>`;
}
const sideText = (z) => (Math.abs(z) < 0.05 ? 'in line' : f1(Math.abs(z)) + ' m ' + (z > 0 ? 'right' : 'left'));
function qdHTML(D) {
  const n = D.P.length, own = S.geo.len.some((l) => l != null), rock = rockById(curSet().rock);
  const stepper = (act, i, v, what) => `<span class="step in"><button data-act="${act}"${i == null ? '' : ` data-i="${i}"`} data-d="-1" aria-label="Shorter, ${what}">${IC.minus}</button><output>${cm(v)}</output><button data-act="${act}"${i == null ? '' : ` data-i="${i}"`} data-d="1" aria-label="Longer, ${what}">${IC.plus}</button></span>`;
  const place = (i) => [Math.abs(S.geo.side[i]) < 0.05 ? '' : sideText(S.geo.side[i]), Math.abs(S.geo.out[i]) < 0.025 ? '' : outText(S.geo.out[i])].filter(Boolean).join(', ') || 'in line';
  const rockRow = (r) => `<tr class="rk"><td><span class="dotr"></span>Rope on rock</td><td colspan="3">${esc(rock.name.toLowerCase())}, friction ${f2(rock.mu)}</td><td>${Math.round(r.turn)}°</td><td title="tension ratio ${r.hold.toFixed(3)}">${Math.round((1 - 1 / r.hold) * 100)} %</td></tr>`;
  let h = `${own ? `<div class="qall"><button class="lnk" data-act="qsame">Make all ${cm(D.L)} again</button></div>` : ''}` +
    '<div class="qdw"><table class="qd"><thead><tr><th>Quickdraw</th><th>Along the wall</th><th>Off the line</th><th>Length</th><th>Rope turns</th><th>Can hold back</th></tr></thead><tbody>';
  for (let i = n - 1; i >= 0; i--) h += D.rocks.filter((r) => r.after === i).reverse().map(rockRow).join('') + `<tr><td><span class="dotq"></span>${i === n - 1 ? 'Last' : i === 0 ? 'First' : 'No. ' + (i + 1)}</td><td>${f1(S.geo.draws[i])} m</td><td>${place(i)}</td><td class="${S.geo.len[i] != null ? 'own' : ''}">${stepper('qlen', i, D.lens[i], 'quickdraw ' + (i + 1))}</td><td>${Math.round(D.turns[i])}°${i === n - 1 ? ' <span class="note">in the fall</span>' : ''}</td><td>${Math.round((1 - 1 / D.holds[i]) * 100)} %</td></tr>`;
  return h + `</tbody></table></div><p class="qdnote">Rope turns is the bend of the loaded rope at each quickdraw. Can hold back is the share of a 2 kN pull that friction takes there. <b>Rope drag:</b> the leader pulls ${f1(D.drag)} times as hard as on a straight rope.</p>`;
}
/* ---------- the sets: one row of them under the top bar, the same on every screen ----------
   Each set is a chip with its letter and what makes it different. Pressing one puts that set on the wall and unfolds its
   settings right below, a group at a time. The plus copies the shown set. The whole row folds away. */
/* One setting of the shown set: a few to choose one from, or a slider. The catch alone takes several. */
function fieldHTML(f) {
  const v = curSet()[f.k], help = f.help ? `<p class="shelp">${esc(f.help)}</p>` : '';
  if (f.opts) return `<div class="frow"><div class="rowlab"><b>${esc(f.label)}</b></div><div class="chips" role="radiogroup" aria-label="${esc(f.label)}">${f.opts.map((o, i) => `<button class="chip one" role="radio" data-act="pick" data-k="${f.k}" data-i="${i}" aria-checked="${o.v === v}"><span class="box"></span><span>${esc(o.t)}<small>${esc(o.note)}</small></span></button>`).join('')}</div>${help}</div>`;
  return `<div class="frow"><div class="in"><label for="sv_${f.k}">${esc(f.label)}</label><input type="range" id="sv_${f.k}" data-k="${f.k}" min="${f.num.min}" max="${f.num.max}" step="${f.num.step}" value="${v}"><output id="sv_${f.k}Out">${esc(f.fmt(v))}</output></div>${help}</div>`;
}
function catchesHTML() {
  const set = curSet();
  return `<div class="frow"><div class="rowlab"><b>Catches</b><span>Tick one or more. Each is its own fall.</span></div><div class="chips" role="group" aria-label="Catches">${CATCHES.map((c) => `<button class="chip" data-act="catch" data-v="${c.v}" aria-pressed="${set.catches.includes(c.v)}" style="--c:${COL[c.v]}"><span class="box">${IC.check}</span><span>${c.name}<small>${c.note}</small></span></button>`).join('')}</div></div>`;
}
/* Put new HTML into an element only when it differs, and keep the keyboard focus on the same control across it. */
function patch(el, html) {
  if (el._html === html) return;
  const a = document.activeElement, inside = a && el.contains(a);
  const sel = !inside ? null : a.id ? '#' + a.id : a.dataset.act ? `[data-act="${a.dataset.act}"]` + ['k', 'v', 'd', 'i'].map((k) => (a.dataset[k] != null ? `[data-${k}="${a.dataset[k]}"]` : '')).join('') : null;
  const top = el.scrollTop, left = el.scrollLeft;
  el.innerHTML = html; el._html = html;
  el.scrollTop = top; el.scrollLeft = left;
  if (sel) { const again = el.querySelector(sel); if (again) again.focus({ preventScroll: true }); }
}
function renderBar() {
  const n = ALL.length, L = LETTER[S.cur], open = S.bar && S.facet, full = S.sets.length >= MAX_SETS;
  patch($('#barRun'), `<button class="btn sm quick" data-act="run" title="Simulate the fall${n === 1 ? '' : 's'} (R)">${IC.play}<span>Simulate</span></button>`);
  const sb = $('#setbtn');
  patch(sb, IC.sliders + '<span class="w">Settings</span><i class="chev"></i>');
  sb.setAttribute('aria-expanded', S.bar); sb.title = (S.bar ? 'Hide' : 'Show') + ' the settings (S)';
  sb.setAttribute('aria-label', (S.bar ? 'Hide' : 'Show') + ' the settings');
  $('#bar').classList.toggle('folded', !S.bar);
  patch($('#fbar'), S.sets.map((s, i) => `<button class="fchip sset${i === S.cur ? ' on' : ''}" data-act="edit" data-v="${i}" aria-expanded="${!!open && i === S.cur}" aria-controls="fpanel" aria-label="Set ${LETTER[i]}: ${esc(setName(i))}"><b class="sl">${LETTER[i]}</b><span>${esc(setName(i))}</span><i class="chev"></i></button>`).join('') +
    `<button class="fchip sadd" data-act="clone" aria-label="New set, a copy of set ${L}" title="${full ? 'Six sets at most' : 'New set, a copy of set ' + L}"${full ? ' disabled' : ''}>${IC.plus}<span>Copy ${L}</span></button>`);
  const p = $('#fpanel');
  p.hidden = !open;
  patch(p, open ? `<div class="fpin"><div class="fhead"><b class="sl">${L}</b><div class="seg sm" role="group" aria-label="Settings of set ${L}">${GROUPS.map((g) => `<button data-act="group" data-v="${g[0]}" aria-pressed="${g[0] === S.facet}">${g[1]}</button>`).join('')}</div><button class="fx" data-act="edit" data-v="${S.cur}" aria-label="Close the settings of set ${L}">×</button></div>` +
    `<div class="fbody">${S.facet === 'catch' ? catchesHTML() : ''}${FIELDS.filter((f) => f.g === S.facet && inUse(f, curSet())).map(fieldHTML).join('')}</div>` +
    `${S.sets.length > 1 ? `<div class="ffoot"><button class="sdrop" data-act="drop">${IC.x}Remove set ${L}</button></div>` : ''}</div>` : '');
}
function renderSetup() {
  const D = derive(S.geo);
  patch($('#setup'), `
  <h2 class="h">Build the fall</h2>
  <p class="lede">Drag the wall, the quickdraws, the climber and the belayer, then press Simulate.</p>
  <div class="pan" style="margin-top:18px"><div class="meas" id="meas">${measHTML(D)}</div><div id="qd">${qdHTML(D)}</div></div>`);
}
let lastMeas = '';
function renderMeasOnly() { // cheap update while dragging
  const D = derive(S.geo), m = $('#meas');
  if (!m) return;
  const h = measHTML(D);
  if (h !== lastMeas) { m.innerHTML = h; lastMeas = h; }
  $('#qd').innerHTML = qdHTML(D);
  $('#setup')._html = null; // patched by hand, so the next full render must not think nothing changed
}

/* ---------- stage chrome ---------- */
function renderDockBuild() {
  const g = S.geo, D = derive(g);
  $('#dockBuild').innerHTML = `
  <div class="dk"><span class="lab">Wall angle</span><button data-act="ang" data-d="-1" aria-label="Tilt towards slab"${g.angle <= -10 ? ' disabled' : ''}>${IC.minus}</button><output>${g.angle}°</output><button data-act="ang" data-d="1" aria-label="Tilt towards overhang"${g.angle >= 45 ? ' disabled' : ''}>${IC.plus}</button></div>
  <div class="dk"><span class="lab">Wall height</span><button data-act="wall" data-d="-1" aria-label="Lower the wall"${g.wall <= WALLS[0] ? ' disabled' : ''}>${IC.minus}</button><output>${g.wall}<small>m</small></output><button data-act="wall" data-d="1" aria-label="Raise the wall"${g.wall >= WALLS[WALLS.length - 1] ? ' disabled' : ''}>${IC.plus}</button></div>
  <div class="dk"><span class="lab">Quickdraws</span><button data-act="qd" data-d="-1" aria-label="Remove the last quickdraw"${g.draws.length <= 1 ? ' disabled' : ''}>${IC.minus}</button><output>${g.draws.length}</output><button data-act="qd" data-d="1" aria-label="Add a quickdraw"${g.draws.length >= MAX_DRAWS ? ' disabled' : ''}>${IC.plus}</button></div>`;
}
const viewSwitch = () => `<div class="viewsw" role="group" aria-label="View of the wall"><button data-act="view" data-v="side" aria-pressed="${S.view === 'side'}">${IC.vside}Side</button><button data-act="view" data-v="front" aria-pressed="${S.view === 'front'}">${IC.vfront}Front</button></div>`;
/* on a tall wall, one button goes between the whole wall and the part where the fall happens */
const zoomSwitch = () => { if (!tallWall()) return ''; const near = zoomNow() === 'near', what = near ? 'Show the whole wall' : 'Zoom in on the fall'; return `<button class="pill btnp zoomb" data-act="zoom" aria-label="${what}" title="${what}">${near ? IC.zout : IC.zin}</button>`; };
function renderStageTop() {
  const mode = stageEl.dataset.mode, front = S.view === 'front';
  let h = '';
  if (mode === 'build') h = `<div class="tools">${isChanged() ? `<button class="pill btnp" data-act="reset">${IC.reset}Reset<span class="w">&nbsp;to the example</span></button>` : ''}</div><div class="tools right"><div class="trow">${zoomSwitch()}</div>${viewSwitch()}</div>`;
  else {
    const rd = ready(), f = focusRun(), many = S.sets.length > 1;
    // with more than one set, the shown one is named over the legend, with a step to the set before and after it
    h = (many ? `<div class="sstep" role="group" aria-label="Set on the wall"><button data-act="step" data-d="-1" aria-label="Previous set">${IC.prev}</button><b class="sl">${LETTER[S.cur]}</b><span title="${esc(setName(S.cur))}">${esc(setName(S.cur))}</span><button data-act="step" data-d="1" aria-label="Next set">${IC.next}</button></div>` : '') +
      `<div class="slegend${many ? ' stepped' : ''}" role="group" aria-label="Which fall is drawn solid">${rd.length > 1 ? rd.map((r) => `<button data-act="focus" data-v="${r.id}" aria-pressed="${r.id === f.id}" style="--c:${r.color}"><i></i>${esc(r.name)}</button>`).join('') : ''}</div><div class="tools right"><div class="trow">${zoomSwitch()}<button class="pill btnp" data-act="tab" data-v="setup">${IC.edit}Edit the wall</button></div>${viewSwitch()}</div>`;
  }
  const top = $('#stagetop'); top.innerHTML = h;
  const step = top.querySelector('.sstep'), tools = top.querySelector('.tools.right > :first-child'); // the step stops short of the buttons on the right, however many there are
  if (step) step.style.maxWidth = Math.max(120, top.clientWidth - (tools ? tools.offsetWidth : 0) - 10) + 'px';
  svg.setAttribute('aria-label', (front ? 'Front' : 'Side') + ' view of the climbing wall with the climber, the quickdraws, the rope and the belayer');
}
function renderOver() {
  const o = $('#over'), tl = timeline();
  const show = stageEl.dataset.mode === 'watch' && tl.preview && S.s >= tl.max - 1e-6;
  o.hidden = !show;
  if (show && !o.innerHTML) o.innerHTML = `<b>This fall could not be simulated</b><p>Only the free fall is shown. The reason is in Results.</p><div class="acts"><button class="btn ghost" data-act="tab" data-v="setup">Edit the wall</button></div>`;
}

/* ---------- scene render ---------- */
function renderScene() {
  const D = derive(S.geo);
  if (D.front) renderStaticFront(D); else renderStatic(D);
  if (stageEl.dataset.mode === 'build') placeHandles(D, D.front ? buildLiveFront(D) : buildLive(D)); else watchLive(D);
}
let geoRaf = 0;
function geoChanged(dragging) {
  computeRuns();
  if (dragging) { if (!geoRaf) geoRaf = requestAnimationFrame(() => { geoRaf = 0; renderScene(); renderMeasOnly(); renderDockBuild(); }); return; }
  refreshAll();
}
function refreshAll() {
  computeRuns();
  if (camKey() !== cam.key) camLayout(true);
  stageEl.dataset.mode = S.tab === 'setup' ? 'build' : 'watch';
  stageEl.dataset.view = S.view;
  $('#dockBuild').hidden = S.tab !== 'setup'; $('#dockWatch').hidden = S.tab === 'setup';
  $('#setup').hidden = S.tab !== 'setup'; $('#results').hidden = S.tab === 'setup';
  $('#tabSetup').setAttribute('aria-selected', S.tab === 'setup'); $('#tabResults').setAttribute('aria-selected', S.tab !== 'setup');
  if (S.tab !== 'setup') { const tl = timeline(); S.s = clamp(S.s, tl.min, tl.max); } // on the Wall tab the fall keeps its place, so that coming back shows it as it was left
  if (S.tab === 'setup') { renderSetup(); renderDockBuild(); } else { renderResults(); renderDockWatch(); }
  renderBar();
  renderStageTop(); renderScene(); renderOver();
  if (S.tab !== 'setup') paintPlayhead();
}

/* ---------- actions ---------- */
/* Running folds the settings away, so the fall and the results have the screen; going back to the
   wall brings them back. Folding them by hand is remembered, this is not. */
let barAuto = false, lastGroup = 'catch'; // lastGroup: the group of settings that opens with a set
function doRun() {
  if (S.bar) { S.bar = false; S.facet = null; barAuto = true; }
  STAT.busy = false; // time this run from here
  S.hasRun = true; S.tab = 'results'; S.s = -0.4; S.playing = false;
  refreshAll();
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  if (!reduced) play(); else { S.s = timeline().max; refreshAll(); }
}
/* Turn the wall between its two views. The picture folds flat and opens again, like a door. */
let turning = 0;
function setView(v) {
  if (v === S.view || turning) return;
  const swap = () => { S.view = v; handleCount = -1; camLayout(true); refreshAll(); };
  if (reduced) { swap(); return; }
  svg.style.transition = 'transform .16s ease-in'; svg.style.transform = 'scaleX(0.02)';
  turning = setTimeout(() => { swap(); svg.style.transition = 'transform .2s ease-out'; svg.style.transform = ''; turning = setTimeout(() => { turning = 0; svg.style.transition = ''; }, 210); }, 165);
}
/* A press anywhere outside the bar folds the open settings away. On the way down, since a press on the picture starts a drag and never becomes a click. */
document.addEventListener('pointerdown', (e) => { if (S.facet && !e.target.closest('#bar')) { S.facet = null; renderBar(); } }, true);
/* A fall's warnings open at its mark: while the pointer is on it, or pinned by a press (a tap on a phone, Enter or
   Space on a keyboard) until the next press anywhere. The press does not select the fall. */
let warnPinned = null;
function warnTip(el) {
  const html = el && warnTipHTML(el.dataset.warn); if (!html) { tipEl.classList.remove('on', 'warnt'); return; }
  tipEl.innerHTML = html; tipEl.classList.add('on', 'warnt');
  const m = el.getBoundingClientRect(), t = tipEl.getBoundingClientRect();
  const y = m.bottom + 8 + t.height > window.innerHeight - 8 ? m.top - t.height - 8 : m.bottom + 8;
  tipEl.style.left = clamp(m.right - t.width + 6, 8, window.innerWidth - t.width - 8) + 'px'; tipEl.style.top = Math.max(8, y) + 'px';
}
document.addEventListener('pointerover', (e) => { const el = e.pointerType === 'mouse' && e.target.closest && e.target.closest('[data-warn]'); if (el && !warnPinned) warnTip(el); });
document.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse' && !warnPinned && e.target.closest && e.target.closest('[data-warn]')) warnTip(null); });
window.addEventListener('scroll', () => { if (warnPinned) { warnPinned = null; warnTip(null); } }, { passive: true, capture: true });
document.addEventListener('click', (e) => {
  const w = e.target.closest('[data-warn]');
  if (w || warnPinned) { const again = w && warnPinned === w.dataset.warn; warnPinned = w && !again ? w.dataset.warn : null; warnTip(warnPinned ? w : null); if (w) return; }
  const b = e.target.closest('[data-act]'); if (!b) return;
  const a = b.dataset.act, d = +b.dataset.d || 0;
  if (a === 'tab') { S.tab = b.dataset.v; S.playing = false; if (S.tab === 'setup' && barAuto) { S.bar = true; barAuto = false; } if (S.tab === 'results' && !S.hasRun && !reduced) { S.hasRun = true; S.s = -0.4; refreshAll(); play(); } else refreshAll(); window.scrollTo({ top: 0 }); }
  else if (a === 'run') doRun();
  else if (a === 'reset') { resetAll(); flash('Back to the example', 'Everything is as it was at the start.', IC.info); }
  else if (a === 'view') setView(b.dataset.v);
  else if (a === 'bar') { S.bar = !S.bar; S.facet = null; barAuto = false; saveBar(); renderBar(); }
  // the sets: show one and unfold its settings, copy the shown one, remove it, and change what it holds
  else if (a === 'edit') { const i = +b.dataset.v, shut = i === S.cur && S.facet; showSet(i); S.bar = true; S.facet = shut ? null : lastGroup; refreshAll(); }
  else if (a === 'group') { S.facet = lastGroup = b.dataset.v; renderBar(); }
  else if (a === 'clone') { if (cloneSet(S.cur)) { S.bar = true; S.facet = lastGroup; refreshAll(); } else flash('Six sets at most', 'Remove one to make room for another.', IC.info); }
  else if (a === 'drop') { removeSet(S.cur); S.facet = null; refreshAll(); }
  else if (a === 'show') { showSet(+b.dataset.v); refreshAll(); }
  else if (a === 'step') { showSet((S.cur + d + S.sets.length) % S.sets.length); refreshAll(); }
  else if (a === 'pick') { const f = fieldOf(b.dataset.k); setValue(f.k, f.opts[+b.dataset.i].v); refreshAll(); }
  else if (a === 'catch') { if (toggleCatch(b.dataset.v)) refreshAll(); else flash('Keep one catch', 'A set needs at least one. Select another first.', IC.info); }
  else if (a === 'by') { S.group = b.dataset.v; renderResults(); }
  else if (a === 'look') { S.look = b.dataset.v; renderResults(); }
  else if (a === 'qlen') { const i = +b.dataset.i, all = curSet().draw_m, v = clamp(Math.round(((S.geo.len[i] == null ? all : S.geo.len[i]) + d * 0.05) * 100) / 100, LEN_MIN, LEN_MAX); S.geo.len[i] = Math.abs(v - all) < 1e-9 ? null : v; geoChanged(false); }
  else if (a === 'qsame') { S.geo.len = S.geo.len.map(() => null); geoChanged(false); }
  else if (a === 'ang') { setAngle(S.geo.angle + d); camLayout(); camSettle(); geoChanged(false); }
  else if (a === 'zoom') { S.zoom = zoomNow() === 'near' ? 'wall' : 'near'; refreshAll(); }
  else if (a === 'wall') { const i = d > 0 ? WALLS.findIndex((w) => w > S.geo.wall) : WALLS.length - 1 - WALLS.slice().reverse().findIndex((w) => w < S.geo.wall); if (i >= 0 && i < WALLS.length) { setWall(WALLS[i]); geoChanged(false); } }
  else if (a === 'qd') { if (d > 0) { if (addDraw() < 0) flash('No room for another quickdraw', 'Slide the others closer together first.', IC.info); } else removeDraw(); geoChanged(false); }
  else if (a === 'focus') { showFall(b.dataset.v); refreshAll(); }
  else if (a === 'depth') { S.depth = b.dataset.v; refreshAll(); }
  else if (a === 'csv') downloadCSV(b.dataset.v);
  else if (a === 'play') { if (S.playing) pause(); else play(); }
  else if (a === 'about') { // a link in the page's footer shows its section below the links, one at a time; again hides it
    const was = b.getAttribute('aria-expanded') === 'true';
    document.querySelectorAll('.plinks button').forEach((x) => { const on = x === b && !was; x.setAttribute('aria-expanded', on); $('#' + x.dataset.v).hidden = !on; });
    if (!was) $('#' + b.dataset.v).scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
  }
});
/* R runs the falls from anywhere, Escape goes back to the wall. */
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset && e.target.dataset.warn) { e.preventDefault(); e.stopPropagation(); e.target.click(); }
  else if (e.key === 'Escape' && warnPinned) { warnPinned = null; warnTip(null); }
  else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); doRun(); }
  else if (e.key === 'Escape' && S.facet) { S.facet = null; renderBar(); }
  else if (e.key === 'Escape' && S.tab === 'results') { S.tab = 'setup'; S.playing = false; refreshAll(); }
  else if (e.key === 's' || e.key === 'S') { S.bar = !S.bar; S.facet = null; barAuto = false; saveBar(); renderBar(); }
});
/* a slider says its value while it moves and sets it when it is let go */
document.addEventListener('input', (e) => { const k = e.target.dataset && e.target.dataset.k, f = k && e.target.id === 'sv_' + k ? fieldOf(k) : null; if (f) $('#sv_' + k + 'Out').textContent = f.fmt(+e.target.value); });
document.addEventListener('change', (e) => { const k = e.target.dataset && e.target.dataset.k; if (k && e.target.id === 'sv_' + k) { setValue(k, +e.target.value); refreshAll(); } });
/* Whether the settings row is folded away is remembered between visits. */
function saveBar() { try { localStorage.setItem('ropefall.bar', S.bar ? '1' : '0'); } catch (_) {} }
try { if (localStorage.getItem('ropefall.bar') === '0') S.bar = false; } catch (_) {}
