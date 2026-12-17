# Ropefall: handover for whoever continues

Ropefall simulates a climbing lead fall. A Rust crate holds the physics; the same crate
compiles to WebAssembly and runs inside a single offline HTML page. This file says how
the pieces connect and what each one assumes. `README.md` has the longer model
description; the doc comments at the top of each `src/*.rs` file are the reference.

State (end of the second session of 17 December 2026): 85 Rust tests pass, clippy is
clean with `-D warnings`, the WebAssembly build gives the same numbers as the native
program. The page is driven by `web/uitest.mjs` (over 300 checks): real pointer presses
and drags in headless Chromium, at a desk and a phone size. The user tries the page by
hand in a desk browser; nobody has used it on a real touch screen yet.

## Start here (written at the end of 17 December 2026, for the next session)

**To get going.** From `ropefall/`: `./build-wasm.sh && python3 web/build.py`, then
`web/serve.sh` in the background (port 8081, every interface; the user asks for it at
the start of a session and opens `http://localhost:8081/whipper.html`; if their host
port is gone: `sbx port publish fall-simulator 8081:8081`). Check with
`cargo test --release` and `node web/uitest.mjs <out-dir>` (about four minutes).

**How the user wants the work done.** A new physical mechanism is planned with the
user before it is built (a rope-over-the-lip contact built unasked was rejected and
taken out). Opus subagents for whole jobs (drafts, studies,
builds), because the session's own model is near its usage limit; small fixes in the
main session. A redesign comes as drafts first, opened from the server, and is built
into `web/src` only after the user has chosen. They try drafts while they are being
built and send short corrections one after the other: a correction to the same
deliverable goes to the subagent that is on it; a different set of drafts gets a new
subagent ("do not redirect the subagent, better start an new one"); a list of faults
"for a new session" is written down here and not passed on.

**17 December is committed on `main`** in three commits (engine, page, this
file), at the user's word ("okay commit"). The draft files are deleted. Commit
only when the user says so.

**The branch `rock-contact-friction`** holds the friction work of item 1 below.
It was started before `main` was committed, from a snapshot commit of the
working tree ("Base for the branch: the working tree of 17 December 2026"), so
it has to be moved onto `main` once its work is in:
`git rebase --onto main <that base commit> rock-contact-friction`. It is
checked out as a git worktree at `/home/agent/worktrees/fall-simulator-friction`
(inside the sandbox only; on the host `git worktree prune` clears the entry, the
branch itself is in the repository). Its page is copied to
`web/whipper-friction.html` in the main checkout for the user to open beside
the real one (excluded in `.git/info/exclude`; delete it when the branch is
merged or dropped).

**RESTART HERE (written before a context compaction, 17 December 2026, about
16:30, session on Opus 5.5).** State of every thread:

1. **Bug fixes and dead code of the review: done on `main`, UNCOMMITTED**, page
   rebuilt and served; full UI test 333 ok. The user said earlier "after I
   reviewed these fixes we can commit": wait for their word, then commit (the
   `HANDOVER.md` changes go in too).
2. **Speed: merged into `main`** (`e3d7aee`, full UI test 333 ok; branch and
   worktree removed). Press → first frame 716 → 40 ms at 4× CPU, playback 28 →
   59 fps; falls simulated in a Blob-URL Web Worker (`startWorker` in
   `0_model.js`, falls back to the page). Not tested on real phones, Firefox,
   Safari.
3. **Friction (`rock-contact-friction`, worktree
   `/home/agent/worktrees/fall-simulator-friction`): finished.** Commits
   `5a6da1f`, `70338f0`, `ae34373`, `8607ffd`; page at
   `web/whipper-friction.html` (served, excluded from git). Model: corners
   rounded to ≥ 5 cm, contact length → r_eff (capped 1 m), coefficient × (r_eff /
   5 cm)^0.22 (≤ ×1.93), one bend per contact; `node web/friction-study.js`.
   Questions with the user: is 29 % held at a sharp 69° lip too little; keep the
   1 m cap; may it be merged (after 1 and 2; rebase onto main with
   `git rebase --onto main 92292c5 rock-contact-friction`). Its UI test had 5
   failures that today's page built from the same base also had (fixed on main
   by `cf44877`): confirm they vanish after the rebase.
4. **Fuzzing: done** (fuzzer `web/fuzz.js` committed on `rock-contact-friction`
   as `4e90f1c`; 42,000 cases, 101,794 falls; no exception, NaN or empty
   series). Older faults (on `main` too): zero-length rope pieces leave the solver
   unsettled and wrong (12 % of falls have unsettled steps; repro
   `kinks=0,25&draws=2,2.6,10&drawlen=1.2&belayx=3&catches=braced`); a one-step
   force spike at the start with > 10 route points and no slack; a lifted belayer's
   fall cut off mid-motion; climber through a slab, belayer below the ground or in
   the rock; carabiners inside the rock (the carabiner fix); negative fall above a
   ledge. From the friction change: `oneBend` puts a multi-corner contact's point up
   to 1.7 m off the rock (up to 97 cm extra rope); contacts kept that the rope no
   longer touches. Full report: the session's transcript; raw results in
   `/tmp/claude-1000/s/106237115383/scratchpad/fuzz`. The carabiner agent was sent
   the findings that concern it. **The physics and mathematics review is running**
   (Opus subagent, review only, given the fuzz findings). Its findings go to the
   user before any physics changes.
5. **NEW BUG the user found, reproduced, not fixed: "the rope snaps into the
   corner of a wall when I move the QD below or above the corner back and
   forth. the rope should not do that it should go from QD to QD except there
   is rock in the way".** Reproduced on `main` with `shape=roof` (roof at
   16 m, lip at (6.29, 16), quickdraw 9 moved from 18.3 to 18.85 m along the
   wall): with the bolt between 18.35 and 18.80 m (the last 0.2 m of the roof
   and the first 0.25 m of the headwall) the CARABINER swings to (5.9–6.1,
   16.17–16.38), i.e. INSIDE the rock (above the roof / behind the headwall),
   and no contact is found; at 18.85 the carabiner jumps back out to (6.29,
   16.03) and the rope suddenly lies on the lip. Cause: the quickdraw swings to
   the bisector of its two ropes (`Route::settle` in the engine) with nothing
   stopping it at the rock, and `measure()`'s contact iteration starts from that
   swung position, so the line between carabiners no longer meets the lip.
   Fix to plan: a carabiner may not swing into the rock (stop it at the rock, or
   take the contact search from where the loaded rope would lie with the
   carabiner held out of the rock); then contacts change smoothly. Probe
   scripts: `/tmp/claude-1000/s/106237115383/scratchpad/snap/probe.js`,
   `probe2.js` (load main's or the branch's page code in node via `pagecore.js`;
   the scratchpad may be gone). Same search code on the friction branch: fix it
   there or after the merge, not twice.
   **The user approved the fix** ("yes build the carabiner fix on the friction
   branch"). An Opus subagent is building it on branch `carabiner-rock` (from
   `rock-contact-friction` at `8607ffd`; worktree
   `/home/agent/worktrees/fall-simulator-carabiner`; page to
   `web/whipper-carabiner.html`, excluded). It was kept apart from the friction
   worktree because the fuzzer runs there: when the fix is done, merge
   `carabiner-rock` into `rock-contact-friction`.

**The user's merge decisions (17 December, after the compaction).** "commit the
bug fixes on main" → done, `a3e143d`. "merge the speed branch once it's done" →
merge `page-speed` into `main` without asking again, if 6 × 4 results are
identical and the full UI test passes (else stop and report). "once the new
engine with improved friction was fully tested and reviewed we can merge it" →
merge `rock-contact-friction` (with `carabiner-rock` in it) into `main` after:
the fuzz findings are dealt with, the carabiner fix is in, the physics and
mathematics review is done and its real findings fixed, and the full test suite
passes on the rebased branch. Bring the review's findings to the user before
fixing anything in the physics (rule: plan physics with the user).

**After every lined-up task: tidy the project (planned 17 December, not
started).** The user: "Once all the task we have just lined up are done, we'll
need to tidy up this project. (ropefall -> whipper) remove unused files. follow
best practices in how everything is set up. move all test and verification data
into one folder or delete (.gitignore it)". The plan as given to the user is in
the section "Tidy-up plan" at the end of this file.

**Jobs that were running when the session's model changed (17 December, about
15:30; the user switched from Fable to Opus 5.5).** Three Opus subagents, each
briefed in full; if the session restarts and they are gone, check their output
and finish what is missing:
1. Friction on `rock-contact-friction` (worktree
   `/home/agent/worktrees/fall-simulator-friction`): commits `5a6da1f` (engine
   reports each piece's rope at taut, peak and end, read only), `70338f0` (a lip
   the rope wraps from below is found now), `ae34373` (rope on rock holds more
   where it lies over more rock). Still owed: its study script, the full UI test,
   `web/whipper-friction.html` copied into the main checkout, and its report.
2. The review's bugs A1–A9, dead code, texts and test hygiene, in the main
   checkout, uncommitted (see "Frontend review" below for the list). Not to be
   committed before the full UI test passes and the user has looked.
3. Speed on `page-speed` (worktree `/home/agent/worktrees/fall-simulator-speed`):
   Simulate answers within a frame, nothing solved during playback, a cheap
   shimmer, drags that do not rewrite unchanged scenery or the whole quickdraw
   table. Results must be identical to before.
Merge order planned: bug fixes on main first, then `page-speed`, then the
friction branch (rebased onto main, see above), then the slop clean-up of the
review (it touches the same files). Wall height stays as it is (the user: "todays
approach is okay").

**What comes next, in the order the user set.**

1. **Friction where the rope lies on rock, on a branch of its own.** The user:
   "please have it be build on a seperate branch and test it thorouhgly. the slip
   and inside rope friction (stretch) should be affected by this imporved model.
   you can compare above and below a bulge, with bulge and without etc." A branch
   needs today's work committed first (or a base commit on the branch only);
   that question is with the user. The plan as told to the user and not
   contradicted: every corner has a smallest radius (5 cm to start); a contact's
   length is that radius times the turn, or for several touched corners in a
   row the way along the rock between the first and the last; effective radius
   = contact length ÷ total turn; coefficient at the contact = the rock's
   coefficient × (effective radius ÷ smallest radius)^0.22 (the load exponent
   reused, an extrapolation); no engine code, the page computes the coefficient
   in `measure()` / `rockContacts()` and sends it per rock point. The test is to
   compare, new against today's: tension and stretch of every piece of rope
   above and below a bulge, rope sliding through each contact, fall distance,
   forces; with and without a bulge; a sharp lip against a rounded bulge of
   several kinks; smallest radius 2, 5, 10 cm; higher base coefficients. The
   user's views that led here: outside friction on rock and quickdraws
   dominates how the rope slides; the touching surface on rock can be much
   larger than on a carabiner; bending loss inside the rope is not modelled
   separately (it is inside the fitted carabiner coefficient) and was not asked
   for. Still unanswered: how much a 69° lip should hold in their experience
   (×1.41 on limestone today), and whether a sharp lip should hold more.
   **Built on the branch `rock-contact-friction`** (not merged): see "Rope on rock: friction by
   contact length" below.
2. **The belayer pulled forward** needs a better model (see the decisions
   below); ask what they see at the crag first.
3. Older open questions: the belayer warning's wording, friction's slack
   correction, the default carabiner friction (0.17 or 0.20).

**Second session of 17 December 2026: what the user decided, in their words.**
(Whether each step below is finished is not recorded here; check the files.)

- The kinks draft is approved: "Once all of this is done and checked please make
  this the productions canvas." So after the draft's faults are fixed and its
  test passes, it is built into `web/src` and the bulges and dimples go.
- No messages for limits, only the limits: "remove the unsupported setup popuops
  for belayer and lead climber positioning. yet still enforce it. Also remove the
  other positioning warnings for how close QD can be and similar, yet enforce the
  limits", then, after asking whether all of them could go and hearing how
  (drags stop silently, a button that cannot act is greyed): "have another one
  do that". On the real page the five notes and the note box (`flash`, `#toast`)
  are already out; the quickdraw + is greyed while none fits (`drawSpot()` in
  `3_interact.js`).
- "also remove the max distance from the last QD": the 6 m cap on the climber's
  height above the last quickdraw, which only the draft had (`Math.min(6, …)`
  in `draft-wall-src/common.js`). The top of the wall is the limit.
- The belayer's distance limit goes, against the study's advice (item 2 of the
  list below): "remove the limit of standing away from the wall. It's the point
  to see what happens to the belayer..." So the simulated time has to follow a
  belayer who is still sliding; the engine agent was asked for that as an option.
- After the build: "once everything is operational and drafts are cleared out
  we'll need to improve the model of how the belayer is pulled forward." Not
  started; nothing more was said yet about what is wrong with it. What is known:
  the belayer is a point sliding on the ground, braking with `ground_friction ×`
  the weight the rope leaves on their feet and half of that once moving, so once
  moving they never stop before the point under the first quickdraw, at up to
  20–56 km/h from far out (`examples/far_belayer.rs`). Ask the user what they see
  at the crag before proposing a rule (steps, leaning back, being lifted).
- "Please also make sure to try to speed this process up a bit. This should be
  all small changes, yet everything takes really long": small things in the main
  session at once, agents in parallel where their files do not overlap, narrow
  briefs.

**The engine knows a wall with corners (second session of 17 December 2026).**
Built by an Opus subagent, checked here: 85 tests (72 old, 13 new), clippy clean,
stress 6.6 ms a fall and bench unchanged, `sweep.js` and `test-model.js` identical
for callers that send no outline. The page does not use it yet.

- New module `src/wall.rs` (crate-private geometry). `LeadFall::wall_profile:
  Vec<Point>` (foot to top, x out, y up; rock on the left walking up; empty: none;
  not together with `wall_overhang`) and `LeadFall::follow_slide`. `Outcome` gains
  `climber_swings`, `ledge_hit`, `followed_slide`, `simulated_time`; `Survey`
  gains `climber_start_out`.
- Wasm, old layouts untouched: `rf_wall(n) -> ptr` (x y per point; stays set until
  `rf_wall(0)`; input 18 is ignored while set; a standoff ≥ 0 means the climber
  swings unless the rock at their height is a slab), `rf_follow(1|0)`,
  `rf_extra()` / `rf_extra_len()` (after `rf_lead`: followed past the duration,
  time of the last step, ground hit was on a ledge, the ledge's height; after
  `rf_route`: climber swings, harness's start x). Header 24 is whether the climber
  actually swung; header 25 can be negative (rock met before the rope came tight).
- What it does: the belayer keeps 0.25 m from every section and corner at their
  height (level against rock steeper than 45°, plumb against flatter rock; so one
  straight section equals the old plane up to ±45° only); the swinging climber
  meets every section and corner, free fall stepped at 1 ms; rock facing up
  within 30° of level (`LEDGE_SLOPE_DEGREES`, a guess) is ground by the 1.0 m
  rule; with `follow_slide` the simulation goes on past the duration while the
  belayer slides faster than 0.1 m/s (`FOLLOW_SPEED`) and the climber still comes
  down, up to 15 s (`MAX_FOLLOW_TIME`). Belayer 20 m out on the 25 m example:
  2.5 s shows 6.8 m of drag and 12.7 m of fall; followed, 19.8 m and 24.5 m,
  over at 6.65 s.
- Refusals added: the outline needs 2 to 32 points, starts on the ground, not
  below it, 10 to 100 m high, sections of 10 cm or more, no crossing or folding
  back, not both an overhang and an outline.
- **The rescue-run fault of the study is fixed**: the run is capped by the room to
  the rock and a step back that ends against the rock is over (the reported case:
  2.14 kN, 0 unsettled steps). Results of those formerly broken falls change.
- Not modelled: friction along rock, sliding down a slab, the belayer's head
  under a roof (one clearance point), regaining footing, bolts are not checked to
  lie on the outline.
- **A rope-over-the-lip contact after the last quickdraw was built and rejected
  by the user the same hour; it is taken out again** (the last route point is
  always a quickdraw; 85 tests). I had it built without asking. The user: "this
  is badly implemented and factually wrong. when a climber is above a roof and
  quickdraws are only below then rope of the roofs lip never creates friction!
  Only if there are quickdraws above the roofs lip. a lot of friction (with the
  angle considerering the tightening rope and quickdraws) would be introduced.
  this should not require new code but simply large friction coefficients.
  sections where under rope tensions the rope touches the rock must be found
  and friction coefficients must be applied. Please undo your changes and then
  we must plan how to improve this." So: rope on rock is the existing
  rock-point mechanism between quickdraws (contacts found where the loaded
  rope lies on the rock, a coefficient applied there); how contacts are found
  under tension and which coefficients apply is to be planned WITH the user
  before anything is built. For the record, the rejected version's own numbers
  agreed with the user: with quickdraws only below the roof the lip's friction
  changed nothing, it only added 0.35 m of rope.

**The kinks wall is the real page's picture (second session of 17 December
2026).** Built by an Opus subagent from the approved draft; the page's test was
rewritten for it. The sections further down that describe bulges and dimples
(`S.geo.out`, `bulge()`, `surface()`), the magnifier for tall walls (`S.zoom`),
the wall height as a length along the wall and the page's notes (`flash`) are
history.

- `src/0_wall.js` (new) is the draft's wall model. `S.geo` is the wall object
  `W`, never replaced: `ctrl` (outline, foot to top), `draws` (distances along
  the wall), `ids`, `zs` and `ls` keyed by quickdraw id (sideways offset, own
  length), `sel`, `belayX`, `belayZ`, `above`. On `S`: `tool` (Wall or
  Quickdraws), `zoomOn`.
- The outline goes to the engine with `rf_wall` before every `rf_lead` and
  `rf_route`; `rf_follow(1)` is on; `rf_extra` is read after both.
- Rope on rock: `rockContacts()` in `1_core.js` with `ropeOver()` in
  `0_wall.js`; only outward corners between two neighbouring carabiners; the
  picture and the model use the same search; the coefficient is applied in
  `measure()`. This is the place for the friction work planned with the user.
- Hash: `kinks=x,y;x,y;…` (every outline point AFTER the foot, which is fixed at
  0,0), `shape=example|slab|roof|lip|ledge|tall`, `wall=` is the true height,
  `angle=` turns the wall; `out=` and `zoom=` are gone.
- Top of the picture: Reset in the very top-left corner (the scale's numbers
  give way under it), then Wall | Quickdraws, Side | Front, the zoom toggle;
  the same places while setting up and during the fall (the user's
  corrections). No Reset during the fall.
- During the fall the set stepper and the falls' legend start in the same
  top-left corner (the user: "the settings, and catch type should also be in the
  very left, like the reset button"); `.stagetop` starts at the picture's inset
  and `resetBottom()` in `2_scene.js` tells the scale how far down the corner is
  taken. On a phone they are at the left edge but below the Side | Front row.
- The catch has a stepper in the picture like the set's (the user: "the setting
  allow rotating through it would be nicer to have something like that also for
  the catch"): `.sstep.cstep`, action `stepf`, round the simulated catches of
  the set on the wall; the list of catch chips (`.slegend`) is gone. With one
  catch there is none.
- One name: "Static catch" (the user: "everything should be names the same.
  static catch"), in `KINDS`, Concepts, the files. Older parts of this file say
  "Static belayer".
- The page opens with the settings closed (the user: "when landing on the page,
  setting should be closed"): `S.bar` starts false and nothing is remembered
  (`localStorage` `ropefall.bar` is gone); `#bar=1` opens them, which the test
  uses.
- A quickdraw that goes or comes leaves the climber where they are (the user:
  "when remloving the last quickdraw the climber should not jump down. instead
  the height above the last quickdraw should increase"): `climberY()`,
  `holdClimber()`, `drawOff()`, `drawOn()` in `0_wall.js`, used by `removeDraw`,
  `putDraw` and both pull-off drags. That adding behaves the same was my choice.
  Sliding the last quickdraw still takes the climber along.
- The climber's height `above` is still vertical above the last bolt, capped
  0.35 m below the top. Wall height steps by 5 m and spreads the quickdraws
  over the new height. The belayer stands 0.8 to 30 m out (silent cap).
- A ledge hit: red, climber drawn on the ledge, "lands on a ledge 8.0 m up at
  24 km/h".
- Rough, not fixed: the ledge's result card still says "hits the ground"; on a
  phone a section's name is left out where it would meet the climber's label;
  the rope-tension legend can cover the belayer's label; "overhang overall"
  can be covered by a kN label during the fall; the `lip` shape shows no rope
  on rock, which should be looked at with the friction work.
- `window.ropefall` offers `all()`, `derived()`, `cam()`, `state()`, `falls()`.
  The test turns the browser cache off (an earlier run had tested a stale build).

**Where things are in this file.** The first half describes the engine and the page
and is the reference. From "Defaults and the picture" on it is a record of the
user's decisions in the order they were made; where two paragraphs disagree, the
later one holds. "Next, as the user asked on 17 December 2026" is the list this
session started from and is done except where "Start here" says otherwise.

## Build, run, test

```
cargo test --release                      # 72 tests
cargo clippy --release --all-targets -- -D warnings
cargo run --release -- lead --help        # CLI: paper | drop | lead
cargo run --release --example petzl       # comparison with Petzl's measured falls
cargo run --release --example schad       # falls measured with belayers of 60 to 98 kg
cargo run --release --example dav         # the DAV's drop rig with brake assistants
cargo run --release --example stress      # 2000 random falls, counts solver fallbacks
cargo run --release --example zigzag      # what a zigzag of quickdraws does to a fall, and why
./build-wasm.sh                           # -> web/ropefall.wasm (about 80 KB)
python3 web/build.py                      # -> web/whipper.html (one file, about 345 KB)
node web/test-model.js                    # runs the wasm, prints it beside the native CLI
node web/sweep.js                         # about 180 corner cases through the wasm, one line each
web/serve.sh                              # serves web/ on 0.0.0.0:8081
node web/uitest.mjs [out-dir]             # clicks and drags the served page, desk and phone
web/shots.sh [out-dir] ['#hash-options']  # screenshots at desk, tablet and phone width
```

Tools this needs: Rust with `clippy`, `rustfmt` and the `wasm32-unknown-unknown` target
(rustup), Node 22+, Python 3, Chromium. In the sandbox: rustup's installer, then
`sudo apt-get install -y build-essential chromium nodejs-24 binaryen`. To open the page
from the host: `sbx port publish <sandbox-name> 8081:8081`, then
`http://localhost:8081/whipper.html`.

`build-wasm.sh` uses the installed `wasm32-unknown-unknown` target; without it, it
compiles the standard library from source (`-Zbuild-std`, needs
`rustup component add rust-src`). There are no dependencies and no bindings generator.

## Layers and the interface between each pair

Units are SI throughout the crate (m, s, kg, N). The page converts N to kN.
Coordinates: `x` out from the foot of the wall toward the belayer, `y` up, `z` sideways
along the wall (to the right, facing it).

| Layer | File | Takes | Gives |
|---|---|---|---|
| 1. Rope material | `src/rope.rs` | strain, strain rate | tension |
| 2. Drop test | `src/drop.rs` | mass, rope length, fall height | force over time |
| 3. Rope chain solver | `src/spans.rs` | span lengths, friction ratio per quickdraw | tension per span |
| 4. Lead fall | `src/lead.rs` | `LeadFall` (points in space, people, gear) | `Outcome` |
| 5. Wasm boundary | `src/wasm.rs` | flat `f64` input buffer | flat `f64` output buffer |
| 6. Page | `web/src/*.js` | user's drawing and settings sets | pictures, plots, tables |

### 1. Rope material (`rope.rs`)

`T = EA1·ε + EA3·ε³ + η·ε'·Φ`, Leuthäusser's model (Proc. IMechE P 231(2), 2017,
doi:10.1177/1754337116651184) rewritten per unit strain. `Φ` is the paper's `Φ(−y')`
of equation 6.5: 1 while the rope contracts, 0 while it stretches. The author's own copy
of the paper is at www.sigmadewe.com (fileadmin/user_upload/pdf-Dateien/SEILPHYSIK.pdf);
until December 2026 the code had it as a switch in time, on from the first rebound in
both directions, which only differs once a rope is loaded a second time. Built from the paper's fit with
`EA1 = m·ω1²·L`, `EA3 = m·ω3²·L³`, `η = 2·m·δ·L`, m = 80 kg, L = 2.6 m.

- Two ropes only: Edelrid Cobra 10.3 (ω1 8.6, ω3 4.5, δ 8.6), Beal Joker 9.1 (7.1, 3.7, 7.4).
- Each was fitted to one drop test (fall factor 1.77 on 2.6 m). Every other length is an
  extrapolation; the `1/L³` scaling of the cubic term is the paper's own (eq. 6.11,
  `qE3 = m·L³·ω3²`), as the December 2026 audit pointed out.

### 2. Drop test (`drop.rs`)

One mass on a rope tied to a fixed anchor, RK4. Reproduces the paper: Cobra 9.11 kN
(measured 9.2), Joker 8.25 kN (8.1). Phase `Loading` is taut and stretching (no
friction), `Taut` is taut and contracting (friction); they alternate as the mass bounces. Used as the reference the lead model must collapse
to with no quickdraws and a fixed belay.

### 3. Rope chain solver (`spans.rs`), crate-private

Interface used by layer 4:

```
Spans::new(&rope, &span_lengths, &ratios, device_slip_force)
set_length(i, metres)      // a quickdraw swung
set_ratio(k, ratio)        // quickdraw k (from 1) can hold this tension ratio
set_bodies(belayer, climber)         // Option<(stiffness, damping)>: a body that gives
advance(first_span, last_span, dt)   // then read:
tensions() -> &[f64]   strains() -> &[f64]   paid_out() -> f64   stats() -> SolverStats
```

- The rope is **weightless**: tension is uniform within a span, there are no stretch waves.
- Each quickdraw is a contact that sticks until one side exceeds `ratio ×` the other,
  then slips. Unknowns are the rope lengths passing each contact per step; Newton with
  a tridiagonal solve.
- `DRAG_FLOOR` (1 N) and `SLIP_DRAG` are tiny artificial drags that keep the system
  solvable when everything slips at once. They are not physics.
- Friction per span, direction dependent: `T = elastic + (η/dt)·min(Δε, turn)`, with
  `turn = TURN_RATE·dt` a hair above zero. Read the comment on `TURN_RATE` before
  touching this: with the corner exactly at zero (the paper's step), or with a flag per
  span switched between solves, or with a smoothed corner, the solver failed on
  thousands of steps. All three were tried.
- A contracting span is about 2600 times stiffer over one step than a stretching one.
  A Newton step that carries a span across that corner looks like a step for the worse
  and is let through unchecked (`TURNS_PER_SOLVE`); every other step that raises the
  misfit is halved as before.
- A body that gives (spring and damper between mass and rope end) shortens its end
  span by `tension/(k + c/dt) + carried`; `span_tension` solves that one equation by
  Newton inside each evaluation. Skipped entirely when no body is set.
- If a solve does not converge the step is tried again from the solution for a rope
  that could push (`second_attempts`), then with friction both ways for that step
  (`third_attempts`), and only then taken with the rope held still and counted in
  `unsettled_steps`. Layer 4 keeps such steps out of the peak forces. In the stress run:
  486, 10 and 0 of 120 million steps.

### 4. Lead fall (`lead.rs`)

`LeadFall` is the full description; `simulate(&fall, dt, t_end, sample_every)` returns
`Outcome`; `survey(&fall)` returns the geometry without simulating.

**Space to chain (`Route`).** This is where 3D becomes 1D. Input is the belay point,
the bolts and one quickdraw length. Every quickdraw swings to the bisector of the
rope's bend (`Route::settle`), then `Route::measure` reads off one span length and one
turn angle per quickdraw. That is all the rope solver ever sees. While the belayer
moves, settle and measure run again every step.

**Friction.** Ratio a quickdraw can hold: `(1 + q·μ·θ / (T/T0)^q)^(1/q)`, T the slacker
strand, T0 = 2 kN, q = 0.22. With q = 0 it is the capstan equation `e^(μθ)`. Evaluated
from tables every step (`Friction`), exact form in `LeadFall::capstan_ratio`.

**Climber.** A point mass that falls straight down under the last carabiner. The
simulation starts when the rope comes taut; the free fall before is analytic.

**Belayer (`BelayerBody`).** A point mass in the vertical plane through the belay and
the first quickdraw, with two coordinates: `along` the ground toward the wall, and `up`.
On the ground the upward part of the pull unloads the feet; the horizontal part is
resisted by `ground_friction ×` the remaining weight, and by half of that once moving.
Stopped without bounce at: the ground, 0.3 m short of the first quickdraw, the point
under the first quickdraw, and the end of a tether.

**Catch** (`with_catch`, `with_rescue`):

| Catch | What it sets |
|---|---|
| Braced | nothing; passive mass |
| Soft | legs push straight up for 0.25 s to the take-off speed of a `jump_height` jump, starting `jump_delay` after taut |
| Hard | harness may drop `sit_depth` (0.5 m) from the moment the rope comes taut |
| Rescue | belayer reacts after `reaction` s, then runs (3 m/s² up to 3 m/s) or, with a `ledge_height`, steps off and falls; the taut moment is solved for and the belayer starts there, moving |

**Events reported in `Outcome`:** `ground_hit` (climber's harness within 1 m of the
ground; simulation ends there), `belayer_hit_draw` (speed into the first quickdraw),
`belayer_ran_in` (speed arriving under the first quickdraw).

### 5. Wasm boundary (`wasm.rs` and `web/src/0_model.js`)

Exports: `rf_input(n) -> ptr`, `rf_lead() -> 0|1`, `rf_route() -> 0|1`, `rf_output()`,
`rf_output_len()`, `rf_message()`, `rf_message_len()`. Write `n` f64 at the input
pointer, call, read the output. On 1, the message is a UTF-8 sentence fragment.
**Call `rf_input` before taking `memory.buffer`**: it can grow the memory.

Input, in order (both calls):

| # | Value | # | Value |
|---|---|---|---|
| 0 | rope: 0 Cobra, 1 Joker | 9 | ground friction |
| 1 | climber kg | 10 | quickdraw length m |
| 2 | belayer kg, 0 = fixed | 11 | jump height m |
| 3 | catch: 0 braced, 1 soft, 2 hard, 3 rescue | 12 | jump delay s |
| 4 | device slip N, 0 = locks | 13 | rescue reaction s |
| 5 | climber above last **bolt** m | 14 | rescue ledge m |
| 6 | slack m | 15 | dt s |
| 7 | carabiner friction μ at 2 kN | 16 | duration s |
| 8 | friction load exponent q | 17 | steps per sample |

then 18 the wall's overhang in degrees past vertical (90 or more: no wall), 19 and 20
the stiffness (N/m) and damping (N·s/m) of both bodies (stiffness 0: rigid masses),
21 how far out from the rock the climber's harness starts in m (negative: no swing,
they fall straight down; on a slab `wasm.rs` drops the swing whatever is sent) and 22
how fast they leave the wall in m/s, then belay x y z, then **eight numbers for every point of the route**, bottom to top:
x y z, the length of the quickdraw there (negative: no quickdraw, the rope lies on
rock at this point), the rock's friction coefficient, and x y z of the direction out
of the rock (all four zero at a quickdraw). Input 10 is only the fallback length.
`rf_lead` and `rf_route` count every point, rock included; `derive()` in `1_core.js`
keeps `qIdx` (which points are quickdraws) and `rocks` to tell them apart again.

`rf_lead` output: 27 header numbers, then the peak load on each quickdraw, then for
every sample 10 numbers followed by the tension in each piece of rope, belayer to
climber (quickdraws + 1 of them).

- Header: 0 samples, 1 quickdraws, 2 free fall, 3 impact speed, 4 peak climber N,
  5 time of peak, 6 peak belayer N, 7 fall distance, 8 lowest height, 9 belayer travel,
  10 belayer lift, 11 reached limit, 12 device slip, 13 time slack, 14 unsettled steps,
  15 rope out, 16 ground hit flag, 17 its time, 18 its speed, 19 hit-quickdraw flag,
  20 its speed, 21 belayer dragged, 22 speed arriving under first quickdraw,
  23 belayer's speed into the wall (0: not reached), 24 whether the climber swings,
  25 and 26 when and how fast they met the wall hardest (0 and 0: never).
- Sample: t, climber height, climber speed (downward), climber force, belayer force,
  top quickdraw load, belayer along, belayer up, device slip, climber's distance out
  from the foot of the wall.

`rf_route` output: rope out, free fall, start height, n, leader's rope drag, then per
quickdraw: carabiner x y z, turn angle (rad), hold ratio at 2 kN.

Changing either layout means changing `HEADER`/`SAMPLE`/`FIXED_INPUTS` in `wasm.rs`,
`OUT_HEADER`/`OUT_SAMPLE` and `writeInput` in `0_model.js`, and the test vector in
`wasm.rs`.

### 6. Page (`web/src`, concatenated in file-name order by `build.py`)

| File | Role |
|---|---|
| `0_model.js` | loads the wasm, `runLead(q)`, `runRoute(q)` |
| `1_core.js` | state `S` with the settings sets, every setting in `FIELDS`, `derive()`, `modelRun()`, caches, `computeRuns()` |
| `2_scene.js` | camera, side and front scenery, figures, rope, build and watch drawing |
| `3_interact.js` | icons, drag handles, add/remove quickdraws |
| `4_ui.js` | top bar and its settings row, set-up panel, stage controls, click and key handlers |
| `5_results.js` | the grid of sets against catches, one card per fall of the shown set, under a fold the charts and the downloads |
| `6_player.js` | playback and its speed slider, boot, URL-hash options |

- **Read "Settings sets" near the end of this file first**: since December 2026 the
  page has one wall and up to six sets of settings, and the paragraphs on the results
  panel and on ticking options further down describe what was there before.
- One sticky top bar on every screen size (`body.html`, `renderBar()`): brand, Run, a
  Settings button that folds the row of sets away, and the two tabs ("Wall" and
  "Results"). Under it the row of sets (`#fbar`): one chip per set and "+ Copy".
  Pressing a chip shows that set on the wall and unfolds its settings in a panel
  below the bar (`#fpanel`, `S.facet`), which closes on Escape or a press elsewhere.
  The picture fills what is left under the bar (`--barh`, set by a `ResizeObserver`).
- `derive(geo, set)` turns the drawing into points in space and asks the model
  (`runRoute`) for carabiner positions, angles and lengths. The page computes no
  geometry of its own beyond the bolt positions.
- A fall is `{ id, set, si, kind, sc, color, full, ... }` (`kind` is the catch).
  `sc.summary` and `sc.series` are built in `modelRun(set, kind)`; everything
  downstream reads only those. `ALL` is every fall, `RUNS` the shown set's. The
  model runs only while the Results tab is shown; results are cached in `MEMO`.
- URL hash options exist for testing without a pointer, e.g.
  `#tab=results&detailed&s=1.2&sets=3&set=B&catches=soft,rescue&view=front&draws=3,5&above=7&belayx=4&wall=40&zoom=wall&open=catch&bar=0`.
  See `boot()`.
- Screenshot check used here: `google-chrome --headless=new --screenshot=out.png
  --window-size=1440,1000 --virtual-time-budget=4000 --enable-logging=stderr file:///…`
  and grep stderr for `CONSOLE`.

## Assumptions, by how well founded they are

| Assumption | Value | Basis |
|---|---|---|
| Rope law and its parameters | two ropes | Fitted by the paper to one drop test each |
| Carabiner friction at 2 kN | μ = 0.17 | Tension ratio of about 1.7 across a top anchor in Petzl's fall tests |
| Friction rises on a slack rope | q = 0.22, 0.25 at 350 N, capped at 0.33 below 100 N | Joins the above to ring tests on tree-climbing ropes (Arboriculture & Urban Forestry 33(1):31, 2007); different ropes and hardware |
| A person gives in the harness | spring 10 kN/m, damper 800 N·s/m, both people | Fitted to Petzl's three falls with people (nine forces, all within 0.3 kN with the Joker). 8–10 kN/m with 400–1000 N·s/m fits about as well. One value for everybody |
| Belayer's harness stops short of the wall | 0.25 m | **Placeholder** |
| Rope friction changes over at a strain rate of | 1e-6 /s, not 0 | Numerical: see `TURN_RATE` in `spans.rs`. Costs 0.01 N |
| Soft-catch jump | 0.3 m | Set by the user on 17 December 2026 (0.5 m before, from their own experience). Unanswered: is that the flight alone (as coded: 0.30 m of push plus 0.3 m of flight) or the whole rise |
| Soft-catch push | legs carry the weight the rope does not; push on top | Reviewer's variant, a lower bound on how much the rope helps. Full leg force regardless of the rope (the old rule) is the upper bound and not human |
| Rope on rock | μ 0.30 limestone, 0.38 gneiss, 0.45 granite at 2 kN | Steps through Manning's measured static range (0.5–0.9 at light load for limestone and granite alike); gneiss not measured. Attaway assumes 0.4–0.45 |
| Jump timing | push-off starts at taut | The user: a soft catch is timed exactly then. Also the best timing found by scanning |
| Rescue catch | belayer drops off their stance 0.5 s after the climber lets go and falls, up to 3 m | The user's own figures; the 3 m is only how far the ground is below |
| Quickdraw length | 0.25 m sport, 0.75 m extended | Typical gear |
| Quickdraw points along the bisector | n/a | Equal tension both sides assumed; friction would tilt it a few degrees |
| Shoe grip, running grip | 0.6, half of it | **Placeholder** |
| Climber's harness off the rock | 0.34 m on the page (`HX`), 0.3 m in the CLI | **Placeholder**: hips over the feet on steep rock. Start of the swing and how close they come again |
| How the climber leaves the wall | 0, 0.5 (default) or 1.5 m/s outward | **Placeholder**, three settings. The wall-hit speed follows it almost one to one |
| The wall stops a swinging climber dead | no rebound, no legs | Simplest thing; real legs take up part, so the speeds are an upper bound on the blow |
| Warning for a hard meeting with the wall | from 3.5 m/s | **Placeholder**: like a jump down from 0.6 m |
| Hard-catch sit depth and lead | 0.5 m, begun 0.1 s before taut | **Placeholder**; 0.1 s is about the hardest timing for 60–120 kg |
| Rescue with no drop: run acceleration, top speed | 3 m/s², 3 m/s | **Placeholder** |
| Tube device slip force | 1.5 kN | **Placeholder** |
| Ground fall when harness is at | 1.0 m | **Placeholder** |
| Climber under twice the belayer's weight | hard limit | User's bound; heavier is refused |

## What the checks show

- Petzl "Forces at work in a real fall": with rigid masses the model reads 25–55% high
  on all three forces; with bodies that give it is within 0.3 kN on all nine. Not
  independent: the body and μ were both fitted to these tests.
- Stress run: 2000 random falls, 0 unsettled steps of 120 million (486 needed the
  second attempt, 10 the third).
- Speed on the December 2026 sandbox: 6.5 ms native per 6 s fall (6.1 before the wall,
  the bodies and the paper's friction rule), 757 ns per step on the example route
  (740 before), 28 ms in wasm per 2.5 s fall at 0.1 ms steps (unchanged). The user
  wants the model kept very fast: run `examples/stress` and `examples/bench` before
  and after any change to `spans.rs` or the time loop in `lead.rs`.

## Found in review (December 2026)

Acted on:

- **Rope damping on a second loading.** The code left a span's friction on from its
  first contraction. The paper's equation has it only while the rope contracts. Now it
  does; first peaks are unchanged, second peaks (belayer stopped at the first quickdraw)
  come out up to a third lower. Tests: `friction_resists_a_contraction_and_not_a_second_stretch`,
  and in `drop.rs` the energy test.
- **The wall for the belayer** (`LeadFall::wall_overhang`, `--wall`, always on in the
  page). On a slab the belayer used to be dragged through the rock to the point under
  the first quickdraw. Test: `the_wall_stops_a_belayer_who_is_dragged_into_it`.
- **Body compliance** (`LeadFall::climber_body` / `belayer_body`, `Body::person()`;
  on by default in the CLI and the page, `--rigid` / "Rigid weights" turns it off).
  Tests: `a_body_that_gives_softens_the_catch_and_delays_it`, and in `spans.rs`.
- **The rope piece by piece in the page.** The tension of every piece at every sample
  comes through the wasm boundary (`series.piece_kN`); the caught rope is drawn in the
  colour of each piece's tension, with a scale, and with the film stopped the tension
  is written on every piece.

Not yet acted on:

2. **Overhangs.** The climber falls straight down under the last carabiner. On a steep
   wall they start well out from it, the rope comes tight at an angle and much of the
   speed goes into a swing. At 45° with 1.5 m above the bolt the rope has to stop about
   three quarters of the speed, a little over half the energy; the model stops all of it.
4. **Friction calibration.** 0.17 is ln(1.7)/π, the plain capstan value. With the load
   exponent on, a 180° turn at 2 kN holds 1.66, not 1.70; 0.178 would restore it.
5. One coefficient serves both ropes, sticking and sliding. Real ropes differ by
   diameter and hold about a tenth more before they start to slide.

Fixed in the same review: a belayer standing just beyond the point under the first bolt
(any overhang where the bolt is further out than they are) was moved back under the
swung carabiner on every step, which left the solver unsettled for thousands of steps or
reported zero forces. `BelayerBody::constrain` now only stops a belayer who runs into
that point. Test: `a_belayer_right_under_the_first_bolt_is_caught_like_their_neighbours`.

## Not modelled

Rope weight and stretch waves. A climber with legs, a swing sideways, sliding down a
slab, and the wall's bulges for the climber (they meet the flat face).
Rope touching rock anywhere but at the bulges and dimples of the quickdraws (see
"Rope on rock and quickdraw lengths" below): no edges, roofs or ledges. Bodies that differ between
people. Jumping outward off a ledge. A skipped or failed
quickdraw. Falling while clipping. A quickdraw lying on the rock (in a deep dimple
the carabiner is drawn inside it).

## Open with the user

The user climbs and judges results against experience. Two results they find too small:

1. **Hard catch against static** differed by 4% and now differs by 11% (see "The
   catches, reviewed" below). The user expects "much greater, especially when the
   belayer is heavier"; the review found the direction right and the size bounded.
   The same for weights ("surprised about the little difference the weight of belayer
   and climber is supposed to make"): measurements agree that the force moves by a
   fifth or so, see "Weights against measurements" below. What tells catches and
   weights apart is the swing into the wall, now modelled ("The climber swings").
   Not yet seen by the user. Asked, not yet answered: what a normal catch looks like
   for them, and whether the harm is the jolt or the wall.
2. **Zigzag quickdraws** change the belayer's load a lot (−22% for two quickdraws 1 m
   out) and the climber's peak little (+7%). Petzl's rope-drag tests describe the same
   pattern in words. The user still expects more; rope-on-rock contact is the main
   missing mechanism.

Also unanswered: realistic values for every placeholder above.

Standing wishes: keep it a local app; settings must be easy to reach (folding groups); a quick Run button at the top left; long runouts allowed;
slack is drawn at the belayer; design drafts are delivered as plain HTML files; the
settings sit in one folding row at the top and the page looks the same on every device. Results
should be concise: few fields, little text, overviews and graphics.

## The results panel (chosen by the user, December 2026; the chips and Compare are gone, see "Settings sets")

The user asked for results that are concise: fewer fields, less text, overviews and
graphics. Of three drafts they picked "one card per fall", which is now `5_results.js`:

- The falls as chips; the ones that could be added sit behind one "Compare" button.
- One line per warning, for the selected fall only (the user's wish); other falls carry
  a red mark on their card.
- One card per fall (`cardsHTML`): a bar to scale (`fallBar`: light is free fall, solid
  is on the rope, white dot is where the climber rests, small dot is the belayer's
  lift), four numbers with the difference from the baseline, and the pull on the
  climber over the first 2 s. Pressing a card selects that fall.
- One fold, "Charts and every number" (`S.depth`), with the charts, the load on
  each quickdraw, both tables, the warnings written out and the small print.
- The footer is one line; the full caveat is its tooltip and is in the fold.

Also asked for and done: the catch the engine calls `braced` is "Static" in the page
("Static belayer"); pressing Run folds the settings row away (`barAuto`; going back to
Set up brings it back, and folding by hand is what is remembered); the film plays in
real time by default and a slider in the dock slows it down to a tenth (`S.speed`).
The "slow the catch" automatic speed is gone.

## Bulges and dimples at the quickdraws (December 2026)

The user wanted the wall less flat: in the side view a quickdraw can be nudged a little
out of the wall or into it. `S.geo.out[i]` is that distance in metres along the wall's
normal (`OUT_MAX` 0.3 either way; `derive()` puts the bolt there, so the model gets the
real point and the rope's angles and lengths follow). `bulge(geo, d)` is the surface
through the bolts, a cosine bell `BUMP` 0.55 m to either side of each; `renderStatic`
draws the face through it. In the front view each bulge is a patch of light and each
dimple a patch of shade at its bolt (`.bump`), so it goes sideways with the quickdraw,
as the user asked. Dragging: the first 12 cm across the face do nothing and after that
the bolt follows at half the pointer's pace (`outFor` in `3_interact.js`); beyond 1.5 m
the quickdraw still comes off the wall. Arrow left/right on a quickdraw in the side
view does the same in 5 cm steps. Hash option `out=0.3,-0.2,...`. Only the bolts move:
the belayer's wall is still one flat plane. Since then the rope does touch the rock:
see the next section.

## Rope on rock and quickdraw lengths (December 2026)

Both asked for by the user, both carried by one engine change: every point of the
route has its own length and its own friction.

- **Engine.** `LeadFall::draw_lengths` (one per quickdraw, or empty for `draw_length`
  everywhere; CLI `--draw-lengths 0.25,0.6,...`) and `LeadFall::rock` (per point,
  `Some(Rock { friction, out })` where the rope bends over rock). A rock point has no
  sling, so `Route::settle` leaves it where it is; `Route::measure` sets its turn to
  zero while the two strands would pull it out of the rock (`out` is the direction
  out), so a rope that lifts off costs nothing. The first and last point must be
  quickdraws. `Friction::ratio` takes the coefficient per point; the tables reach as
  far as the roughest one.
- **Page: where the rope touches.** `rockContacts()` in `1_core.js` lays the straight
  rope between two loaded carabiners over the surface (`surface(geo, d, z)`: the plane
  plus a round cosine bell per bolt) like a taut string: an upper convex hull over
  samples every 5 cm; each run of hull points becomes one contact where the two
  straight strands would meet. `measure()` surveys the route, finds contacts, surveys
  again with them in, and repeats up to three times, since the quickdraws swing
  differently once the rock holds the rope; contacts with under half a degree of bend
  are dropped. `derive()` is memoised now (it runs the survey several times).
- **What it does.** A quickdraw 0.3 m out on a bulge, or 0.3 m in, gives one contact
  with about 5° of bend: 3 % of the pull held back on limestone, a few percent on the
  forces. A 60 cm quickdraw hanging under a 0.3 m bulge bends the rope 14° over the
  crown: 10 % on granite. A 0.1 m dimple gives none, because a 25 cm quickdraw reaches
  out of it. The effect is modest because the bends are; the coefficient is about
  twice the carabiner's.
- **Page: lengths.** Above the quickdraw table a stepper sets the length of all
  quickdraws (it moves the baseline of the "Quickdraws" row, 5 cm steps, 10 cm to
  1.2 m); every row has its own stepper (`S.geo.len[i]`, `null` = follows the rest),
  marked yellow when set, and one press makes them all the same again. Hash options
  `len=,,0.6,,` and `rock=granite`.
- **Sources** for the rock values: Manning, "Rescue System Mechanics, Interim Report"
  (2000), mra.org/wp-content/uploads/2016/05/ManningPaper.pdf, Table 1; Attaway, "The
  Mechanics of Friction in Rope Rescue", web.mit.edu/sp255/www/reference_vault/.

## The catches, reviewed (December 2026)

The user found static against hard too close and the soft catch unrealistic, and had
both checked by an independent reviewer (numbers: the 16 m example wall of the time, 75 kg on 85 kg, peak
on the climber).

- **Static is already the hard end**: 3.07 kN against 3.36 kN for a belayer who
  cannot be lifted. At the peak the belayer has risen 0.15 m; the 1.3 m of lift comes
  after it.
- **The old hard catch was the weakest possible one**: sitting down from rest as the
  rope comes taut, the belayer drops 10 cm before the rope carries them (+4.5 %).
  Now they let go `SIT_LEAD` = 0.1 s earlier (`with_catch(Catch::Hard)` sets
  `belayer_drop` and `belayer_fall_speed`): 3.43 kN, +11 %; +10 % at 60 and at
  120 kg. Much earlier and they land before the rope pulls, which is softer than
  static. With room to keep falling at 3 m/s the reviewer got +24 %; nothing a
  free-standing belayer does got further.
- **The soft catch was overdone**: gravity was off during the push and the rope's
  whole pull came on top (−31 %, take-off at 4.5 m/s, a 1 mm hop worth −13 %). Now
  `(pull·up − g).max(0) + push` in `BelayerBody::acceleration`: 2.40 kN, −22 %, and
  a hop that shrinks to nothing shrinks to static.
- **A jump begun before taut returned garbage** (rope left slack at the start).
  `LeadFall::early_jump` now puts the belayer where the push has got them and
  `Route::new` frees that rope, so the climber falls further. Clean down to −0.15 s,
  which is where the page's slider now stops; at −0.2 s the belayer outruns the rope
  and steps go unsettled.
- **Masses** enter correctly everywhere the reviewer checked.

## The whole-model audit (December 2026): found, not yet acted on

No bugs in rope law, chain solver, friction, geometry or energy bookkeeping; energy
closes, results are converged in step size. The model is stiff against change: no
plausible parameter moved the climber's peak by more than 15 %. Proposals, by effect:

1. **Bound the body spring.** It gives 0.25–0.31 m in the fitted range but 0.5 m in a
   hard fall (the paper's drop: 9.11 → 6.20 kN). Stiffen it beyond about 0.3 m.
2. **Friction as a range**, 0.13–0.22: ±5 % on the climber, ±0.4–0.5 m of belayer
   lift. The 0.178 recalibration is cosmetic.
3. **Unloading loss fades with rope length** (η as a material constant: critical at
   2.6 m, 0.29 at 30 m), where real rope hysteresis is largely rate-independent. Too
   much bounce and lift on long pitches; peaks unaffected. Touches `spans.rs`.
4. *(Done with the swing, December 2026.)* **Overhangs**: the climber falls straight down, but the strand from the last
   carabiner is longer than the height difference. Lowest point is 0.1 m (20°) to
   1.0 m (45°) too high, so ground-fall checks are optimistic on steep walls; force
   off by 5 % or less.
5. Petzl's rigid-mass test apparently had the device fixed to the anchor (from a
   search summary, unverified), so "rigid reads 25–55 % high" is not like for like.

## Weights against measurements (December 2026)

The user's question: why does the belayer's weight change the force so little?
`allow-research-domains.sh` in the repo root (run on the host) opens the sites the
sources came from; the two that vary how hard the belay end is held are now
examples.

- **Schad et al.** (pages.physics.ua.edu/faculty/schad/research, manuscript B; real
  falls, 73.7 kg climber, belayer 60/67/87/98 kg, Grigri, passive). Read off figures
  5 and 6. Climber force 60 → 98 kg: +20 % measured, +11 % model. Lift 1.5 → 0.55 m
  measured, 2.3 → 0.57 m model. Model forces 16–33 % above theirs (hip accelerometer
  × mass, not a load cell). `examples/schad.rs`.
- **DAV, bergundsteigen 132** (rigid weights 90 on 80 kg, a brake assistant at the
  first bolt with a measured brake factor). Near-free device: catch force within
  0.2 kN. Free → hardest brake: +26 % measured, +18 % model. `examples/dav.rs` (the
  device is a rock point with μ = ln(factor)/bend).
- The model's +11 % does not depend on rope or body (tried rigid and 3–10 kN/m): it
  is two-mass mechanics, √(reduced mass) gives 13 %. Leuthäusser's closed form gives
  4 % for Schad's set-up. So: right direction, half to two thirds of the measured
  size, and the measured size is itself modest. Nothing in the engine was changed
  for this.
- Lift is the sensitive one, and friction is the only lever on it: 0.20 instead of
  0.17 fits Schad's lifts and fall lengths (rope damping ×0.5 to ×4 and body damping
  ×4 do nothing). The DAV rig's redirect suggests 0.08–0.14 at 3.5 kN instead. Both
  inside the audit's 0.13–0.22; the default stays.
- Not useful for weights: Petzl (80/80 only), Leuthäusser's "belayer who can be
  lifted" (theory, compared to Petzl only), Weber State (fixed-point belays, factor
  1+), DAV Panorama 6/2016 (what could be held, no forces).

## The climber swings (December 2026)

`LeadFall::climber_swing: Option<Swing>` (`standoff`, `push_off`). `None` is the old
fall down the plumb line and is bit-for-bit what it was (all 62 earlier tests pass
untouched; `LeadFall::example()` has `None`). With it:

- Start: `standoff` out from the face at the climber's height (no wall given: out
  from the last bolt's plumb line). The rope beyond the last carabiner is the slanted
  distance plus slack, so `rope_out` grows and the audit's overhang finding (item 4
  below) is gone.
- `Route::new` flies the climber (out at `push_off`, down under g) until they are the
  rope's length from the carabiner, searching from the moment they pass its height;
  `route.taut` holds where they are and how fast. `free_fall` is the drop to there.
- In `simulate` the climber is a point `(out_there, height)`; the rope pulls along the
  line to the last carabiner, `below` is that slant length, and
  `route.turn_to_climber` keeps the last turn angle (friction, quickdraw load) in
  step. The last quickdraw itself stays where it settled for a climber straight
  below.
- The wall (only with `wall_overhang`, vertical or steeper; a slab is refused, and
  `wasm.rs` silently drops the swing there): when the harness comes within `standoff`
  of the plane, the speed into it is removed and recorded; `Outcome::climber_hit_wall`
  keeps the hardest (`WallHit { t, speed }`). No friction along the wall.
- Page: `HX` (0.34 m) is the standoff, `S.push` the push-off (`PUSHES`, in the
  Weights group, hash `push=1.5`), `summary.climber_swings`, `climber_wall_hit`
  (null under 0.3 m/s or after a ground fall), `climber_wall_km_h`,
  `series.climber_out_m`; the scene draws the climber there in the side view; each
  card has an "Into the wall" bar on a shared scale; a warning from `WALL_HARD`
  (3.5 m/s). The survey (`runRoute`) gets wall angle, standoff and push too, so the
  set-up view's free fall is the run's.
- Numbers (the 16 m example wall of the time, 75 kg on 85 kg, off at 0.5 m/s): soft 8.5, static 10.6, hard
  11.9 km/h; static with 60 / 120 kg belayer 8.4 / 11.5. Feet slipping: 4.4 / 6.2 /
  7.2. Forces move by under 3 % against the plumb fall at 0.5 m/s.
- Cost: none measurable (stress 6.5 ms, bench 770 ns/step, wasm 29 ms).
- Tests: nine in `lead.rs` from `a_climber_right_under_the_carabiner_swings_nowhere`
  on, one in `wasm.rs`, seven checks in `uitest.mjs`, a block in `sweep.js`.
- Weak points: push-off and standoff are guesses and the result follows them; a
  point has no legs; with a push and no slack the rope would tug in the first
  instants, which is ignored (taut is searched for only after the climber passes the
  carabiner's height); the pendulum has no damping except the wall.

## Settings sets (December 2026, chosen by the user)

How it came about: three drafts of the results (tabs, grid, side by side) that ran
every combination of the ticked options; the user liked the grid, found that
"complexity blows up quickly", and proposed "only one scenario and allow up to
settings configarions … a table of drafted settings that can be changed and cloned".
Of two drafts of that they chose "sets as list", with: "the catch should be part of
these setting but it should allow as the only setting to select multiple." All
drafts and the drafts folder are deleted. `HANDOFF-settings-sets.md` in the repo
root is the builder's own account, with the full lists of what was added and
removed, the audit of texts, and the traps.

- **One wall**, shared. **Up to six sets** (`MAX_SETS`, letters A–F). A set is one
  value for every setting (`FIELDS` in `1_core.js`: rope, device, slack, quickdraw
  length, climber and belayer weight, how the climber leaves the wall, bodies, jump
  height and timing, reaction, drop, rock, carabiner friction, grip) plus its
  **catches**, the one multi-select (`braced`, `soft`, `hard`, `rescue`; at least
  one; default the first three). `S.sets`, `S.cur` (the set on the wall), `S.focus`
  (`'r' + uid + '_' + catch`), `S.metric` (the number the grid shows). What used to
  be global in `S` (climber weight, friction, push …) is in the set; `BASE` is the
  default set.
- **Changing sets:** `newSet`, `cloneSet`, `removeSet` (never the last),
  `setValue`, `toggleCatch`. A set is named by what differs from A (`setName`);
  in files `B: Joker + 60 kg belayer - Soft catch` (ASCII, no commas).
- **Runs:** `computeRuns()` builds `ALL`, solves the shown set at once and leaves
  the rest to `pump()` between frames. At most 6 × 4 = 24 falls. From pressing Run
  to the first numbers / to all falls: 86 / 446 ms for 6 sets × 3 catches on the
  default wall, 194 / 1082 ms on a 100 m wall, 344 / 2028 ms with four catches
  there (the builder's measurements, median of five).
- **Results:** at first a grid of sets against catches with one number at a time;
  replaced the same month by groups drawn as cards, bars or a table (see "Defaults
  and the picture"). Pressing a set shows it on the wall and in the charts;
  pressing a fall selects it. The downloads hold every fall of every set.
- **Changed on the way, not asked for by name:** the tab "Set up" is "Wall"; the
  view switch reads "Side" / "Front"; help texts are one sentence each; an open
  panel closes on pointer-down outside the bar; `ropefall-falls.csv` has eight more
  columns (`set`, bodies, friction, grip, the catch parameters) and its
  `provisional` column is now right.
- **Waiting for the user's yes or no** (each removes or hides something; the dock's
  Slack stepper and the "Length of all quickdraws" stepper have since been removed,
  see "Defaults and the picture"): the "Side by side" table under the fold; warning marks in
  grid cells; a byte-order mark in the CSV; 32 px legend and view-switch buttons;
  renaming "Settings" to "Sets".
- **Not verified:** tablet width, a real touch screen, keyboard-only use, the front
  view with several sets, a refused fall among several sets, a fall-by-fall
  comparison of numbers with the page before (the default wall's peaks are the
  same).

## Wall height, tall routes, downloads (December 2026)

The user: "The wall height should also be selectable. (upper limit 100m) upper limit
quickdraws 30."; "Make the every number table not a table in the frontend but a link to
download the data as csv"; "let the user download a table for each graph for all
scenarios".

- **Wall height.** `S.geo.wall` in metres, in steps of five from `WALLS` (10 … 100; the default
  `WALL_M` = 16 is off that grid and stays until the stepper is used), a stepper
  "Wall" in the dock beside the angle. `WALL_LEN` is now a
  `let` that `fixGeo` keeps at `geo.wall + 0.1`. `setWall(m)` (`3_interact.js`)
  re-bolts the route: first quickdraw stays, the last keeps its distance to the top,
  the rest evenly at about the spacing they had, `MAX_DRAWS` = 30 at most; each new
  quickdraw takes sideways/bulge/length from the old one at the same place in the
  row. So a height change throws away hand-placed heights. Hash: `wall=40`.
- **The picture.** `viewWindow()` in `2_scene.js` decides what is shown and
  `camLayout` turns it into `cam.k` and `cam.gy` (the ground's pixel row, which may
  lie below the picture: nothing else had to change for panning). Up to 20 m
  (`TALL`) the whole wall, exactly as before. Taller (superseded, see "Defaults and
  the picture": the page no longer closes in by itself): whole wall while setting up,
  close in on the fall (from above the climber to 3 m below the lowest point of the
  falls shown, 16.6 m at least) once there are results; one magnifier button in the
  stage's tools flips it (`S.zoom`: null = the page chooses, `wall`, `near`; hash
  `zoom=`). `refreshAll` re-lays the camera whenever `camKey()` changes. Seen whole,
  quickdraw handles shrink (`placeHandles`), gap labels drop out, the scale goes to
  5 or 10 m steps (`scaleSVG`). On a narrow screen the four steppers stand in two
  rows and the ground sits 52 px higher on the set-up tab.
- **Not solved for tall walls:** close in, the belayer is out of the picture (their
  numbers are on the cards); seen whole at 100 m everything is 8 px per metre, so
  fine dragging needs the close view, which only frames the top of the route; a
  quickdraw in the middle of a 100 m wall cannot be dragged precisely.
- **The model on a long route** (`pace(q)` in `0_model.js`): more than ten points
  use a 0.25 ms step (peaks equal to the 0.1 ms step in the third decimal; samples
  stay 10 ms apart), and routes above 20 m run longer than 2.5 s after the rope
  comes tight (up to 4 s at 100 m), because a long rope is a soft spring: at 100 m
  the peak comes 1.1 s after tight and the swing meets the wall after 2 to 2.8 s.
  Up to ten points and 20 m nothing changed. Cost in the browser: 25 to 30 ms for the
  default fall, about 65 ms for 30 quickdraws on 100 m. Charts take their time axis
  (`SMAX`) and, above 16 m, their height axis from the falls shown.
- **What comes out on a long route:** softer and longer. Default settings, 10°:
  16 m wall 2.98 kN and 6.8 m of fall; 40 m 2.41 kN, 8.8 m; 100 m 2.00 kN, 12.5 m.
  The belayer is lifted into the first quickdraw in nearly every fall above 40 m
  (a soft pull that lasts long). The rope's parameters were fitted on 2.6 m of
  rope, so this is far extrapolation.
- **Downloads.** The "Every number" table is gone; the fold ("Charts and every
  number") ends in a card with two files: `ropefall-falls.csv` (one line per fall,
  about 42 columns) and `ropefall-over-time.csv` (one line per fall and 10 ms).
  Every chart has a small "table" button: time since letting go down the side, one
  column per fall (`chartCSV`), and the quickdraw chart one line per quickdraw
  (`drawsCSV`). All of them export `dataList()`, which is the falls on the page and
  which a results view with more falls than it shows should redefine (the grid
  draft does). Columns are named `r.full || r.name`.
- `#all` in the address now needs to be its own word (`wall=` contains "all").
- Checks: `uitest.mjs` reads the files the page hands over and walks the wall from
  16 to 100 to 10 m; `sweep.js` has a block of tall routes.

## Defaults and the picture, as the user set them (16 December 2026)

Each of these was asked for by the user in so many words; do not change them back.

- **The example:** wall 25 m, ten quickdraws 2 m apart, climber and belayer 70 kg
  each, and only the static belayer and the soft catch are simulated unless a set
  selects more. `EXAMPLE`, `EXAMPLE_DRAWS`, `BASE` in `1_core.js`. The first bolt is
  3.3 m along the wall: the user first said "the first one in 3m height", then, with
  the bolt at 3.0 m, "make the first draw a bit higher (3m)", which was read as the
  carabiner (25 cm below the bolt, where the rope runs) being 3 m above the ground.
  This reading is a guess and was told to the user. With the bolt at 3.0 m the static
  70-on-70 belayer was pulled into the first quickdraw at 5 km/h, which surprised the
  user; at 3.3 m they are lifted 1.9 m, all the room there is, without the warning
  (the soft catch still has it). The belay device is 1.0 m above the ground
  (`HARNESS_HEIGHT`, `BELAY_Y`) and stops 0.3 m short of the carabiner. Carabiner
  friction 0.20 in place of 0.17 gives 1.5 m of lift: the open question of raising
  the default is still with the user.
- **Words:** the button is "Simulate" (no count), the downloads card is "Download
  simulation results", the fold "Charts and simulation results".
- **The picture never zooms by itself** ("ruins the animation"): the whole wall, on
  the Wall tab and after Simulate. Above 25 m (`TALL`) the magnifier button closes
  in and back (`S.zoom === 'near'`); what the paragraph on tall walls below says
  about closing in once there are results no longer holds.
- **The height scale is on the left**, written on the wall (`scaleSVG(col)`; without
  a colour it gives the faint lines across, drawn behind the wall). It ends at the
  wall's rim. `SCALE_W` is the strip it takes: the legend, the set stepper
  (`.stagetop{left}`), the angle and the rope-tension scale start right of it. On a
  narrow picture the angle is written higher up (side view) or smaller (front view).
- **The "Shape the wall" hint is gone** (`#hintb`, both views).
- **The fall keeps its place across the tabs.** `refreshAll` used to clamp `S.s` to the
  Wall tab's short preview timeline, so coming back to Results showed the fall at the
  moment the rope comes tight with a play button instead of where it was left.
- A warning line had no gap to the cards below it with one set (`.rhead ~ .als`).
- **Found on the way:** how far a quickdraw must be pulled to nudge it or to take it
  off was measured in metres, so on a phone the 25 m wall lost a quickdraw to a
  30 px drag. The finger's way now counts as on a wall drawn at 40 px a metre
  (`reach()` in `3_interact.js`). On the tall default the slack's knob lies on the
  belayer's figure; the belayer is moved by the knob under the floor.
- **Tidied on the user's "You can first tidy up the UI":** the dock holds the wall only
  (angle, height, quickdraws); its Slack stepper is gone (slack is the handle on the
  picture and a setting of the set) and with it the two rows of steppers on a phone,
  so the wall is the same size on both tabs. The "Length of all quickdraws" stepper
  above the quickdraw table is gone (the set's Quickdraws slider does that; "Make all
  25 cm again" still appears when one has its own length). Two tile texts shortened.
  Still the user's to decide: the "Side by side" table under the fold, warning marks
  in grid cells, renaming "Settings" to "Sets", a byte-order mark in the CSV.
- **The results panel is the former draft D** (the user: "make the style d the new UI
  and remove all draft leftovers"). The user found that comparing sets (a grid of
  single numbers) "differs from how a single setting with multiple belay behaviours
  is displayed" (cards); of four drafts they took the one with two controls. The
  falls are sorted into groups once (`groupsNow()` in `5_results.js`; `S.group`: by
  set, by catch, or by any setting the sets differ in) and drawn as cards, bars or a
  table (`S.look`; `cardsHTML`, `barsHTML`, `tableHTML`). One set and six look the
  same; the one-number grid, its switch and `S.metric` are gone. Hash `group=`,
  `look=`. The fold with the charts is unchanged and stays with the set on the wall
  (the user: "the detail view can stay as is and should be scenario specific").
  No draft files are left; `build.py [source folder] [output name]` remains for the
  next time a draft is wanted (a draft is a copy of `src/` in its own folder).
- **Load, in body weights** (the user: "the force normalized on the leaders
  bodyweight … will probably describe well how hard the fall feels"):
  `peak_climber_g` = peak force ÷ (climber's kg × 9.81), in `MEAS` as "Load,
  × weight" and so in the cards, the bars, the table, the side-by-side table and
  the CSV. Told to the user: it is the right number to compare climbers of
  different weight; with one weight it is the kN on another scale; and how a fall
  feels also depends on how fast the force comes on and on the wall.
- **The page footer** (`<footer class="pfoot">` in `body.html`, below both columns):
  three centred links, "How it works", "Concepts", "Assumptions", each showing its
  section below the links, one at a time (action `about`). How it works says what
  is simulated and carries the note the user asked for ("Not the ground truth …
  Do not rely on it"); Concepts is a list of terms; Assumptions a three-column
  table (what, assumed, based on). All of it is static text: when a default or an
  assumption in the model changes, the table has to be changed by hand. There was
  an i button with a dialog for a few hours; the user had it removed, together
  with the line "For comparing setups …" (`#foot`, `paintFoot`).
- **The app is called Whipper** (the user, 16 December 2026: 'Please rename the app
  to "Whipper"'). Renamed: the name in the top bar, the page title, the texts, the
  built page (`web/whipper.html`, so the address ends in `/whipper.html`) and the
  downloads (`whipper-….csv`). Not renamed, as nobody sees them: the crate and its
  folder `ropefall/`, `ropefall.wasm`, the test hook `window.ropefall`, the
  `localStorage` key `ropefall.bar` and `ROPEFALL_URL`. The logo is the falling
  climber the user chose from ten ideas ("make the logo the second one"): the first
  `<svg>` in `body.html`, from which `build.py` also makes the browser tab's icon. Older parts of this file
  still say Ropefall.
- **Git and publishing** (16 December 2026). The folder is a git repository now
  (`main`); build output is ignored (`target/`, `web/ropefall.wasm`,
  `web/whipper.html`, `site/`), as are the two old exports that lie beside the
  project (`Ropefall.html`, `ropefall.zip`). `.github/workflows/pages.yml` tests and,
  on `main`, publishes to GitHub Pages; `web/site.mjs` makes the published folder
  with the icon files. The test job was run with `act` as the user asked; the
  publishing job cannot be run outside GitHub. See "Publishing" in the README.
- **One warning, no notes under the downloads** (17 December 2026; the user: "there
  are double warnings above the results and below downloads. and the harness
  comments should be in assumptions or concepts"). The selected fall's warnings are
  written once and in full above the results (`alertsHTML`); `notesHTML` and
  `caveat()` are gone. What those notes said is in the footer's Assumptions table
  (rows Bodies, Heights, Hard catch, Rescue catch).
- **Warnings in two kinds, opened at the mark** (17 December 2026; the user chose
  this from a page of five options and agreed to the limits). A fall's mark is
  amber or red after its worst warning (`summary.alerts`, `warning_level`); pointing
  at it, or pressing it (tap, Enter), opens the warnings beside it without selecting
  the fall (`warnTip` in `4_ui.js`, `markHTML` in `5_results.js`), the same in cards,
  bars and table. A warning is written nowhere else: the user had the line above
  the results removed, also for red ones. The limits are constants in `1_core.js` and a judgement, not a
  measurement: climber into the wall amber from 13 km/h (`WALL_HARD`), red from 20
  (`WALL_RED`); belayer into the wall or to below the first quickdraw amber from
  9 km/h (`BEL_WARN`), red from 15 (`BEL_RED`); belayer into the first quickdraw
  amber at any speed, red from 15; a fall that reaches the ground always red; the
  rope going slack again always amber. The number a warning is about has the same
  colour (`wallCls`). The Assumptions table has a row for it.
- **Names of the results** (17 December 2026, at the user's wish: "Climber" and
  "Belayer" alone do not say what is measured). Full names, used in bars, the
  side-by-side table, tooltips and Concepts: Fall distance, Ground clearance, Peak
  force on the climber / on the belayer / on the last quickdraw, Peak g-force on the
  climber, Impact speed into the wall, Belayer lift. Curves over time are "Force
  on ...", without "peak". Cards show the long form ("Peak force, climber", "Wall
  impact speed") and fall back to one word when the card is narrow (`two()`); the
  table's column heads stay one word with "peak kN" under them. Sentences, such as
  the warnings, still say "pull".
- **One main button instead of tabs** (17 December 2026; the user chose it from a
  page of three options). The Wall / Results tabs and the "Edit the wall" button in
  the picture are gone. `#barRun`, at the right end of the top bar, holds the one
  button: "Simulate" on the wall, "Edit the wall" on the results. R and Esc still
  do the same. `S.tab` is still `'setup'` or `'results'`, and `data-act="tab"` is
  what "Edit the wall" sends. Older notes in this file that speak of "the Wall
  tab" and "the Results tab" mean these two views.
- **Soft catch jumps 0.3 m by default** (was 0.5 m; the user's figure), in the page
  and in `DEFAULT_JUMP_HEIGHT`. Three Rust tests were tied to half a metre and now
  follow the constant.
- **Styling pass** (17 December 2026): two Opus reviewers listed about fifty
  inconsistencies; the plain ones are fixed. Kept as rules: labels in the picture
  come in two sizes only (24 px with 12.5 px text, and the 20 px kN chips on the
  rope); a label about a warning has the warning's colour (`lvl()` in
  `2_scene.js`); tinted boxes use `--crit-bg` and `--warn-bg`; numbers in results
  are weight 800, column heads 600, units 500; one decimal for kN, m and g in
  charts and tooltips too. The user was asked about four more and said to leave
  them as they are for now: the static belayer's red (close to the warning red),
  the dark Settings button while the sets are open, two looks of segmented
  controls (ink-filled Side/Front, white raised elsewhere), labels in the picture
  that can end up under Side/Front on a tall wall.
- **The results wait for the fall** (17 December 2026; the user chose it from four
  drafts). After Simulate the results panel stands there in its real layout, every
  box under its name, but with shimmering lines in place of what it says; when the
  fall has played to its end (or the time line is dragged there) the numbers come
  in. `S.shown` holds it; `renderResults` draws both states and `stripResults`
  takes numbers, marks and drawings out of the page while waiting; `reveal()` in
  `6_player.js` ends the wait. Pausing keeps the results hidden. A setting changed
  while the results are shown updates them at once. With reduced motion, and with
  `#tab=results` in the address, the results are shown at once. Decided by the
  user the same day: the kN labels in the picture stay visible during the fall;
  a phone should scroll down to the results when the fall ends (not built yet,
  see "Next"; built the same day, see the next point).
- **A fall is simulated only when Simulate is pressed** (17 December 2026; the
  user: "when selecting settings it should not directly show the results, also
  not in animation, the simulation should only happen, when someone clicks the
  simulation button (or replay)"). A setting changed while the results are shown
  (a slider, a choice, a catch ticked, a set copied or removed) takes the page
  back to the wall, where the button says Simulate: `setChanged()` in `4_ui.js`.
  Nothing is solved and nothing plays until the button is pressed; the replay
  button in the dock plays the simulated fall again. Showing another set that
  was simulated with the rest is not a change. That going back to the wall is
  the way to do it was my choice, not the user's wording. This replaces "A
  setting changed while the results are shown updates them at once" above.
- **On a phone the page moves down to the results when the fall has played**
  (`toResults()` in `6_player.js`, called when the fall plays to its end, not
  when the time line is dragged there; with reduced motion at once). Side by
  side nothing moves.
- **A rope of the user's own: looked into, not built** (16 December 2026; the user:
  "leave it with these two ropes for now"). `examples/rope_fit.rs` shows what was
  found. A rope can be rebuilt from its data-sheet impact force alone, holding the
  proportions both ropes of the paper share (w3 = 0.522 w1, damping = 1.02 w1): both
  come out within 2.5 % of the calibrated ropes in an ordinary fall. The data
  sheet's dynamic and static elongation cannot be used: the calibrated model gives
  44 % and 5 % for the Cobra where the sheet says about 32.5 % and 7.8 %, and no
  rope of this model has all three sheet numbers. The check is on the same two
  ropes the proportions come from, so a third rope is untested.
- **The words on the page were gone through once** (16 December 2026): two readers
  listed about sixty fixes and they were applied. Rules that came out of it, to keep
  to when writing new text: the user's rule "use simulation not run" (a fall is
  simulated, "could not be simulated", "Simulating"); "pull" for the force on a
  person in a sentence, "Peak force on ..." as the name of the result (see "Names
  of the results" above), "impact force" only for the rope's rating;
  "G-force", in g, for the pull divided by the climber's weight (first "Load", then
  "× weight", which the user called "slop and incomprehensible"; g-force is the
  proper name: the force that is not gravity, per unit of weight); "last quickdraw", not "top"; "the rope comes tight"; "comes off" for the
  start of any fall ("lets go" is one of the three ways); "their stance"; km/h for
  every speed; kN, m and × weight to one decimal; curly apostrophes; "guess", not
  "placeholder" or "assumed"; and no feature is called "provisional" (the user:
  "you are still calling some texts provisional … texts of features"): the hard and
  the rescue catch carry no tag or asterisk any more, and what they rest on is said
  once under the charts, in Concepts and in the Assumptions table. The model's refusals in `lead.rs` were reworded too
  (they are shown after "could not be simulated:"). A result card shows "Above
  ground" and "Into wall" where it is wide enough and "Ground" and "Wall" where not
  (`two()` in `5_results.js`, a container query on `.fc`); `pill()` in `2_scene.js`
  keeps every label inside the picture. Left as they were on purpose: "Not the
  ground truth" (the user's own words), the heading "Build the fall", "Make all
  25 cm again", and the column names inside the time-series CSV.
- Hash options `climber=` and `belayer=` set set A's weights (the UI test uses them
  with `wall=16&draws=…` for the old example, where only the soft catch warns).
  `window.ropefall.state()` gives tests the state.

## Next, as the user asked on 17 December 2026

Item 1 has been looked into (see "Friction on a zigzag" below; what to change is
with the user), item 3 is built, the settings panel is tidied as the user chose, and for item 2 there are
drafts waiting for the user's choice (see "Drafts waiting").

1. **Friction looks too weak.** The user's words: "I believe the model is
   underestimating the impact of friction. If I build the draws to zig zag a lot
   they have hardly any effect on the actual fall depth, that is not my
   experience." Nothing has been looked at yet. Where to start: a zigzag of
   quickdraws on the wall, then compare fall distance, peak forces and the
   belayer's lift against the same route in a straight line, with the "Friction
   loss" column of the quickdraw table beside it. Things to check before
   believing either side: the carabiner friction falls as the load rises
   (`EXPONENT` 0.22, 0.17 at 2 kN), so in a hard catch it is at its lowest; a
   quickdraw swings to where the loaded rope holds it, which straightens a
   zigzag by the quickdraw's length; rope held back by friction stretches less
   between belayer and last quickdraw, which should shorten the fall and raise
   the force on the climber, and the user sees too little of that. Earlier
   question still open: raise the default carabiner friction to 0.20?
2. **A wall with more shape.** The user's words: "we want to make the wall even
   more configurable. We want to be able to shape the side view even more. Start
   from what we have now but be able to shape overhangs and roofs etc. We need
   some drafts for that." Today the side view is one straight wall at one angle,
   with a bulge or dimple of up to 0.3 m at each quickdraw. Show drafts first
   (the user's standing rule), as separate HTML files. The engine side matters
   as much as the drawing: the swing into the wall, the ground and rope on rock
   all assume one plane today, and item 4 below (rock the rope can touch away
   from the quickdraws: edges, roofs) becomes part of this.

3. **On a phone, scroll to the results when the fall ends.** The user said yes
   to this on 17 December 2026. The results are below the picture there, so the
   numbers coming in are not seen. In `reveal()` (`6_player.js`): when the top of
   `#results` is below the screen, scroll it into view, softly unless motion is
   reduced. Not on desk, where both are side by side.

## For the next session: the user's list for the kinks draft (17 December 2026)

The user: "I will give you a list of bugs that we'll address in a new session,
with a new subagent." So none of this was passed to the subagent that was
building `web/draft-kinks-1.html` at the time; start a fresh Opus subagent on
it, with the draft's sources in `web/draft-wall-src/`. The list may grow; the
user's words are kept as given.

1. **The belayer when the wall leans a lot.** "If the wall is rotated down a
   lot the belayer is moved to very large distances from the wall. Otherwise
   he's squashed." Not looked at. Where to start: the draft pushes the belayer
   clear of the furthest-out rock within their height (0 to about 2.4 m), so a
   wall that leans far out over the foot sends them a long way out, and where
   that push does not apply the figure ends up inside the rock. Decide what a
   belayer under a steep overhang should do (stand under it, at their distance
   from the foot of the wall) and make turning the wall leave them where they
   are unless they would be inside the rock.
2. **The belayer's 5 m limit.** "Remove the 5m limit if the model will still
   run reliably." The belayer can stand 0.8 to 5 m out today (`clamp(...,
   0.8, 5)` in `web/src/3_interact.js`, the drag and the arrow keys; the draft
   has its own copy). Before removing it, try the engine with the belayer far
   out (10, 15, 20 m; light and heavy belayers; every catch; a low first
   quickdraw) and look at `unsettled_steps` and at whether the belayer is
   dragged the whole way in at absurd speed: `web/sweep.js` and
   `cargo run --release --example stress` are the places. Earlier numbers from
   this session: from 2 m out the belayer of the example is already pulled in
   under the first quickdraw at 12 km/h, at 5 m at 19 to 24 km/h. If a limit
   has to stay, say which and why. The warning for that case is being reworded
   too (see the open questions after this list).
   **Studied (second session of 17 December): the limit should stay at 5 m as
   the model is.** `cargo run --release --example far_belayer` (new, about
   75 s) prints it; the example's numbers were checked again with the CLI. The
   solver is fine at any distance (no refusals in 5,886 falls, unsettled steps
   do not grow, forces change smoothly, wasm equals native). The belayer is
   not: once moving they brake with half their grip, about as much as the
   hanging climber pulls (180–330 N), so they slide all the way to the point
   under the first quickdraw and every metre of that lowers the climber by a
   metre. Example, static: fall 7.3 m at 2 m out, 7.6 m at 5 m, 10.8 m at
   7.5 m, 13.3 m at 10 m; from 15 m the page's 2.5 s end with the belayer
   still sliding at 13–23 km/h, and over 12 s the fall from 20 m out reaches
   the ground (16 km/h after 4.3 s). Worst speeds 45–56 km/h. A real belayer
   gets their feet back after a step or two; the model has nothing for that
   (the "running grip" is a guess). To lift the limit the belayer's sliding
   needs a rule for regaining footing and the simulated time must follow the
   slide. Told to the user; their decision is open.
   **Found on the way, inside today's limits and not fixed:** belayer 1 m out
   on a 30–45° overhang with the rescue catch as a run (no drop) gives a
   climber peak of about 0 kN and up to 25,000 unsettled steps (30°, first
   bolt 2.3 m, 50 kg on 120 kg, Cobra, locking device, slack 0.5, grip 0.6).
3. **"The autoscaling seems a bit buggy."** No more detail given. Known from
   the same day: it used to rescale because the pointer was near the picture's
   edge, also while the turning handle was dragged; the rule the user gave is
   "The canvas size should only change if the wall requires it", and "a little
   less sensitive". The last subagent was told to build exactly that; check
   what it left, then ask the user what still looks wrong before guessing.
4. **The zoom toggle's symbol: done.** The user asked "Is there a better symbol
   for the zoom toggle?", was shown nine on a page of their own and said "use
   number 3": a magnifier with an up-and-down arrow beside it (`ZOOM_IC.wheel`
   in `web/draft-wall-src/kinks.js`). The page of symbols is deleted. Nothing
   left to do here.
5. **No message when a quickdraw is pulled off in the front view.** "remove
   the unsupported setup warning for when a quickdraw is pulled away from the
   wall in frontal mode." Pulling a quickdraw off the wall is the way to remove
   it, so it is not something unsupported and needs no message, in Front as in
   Side. Check at the same time what the last subagent built for the wall's
   edge in Front (it was told to stop a quickdraw at a margin from the edge
   with "A quickdraw may only sit on rock."): the message must not come up
   while a quickdraw is being pulled off, and whether it should come up at all
   at the edge is for the user to say.

**Where the draft stood when its builder finished** (after the list above was
begun; its test, 245 checks at desk and phone size, passes: `node uitest.mjs`
in `web/draft-wall-src/`, sources `common.js`, `kinks.js`, `k1.js`, `front.js`):

- Top of the picture: Wall | Quickdraws, Side | Front, Reset as a symbol, and a
  toggle "Scroll to zoom" (off by default; its symbol is the magnifier with an
  up-and-down arrow, the user's choice, see item 4). Off: the wheel scrolls the
  page. On: wheel and pinch zoom up to 60 px a metre, dragging the air moves
  the picture; turning it off goes back to the whole wall. The magnifier and
  the ready-made shapes are gone (shapes only by address, `#shape=roof`,
  `#shape=lip`).
- Front: the wall 20 m wide (the user's figure), quickdraws anywhere on it up
  to 0.3 m from an edge, the belayer anywhere along its foot, kinks as dashed
  level lines, sections shaded by steepness. A quickdraw comes off when pulled
  past the wall's side edge; let go inside the last 0.3 m it stays with "A
  quickdraw may only sit on rock." (item 5 is about this message).
- Pulling a quickdraw off in Side: 1.5 m from its own section, or 60 px of
  finger travel when the wall is drawn small; back within 1.0 m keeps it.
- The picture's scale follows the wall's outline only, never the pointer (the
  user's rule). A kink or the top held more than 6 px past the picture's edge
  keeps moving at a fifth of the wall's height a second after a soft start;
  room is given back when the drag ends (item 3: the user still finds it "a
  bit buggy").
- Messages: title "Unsupported setup", one sentence below ("The wall may not
  cross itself."). No note for an action that worked. The limits left: foot on
  the ground, 10–100 m, nothing below the ground or above the top, no crossing
  or folding back, kinks 10 cm apart and 30 at most, quickdraws 20 cm apart
  when squeezed (0.6 m for a new one), 1 m above the foot, 0.75 m below the
  top, not on rock within 10° of level, 1 to 30 of them; climber 0.4–6 m above
  the last quickdraw; belayer 0.8 m from the rock and up to 5 m out (item 2).
  Gone: the 3 m roof, "the rock never turns downwards" (level roofs, hanging
  lips and ledges that slope down work; a quickdraw under a roof hangs from
  its bolt), twelve kinks at most.
- Rough: in Front, quickdraws on a roof nearly overlap; turning the whole wall
  stops at about ±67° on the example because the wall then drops under 10 m.

Open questions, asked and not yet answered by the user:

- **The warning "the belayer is pulled … to below the first quickdraw".** The
  user: "this is normal to be expected behaviour" and "atm it is not clear what
  the warning is actually about". It shows when the belayer is dragged along the
  ground all the way to the point under the first quickdraw and arrives at
  9 km/h or more (red from 15); how far out they stand decides it. Four
  wordings were proposed; mine is "The belayer is dragged 1.0 m to the wall at
  12 km/h and may lose their footing. Stand closer to the first quickdraw."
  Also proposed: only the red level, from 15 km/h, and "In the model they stop
  there" moved to the Assumptions table. Nothing changed in `1_core.js` yet.
- **"Unsupported setup"** is the title of every stop in the kinks draft, with
  one sentence below ("The wall may not …", "The wall may only …"; the user's
  form). Whether the real page's own stops ("No room for another quickdraw",
  "Six sets at most", "Keep one catch") take the same title is not decided.
- From earlier the same day: build the slack correction for friction now or
  wait for the wall with corners; approve `media.petzl.com` on the host;
  whether a changed setting should rather stay on the results with the numbers
  blanked than go back to the wall.

## Drafts waiting for the user's choice (17 December 2026)

The wall drafts wait; the settings drafts are decided. Both sets were built by Opus subagents (the user: "make sure to use opus
subagents when possible", the session's own model being near its usage limit).
Nothing of them is in `web/src`. Once the user has chosen, build the choice into
`web/src` and delete every draft file and folder.

- **Settings panel: chosen and built** (the user: "regarding settings put 1 into
  operation"). The complaint was: "when something is selected that has
  additional 'dials' available like soft catch and Rescue these fields are all
  over the place". Now every setting is one row of a list, name on the left,
  control on the right, a short note under the control (`fieldHTML`, `ctlHTML`
  in `4_ui.js`; the styles are the block at the end of `app.css`). The catches
  are a list of tick rows, and a ticked catch with dials of its own (soft,
  rescue) shows them indented right under its row, with the short labels in
  `FIELDS[].sub` ("Jump height", "Timing", "Reaction", "Drop"). A choice of a
  few is a segmented control (`opts[].s` is the short name on the button), the
  chosen option's note below it. Escape closes the panel from a slider too. The
  tabs (Catch, Gear, People, Friction) stayed. The other two drafts (everything
  in a fixed place; dials in a popover behind each chip) and all settings draft
  files are deleted, as are the old chip styles.
- **The wall: kinks, with a Wall | Quickdraws switch, being finished as a draft**
  (17 December 2026). The user's steps: of the first three drafts "the wall
  kinks it the best and it also removes the 'moving quickdraws slightly in and
  out feature, which makes sense", but "a bit finicky regarding quickdraws and
  changing the wall kinks. adding quickdraws seems buggy. Maybe a zoom would be
  useful"; then, of three improved versions: "we'll take kinks-1 but want to be
  able to scroll zoom (in a set range) and we will still need the wall
  rotation." So: kinks replace the bulges and dimples at the quickdraws; a
  switch in the picture decides whether the wall's kinks or the quickdraws
  react; the wheel and a pinch zoom between the whole wall and a fixed limit;
  the whole wall can still be leaned by its handle and the Wall angle stepper.
  `web/draft-kinks-1.html` does all of that now and waits for the user's yes
  (sources `common.js`, `kinks.js`, `k1.js`, `build.py` and the test
  `uitest.mjs` in `web/draft-wall-src/`; index `web/drafts-wall.html`). How it
  behaves, to keep when it is built into the page: changing the wall never adds
  or removes a quickdraw (a change stops where they still fit); a quickdraw is
  tied to its own section at the same place along it, so moving a kink shifts
  only the quickdraws on the two sections that meet there; + puts a quickdraw
  in the middle of the longest free stretch and never on a ledge, − takes the
  one added last; a tap without a pull never bends the wall, and a press that
  just misses a handle takes that handle; turning the wall is in whole degrees
  about the foot and stops with a message at a limit; the dock's first stepper
  is "Wall angle" until a section is tapped, then that section's angle; the
  big figure on the rock is the lean from foot to top ("16° overhang overall");
  zoom runs from the whole wall to 60 px a metre, by wheel over the picture,
  pinch, or the magnifier, with dragging the air to move while zoomed in. The
  ready-made roofs rise at 80°, because a level roof would turn downwards at
  the first degree of leaning. The faults of the first draft that this fixes
  (quickdraws lost when the top was dragged down and back, + shoving
  neighbours, − taking the wrong one) are in the builder's report only. Rough:
  on a 60 m wall on a phone quickdraws are 17 px apart until zoomed; shapes
  and switch take two rows at the top of a phone's picture. The other
  improved versions, and a second set of drafts that merged kinks with "the
  bolts carry the wall" (the user had asked for it and then stopped it), are
  deleted. Next after the user's yes: build it into `web/src`, with the engine
  work listed below.
- **Removing sets quickly, built (December 2026).** The user chose from a draft of
  three ways: "regarding the sets. I want a combination of today and 2 (in two
  there are now smybols for expand and collapse, I would like to keep those)".
  Today's way stays (the chip with its caret opens the settings, "Remove set C" at
  their foot). Added in `4_ui.js`: a "Remove sets" button after Copy (`.srm`,
  action `removing`; only with two sets or more; on a phone just a minus, the
  words as label and tooltip) puts the row into removing (`removing`,
  `#bar.removing` tints the row): a cross (`.sx`) in the place of each caret, a
  press removes (`rmset`), Copy waits, the button reads Done; Escape, Done or one
  set left ends it; the open settings close as it starts. Every removal goes
  through `dropSets` (also Delete or Backspace on a set chip) and `setChanged()`.
  Undo: first a dark note with an Undo button; the user then asked: "the remove
  popup should be a single temporary popup to reverse the entire removal action
  but for all items and it should be behind the copy button. different consistent
  styling!" So now one Undo chip in the row (`.sundo`, action `undo`; white with
  an ink outline and the reset symbol, only the symbol on a phone) right after
  Copy, or before Done while removing. It takes back every set removed since it
  appeared (`undoSteps`, `undoDrop`; also Ctrl+Z), the same set objects in their
  places, focus on the first of them; its label says "Bring back 3 sets". It
  is there for 5 s after the last removal or after Done and fades out over the last 1.5 s of them (the user: "make it 5 and let it fade out pls"; `UNDO_MS`, `UNDO_FADE`) (`undoLater`,
  `undoFade`), waits while the pointer or focus is on it, and goes at once when a
  set is copied or a setting changed. No note comes up for a removal. Not asked
  for by name: the page's notes are now `width:max-content`, because with
  `left:50%` they were squeezed to half the screen on a phone (three lines for
  "Six sets at most"). Checks in `uitest.mjs` ("removing sets").
- **The reset for quickdraw lengths is a symbol behind "Length"** in the head of
  the quickdraw table (`.qreset`, action `qsame`; the user: "a reset 'button' is
  introduced dynamically, this moves the entire webpage. Please simply have a
  reset symbol behind the Length field name in the header of the table"). It
  keeps its place when hidden, so nothing moves. The line "Make all 25 cm
  again" above the table is gone; the words are the symbol's tooltip.
- **Shaping the wall, the first three drafts**, `web/drafts-wall.html`: three standalone mock-ups of the
  side view (no simulation; sources, their build script and a UI test in
  `web/draft-wall-src/`). 1 kinks (press the wall's edge and pull; sections with
  their own angle); 2 the bolts carry the wall (the rock runs from bolt to
  bolt); 3 building blocks (a list of pieces: slab, vertical, overhang, roof,
  ledge, each with size and angle). Limits kept in all: nothing below ground, no
  crossing, 10–100 m, a roof at most 3 m deep, the rock never turns downwards.
  "Wall height" in the drafts is the true height, not the length along the wall
  as on the page. The builder's pick: 1, with 3's steppers for exact values.
  Data: 1 and 3 give a list of points from foot to top plus quickdraws as
  distances along the wall; 2 gives absolute bolt points and would change the
  hash format.
- **What the engine needs for any of them** (it assumes one plane today): the
  swinging climber tested against segments and corners, with a ledge below them
  counting as ground; the belayer stopped by the furthest-out rock at their
  height, not by the foot of the wall; rope on rock at every outward corner (a
  taut string over the outline replaces plane plus bulges). The rope-on-rock
  part is also the largest missing piece of friction, see the next section.
- **Unchecked side finding from the wall drafts:** rebuilding the drag handles
  at the moment of a touch cancelled phone drags after about 20 px there. The
  real page rebuilds handles when the number of quickdraws changes, so adding
  one by touch may have the same fault.

## Friction on a zigzag: looked into (17 December 2026), nothing changed in the engine

`cargo run --release --example zigzag` prints all of it: the example route with
every second quickdraw moved sideways, where the fall distance goes, how far more
friction could take it, and what a bulge between two quickdraws does.

- **The model does react.** Static belayer, ±1 m of zigzag against a straight
  line: the belayer's load 1.45 → 0.23 kN, their lift 1.9 → 0 m, the climber's
  peak 2.53 → 3.15 kN, the fall 7.3 → 6.4 m. A zigzag no wider than the
  quickdraws are long (±0.25 m) does nothing: they swing in and the rope runs
  straight. Beyond ±1 m the fall gets longer again, because the zigzag adds rope.
- **Why the fall depth moves so little.** 3.85 m of the 7.3 m is free fall. At
  the climber's lowest point the belayer has moved only 0.65 m (the 1.9 m of lift
  comes later). What the zigzag takes away is that and 0.4 m of stretch low down.
  With the rope tied off at the last quickdraw the fall would still be 5.0 m.
- **Carabiner friction is not too weak.** At fall loads the model holds 1.66
  across a half turn at 2 kN; drop tests give 1.26 to 1.67 (Weber State 1.33,
  DAV 2011 1.46, bergundsteigen 132 mean 1.40, Fimml 1.33–1.67). At low load it
  looks too strong (2.54 across a half turn below 100 N; DAV 1.6–1.8), which
  blows up the leader's drag figure (×22 at ±1 m) without changing the fall.
- **The rope is not too stretchy** at lead-fall loads: 12.6 / 18.4 / 23.6 % at
  2 / 3 / 4 kN against about 11.5 / 18 / 23.5 % read off the Cobra's measured
  drop (the data sheet's 32.5 % uses another reference length).
- **What is missing**, by size at ±1 m: rope on rock between the quickdraws
  (−0.2 to −0.35 m with one bulge per span, more over sharp edges; belongs to
  "a wall with more shape"); the slack, which the falling climber has to pull
  through every quickdraw and which the model hands over for nothing (about
  −0.15 to −0.2 m, an estimate; cheapest as a cut in speed at the taut moment in
  `Route::new`, outside the time loop); carabiner friction 0.20 in place of 0.17
  (−0.2 m, but the straight route shortens as much).
- **One sign the model reacts too little:** bergundsteigen 132, more friction at
  the first bolt: +25 % on the climber measured, +18 % in the model.
- Not read: the charts of Petzl's rope-drag tech tip (media.petzl.com, waiting
  for approval on the host), the only place its numbers are.
- `examples/rope_fit.rs` had a clippy failure; fixed, output unchanged.

## Frontend review (17 December 2026): found, nothing fixed yet

The user: "have 3 frontend experts review the code to find bad code, slow code,
slop, dead code". Three Opus reviewers read `web/src` at commit `cf44877`, each
with one lens; they changed nothing. Line numbers are of that commit. What to
fix is the user's call; this is the list.

**Bugs (reproduced in the browser unless marked).**
1. `3_interact.js:123`: a kink grabbed by pressing the wall's edge next to it
   jumps far away. `{ clientX: 0, clientY: 0, ...w._e }` spreads a PointerEvent,
   which copies nothing, so the drag starts from screen point 0,0. Pass `w._e`.
2. `6_player.js:17` `reveal()` → `refreshAll()` redraws the dock, which replaces
   the time line while it holds the pointer: dragging it to the end the first
   time kills the drag. Refresh the results only.
3. `3_interact.js:270` with `drawNudge` (`0_wall.js`): after an arrow key makes
   a quickdraw hop over its neighbour, focus goes to the old index, which is now
   the neighbour. Focus the same quickdraw id.
4. `6_player.js:76`: `/len=/` is not anchored and also matches `drawlen=`, so
   `#drawlen=0.75` gives quickdraw 1 its own length. Anchor every option like
   `num()` does, or parse the hash once.
5. `5_results.js:114,259`: result cards (`role=button`) and side-by-side rows
   cannot be selected by keyboard; only `[data-warn]` has an Enter/Space
   handler (`4_ui.js:336`). The warning mark is also a button inside a button.
6. `0_wall.js:120,362` (the effect reproduced; whether it is wanted is the
   user's to say): Wall height scales only heights, so every angle changes
   (10° becomes 3° at 100 m).
7. By reading: `6_player.js:115` `.then(boot, onErr)` does not catch an error
   inside `boot` (blank page); `4_ui.js:26` Undo goes after 3.5 s instead of 5
   with reduced motion; the wall-hit time is written with one decimal and the
   ground-hit time with two (`1_core.js:185,190`); `5_results.js:260` writes an
   ASCII minus; the time line and the picture's handles are sliders without
   `aria-valuenow`; rendering writes `D.cl` and `D.bigBox` into the memoised
   `derive()` result.

**Speed (measured in headless Chromium without a GPU; "4×" is the CPU
throttled four times).** Drags are fine at 1× (4–7 ms a move).
1. `1_core.js:269` `RUNS.forEach(solve)` blocks the press on Simulate: 78 ms on
   the example, 170 ms with 6 sets × 4 catches (700 ms at 4×), 363 ms on 100 m
   with 4 catches (1.5 s at 4×). The free fall needs no results.
2. `1_core.js:280` `pump()` solves the other sets' falls between the frames of
   the fall being played (one solve is 30–150 ms): about 6 frames a second at
   4× with 6 × 4, 15 dropped frames at 1×. It also rebuilds the hidden results
   every 140 ms (`:285`). Proposed: no solving while playing, or the model in a
   Web Worker (fixes 1 and 2 together).
3. `app.css:329` the waiting shimmer animates `background-position` on about
   145 elements: about 40 % of playback's main-thread time.
4. `4_ui.js:154` `renderMeasOnly` replaces the whole quickdraw table on every
   move (10 ms on 100 m at 4×); `2_scene.js:165,250` rebuild the static scenery
   on every move although it is unchanged (up to 8 ms in Front, 870 elements).
   The Front quickdraw drag on 100 m is at 40 ms a move at 4×.
5. `measure()` asks the model for a survey on almost every move (2 per call
   with rope on rock; 2.5–4 ms each at 4×). `rf_follow(1)` makes the rescue
   catch 1.5–3 times slower than the others (an engine question).
6. Small: layout reads after writes in `2_scene.js:16,137`; `resize` and the
   ResizeObserver both call `refreshAll`; `100dvh` re-lays the page when a
   phone's address bar hides; `backdrop-filter` on the bar.
Fine as measured: start-up (45 ms), memory (`MEMO` capped), `wouldAct`,
`tw()`, the charts, the downloads.

**Dead code (each checked by search).** The `tab` → results branch and
`S.hasRun`; `IC.info`, `IC.plug`; `r1`; `notes: []` in the summary; `prov` in
the group labels; `hideRings`, `pill`'s `o.op`, `fallBar`'s `on`, `tx` in the
figure; `watchLive(D0)`'s parameter; classes `stage.zoomed`, `stage.zoomon`,
`wallface`; stale comments (`4_ui.js:1,14,348`, `1_core.js:179,346`,
`3_interact.js:175`, `app.css:596`). About 45 lines of CSS match nothing
(`.sr`, `.fbody .in`, `.sec`, `.tag`, `.two`, `details.adv`, `.notice .acts`,
`.warns`/`.warn`, `.d.z`, `.th.grab`, `.btnp`, `.hd.pop`, `.pill .w`,
`.btn.quick .w`, `.tools.right`, `.notice.bad`, `.trow`, `.over .acts`,
`.pan + .pan`, five unused custom properties). `window.ropefall` and `STAT` are
used only by the test: keep, and say so.

**Slop and consistency.** `0_wall.js` says "Nothing here is drawn" but reads
the camera (`cam.k`), `reach()` and `rig()`; the belayer's figure is defined
twice (`standRig` in `0_wall.js`, `belayerRig` in `2_scene.js`), so the
clearance check and the drawing can drift; rounding is written about ten
times; "where is the face at height y" four ways; the climber's limits (0.4,
0.35) twice; Side and Front backgrounds copied; `kindWord` (0.5°) and `kindOf`
(2.5°) disagree on what is vertical; two functions named `stepper`; the action
dispatcher is 30 `else if` arms; skip-if-unchanged rendering is done four
ways; `S.geo` and `W` are two names for one object; the hash is parsed three
ways; two ARIA patterns for segmented controls; colours written literally 87
times in JS beside the custom properties; late CSS blocks override earlier
ones and there are three separate 640 px media blocks; 54 lines of JS are
over 300 characters.

**Texts.** Metres to two decimals in several places ("0.30 m jump", "twice
the 1.50 m", the footer); the CSV exports the ids `braced`, `locks`, `rigid`
where the page says Static catch, Assisted braking, Rigid weights; amber is
"Note:" in one aria-label and a warning elsewhere; `body.html:90` and `:85`
describe fewer settings than there are; `body.html:8` ships
`aria-expanded="true"` while the row opens closed.

**Test.** Checks that cannot fail (`uitest.mjs:100,240,268,324,326,427`);
about 20 fixed sleeps after navigation; thresholds and timings copied as
literals; `sweep.js` copies `BASE`/`BODY`/`EXPONENT`.

## Rope on rock: friction by contact length (branch `rock-contact-friction`, 17 December 2026)

- **Search fault fixed** (`ropeOver()` in `0_wall.js`): only corners alongside the straight rope
  counted, never past its ends. On `shape=lip` the rope from the quickdraw on the lip's inside face
  to the headwall wraps the tip from below and was missed. Where the straight rope cuts through the
  rock, corners past its ends count too. Single-corner walls (roof, ledge, tall) are unchanged.
- **The model** (`ROCK_CONTACT`, `contactRuns()`, `oneBend()` in `1_core.js`; no engine physics
  changed): every corner rounded to at least `rMin` 5 cm; a contact's length = `rMin` × its turn +
  the rock lying under the rope between and beside its corners (each corner counts by how close it
  lies below the rope, nothing from `near` 5 cm down; a piece of rock by the less of its two ends);
  radius = length ÷ turn, between `rMin` and `rMax` 1 m; coefficient = rock's ×
  (radius ÷ `rMin`)^`EXPONENT`, so ×1.9 at most. A contact goes to the engine as one point (where
  the rope in and out meet) with its whole turn: the holding ratio composes exactly, and the short
  pieces of rope between corners, which gave the solver unsettled steps, are gone. All guesses.
- **Engine, read only**: `rf_extra` after `rf_lead` gives per piece its tension and strain at the
  climber's peak and its unstretched rope at taut, peak and end (slip through each point follows);
  stress 6.8 ms a fall before and after.
- **Study and checks**: `node web/friction-study.js` (old against new on 14 walls, granite,
  sensitivity, small moves); `web/pagecore.js` loads the page's own code into node;
  `node web/sweep.js` ends with 20 rope-on-rock checks; the UI test checks the lip, the length
  shown and a rounded lip. `shape=tall`'s soft catch has 497 unsettled steps, as on the base page.

## Carabiners stop at the rock (branch `carabiner-rock`, from `rock-contact-friction`, 17 December 2026)

- **The fault** (the user: "the rope snaps into the corner of a wall when I move the QD below or above the corner
  back and forth"): a quickdraw swings to the bisector of its two ropes (`Route::settle` in `lead.rs`) and nothing
  stopped it at the rock, so near a roof's lip its carabiner ended above the roof or behind the headwall, and
  `ropeOver()` then found no contact; a centimetre further the carabiner came out and the rope lay on the lip.
- **The fix, as approved** ("the carabiner stops at the rock surface instead of swinging into it"): past an outline the
  quickdraw, taken as straight from its bolt, may not enter the rock (`Face::mount`, `Face::holds_back`,
  `Face::swing_limits` in `wall.rs`; `stop_at_rock`, `Route::settle`, `Route::follow` in `lead.rs`). Where its swing
  would take it in, it stops at the first angle where it meets the rock. The same stop holds during the fall, where
  the quickdraws follow the belayer (`follow`; before, the fall dropped the outline and they swung back in). A bolt
  off the outline is not stopped. Free swinging is tried first, so routes whose quickdraws stay clear are bit-for-bit
  as before (all six ready-made walls, `friction-study.js`, `sweep.js` but one raw roof line).
- **Contact search**: `ropeOver()` and `contactRuns()` no longer leave out corners within 5 cm of a bolt; that margin
  let the rope cut the lip without a contact once the carabiner lay on the roof.
- **What still jumps** (`node web/sweep.js` prints it as `note` lines): a rigid quickdraw cannot bend over a corner, so
  (1) where the bolt rounds the corner the carabiner moves about 25-40 cm at once, from along the rope under the roof
  to hanging below the lip, and (2) where the carabiner passes the corner's height (bolt one quickdraw length above
  it) the bend (60-100°) moves at once from the carabiner to the rock. The rope's line stays put at (2). A quickdraw
  that drapes over the corner (pivoting about it with what is left of its length) would remove both; that is a new
  mechanism and needs the user's yes.

## Suggested next steps

1. Try the page by hand on a phone and a tablet (touch drags, the settings row).
2. Have the user judge the wall-hit speeds against experience, and settle how a
   climber really comes off (the three push-off settings).
3. The audit's proposals above, the body spring first (the overhang distance is done).
4. Rock the rope can touch away from the quickdraws: edges, roofs, ledges.
5. Ask the user whether the body should scale with the person's weight, and whether
   their half-metre jump is the flight or the whole rise.

## The user's answers on the friction model (17 December, evening)

- Sharp 69° lip holding 29 %: "keep for now but add to the list of
  assumptions" → before the friction merge, add a line to the page's
  assumptions (footer) that rope over a sharp rock edge holds with the rock's
  coefficient only, a guess not checked against measurements.
- The 1 m cap: the user asked "but then it can be 1 m in many spots?" (answer
  given: yes, per contact; several contacts each up to ×1.93, compounding along
  the rope). Their decision on the cap is still open.
- Repo/folder rename to whipper: "i will rename this later" (the user does it;
  the tidy-up leaves `fall-simulator`).
- Wall page texts: ask later.

## Physics and mathematics review of the friction branch (17 December, evening)

Review only (Opus); scratch, instrumented crate and replays in
`/tmp/claude-1000/s/106237115383/scratchpad/physics`. Sound: the rope law
(Leuthäusser's parameters converted right), the capstan law, energy (climber
0.6 J of 4,557 J; rope 0.2–0.4 %), the time step (0.25 ms costs nothing; 0.5 ms
the safe limit). Findings, most important first, all to go to the user before
anything in the physics changes:
1. Coincident carabiners (< 1 cm apart) break `spans.rs` (stiffness ~1e13 N/m,
   Newton steps rejected, 60 iterations run out); 1.41 kN reported against the
   true 3.3 kN. Fix: merge points closer than ~1 cm into one contact (exact under
   the capstan law: summed μθ). ~1 day.
2. An unsettled step locks every contact (stiffer rope, ~5.9 kN), and unsettled
   steps are left out of the peaks: a whole unsettled catch reports the second
   rebound. Fix: robust solve (Newton plus bisection per contact flow), peaks
   with a flag instead of dropped. 1–2 days.
3. The start spike: `keep_off_rock` in `fly()` pushes the climber beyond the
   rope's length after the taut test; the body dampers take it in one step (force
   ∝ 1/dt). Fix: test taut again after the rock correction, start `below` from
   the measured distance. ~1 hour.
4. The contact-length model (rounded rock holds more) contradicts its premise:
   rope between corners presses on nothing; a smaller edge radius should hold
   more, not less, by measurements. Suggests rMax = rMin until measured. **The
   user built this model on purpose: their call.**
5. `oneBend`'s single point lies off the rock (extra rope 2R·tan(θ/2) − Rθ: 0.43 m
   at R 1 m, 90°), its fallback undercounts, and it cannot exceed 180°. Fix: with
   item 1, keep each corner as its own point.
6. Climber through a slab (78 cm): always run the 2D swing with keep-off-rock
   plus sliding along the face, 1–2 days. Belayer corrections (floor, keep-off,
   stop-short) applied once in sequence: repeat until all hold, a few hours.
7. The fall is cut off at the set duration (10.62 m at 2.6 s against 11.03 m at
   15 s; peak unaffected): run until the climber has passed the lowest point and
   the kinetic energy is small.
8. The negative fall: `modelRun` does not clamp `free_fall_m`; minutes.

## The user's decisions on the review (17 December, evening)

- Five engine fixes (start spike, negative fall, fall cut off, belayer
  corrections, merge of coincident carabiners): being built on
  `rock-contact-friction`, then the branch is rebased, tested once, merged.
- Rope over several edges (`oneBend`'s point in the air): explained to the user
  that the friction is right and only the drawn/model path is off (up to 40 cm
  of rope); proposed to send each corner as its own point with the contact's
  coefficient, once close points merge. Awaiting their yes.
- Sturdier solver / honest peaks: "only if it's not too complicated and will
  not slow the simulation down". Plan: count unsettled steps in the peaks with a
  flag (free); a sturdier solve only if unsettled steps remain common after the
  merge fix, and only with stress unchanged.
- Climber sliding down a slab, quickdraw draping over a lip: "that would be
  cool yes". Plan each with the user (rule) before building, after the merge.
- Last point: the belayer pulled far from the wall: "how many G and what
  direction they come from. falling and being dragged can be a real problem".

## After the pipeline: texts on the wall configuration page

The user (17 December): "we'll also need to change some of the text on the wall
configuration page, after everything else in the pipeline is finished." Which
texts and how: ask the user when that step comes (they have not said yet).

## Tidy-up plan (17 December 2026; to run after all merges, on branch `tidy`)

**The user's decisions:** "engine at the top, delete the domains script,
shorten handover significantly"; "execute all other parts of the plan when
everything else is merged" (no further ask needed). The repo/folder name
`fall-simulator` stays unless the user says otherwise. HANDOVER becomes a short
current-state document (~150–200 lines: what it is, build/test/serve, the
user's rules, what is open); model details go to `docs/`; history is dropped
(git log has it) unless the user wants `docs/history.md`.

Prerequisites: speed, carabiner fix and friction merged into `main`; branches
and worktrees deleted (`git worktree remove`, `git branch -d`), preview pages
`web/whipper-*.html` deleted and their lines in `.git/info/exclude` removed.

1. **Rename ropefall → whipper**, one name everywhere: crate and binary
   (`Cargo.toml`, `use ropefall::` in examples), `ropefall.wasm` → `whipper.wasm`,
   `window.ropefall` → `window.whipper`, `ROPEFALL_URL`/`ROPEFALL_PORT` →
   `WHIPPER_URL`/`WHIPPER_PORT`, the docs. Wasm exports `rf_*` stay unless the
   user wants them renamed (internal only).
2. **Layout** (with `git mv`, so history follows):
   - `Cargo.toml`, `src/`, `examples/` at the repo root (no `ropefall/` folder),
   - `web/` for the page only: `src/`, `fonts/`, `build.py`, `serve.sh`,
   - `tests/web/` for the page and model checks: `uitest.mjs`, `sweep.js`,
     `test-model.js`, `fuzz.js`, `friction-study.js`, `pagecore.js`,
   - `tools/` for `build-wasm.sh`, `site.mjs`, `shots.sh`,
   - `docs/`: `HANDOVER.md` (shortened to the current state), the model
     description (today `ropefall/README.md`), the history and decisions moved
     out of HANDOVER into `docs/history.md`; `HANDOFF-settings-sets.md` folded in,
   - `README.md` at the root: what it is, how to build, test, serve.
3. **One ignored output folder `out/`**: the wasm, the built page, the site,
   test and screenshot output, CLI CSVs (`*_uiaa.csv`), branch previews; all
   scripts write there; `.gitignore` reduced to `out/`, `target/` and the OS /
   editor lines.
4. **Delete**: `Ropefall.html`, `ropefall.zip` (old exports beside the repo),
   the stray `cobra_uiaa.csv`, `joker_uiaa.csv`; `allow-research-domains.sh`
   moves to `tools/` or goes (sandbox helper; the user decides).
5. **Best practice**: one entry point for the commands (`Makefile` or
   `package.json` scripts: build, test, serve, bench); `cargo fmt --check` and
   `cargo clippy -D warnings` in CI; `.editorconfig`; CI workflow paths updated
   and the Pages publish checked to still work.
6. **Check**: the built page byte-identical before and after apart from the
   names; every test passes; CI runs green on the branch.
Then, as its own step, the code clean-up from the frontend review ("Slop and
consistency": shared helpers, one belayer figure, the action dispatcher, CSS by
component).
