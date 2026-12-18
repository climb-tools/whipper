/* ---------- results ---------- */
let SMAX = 3.5; // seconds the charts cover; longer when a long rope takes longer to play out (see drawStrips)
const seriesStart = (r) => r.sc.series.climber_height_m[0] + r.sc.summary.free_fall_m;
function valueAt(r, key, s) {
  const tff = r.sc.summary.free_fall_time_s;
  if (s < tff) { const way = flightAt(r.sc, s); return key === 'climber_height_m' ? (way ? way[1] : seriesStart(r) - 0.5 * G * s * s) : 0; }
  return sample(r.sc, key, s - tff);
}
const signed = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d);
let CH = [], hoverS = null;
/* ---------- the numbers of a fall ----------
   Each number's words, once, by its key in the summary: what it is (a block's heading), more (what the tooltip adds after
   a colon), name (a column of the side-by-side table, a card with room), short (a narrow card), col (the table's column,
   when not short), u its unit (us in the table's heading), d its decimals. */
const NUM = {
  total_fall_m: { what: 'Fall distance', more: 'the free fall, the drop as the climber swings in under the last quickdraw, the rope stretch, and what the belayer gives or the device lets slip', name: 'Fall distance', short: 'Fall', u: 'm', d: 1 },
  lowest_height_m: { what: 'Ground clearance', more: 'the lowest harness height above the ground', name: 'Ground clearance', short: 'Ground', u: 'm', d: 1 },
  peak_climber_kN: { what: 'Peak force on the climber', name: 'Peak force, climber', short: 'Climber', u: 'kN', us: 'peak kN', d: 1 },
  peak_climber_g: { what: 'Peak g-force on the climber', more: 'the peak force ÷ their own weight', name: 'Peak g-force, climber', short: 'G-force', u: 'g', us: 'peak g', d: 1 }, // how hard the catch is for this climber: 70 kg and 90 kg feel the same kN differently
  peak_belayer_kN: { what: 'Peak force on the belayer', name: 'Peak force, belayer', short: 'Belayer', u: 'kN', us: 'peak kN', d: 1 },
  peak_top_draw_kN: { name: 'Peak force, last quickdraw', u: 'kN', d: 1 },
  climber_wall_km_h: { what: 'Impact speed into the wall', name: 'Wall impact speed', short: 'Wall', col: 'Wall impact', u: 'km/h', d: 0 },
  belayer_lift_m: { name: 'Belayer lift', u: 'm', d: 1 },
};
const tipOf = (k) => NUM[k].what + (NUM[k].more ? ': ' + NUM[k].more : '');
const WALL_T = tipOf('climber_wall_km_h');
/* the columns of the results table and the blocks of the bars: t its tooltip, s its column; get and none where the number
   is read otherwise than by its key, and what stands when there is none */
const meas = (k, o) => Object.assign({ k }, NUM[k], { t: tipOf(k), s: NUM[k].col || NUM[k].short }, o);
const MEAS = ['total_fall_m', 'peak_climber_kN', 'peak_climber_g', 'peak_belayer_kN'].map((k) => meas(k)).concat([
  meas('climber_wall_km_h', { get: (s) => (s.climber_wall_hit ? s.climber_wall_hit.speed_m_s * 3.6 : null), none: (s) => (s.climber_swings === false || s.climber_on_slab ? 'slab' : s.ground_hit ? '–' : 'none') })]);
const ABOVE = meas('lowest_height_m');
/* a column or block by its key; a key with none stops the page loading */
const measOf = (k) => { const m = MEAS.concat([ABOVE]).find((x) => x.k === k); if (!m) throw new Error('no number ' + k); return m; };
const WALLM = measOf('climber_wall_km_h');
const measList = () => (ALL.some((r) => r.sc && r.sc.summary.climber_wall_hit) ? MEAS : MEAS.filter((m) => m !== WALLM)); // into the wall only when some fall gets there
const caught = (k) => /_kN$|_g$/.test(k); // a number of the catch: none when friction holds the climber on the rock (climber_stops)
const mv = (m, r) => (r.sc.summary.climber_stops && caught(m.k) ? null : m.get ? m.get(r.sc.summary) : r.sc.summary[m.k]);
const noneOf = (m, s) => (m.none ? m.none(s) : '–');
const fm = (m, v) => (m.d === 1 ? f1(v) : String(Math.round(v)));
const fmu = (m, r) => { const v = mv(m, r); return v == null ? noneOf(m, r.sc.summary) : fm(m, v) + ' ' + m.u; };

/* ---------- the falls in groups ----------
   The falls are put together by set, by catch, or by any setting the sets differ in, and the groups are then drawn one
   of three ways. A group is { key, title, show, falls }: show is the set it stands for, when it is one. Every fall has
   a short label that says what its group's heading does not. */
const LOOKS = [['cards', 'Cards'], ['bars', 'Bars'], ['table', 'Table']];
/* the settings the sets differ in: only these can group the falls */
const groupFields = () => FIELDS.filter((f) => { const u = S.sets.filter((s) => inUse(f, s)); return u.some((s) => s[f.k] !== u[0][f.k]); });
function groupsNow() {
  const fields = groupFields(), by = S.group === 'set' || S.group === 'catch' || fields.some((f) => f.k === S.group) ? S.group : (S.group = 'set');
  const names = S.sets.map((_, i) => setName(i)), of = (test) => ALL.filter(test);
  const gr = { by, choices: [['set', 'Set'], ['catch', 'Catch']].concat(fields.map((f) => [f.k, f.label])) };
  if (by === 'set') {
    gr.groups = S.sets.map((_, i) => ({ key: 'set' + i, title: names[i], chip: LETTER[i], show: i, falls: of((r) => r.si === i) }));
    gr.label = (r) => ({ text: r.name, short: r.short });
  } else if (by === 'catch') {
    gr.groups = CATCHES.filter((c) => ALL.some((r) => r.kind === c.v)).map((c) => ({ key: c.v, title: c.name, color: COL[c.v], show: null, falls: of((r) => r.kind === c.v) }));
    gr.label = (r) => ({ chip: LETTER[r.si], text: names[r.si] });
  } else {
    const f = fieldOf(by), vals = [];
    S.sets.forEach((s) => { if (!vals.includes(s[f.k])) vals.push(s[f.k]); });
    gr.groups = vals.map((v, i) => { const t = f.name(v); return { key: by + i, title: t.charAt(0).toUpperCase() + t.slice(1), show: null, falls: of((r) => r.set[f.k] === v) }; });
    gr.label = (r) => ({ chip: LETTER[r.si], text: r.short });
  }
  return gr;
}
/* a fall's label: its set's letter where the heading does not say the set, then its words; tight: the short ones, for a table's row */
const labHTML = (L, tight) => `${L.chip ? `<b class="sl">${L.chip}</b>` : ''}<span>${esc(tight && L.short || L.text)}</span>`;
/* a group's heading; one that stands for a set is pressed to put that set on the wall */
function headHTML(g, cls) {
  if (g.show == null) return `<div class="${cls}"${g.color ? ` style="--c:${g.color}"><i></i>` : '>'}<span>${esc(g.title)}</span></div>`;
  const on = g.show === S.cur;
  return `<button class="${cls}" data-act="show" data-v="${g.show}" aria-pressed="${on}" aria-label="Set ${g.chip}: ${esc(g.title)}${on ? ', on the wall' : ''}" title="${on ? 'On the wall' : 'Show this set on the wall'}"><b class="sl">${g.chip}</b><span>${esc(g.title)}</span></button>`;
}
const segHTML = (act, what, opts, now) => `<div class="ct"><span>${what}</span><div class="seg sm" role="group" aria-label="${what}">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === now}">${esc(t)}</button>`).join('')}</div></div>`;
/* Every fall with a warning carries a mark, amber or red after its worst warning; pointing at the mark or pressing it
   shows the warnings (warnTip in 4_ui.js). They are written nowhere else. */
const hasAlert = (r) => !!r.sc && r.sc.summary.alerts.length > 0;
const markHTML = (r) => (hasAlert(r) ? `<span class="wi ${r.sc.summary.warning_level}" role="button" tabindex="0" title="" data-warn="${r.id}" aria-label="${esc('Warning: ' + r.sc.summary.warnings.join('. '))}.">${r.sc.summary.warning_level === 'red' ? IC.crit : IC.amber}</span>` : '');
/* the colour of an impact's number, by its warning; the landing's for a fall that reaches the ground (or a ledge) */
const impactCls = (kmhv) => { const l = impactLevel(kmhv); return l === 'red' ? 'bad' : l === 'amber' ? 'amb' : ''; };
const groundCls = (s) => impactCls(s.ground_hit.speed_m_s * 3.6);
function warnTipHTML(id) {
  const r = ALL.find((x) => x.id === id); if (!r || !hasAlert(r)) return '';
  return r.sc.summary.alerts.map((w) => `<p class="wl ${w.level}">${esc(w.text[0].toUpperCase() + w.text.slice(1))}.</p>`).join('');
}
/* One fall as a bar drawn to scale: light while falling free, solid while the rope brakes, a white
   dot where the climber comes to rest, and the belayer as a dot lifted off the ground beside it. */
function fallBar(r, cx, y, wd) {
  const s = r.sc.summary, st = seriesStart(r), tight = st - s.free_fall_m, bx = cx + wd / 2 + Math.max(7, wd * 0.5);
  let h = `<path d="M${cx} ${n1(y(0))}V${n1(y(st))}" stroke="#dfe4f6" stroke-width="${wd}"/>`;
  h += `<rect x="${cx - wd / 2}" y="${n1(y(st))}" width="${wd}" height="${n1(y(s.lowest_height_m) - y(st))}" rx="${wd / 2}" fill="${r.color}" opacity=".38"/>`;
  if (tight > s.lowest_height_m) h += `<rect x="${cx - wd / 2}" y="${n1(y(tight))}" width="${wd}" height="${n1(y(s.lowest_height_m) - y(tight))}" rx="${Math.min(wd / 2, (y(s.lowest_height_m) - y(tight)) / 2)}" fill="${r.color}"/>`;
  if (!s.ground_hit) h += `<circle cx="${cx}" cy="${n1(y(s.rest_height_m))}" r="${Math.max(2.5, wd / 2 - 4)}" fill="#fff"/>`;
  h += `<path d="M${n1(bx)} ${n1(y(0))}V${n1(y(s.belayer_lift_m))}" stroke="${r.color}" stroke-width="2"/><circle cx="${n1(bx)}" cy="${n1(y(s.belayer_lift_m))}" r="${Math.max(3, wd * 0.2)}" fill="${r.color}" stroke="#fff" stroke-width="1.5"/>`;
  return `<g>${h}</g>`;
}
/* ---------- cards: one row per group, in it one card per fall ----------
   Every fall is the same small card: the fall drawn to scale, five numbers, and the pull on the climber as a curve. The
   scales are shared by all falls, so the cards compare from one group to the next. The small differences are from the
   first fall on the page: set A's first catch. */
/* one word per number, so that four cards fit side by side; the whole of it is the tooltip */
const nb = (t) => t.replace(/\w+-\w+/g, '<span class="nb">$&</span>'); // G-force stays in one piece
const longShort = (long, short) => `<span class="lg">${long}</span><span class="sh">${short}</span>`; // a card with room says it in full
const cardLabel = (k) => longShort(NUM[k].name, NUM[k].short);
const NUMS = ['total_fall_m', 'lowest_height_m', 'peak_climber_kN', 'peak_climber_g', 'peak_belayer_kN'];
const swings = (r) => r.sc.summary.climber_swings && !r.sc.summary.ground_hit;
/* friction holds the climber on the rock before the rope comes tight */
const stopsText = (s) => (s.climber_stops.after_m < 0.05 ? 'The rock is too flat to slide on: the climber stays put.' : 'The climber stops on the rock after ' + f1(s.climber_stops.after_m) + ' m.') + ' The rope does not come tight.';
/* the fall has an impact speed into the wall (0 when the swing never reaches it): the climber swings, does not hit the
   ground and does not slide down a slab. The cards and the falls file go by it. */
const wallCounts = (s) => s.climber_swings && !s.ground_hit && !s.climber_on_slab;
const hitsWall = (r) => wallCounts(r.sc.summary);
/* how x differs from y as the two are shown, with d decimals; nothing when they read the same */
const shownDelta = (x, y, d) => { const p = 10 ** d, v = (Math.round(x * p) - Math.round(y * p)) / p; return v ? signed(v, d) : ''; };
/* the curve of a card is kept with the fall's result, and drawn again only when the scale it is on changes */
const SPARK = new WeakMap();
function sparkHTML(r, fmax) {
  const c = SPARK.get(r.sc); if (c && c.k === fmax) return c.h;
  const a = r.sc.series.climber_force_kN, T = 2, sw = 160, sh = 28, nS = Math.min(a.length, Math.round(T / DT) + 1), yv = (v) => sh - 2 - (sh - 8) * v / fmax;
  let d = '', pi = 0, lx = 0;
  for (let i = 1; i < nS; i++) if (a[i] > a[pi]) pi = i;
  for (let i = 0; i < nS; i++) { if (i % 2 && i !== pi) continue; lx = n1(sw * i * DT / T); d += (i ? 'L' : 'M') + lx + ' ' + n1(yv(a[i])); } // every other point, and the peak
  const h = `<div class="spw"><svg class="sp" viewBox="0 0 ${sw} ${sh}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}L${lx} ${sh - 2}L0 ${sh - 2}Z" fill="${r.color}" opacity=".16"/><path d="${d}" fill="none" stroke="${r.color}" stroke-width="1.75" vector-effect="non-scaling-stroke" stroke-linejoin="round"/><path d="M0 ${sh - 2}H${sw}" stroke="#c9d0ea" vector-effect="non-scaling-stroke"/></svg>` +
    `<i class="pk" style="left:${(pi * DT / T * 100).toFixed(1)}%;top:${(yv(a[pi]) / sh * 100).toFixed(1)}%"></i></div>`;
  SPARK.set(r.sc, { k: fmax, h });
  return h;
}
function cardsHTML(gr, f) {
  const all = ALL.filter((r) => r.sc), b = ALL[0] && ALL[0].sc ? ALL[0] : null, diffs = !!b && ALL.length > 1; // the differences are from set A's first catch
  const top = Math.max(1, ...all.map(seriesStart)), Hc = 92, y = (m) => Hc - 3 - m * (Hc - 9) / (top + 0.3);
  const fmax = Math.max(0.5, ...all.map((r) => r.sc.summary.peak_climber_kN)) * 1.15, wallRow = all.some(swings);
  const row = (label, tip, val, unit, d, cls) => `<div${cls ? ` class="${cls}"` : ''} title="${tip}"><dt>${label}</dt><dd><b>${val}${unit ? `<small>${unit}</small>` : ''}</b><em>${d}</em></dd></div>`;
  const card = (r) => {
    const fh = `<div class="fh" title="${esc(r.title)}"><i></i>${labHTML(gr.label(r))}`;
    if (!r.sc) return `<div class="fc wait" style="--c:${r.color}">${fh}</div><p>${r.error ? 'Not simulated' : 'Simulating'}</p></div>`;
    const s = r.sc.summary, cmp = b && r !== b;
    let rows = NUMS.map((k) => { const label = cardLabel(k), tip = tipOf(k); return k === 'lowest_height_m' && s.ground_hit ? row(label, tip, longShort('hits the ground', 'hits it'), '', '', groundCls(s)) : s.climber_stops && caught(k) ? row(label, tip, '–', '', '', 'na') : row(label, tip, f1(s[k]), NUM[k].u, cmp && !(b.sc.summary.climber_stops && caught(k)) ? shownDelta(s[k], b.sc.summary[k], 1) : ''); }).join('');
    const wl = cardLabel('climber_wall_km_h');
    if (wallRow) rows += hitsWall(r) ? row(wl, WALL_T, Math.round(s.climber_wall_km_h), 'km/h', cmp && hitsWall(b) ? shownDelta(s.climber_wall_km_h, b.sc.summary.climber_wall_km_h, 0) : '', impactCls(s.climber_wall_km_h)) : row(wl, WALL_T, '–', '', '', 'na');
    return `<div class="fc${r === f ? ' on' : ''}" role="button" tabindex="0" aria-pressed="${r === f}" data-act="focus" data-v="${r.id}" style="--c:${r.color}">
      ${fh}${markHTML(r)}</div>
      <div class="fb"><svg viewBox="0 0 24 ${Hc}" width="24" height="${Hc}" aria-hidden="true">${fallBar(r, 7, y, 10)}<path d="M1 ${Hc - 2}H23" stroke="${INK}" stroke-width="2" stroke-linecap="round"/></svg><dl>${rows}</dl></div>${s.climber_stops ? `<p class="fnote">${stopsText(s)}</p>` : sparkHTML(r, fmax)}
    </div>`;
  };
  const n = clamp(Math.max(...gr.groups.map((g) => g.falls.length)), 2, 4); // cards across: as many as the fullest group has, four at most
  let h = `<div class="frs n${n}${diffs ? '' : ' nod'}" style="--n:${n}">`;
  gr.groups.forEach((g) => { h += `<div class="fr" role="group" aria-label="${esc(g.title)}">${headHTML(g, 'fl')}<div class="fcs">${g.falls.map(card).join('')}</div></div>`; });
  return h + `</div><p class="cap">The light bar is the free fall, the solid bar the fall on the rope. The curve is the force on the climber in the first 2 s.${diffs ? ` Small numbers are the difference from set A, ${esc(b.name.toLowerCase())}.` : ''}</p>`;
}
/* ---------- bars: one block per number ----------
   Every number has a small block of its own, and in it every fall is one slim line: a bar on a scale the lines of the
   block share, in the colour of its catch, with the value at its end. The lines stand under their group's heading. */
const BLOCKS = ['peak_climber_kN', 'peak_climber_g', 'peak_belayer_kN', 'total_fall_m', 'lowest_height_m', 'climber_wall_km_h'].map((k) => [measOf(k), NUM[k].what]);
/* one fall in one block; mark: this block carries the red mark of a fall with a warning */
function lineHTML(m, what, r, lab, f, mx, mark) {
  const lb = `<span class="lb">${lab}${mark ? markHTML(r) : ''}</span>`;
  if (!r.sc) return `<div class="ln wait">${lb}<span class="bw"><em>${r.error ? 'Not simulated' : 'Simulating'}</em></span></div>`;
  const s = r.sc.summary, v = mv(m, r), hit = m === ABOVE && s.ground_hit, no = hit ? 'hits it' : v == null ? noneOf(m, s) : '', hc = hit ? groundCls(s) : '';
  return `<button class="ln${r === f ? ' on' : ''}" data-act="focus" data-v="${r.id}" aria-pressed="${r === f}" aria-label="${esc(r.title)}: ${what.toLowerCase()} ${no || fm(m, v) + ' ' + m.u}" style="--c:${r.color}">${lb}<span class="bw">` +
    (no ? `<em${hc ? ` class="${hc}"` : ''}>${no}</em>` : `<i style="--p:${(v / mx).toFixed(3)}"></i><b${m === WALLM && impactCls(v) ? ` class="${impactCls(v)}"` : ''}>${fm(m, v)}</b>`) + '</span></button>';
}
function barsHTML(gr, f) {
  const heads = gr.groups.length > 1, wall = measList().includes(WALLM), done = ALL.filter((r) => r.sc), labs = new Map(ALL.map((r) => [r, labHTML(gr.label(r))]));
  let h = `<div class="mbs${gr.by === 'catch' ? ' long' : ''}">`;
  BLOCKS.forEach(([m, what], bi) => {
    if (m === WALLM && !wall) return;
    const mx = Math.max(1e-6, ...done.map((r) => mv(m, r) || 0));
    h += `<section class="mb"><h3>${what}<span>${m.u}</span></h3>`;
    gr.groups.forEach((g) => { h += `<div class="mg">${heads ? headHTML(g, 'gh') : ''}${g.falls.map((r) => lineHTML(m, what, r, labs.get(r), f, mx, !bi)).join('')}</div>`; });
    h += '</section>';
  });
  return h + `</div><p class="cap">Press a row to select that fall.</p>`;
}
/* ---------- table: one card per group, in it one row per fall ----------
   The same numbers stand in the same columns in every card, and the pull on the climber is a bar on a scale all cards share. */
function tableHTML(gr, f) {
  const cols = measList(), mx = Math.max(1e-6, ...ALL.filter((r) => r.sc).map((r) => r.sc.summary.peak_climber_kN));
  const head = `<div class="trh"><span></span>${cols.map((m) => `<span title="${esc(m.t)}">${nb(m.s)}<small>${m.us != null ? m.us : m.u}</small></span>`).join('')}<span></span></div>`;
  let h = `<div class="tcs${gr.by === 'catch' ? ' long' : ''}" style="--g:${cols.map((m) => `minmax(0,${m === WALLM ? 1.3 : 1}fr)`).join(' ')}">`;
  gr.groups.forEach((g) => {
    h += `<div class="tc">${headHTML(g, 'tch')}${head}`;
    g.falls.forEach((r) => {
      const L = gr.label(r), cur = gr.by !== 'set' && r.si === S.cur ? ' cur' : '', lab = `<span class="tl" title="${esc(r.title)}">${L.chip ? '' : '<i></i>'}${labHTML(L, true)}</span>`;
      if (!r.sc) { h += `<div class="tr wait${cur}" style="--c:${r.color}">${lab}<span class="w">${r.error ? 'Not simulated' : 'Simulating'}</span></div>`; return; }
      const s = r.sc.summary;
      h += `<button class="tr${cur}${r === f ? ' on' : ''}" data-act="focus" data-v="${r.id}" aria-pressed="${r === f}" aria-label="${esc(r.title + ': ' + cols.map((m) => m.s.toLowerCase() + ' ' + fmu(m, r)).join(', '))}" style="--c:${r.color}">${lab}` +
        cols.map((m) => { const v = mv(m, r); return `<span class="n${v == null ? ' na' : m === WALLM && impactCls(v) ? ' ' + impactCls(v) : ''}">${v == null ? esc(noneOf(m, s)) : fm(m, v)}</span>`; }).join('') +
        (markHTML(r) || '<span class="wi"></span>') + `<span class="bar"><i style="width:${Math.max(2, s.peak_climber_kN / mx * 100).toFixed(1)}%"></i></span></button>`;
    });
    h += '</div>';
  });
  return h + `</div><p class="cap">The bar is the peak force on the climber.</p>`;
}

/* ---------- detailed: strip charts that share one time axis ---------- */
function stripSVG(el, list, f, cfg, last) {
  const w = Math.max(280, el.clientWidth), L = 34, R = 10, Tm = 14, Bm = last ? 24 : 6, ph = cfg.h, H = Tm + ph + Bm;
  const lo = cfg.min || 0, x = (s) => L + (w - L - R) * s / SMAX, y = (v) => Tm + ph - ph * (v - lo) / (cfg.max - lo);
  const tf = f.sc.summary.free_fall_time_s;
  let h = `<svg viewBox="0 0 ${w} ${H}" height="${H}" role="img" aria-label="${esc(cfg.title)} over time">`;
  h += `<rect x="${x(0)}" y="${Tm}" width="${x(tf) - x(0)}" height="${ph}" fill="#f4f6fd"/>`;
  for (let v = lo; v <= cfg.max + 1e-9; v += cfg.step) h += `<path d="M${L} ${n1(y(v))}H${w - R}" stroke="${v > lo ? '#e7ebf8' : '#a9afd0'}"/><text x="${L - 7}" y="${n1(y(v) + 4)}" text-anchor="end" class="axt">${v}</text>`;
  const gs = SMAX > 40 ? 10 : SMAX > 20 ? 5 : SMAX > 12 ? 2 : SMAX > 6 ? 1 : 0.5; // a long simulation time has its seconds further apart
  for (let s = gs; s <= SMAX + 1e-9; s += gs) { h += `<path d="M${n1(x(s))} ${Tm}V${Tm + ph}" stroke="#eef1fa"/>`; if (last && !(s === gs && x(gs) - x(0) < 74)) h += `<text x="${n1(x(s))}" y="${H - 6}" text-anchor="middle" class="axt">${gs < 1 ? s.toFixed(1) : s}${Math.abs(s - SMAX) < 1e-9 || s + gs > SMAX + 1e-9 ? ' s' : ''}</text>`; }
  if (last) h += `<text x="${x(0)}" y="${H - 6}" text-anchor="start" class="axt">comes off</text>`;
  (cfg.refs || []).forEach((r) => { h += `<path d="M${L} ${n1(y(r[0]))}H${w - R}" stroke="#4b4f7d" stroke-width="1.500" stroke-dasharray="6 4"/><text x="${w - R}" y="${n1(y(r[0]) - 5)}" text-anchor="end" class="axt">${esc(r[1])}</text>`; });
  h += `<path d="M${n1(x(tf))} ${Tm - 2}V${Tm + ph}" stroke="#4b4f7d" stroke-width="1.500" stroke-dasharray="6 4"/>`;
  if (cfg.first) h += `<text x="${n1(x(tf) + 6)}" y="${Tm + 9}" class="axt">rope comes tight</text><text x="${n1(x(tf) - 6)}" y="${Tm + 9}" text-anchor="end" class="axt">free fall</text>`;
  const order = list.filter((r) => r !== f).concat([f]);
  order.forEach((r) => {
    const t0 = r.sc.summary.free_fall_time_s, a = r.sc.series[cfg.key];
    let d = '';
    if (cfg.key === 'climber_height_m') for (let i = 0; i <= 16; i++) { const s = t0 * i / 16; d += (i ? 'L' : 'M') + n1(x(s)) + ' ' + n1(y(valueAt(r, cfg.key, s))); }
    else d = `M${n1(x(0))} ${n1(y(lo))}L${n1(x(t0))} ${n1(y(lo))}`;
    for (let i = 0; i < a.length; i++) d += 'L' + n1(x(t0 + i * DT)) + ' ' + n1(y(a[i]));
    h += `<path d="${d}" fill="none" stroke="${r.color}" stroke-width="${r === f ? 2.6 : 2}" stroke-linejoin="round" stroke-linecap="round"${r === f ? '' : ' opacity=".85"'}/>`;
  });
  if (cfg.peak) order.forEach((r) => {
    const a = r.sc.series[cfg.key], pk = Math.max(...a), ti = a.indexOf(pk), px = x(r.sc.summary.free_fall_time_s + ti * DT);
    h += `<circle cx="${n1(px)}" cy="${n1(y(pk))}" r="${r === f ? 4.5 : 3.5}" fill="${r.color}" stroke="#fff" stroke-width="2"/>`;
    if (r === f) h += `<text x="${n1(px)}" y="${n1(y(pk) - 9)}" text-anchor="middle" class="axl" paint-order="stroke" stroke="#fff" stroke-width="4">${f1(pk)} ${cfg.unit}</text>`;
  });
  h += `<path class="hov" d="M0 ${Tm}V${Tm + ph}" stroke="#7f84ad" stroke-width="1" opacity="0"/><g class="cur"><path d="M0 ${Tm - 4}V${Tm + ph}" stroke="${INK}" stroke-width="2" stroke-linecap="round"/>${order.map((r) => `<circle r="4.500" fill="${r.color}" stroke="#fff" stroke-width="2"/>`).join('')}</g>`;
  h += `<rect class="hit" x="${L}" y="0" width="${w - L - R}" height="${H}" fill="transparent"/></svg>`;
  el.innerHTML = `<div class="st"><b>${esc(cfg.title)}</b><span>${esc(cfg.unitLabel)}${csvBtn('chart:' + cfg.key, cfg.title.toLowerCase())}</span></div>` + h;
  const sv = el.querySelector(':scope > svg'), cur = sv.querySelector('.cur');
  const c = { sv, x, y, L, R, w, key: cfg.key, unit: cfg.unit, order, cur, dots: cur.querySelectorAll('circle'), hov: sv.querySelector('.hov'), title: cfg.title };
  CH.push(c);
  const sOf = (e) => { const r = sv.getBoundingClientRect(); return clamp(((e.clientX - r.left) / r.width * w - L) / (w - L - R) * SMAX, 0, SMAX); };
  let down = false;
  sv.addEventListener('pointerdown', (e) => { down = true; try { sv.setPointerCapture(e.pointerId); } catch (_) {} pause(); seek(sOf(e)); });
  sv.addEventListener('pointermove', (e) => { const s = sOf(e); if (down) seek(s); hoverS = s; paintHover(); showTip(e, tipHTML(s, f, [c])); });
  const up = () => { down = false; };
  sv.addEventListener('pointerup', up); sv.addEventListener('pointercancel', up);
  sv.addEventListener('pointerleave', () => { hoverS = null; paintHover(); hideTip(); });
}
function tipHTML(s, f, charts) {
  const tf = f.sc.summary.free_fall_time_s;
  let h = `<div class="hd">${s < tf ? f2(s) + ' s after coming off, in free fall' : f2(s - tf) + ' s after the rope comes tight'}</div>`;
  charts.forEach((c) => c.order.slice().reverse().forEach((r) => { h += `<div class="r" style="--c:${r.color}"><i></i><b>${f1(valueAt(r, c.key, s))} ${c.unit}</b><span>${esc(r.name)}</span></div>`; }));
  return h;
}
const tipEl = $('#tip');
function showTip(e, html) {
  tipEl.innerHTML = html; tipEl.classList.add('on');
  const r = tipEl.getBoundingClientRect(); let x = e.clientX + 16, y = e.clientY - r.height - 12;
  if (x + r.width > window.innerWidth - 8) x = e.clientX - r.width - 16;
  if (y < 8) y = e.clientY + 18;
  tipEl.style.left = Math.max(8, x) + 'px'; tipEl.style.top = y + 'px';
}
const hideTip = () => tipEl.classList.remove('on');
function paintHover() { CH.forEach((c) => { if (hoverS == null) c.hov.setAttribute('opacity', 0); else { c.hov.setAttribute('opacity', 1); c.hov.setAttribute('transform', `translate(${n1(c.x(hoverS))} 0)`); } }); }
function paintCharts() {
  const s = clamp(S.s, 0, SMAX);
  CH.forEach((c) => {
    c.cur.setAttribute('transform', `translate(${n1(c.x(s))} 0)`);
    c.order.forEach((r, i) => c.dots[i].setAttribute('cy', n1(c.y(valueAt(r, c.key, s)))));
  });
}
function drawLoadsHTML(list, f) {
  const n = f.sc.summary.peak_draw_loads_kN.length, mxv = Math.max(...list.map((r) => Math.max(...r.sc.summary.peak_draw_loads_kN))), mx = Math.ceil(mxv + 0.2);
  const bh = 7, gap = 2, rowH = Math.max(30, list.length * (bh + gap) + 14), w = clamp(($('#results').clientWidth || 684) - 44, 280, 760), L = 62, R = 64, H = n * rowH + 26, x = (v) => L + (w - L - R) * v / mx;
  let h = `<svg viewBox="0 0 ${w} ${H}" style="display:block;width:100%;height:auto;margin-top:12px" role="img" aria-label="Peak load on each quickdraw">`;
  for (let v = 0; v <= mx; v++) h += `<path d="M${x(v)} 4V${H - 22}" stroke="${v ? '#e7ebf8' : '#a9afd0'}"/><text x="${x(v)}" y="${H - 6}" text-anchor="middle" class="axt">${v}${v === mx ? ' kN' : ''}</text>`;
  for (let i = n - 1, row = 0; i >= 0; i--, row++) {
    const y0 = 4 + row * rowH, all0 = list.every((r) => r.sc.summary.peak_draw_loads_kN[i] < 0.05);
    h += `<g class="dl" data-i="${i}"><rect x="0" y="${y0}" width="${w}" height="${rowH}" fill="transparent"/><text x="${L - 10}" y="${y0 + rowH / 2 + 4}" text-anchor="end" class="axl">${i === n - 1 ? 'Last' : i === 0 ? 'First' : 'No. ' + (i + 1)}</text>`;
    if (all0) h += `<text x="${L + 8}" y="${y0 + rowH / 2 + 4}" class="axt">0 kN, the rope runs straight through</text>`;
    else {
      const top = y0 + (rowH - list.length * (bh + gap) + gap) / 2;
      list.forEach((r, j) => {
        const v = r.sc.summary.peak_draw_loads_kN[i], yy = top + j * (bh + gap), x1 = x(v), rr = Math.min(3.5, (x1 - L) / 2);
        h += `<path d="M${L} ${yy}H${n1(x1 - rr)}a${rr} ${rr} 0 0 1 ${rr} ${rr}v${bh - 2 * rr}a${rr} ${rr} 0 0 1 ${-rr} ${rr}H${L}Z" fill="${r.color}"/>`;
        if (r === f) h += `<text x="${n1(x1 + 7)}" y="${yy + bh - 0.5}" class="axl">${f1(v)}</text>`;
      });
    }
    h += '</g>';
  }
  return h + '</svg>';
}
const CMP = ['peak_climber_kN', 'peak_climber_g', 'peak_belayer_kN', 'peak_top_draw_kN', 'climber_wall_km_h', 'total_fall_m', 'lowest_height_m', 'belayer_lift_m'].map((k) => [k, NUM[k].name, NUM[k].u, NUM[k].d]);
function cmpTableHTML(list, f, b) {
  let h = '<div class="scrollx"><table class="t"><thead><tr><th>Catch</th>' + CMP.map((c) => `<th>${nb(c[1])}<span class="u">${c[2]}</span></th>`).join('') + '</tr></thead><tbody>';
  list.forEach((r) => {
    h += `<tr class="rw${r === f ? ' foc' : ''}" tabindex="0" role="button" aria-pressed="${r === f}" data-act="focus" data-v="${r.id}"><td><span class="nm" style="--c:${r.color}"><i></i><span>${esc(r.name)}</span></span></td>`;
    const cv = (x, k) => (x.sc.summary.climber_stops && caught(k) ? null : x.sc.summary[k]);
    CMP.forEach((c) => { const v = cv(r, c[0]), bv = cv(b, c[0]), d = r === b || v == null || bv == null ? '' : shownDelta(v, bv, c[3]); const hit = c[0] === 'lowest_height_m' && r.sc.summary.ground_hit, cls = hit ? groundCls(r.sc.summary) : v == null ? 'na' : c[0] === 'climber_wall_km_h' ? impactCls(v) : ''; h += `<td${cls ? ` class="${cls}"` : ''}>${hit ? 'hits it' : v == null ? '–' : fm({ d: c[3] }, v)}<span class="d">${hit ? '' : d}</span></td>`; });
    h += '</tr>';
  });
  return h + '</tbody></table></div>';
}
/* Every number goes out as a file: one line per fall in the first, one line per fall and hundredth of a second in the other.
   The files and the tables behind the charts hold every fall that was run, of every set, each under its set's name and its catch. */
const dataList = () => ALL.filter((r) => r.sc);
const csvText = (rows) => rows.map((r) => r.map((v) => { const t = v == null ? '' : typeof v === 'number' ? (Number.isFinite(v) ? String(+v.toFixed(4)) : '') : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; }).join(',')).join('\r\n') + '\r\n';
function fallsCSV(list) {
  const nd = Math.max(...list.map((r) => r.sc.summary.peak_draw_loads_kN.length));
  const C = [['fall', (r) => r.full], ['set', (r) => LETTER[r.si]], ['rope', (r) => r.sc.setup.rope], ['belay_device', (r) => r.sc.setup.device], ['catch', (r) => r.sc.setup.catch], ['based_on_guesses', (r) => (r.guess ? 'yes' : 'no')],
    ['climber_kg', (r) => r.sc.setup.climber_kg], ['belayer_kg', (r) => r.sc.setup.belayer_kg], ['slack_m', (r) => r.sc.setup.slack_m], ['above_last_bolt_m', (r) => r.sc.setup.above_last_bolt_m], ['last_quickdraw_m', (r) => r.sc.setup.draw_lengths_m[r.sc.setup.draw_lengths_m.length - 1]],
    ['belayer_from_first_bolt_out_m', (r) => r.sc.setup.belayer_out_m], ['belayer_from_first_bolt_sideways_m', (r) => r.sc.setup.belayer_sideways_m],
    ['bodies', (r) => r.sc.setup.bodies], ['carabiner_friction', (r) => r.sc.setup.carabiner_friction], ['grip_on_the_ground', (r) => r.sc.setup.grip], ['soft_catch_jump_m', (r) => r.sc.setup.jump_m], ['soft_catch_jump_after_tight_s', (r) => r.sc.setup.jump_delay_s],
    ['rescue_catch_reaction_s', (r) => r.sc.setup.reaction_s], ['rescue_catch_drop_m', (r) => (r.kind === 'rescue' ? r.sc.summary.ledge_m : null)], ['anchored_catch_sling_m', (r) => r.sc.setup.sling_m]];
  for (let i = 0; i < nd; i++) C.push(['quickdraw_' + (i + 1) + '_m', (r) => r.sc.setup.draw_lengths_m[i]]); // each quickdraw's length, from the ground up
  const sm = (k, n) => C.push([n || k, (r) => r.sc.summary[k]]);
  sm('free_fall_m'); sm('free_fall_time_s'); sm('impact_speed_m_s', 'speed_when_rope_comes_tight_m_s'); sm('climber_start_height_m'); sm('lowest_height_m'); sm('total_fall_m', 'fall_m'); sm('rest_height_m');
  C.push(['push_off_m_s', (r) => (r.sc.summary.climber_swings ? r.sc.summary.push_off_m_s : '')], ['into_wall_m_s', (r) => { const s = r.sc.summary; return !wallCounts(s) ? '' : s.climber_wall_hit ? s.climber_wall_hit.speed_m_s : 0; }],
    ['into_wall_km_h', (r) => { const s = r.sc.summary; return !wallCounts(s) ? '' : s.climber_wall_km_h; }], ['into_wall_after_tight_s', (r) => { const w = r.sc.summary.climber_wall_hit; return w ? w.t_s : ''; }],
    ['ground_fall_m_s', (r) => (r.sc.summary.ground_hit ? r.sc.summary.ground_hit.speed_m_s : '')]);
  sm('peak_climber_kN'); sm('peak_climber_g'); sm('time_of_peak_s', 'peak_after_tight_s'); sm('peak_belayer_kN'); sm('peak_top_draw_kN', 'peak_last_quickdraw_kN');
  for (let i = 0; i < nd; i++) C.push(['peak_quickdraw_' + (i + 1) + '_kN', (r) => r.sc.summary.peak_draw_loads_kN[i]]);
  C.push(['rope_on_rock_places', (r) => r.sc.summary.peak_rock_loads_kN.length], ['rope_on_rock_peak_kN', (r) => (r.sc.summary.peak_rock_loads_kN.length ? Math.max(...r.sc.summary.peak_rock_loads_kN) : '')], ['rock', (r) => r.sc.summary.rock || '']);
  sm('belayer_dragged_m', 'belayer_pulled_to_wall_m'); sm('belayer_lift_m', 'belayer_lifted_m'); C.push(['belayer_steps_back_m', (r) => -r.sc.summary.belayer_travel_min_m]); sm('device_slip_m'); sm('rope_out_m');
  C.push(['warning_level', (r) => r.sc.summary.warning_level]); C.push(['warnings', (r) => r.sc.summary.warnings.join('; ')]);
  return csvText([C.map((c) => c[0])].concat(list.map((r) => C.map((c) => c[1](r)))));
}
function seriesCSV(list) {
  const K = ['climber_height_m', 'climber_out_m', 'climber_force_kN', 'belayer_force_kN', 'top_draw_load_kN', 'belayer_along_m', 'belayer_up_m', 'device_slip_m'];
  const rows = [['fall', 'after_tight_s'].concat(K)];
  list.forEach((r) => { const a = r.sc.series, n = a.climber_height_m.length; for (let i = 0; i < n; i++) rows.push([r.full, i * DT].concat(K.map((k) => a[k][i]))); });
  return csvText(rows);
}
/* The table behind one chart: time since the climber lets go down the side, one column for every fall that was run. */
const CHART_FILES = { climber_height_m: 'climber-height-m', top_draw_load_kN: 'last-quickdraw-kN', climber_force_kN: 'climber-kN', belayer_force_kN: 'belayer-kN' };
function chartCSV(list, key) {
  const rows = [['after_letting_go_s'].concat(list.map((r) => r.full))];
  const end = Math.max(3.5, ...list.map((r) => r.sc.summary.free_fall_time_s + (r.sc.series[key].length - 1) * DT));
  for (let i = 0; i * DT <= end + 1e-9; i++) { const s = i * DT; rows.push([s].concat(list.map((r) => (s > r.sc.summary.free_fall_time_s + (r.sc.series[key].length - 1) * DT + 1e-9 ? '' : valueAt(r, key, s))))); }
  return csvText(rows);
}
function drawsCSV(list) {
  const nd = Math.max(...list.map((r) => r.sc.summary.peak_draw_loads_kN.length)), rows = [['quickdraw_from_the_ground'].concat(list.map((r) => r.full))];
  for (let i = 0; i < nd; i++) rows.push([i + 1].concat(list.map((r) => r.sc.summary.peak_draw_loads_kN[i])));
  return csvText(rows);
}
const csvBtn = (v, what) => `<button class="tbl" data-act="csv" data-v="${v}" title="Download this chart as a table, every fall in its own column" aria-label="Download ${esc(what)} as a table for every fall">${IC.down}.csv</button>`;
function downloadCSV(which) {
  const list = dataList(); if (!list.length) return;
  const key = which.startsWith('chart:') ? which.slice(6) : null;
  const text = key ? chartCSV(list, key) : which === 'draws' ? drawsCSV(list) : which === 'series' ? seriesCSV(list) : fallsCSV(list);
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  a.href = url; a.download = 'whipper-' + (key ? CHART_FILES[key] || key : which === 'draws' ? 'quickdraw-peaks-kN' : which === 'series' ? 'over-time' : 'falls') + '.csv'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const dataHTML = () => { const n = dataList().length; return `<div class="card data"><h4>Downloads</h4><div class="sub">${n === 1 ? 'This fall' : (n === 2 ? 'Both' : 'All ' + n) + ' falls'} as CSV files, for a spreadsheet.</div><div class="dls"><button class="btn ghost" data-act="csv" data-v="falls">${IC.down}Peaks and distances<small>.csv</small></button><button class="btn ghost" data-act="csv" data-v="series">${IC.down}Forces and height over time<small>.csv</small></button></div></div>`; };
function seriesTableHTML(f) {
  const a = f.sc.series; let h = '<div class="scrollx"><table class="t"><thead><tr><th>After the rope comes tight</th><th>Climber height<span class="u">m</span></th><th>Force on the climber<span class="u">kN</span></th><th>Force on the belayer<span class="u">kN</span></th><th>Force on the last quickdraw<span class="u">kN</span></th><th>Belayer towards the wall<span class="u">m</span></th><th>Belayer lift<span class="u">m</span></th><th>Rope slip through the device<span class="u">m</span></th></tr></thead><tbody>';
  for (let i = 0; i < a.climber_height_m.length; i += 10) h += `<tr><td>${(i * DT).toFixed(1)} s</td><td>${f2(a.climber_height_m[i])}</td><td>${f2(a.climber_force_kN[i])}</td><td>${f2(a.belayer_force_kN[i])}</td><td>${f2(a.top_draw_load_kN[i])}</td><td>${f2(a.belayer_along_m[i])}</td><td>${f2(a.belayer_up_m[i])}</td><td>${f2(a.device_slip_m[i])}</td></tr>`;
  return h + '</tbody></table></div>';
}
function detailedHTML(list, f, b) {
  const lg = '<div class="legend">' + list.map((r) => `<span style="--c:${r.color}"><i></i>${r === f ? '<b>' + esc(r.name) + '</b>' : esc(r.name)}</span>`).join('') + '</div>';
  return `<div class="card"><h4>Forces and height over time</h4><div class="sub">Drag across a chart to move through the fall.</div>${lg}
    <div class="strip" data-c="h"></div><div class="strip" data-c="t"></div><div class="strip" data-c="c"></div><div class="strip" data-c="b"></div>
    <details class="more"><summary>Show ${esc(f.name.toLowerCase())} as a table, every 0.1 s</summary>${seriesTableHTML(f)}</details></div>
  <div class="card"><h4>Peak force on each quickdraw${csvBtn('draws', 'the peak force on each quickdraw')}</h4><div class="sub">From the last quickdraw down to the first.</div>${'<div class="legend">' + list.map((r) => `<span style="--c:${r.color}"><i class="sq"></i>${r === f ? '<b>' + esc(r.name) + '</b>' : esc(r.name)}</span>`).join('') + '</div>'}${drawLoadsHTML(list, f)}</div>
  <div class="card"><h4>Side by side</h4><div class="sub">${list.length > 1 ? 'Small numbers are the difference from the ' + esc(b.name.toLowerCase()) + '. ' : ''}Press a row to select that fall.</div>${cmpTableHTML(list, f, b)}</div>
  ` + dataHTML();
}
/* the charts under the fold are drawn once they are in the page, since they take its width */
function drawStrips(el, list, f) {
  SMAX = Math.max(3.5, Math.ceil(Math.max(...list.map((r) => r.sc.summary.free_fall_time_s + (r.sc.series.climber_height_m.length - 1) * DT)) * 2 - 1e-6) / 2);
  const strips = [...el.querySelectorAll('.strip')]; if (!strips.length) return;
  const mxOf = (k) => Math.max(...list.map((r) => Math.max(...r.sc.series[k])));
  const cap = (k) => Math.max(1, Math.ceil(mxOf(k) + 0.25)), PX = 27;
  const lastB = derive(S.geo).P3[S.geo.draws.length - 1][1];
  const cf = {
    h: { key: 'climber_height_m', title: 'Climber height above the ground', unitLabel: 'm', unit: 'm', max: 16, step: 4, h: 168, first: true, refs: [[lastB, 'last bolt ' + f1(lastB) + ' m']] },
    t: { key: 'top_draw_load_kN', title: 'Force on the last quickdraw', unitLabel: 'kN', unit: 'kN', max: cap('top_draw_load_kN'), step: 2, peak: true },
    c: { key: 'climber_force_kN', title: 'Force on the climber', unitLabel: 'kN', unit: 'kN', max: cap('climber_force_kN'), step: 2, peak: true },
    b: { key: 'belayer_force_kN', title: 'Force on the belayer', unitLabel: 'kN', unit: 'kN', max: cap('belayer_force_kN'), step: 1, peak: true },
  };
  const hi = Math.max(...list.map(seriesStart)), low = Math.min(...list.map((r) => r.sc.summary.lowest_height_m));
  if (hi > 16) { // higher up than the ordinary wall: the axis covers the stretch the falls happen on, not all the way from the ground
    const st = hi - low > 40 ? 20 : hi - low > 18 ? 8 : 4;
    cf.h.max = Math.ceil((hi + 0.3) / st) * st; cf.h.min = Math.max(0, Math.min(Math.floor((low - 0.5) / st) * st, cf.h.max - 4 * st)); cf.h.step = st;
  }
  ['t', 'c', 'b'].forEach((k) => { cf[k].h = cf[k].max * PX; });
  strips.forEach((s) => {
    const c = Object.assign({}, cf[s.dataset.c]);
    stripSVG(s, list, f, c, !s.nextElementSibling || !s.nextElementSibling.classList.contains('strip'));
  });
  el.querySelectorAll('.dl').forEach((g) => {
    g.addEventListener('pointermove', (e) => { const i = +g.dataset.i; showTip(e, `<div class="hd">${i === S.geo.draws.length - 1 ? 'Last' : i === 0 ? 'First' : 'No. ' + (i + 1)} quickdraw, peak force</div>` + list.map((r) => `<div class="r" style="--c:${r.color}"><i></i><b>${f1(r.sc.summary.peak_draw_loads_kN[i])} kN</b><span>${esc(r.name)}</span></div>`).join('')); });
    g.addEventListener('pointerleave', hideTip);
  });
}
/* The results: every fall of every set, grouped by set, by catch or by a setting the sets differ in, and drawn as cards,
   as bars or as a table. The charts of the set on the wall are under the fold.
   While the fall plays (S.shown is false) the same results stand there without what they say: every box in its place
   under its name, and in it lines that shimmer (app.css, #results.wait). stripResults takes the numbers, the marks and
   the drawings out of the page, so that nothing can read them before the fall has ended. */
function stripResults(el) {
  el.querySelectorAll('.wi[data-warn]').forEach((x) => { if (x.closest('.tr')) x.replaceWith(Object.assign(document.createElement('span'), { className: 'wi' })); else x.remove(); });
  el.querySelectorAll('.fb dl > div').forEach((row) => { row.className = ''; row.querySelector('dd').textContent = ''; });
  el.querySelectorAll('.fb > svg, .spw, .bw').forEach((x) => { x.textContent = ''; });
  el.querySelectorAll('.tr .n').forEach((n) => { n.className = 'n'; n.textContent = ''; });
  el.querySelectorAll('.tr .bar i').forEach((i) => i.remove());
  el.querySelectorAll('[data-act="focus"][aria-label]').forEach((x) => x.removeAttribute('aria-label'));
}
function renderResults() {
  const wait = !S.shown, el = $('#results'), list = ready(), f = list.find((r) => r.id === S.focus) || list[0], many = S.sets.length > 1, open = !wait && S.depth === 'detailed';
  const n = ALL.length, done = ALL.filter((r) => !r.pending).length;
  let h = `<div class="rhead"><h2 class="h">Results</h2><span class="rmeta">${wait ? 'simulating ' : ''}${many ? S.sets.length + ' sets, ' : ''}${n === 1 ? '1 fall' : n + ' falls'}</span></div>`;
  if (done < n) h += `<div class="prog" role="status"><i style="width:${Math.round(done / n * 100)}%"></i><span>${done} of ${n} falls done</span></div>`;
  const bad = new Map(); // one line per reason, however many falls it stopped
  ALL.filter((r) => r.error).forEach((r) => { if (!bad.has(r.error)) bad.set(r.error, []); bad.get(r.error).push(many ? r.title : r.name); });
  if (!wait) bad.forEach((names, why) => { h += `<div class="als"><div class="al">${IC.warn}<span><b>${esc(names.length > 2 ? names.slice(0, 2).join(', ') + ' and ' + (names.length - 2) + ' more' : names.join(' and '))}</b> could not be simulated: ${esc(why)}</span></div></div>`; });
  if (!ALL.some((r) => r.sc || r.pending)) h += `<div class="pan" style="margin-top:12px"><b style="font:700 18px var(--display)">No fall was simulated</b><p style="margin:6px 0 0">Change the settings or the wall and simulate again.</p><div class="acts" style="margin-top:12px"><button class="btn ghost" data-act="tab" data-v="setup">${IC.edit}Edit the wall</button></div></div>`;
  else {
    const gr = groupsNow(), look = LOOKS.some((l) => l[0] === S.look) ? S.look : (S.look = 'cards');
    h += `<div class="ctl">${segHTML('by', 'Group by', gr.choices, gr.by)}${segHTML('look', 'View', LOOKS, look)}</div>` +
      (look === 'bars' ? barsHTML(gr, f) : look === 'table' ? tableHTML(gr, f) : cardsHTML(gr, f));
    if (list.length) h += `<button class="fold" data-act="depth" data-v="${open ? 'simple' : 'detailed'}" aria-expanded="${open}"${wait ? ' disabled' : ''}>${open ? 'Hide charts and downloads' : 'Charts and downloads'}<svg viewBox="0 0 12 12"><path d="${open ? 'M2 8l4-4 4 4' : 'M2 4l4 4 4-4'}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` +
      (open ? (many ? `<p class="cap fcap">Charts and tables show set <b>${LETTER[S.cur]}</b>. The downloads hold all ${dataList().length} falls.</p>` : '') + detailedHTML(list, f, list[0]) : '');
  }
  el.classList.toggle('wait', wait); el.toggleAttribute('aria-busy', wait);
  const key = wait + '|' + el.clientWidth + '|' + h;
  if (el._key === key) return; // nothing is new: the charts stay as they are, with the cursor on them
  el._key = key; CH = []; el.innerHTML = h;
  if (wait) { stripResults(el); return; }
  if (list.length) { drawStrips(el, list, f); paintCharts(); } // the charts' time line stands at the fall's time from the first drawing
}
