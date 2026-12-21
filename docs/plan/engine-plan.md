# The engine: what was found, and a plan for the next one

December 2026. Written after reading `main` and `qd-solve`, simulating both,
and three literature searches. **Phases 1, 2 and 4 are built, and phase 3 in
part** (branch `worktree-engine2`, not committed): [what was built](#what-was-built) says how
it turned out, what differs from the plan below, and what the owner still has
to decide. The sections before it are the plan as it was written. The searches' full notes, with every source and
how much of it was read, are beside this file:
[rope](literature-rope.md), [friction, belay and bodies](literature-friction.md),
[numerical methods](literature-numerics.md).

## Verdict

The engine on `main` is not fit to build on, and `qd-solve` does not rescue it.
The part that solves the rope's tensions is sound and worth keeping as an idea.
What is around it is not: where the rope touches things, how the step is
solved when the first guess fails, and a time step ten times smaller than the
physics needs. A new core is planned below. It keeps the model's assumptions
that the literature supports and replaces the solver with one that cannot fail.

Separately, three of the model's physical choices disagree with what has been
measured. They are a matter of coefficients and one rope law, not of the
engine, and are listed as decisions for the owner.

## What was measured

### `main`

| Check | Result |
|---|---|
| `cargo test --release` | 100 pass |
| `examples/stress`, 2,000 falls on flat walls | 0 steps unsettled of 120 million |
| `tests/web/fuzz.js --seed 1 --cases 300` | **94 of 300 setups have a real fault** (127 with any finding) |
| `examples/bench`, six quickdraws, 3 s, step 0.1 ms | 2.5 µs a step: 13 falls a second in this x86 sandbox |
| Profile of that | `Route::swing` (where the quickdraws hang) about 60 %; the rope solve about 23 % |
| Rope solve alone, quickdraws held still, step 1 ms against 0.01 ms | 4,014.61 N against 4,014.60 N; 1.9 ms a fall |

The fuzz faults, by kind (setups of 300): the rope passes through rock above
the last quickdraw 40, below the first 32; ends while still falling 28;
unsettled steps 14 (seed 27: 14,174 of 16,000 steps); the last quickdraw ends
below the climber 9; a rock contact in mid-air 4; and one blow-up, seed 188, a
zigzag wall with a hard catch: 611,619 kN on the climber. By wall: low roof
12, tall 11, zigzag 10, pocket 9, roof 8, overhang 8, steep 8. The zigzag wall
is one of many that fail, and they fail the same way.

Why:

1. **Rock contacts are not in the engine.** The page works them out in
   JavaScript (`rockContacts`, `rockMean`), averages them over a first pass and
   hands the engine fixed points. The engine cannot add or drop a contact while
   the rope moves. That is the 72 "through rock" setups and the contacts in
   mid-air.
2. **The step has no measure of progress.** Newton's method on the flows, with
   a guessed set of sliding contacts; when that fails, a second attempt, a rope
   that pushes, a bisection sweep, friction both ways and, last, "hold the
   rope still". Each is a patch on a problem that has a unique answer (below).
3. **Quickdraws hang by a rule, not by forces.** Eight fixed-point sweeps a
   step put each carabiner on the bisector, with slings as rods. It ignores
   that friction makes the two tensions unequal, costs 60 % of the time and is
   what `qd-solve` set out to replace.
4. **The step is 0.1 ms because of 1 to 3**, not because of the rope: with the
   quickdraws held still, 1 ms gives the same peak to six digits.

### `qd-solve`

It replaces 3 with a proper minimisation (rope length under ball and
half-space constraints, `src/draws.rs`, 1,794 lines). The formulation is right
and is taken over below. As it stands it hangs on 19 of 300 fuzz seeds, is 33
to 49 % slower, still prints debug lines, and leaves 1, 2 and 4 as they are.

### Against measured falls

New: `data/cases/` holds what has been measured, and `make validate`
simulates each fall and compares ([data/README.md](../../data/README.md)).
`main` today:

| Set | Mean distance | Within the measurement's tolerance |
|---|---|---|
| Leuthäusser's two UIAA drops (the rope was fitted to these) | 2.3 % | 4 of 5 |
| Petzl, three falls with people (the body was fitted to these) | 6.3 % | 8 of 9 |
| DAV 2025, twelve brake assistants on a rig | 18.4 % | 17 of 48 |
| DeBruin, factor 2 onto a locked Munter | 25.2 % | 0 of 1 |
| Schad 2023, eight real sport falls | 42.4 % | 4 of 32 |
| IFT Stuttgart, four EN 892 drops | pending: needs a rope built from its ratings | |

The model is close where it was fitted and 12 to 39 % high on the climber's
force in the real falls of Schad et al. The setups are a reading of each
source, with the assumptions written in each file; Schad's are taken over from
`examples/schad.rs`.

## What the literature says

**The rope.** Leuthäusser's law (a cubic spring, damping only while the rope
contracts) gives the first force peak of a hard drop well, and that is all it
was fitted to. Against the four IFT drop tests it puts the peak at the bottom
of the fall when the measured peak comes 10 to 27 ms earlier, cannot match a
rope's rated impact force and its rated dynamic elongation together, gives a
static elongation about 40 % too low and a second peak about half the measured
one. Nobody has validated any rope law alone at the fall factors of sport
climbing, 0.2 to 0.5. The better-supported form is a stiffening spring in
series with a spring-and-damper element, and its three numbers can be set from
the three ratings printed on every rope (impact force, dynamic and static
elongation). Leuthäusser used a linear version of exactly that for his own
lead-fall validation. A rope without mass is justified: the error is about 5 %
of ripple at 2.6 m of rope.

**Friction.** The form used, friction falling with load as a power, is
Howell's law for textiles and sits inside his range. But 0.17 at 2 kN is high
for a fall: fits to drop tests cluster at 0.10 to 0.12 (DAV, Petzl,
bergundsteigen, DeBruin), and the model is about 0.14 at peak load. No source
gives rope-on-rock friction by rock type or by contact length; the model's
0.30/0.38/0.45 are guesses. Leaving out speed and the static-kinetic
difference is supported (kinetic is 0.93 of static).

**Belay device, belayer, body.** A manual device slips at 5 to 8.5 times the
hand's force, not at one number, and assisted tubes need 30 to 50 cm of rope
before they lock. A belayer pulled sideways tips or steps at 0.1 to 0.3 of
body weight, long before sliding at a friction of 0.6. The body spring of
10 kN/m is about 200 times softer than Leuthäusser's estimate, and fall-arrest
practice puts the whole difference between a rigid weight and a person at
10 %: the spring is probably absorbing what belongs to the belayer and the
device. The top anchor carrying 1.6 to 1.7 times the climber's force is
measured by five sources and is a ready check.

**Numerical methods.** No published method treats a rope that sticks and
slips over a row of contacts with a proof that the step always has an answer.
The closest (Kan, Peng and Chen 2019) linearises the rope and fails when it is
slack. Simulators with this kind of contact (MuJoCo, Drake) step at 1 to 2 ms.

## The idea the new engine rests on

Hold the geometry still for one step. Write `f_k` for the rope that slides
past contact `k`. Each span's tension falls as it gets more rope. Then the
flows that satisfy the capstan law at every contact, sticking where they may
and sliding where they must, are the minimum of

    F(f) = Σ spans G_i(rope in span i) + Σ contacts μ_k θ_k |f_k|,
    G_i' = −ψ(T_i),   ψ(T) = ln(T + a)   or, with friction falling with load,   ((T + a)/T0)^q / q

`F` is convex because tension falls with rope. So the step has an answer for
any geometry, the tensions are unique, slack and zero-length spans included,
and Newton's method with a line search on `F` always reaches it. The belay
device is one more term, one-sided. Sticking and sliding are not guessed: they
are where `|f_k|` has its corner. The second search arrived at the same
function independently and checked it on 25 random chains.

For fixed flows, where the carabiners hang is a second convex problem: the
rope's stored energy plus the quickdraws' weight, with each sling a ball
around its bolt and each rock edge a half-space. It uses the real, unequal
tensions. The two are solved in turn.

This is a result of this work, not of a paper: the proof is a page and is not
written up.

**Prototype.** [convex_rope.py](convex_rope.py), 300 lines, the rope step only
(fixed belay, quickdraws held still, `main`'s rope law and step scheme),
against `main` at a 0.01 ms step:

| Setup | `main` | Prototype, 1 ms | Prototype, 5 ms |
|---|---|---|---|
| μ 0.17, straight | 4,014.60 N | 4,015.62 N | 4,015.76 N |
| μ 0.17, zigzag ×4 | 4,121.38 N | 4,122.09 N | 4,122.34 N |
| μ 0.35, zigzag ×4 | 5,085.46 N | 5,085.71 N | 5,086.27 N |
| μ 0.17 falling with load, zigzag ×4 | 3,914.32 N | 3,913.55 N | 3,913.89 N |

Within 0.03 % on the climber and 0.3 % on the belay (the two put the 1 N
floor in differently), 1.5 to 2.5 Newton steps where the rope slips, no
fallback in any step. One thing it taught: at a 0.1 ms step a tolerance
tighter than about 2 × 10⁻¹¹ cannot be reached in floating point and the solve
stalls; the tolerance is 10⁻⁹ of the tension.

What it does not show: moving quickdraws, rock, a belayer who moves. The
time-step claim for the whole engine is not proven until phase 3.

## The plan

A new core beside the old one, in its own module, behind the interface the
page and the command line already use (`LeadFall` in, the same results out).
The old engine stays as the reference until the new one has passed every gate;
then it and `qd-solve` go. Patching `lead.rs` (5,696 lines) in place was
considered and set aside: faults 1 to 3 are its structure.

Three checks gate every phase: `make validate` (measured falls, and no number
moves unnoticed), the fuzz (300 setups, counted by fault), `make bench`.

| Phase | What | Gate |
|---|---|---|
| 0, done | Measured falls in `data/`, `make validate`, `--json` and `--rock` on the command line | — |
| 1, done | The rope step as the convex minimisation, in Rust: tridiagonal Newton, line search, a sweep as the fallback that cannot fail. Fixed geometry. | The four setups above to 0.3 % of `main`; no fallback in 2,000 stress falls; not slower than `main`'s rope solve |
| 2, done | Geometry in the engine. Carabiners by the second minimisation; slings that go slack (what `qd-solve` wanted). The wall as a polyline the engine knows: the rope wraps and unwraps corners as it moves, a row of corners or touching carabiners treated as one contact. Climber's and belayer's strands the same way. | Fuzz: "through rock", contact, "last quickdraw below climber" and unsettled all at 0 of 300, seed 188 sane; `make validate` within 2 % of the baseline or explained |
| 3, in part | Time stepping: the two masses updated implicitly, the moment the rope comes tight and the impacts located, peaks read between steps. Step 0.5 to 1 ms. | Peaks within 0.1 % of a 0.01 ms reference on the fuzz setups; at least 5 times `main`'s falls a second (an estimate: a tenth of the steps at up to twice the cost) |
| 4, done | Take over: page and command line on the new core, wasm agrees with native, old engine and `qd-solve` removed. | `make test`, `make uitest`, fuzz, bench |
| 5 | The physics, one decision at a time, each measured by `make validate` (below). | More numbers within tolerance, none lost |
| 6 | Climber and belayer in three dimensions (already in `docs/todo.md`). Both minimisations hold in 3D unchanged. | — |

Phases 1 to 4 change no physics on purpose: the numbers should stay where they
are, so a difference is a bug.

### Decisions for the owner in phase 5

Each is a coefficient or a law to change, with the measurement that judges it.

1. **Rope law from the three ratings** (spring in series with a spring-damper),
   instead of two ropes fitted to one drop each. Any rope can then be entered
   from its label, and the IFT set comes off "pending". It moves every number.
   The convex step holds for it.
2. **Friction level**: 0.17 at 2 kN down toward what drop tests give, judged on
   the DAV rig and DeBruin, where the model's belayer force is 12 to 28 % low
   and its lift too high.
3. **Body spring**: stiffer, with the difference given back to the belayer and
   the device, refitted on Petzl and checked on Schad.
4. **Belay device**: slip force from device and hand force, and the rope an
   assisted tube takes before it locks.
5. **Belayer**: bracing against the wall; tipping before sliding.
6. **Rock friction**: no data found. Stays a guess, and should say so on the page.

### What is still open

- The alternation between the two minimisations has no convergence proof.
  Every iterate is a consistent state, so the worst case is geometry one pass
  behind, never a held rope. Phase 2 measures it.
- Per-contact friction exponents break the single function `F`; one exponent
  for all contacts, with a friction level per contact, does not.
- Raw curves of real lead falls were not found anywhere public. The IFT drop
  curves are fetched, not stored: their licence is not stated.

## What was built

Phases 1, 2 and 4, and of phase 3 the larger step, in a worktree, not
committed.

| Module | What it is |
|---|---|
| `src/chain.rs` | The rope's step as the convex minimisation. Replaces `src/spans.rs`, which is gone. |
| `src/taut.rs` | The wall's outline, and a taut string past it (which edges it bends over). |
| `src/path.rs` | The rope's way from the belayer to the climber: carabiners where the pulls balance, slings that only pull and bend over rock, carabiners that push each other, rope laid over rock and lifted off. |
| `src/lead.rs` | The fall, as before, on those three. The page's rock code moved in here. |

### The gates

| Gate | `main` | Now |
|---|---|---|
| `cargo test --release` | 100 pass | 120 pass |
| Fuzz, 300 setups: rope through rock | 72 setups | 0 |
| Fuzz: a carabiner or a contact in the wrong place | 4 | 0 |
| Fuzz: unsettled steps | 14 setups | 0 |
| Fuzz: seed 188 (zigzag, hard catch) | 611,619 kN | 2.8 kN |
| Fuzz: slowest fall; whole run | 155 s the run | 0.30 s; 95 s the run |
| `make bench`, six quickdraws, step 0.1 ms | 1434 ns a step in this sandbox | 1470 ns (the sandbox gives 1470 or 1790 from one run to the next) |
| A fall on the page, mean of 149 fuzz falls | 0.1 ms step (0.25 ms past ten quickdraws) | 0.5 ms step: 30 ms for 100 ms at 0.1 ms |
| `make validate` | the baseline | every measured set at the same distance, but DAV 18.5 % for 18.4 and Schad 42.7 % for 42.4 |
| wasm against native | agrees | agrees |
| `make uitest` (416 checks, desk and phone) | passes | passes, with two expectations changed (below) |

Left in the fuzz, none of them the engine failing: 29 setups whose fall is
still going when the simulation time ends; one fall 40 m long that moves 0.7 m
for a kilogram more on the climber; one rescue catch off a ledge where the
belayer's rope pulls harder than the climber's.

The check "the last quickdraw ends below the climber" (9 setups on `main`) was
replaced. On bolts 20 cm apart with slings of different length, the last
quickdraw does hang slack below a shorter one, and that one holds the fall. The
check is now that quickdraws, rock and belayer together hold at least the
climber's pull.

### What differs from the plan

- **3 times faster on the page, not 5.** At the same step the new engine is as
  fast as the old on the example, and 2 to 3 times slower a step on routes of
  thirty quickdraws, because the way is laid on every step. The speed comes
  from the step (next section).
- **The carabiners' minimisation uses one pull for every span** (1 kN), not the
  spans' real tensions. With the real ones the two minimisations fed each
  other and a carabiner between a slack and a loaded span jumped. So friction
  does not lean the quickdraws; the plan's "open" item on alternating the two
  is closed that way.
- **`qd-solve`** was removed here on the owner's word (December 2026); the branch
  on the remote is the owner's to delete.

### What moved in the physics

The plan said phases 1 to 4 would change no physics. These did, each because
the old behaviour was the fault being fixed, or went with code that had to
move. They are for the owner to accept or send back.

1. **Rope on rock is found on every step**, not averaged over a first
   simulation and fixed for a second. The friction rule is the page's own
   (5 cm rounding, up to 1 m, the load exponent), now in the engine. Edges are
   one place when rock lies under the rope all the way between them
   (`ROCK_NEAR`, 5 cm), where the page counted corners.
2. **Every sling only pulls.** Before, every quickdraw but the first was a rod.
3. **Carabiners that meet push each other along the rope**, and share the
   rope's load by how far each sling is stretched: the one on the taut sling
   carries it.
4. **Points of the way closer than 6 cm turn the rope once** between them
   (`BEND_SPAN`). Without it, a carabiner lying on the rock 2 cm from an edge
   added 28° of turn that came and went with a centimetre.
5. **The belayer is kept out of the rock** the shortest way at every step, and
   pushes the first carabiner up its sling. In the example's soft catch that
   lifts them 2.1 m where it was 2.0 m, and the climber meets the wall at 8.2
   km/h, not 8.5.
6. **A plane wall is an outline of one section**, so quickdraws lie on it and
   do not swing through it.
7. **Friction's table is read with a cubic**, 2 parts in a million off the
   formula where it was 5 in ten thousand. The validation's baseline moved by
   2 in a hundred thousand and was accepted again.
8. **The film draws the carabiners and the rope where the model has them** at
   every moment, rock included.

The two UI expectations changed: the roof's lip turns the rope 67°, not 69°;
and the example's numbers, by item 5: the fall of the static catch 7.4 m for
7.3, of the hard catch 7.0 for 6.9, the soft catch's belayer 1.2 kN for 1.1 and
its lowest point 14.4 m for 14.5, and the speeds into the wall 9.5, 8.2, 10.5
and 12.1 km/h for 9.8, 8.5, 10.7 and 12.4.

### The step: 0.5 ms on the page

The plan expected to need an implicit update of the masses for a larger step.
It does not: the rope's step is implicit already, and the scheme around it
(velocity Verlet) is stable and second order where nothing happens. Measured
on 149 falls of the fuzz's first 60 setups, against a step of 0.01 ms:

| Step | Climber's peak force off by: middle fall | 9 in 10 within | 99 in 100 within | worst | Fall's length, worst | A fall takes |
|---|---|---|---|---|---|---|
| 0.1 ms | 0.0008 % | 0.004 % | 0.03 % | 0.10 % | 1.6 mm | 100 ms |
| 0.25 ms | 0.002 % | 0.009 % | 0.09 % | 0.15 % | 2.4 mm | 48 ms |
| 0.5 ms | 0.004 % | 0.02 % | 0.21 % | 0.21 % | 3.6 mm | 30 ms |
| 1 ms | 0.009 % | 0.04 % | 0.45 % | 0.59 % | 9.6 mm | 22 ms |

The page now simulates at 0.5 ms for every route (`MODEL_DT` in
`web/src/0_model.js`); it was 0.1 ms, and 0.25 ms past ten quickdraws. The
command line and `make validate` stay at 0.1 ms. The plan's gate was 0.1 % and
5 times the speed: at 0.5 ms it is 0.2 % in the worst falls and 3.3 times (1.6
times past ten quickdraws). 0.25 ms meets the 0.1 % for 99 falls in 100 at
twice the speed; it is one number to change.

What was done for it:

- **The step in which the climber lands is cut short** to end as they touch
  the ground or a ledge. Before, the force and the speed of a ground fall were
  those of wherever the last step ended, up to 1.5 % off at 1 ms.
- **The first and the last step of a soft catch's jump** push for their share
  of the step.
- **The rescue catch's search** for the moment the rope comes tight laid the
  whole route out 50 times before a fall; now about 15 (`crossing` in
  `src/lib.rs`). A rescue catch on thirty quickdraws took 200 ms in the native
  program and takes 150.

What still moves with the step, all in proportion to it: the belayer's stop at
the first quickdraw (their lift moves 17 mm at 0.5 ms in the worst fall), and
routes of 25 quickdraws 20 cm apart (0.2 % in the force). Not done from the
plan: peaks read between steps, and the belayer's stops located within a step.

A step costs more the larger it is (the way moves further and takes more
iterations), which is why 1 ms buys little over 0.5 ms. What is slow now is
the way itself on long routes: a fall on thirty quickdraws takes 0.1 to 0.3 s
on the page. `tests/web/dump-input.js` writes such a fall to a file and
`examples/replay.rs` simulates it in the native program, for `perf`. In the
one profiled, the way (`Path::balance` and what it calls) takes about half and
the rope's step 15 %; the WebAssembly build takes 1.4 times the native program's time.

### For a quickdraw with its own friction

`Grip` in `src/lead.rs` is what a contact holds; the chain takes two plain
numbers per contact per step, one each way, from whatever rule made them. It
has two kinds: `Capstan { mu }`, for every carabiner and every place on rock,
and `Brake { toward_climber, toward_belayer }`, a quickdraw that holds the
rope back by a factor whatever the load and the angle (`LeadFall::brakes`,
`--brake point,factor[,factor back]`). The DAV's twelve brake assistants
(`data/cases/dav-brake-assistants.json`: the Ohm, the Ohmega at three
settings, the Zaed and others) and Edelrid's tower falls with an Ohm are
simulated with it. A device whose hold follows its own rule of load, speed or
rope is a third kind in the same place. It is for the measured sets only: the page offers no brakes, on the owner's word.
One limit: the load exponent is the same for every contact.

## Phase 5: what was built

Done in December 2026 on the owner's word to take sensible defaults from the
literature and to ask where a decision is theirs. Not committed.

### Friction

| What | Was | Is | Why |
|---|---|---|---|
| Load exponent | 0.22 | 1/3 | Howell's law for fibres on a cylinder; with it 0.17 at 2 kN meets Manning's 0.48 at 111 N, Kane's used ropes at 353 N and Titt's devices (`docs/model.md` has the table). 0.22 rested on a misreading: Petzl's 1.7 is anchor over climber, not climber over belayer. |
| Carabiner, at 2 kN | 0.17 | 0.17 | A rope that has been climbed on (Schad 0.16 to 0.18). A new rope has 0.14 (DAV's rig), and the DAV set is simulated with that. No setting for the rope's condition: the owner's word. |
| Rock, at 2 kN | 0.30, 0.38, 0.45 | 0.16, 0.23, 0.30 | The one measured rock edge (Manning, sandstone, 0.60 at 111 N) taken to 2 kN by the new exponent for the middle value; the old ones were the same anchor taken there by the old exponent, on the smoothest rock. |
| Carabiner's bar | no effect | no effect | The wider bar presses less hard and holds more, the thinner one bends the rope harder; between 10 and 12 mm no measurement tells them apart. |
| Rope lying on rock | × (radius / 5 cm)^0.22 | × (radius / 5 cm)^(1/3) | The same law; still a guess in its two lengths. |

A second search of the literature (rock by type, carabiner diameter, the Ohm)
found nothing that settles more than this.

### The rope stays the paper's

A second rope law, made from the three numbers on a rope's label, was built
and taken out again on the owner's word: the rope is Leuthäusser's, and what
the old model did not have waits. The IFT set is "pending" again. The code is
set aside as a patch, outside git: `data/external/set-aside/rope-from-label.patch`
(it applies to the worktree's state of December 2026).

### Against the measured falls

In December 2026 every set's setup was read against its source again by three
readers who had not written it, and corrected; `docs/model.md`, "Against
measured falls", has the numbers set by set. What was wrong in the setups:

| Set | What was wrong | What it did |
|---|---|---|
| Schad | The free fall 0.2 m too long in every fall (`above_m` counts from the bolt, not from the carabiner); belayers' masses rounded; two falls merged and one counted twice; the redirect 2 m too low | Fall at rest 0.31 m too long, now within 0.2 m in six of eight; forces 24 % high, now 18 % |
| DAV | The free fall 0.2 m too long; 0.1 m asked of a lift that differs by 0.4 m between like devices; one row whose printed numbers contradict each other | Forces 8 % low, now 10 % (the longer fall had hidden part of it) |
| Edelrid | The free fall 0.2 m too long; no first quickdraw; two drops whose belayer's action cannot be set up | The two that stay: 1 and 2 % |
| Petzl | The belayer plumb under one quickdraw, where the diagrams have the rope 19 to 34° off and a redirect at the station; the source's address | 2 to 5 % |
| DeBruin | A rigid drop for a soft mass on a hitch that slipped | Taken out of the count: the model has no setup for it |

New: Petzl's two falls with a rigid mass (`petzl-rigid-mass.json`).

Why the model is off where it still is:

1. **The rope is too soft in an ordinary fall.** With rigid masses the forces
   are 18 to 31 % low against Petzl's and 4 to 25 % low on the DAV's rig. The
   paper's law is soft at first and stiffens, and was fitted to one drop of
   factor 1.77; a fall a quarter as hard uses only its soft beginning. Tried:
   every stiffer linear part with the cubic part that keeps the drop test's
   force. With no cubic part at all Petzl's two falls reach 4.2 and 5.8 kN of
   the measured 5.0 and 6.0 kN, and the drop test's stretch is 22 % short. So
   it is the law's shape and not its numbers. The rope made from its label,
   set aside above, is 10 % low on Petzl's rigid mass and 6 % low on the
   DAV's rig, and without the body fitted again 5 to 27 % high with people.
2. **The body's give is too small**, because it was fitted to people on that
   too soft rope: Petzl has half the force with people, the model a quarter
   to two fifths less. The two faults cancel in Petzl's and Edelrid's falls
   with people.
3. **Schad's forces are from a hip sensor**, uneven from fall to fall by 10 %
   and perhaps 5 to 8 % low; the paper's own theory is 27 to 76 % above them.
4. **A brake factor is a ratio of two peaks**, and says little about how far
   the belay weight rises: no model with a held factor gives the DAV's lifts.
5. **Friction differs from one setup to the next**: the climber's force over
   the belayer's across a half turn is 1.4 to 1.5 on the DAV's rig, 1.5 to
   2.0 in Schad's and Petzl's falls with people, and 2.0 with Petzl's rigid
   mass. One coefficient is right to a fifth.

Ruled out as causes: the rope's inner friction (eight times as much moves the
lift by centimetres), slack, where the belayer stands, the sling lengths. The
lift does not depend on the rope's stiffness.

Calibrated on 21 December 2026, with the owner's word that the paper's rope law
stays: each set on its own rope (the paper's law from the data sheet's impact
force: Volta 8.6 kN, Tower 8.4 kN), carabiner friction scanned and left where it
was (Schad's taped lengths are met within 0.02 m on average at 0.17 with the
exponent 1/3), the body's spring from 10 to 8 kN/m (Petzl's falls with people met
on average). `tests/e2e/calibrate.py` is the tool. A test holds the friction loss
along a route of four quickdraws to the paper's closed formula within 1 %.

Reviewed on 21 December 2026 by two readers who had written none of it. The
mechanics stood (rope law, time step, contact friction, rope conservation,
energy budgets) but for a belayer pushed level off a tilted face, now pushed
square to it. Of the comparison with measurements three statements above did
not stand and are corrected in `docs/model.md`: carabiner friction is one of
several equally good choices; the body's spring is 8 give or take 3 kN/m; and
the rigid-mass shortfall is real on two sources and absent on a third (the
DAV's drops of 2011, now a set), with a pulse that is too slow in all of them,
which is not because the paper fitted only a severe drop. Ropes for measured
sets are now built from impact force and dynamic elongation, and the four
drop tests of IFT Stuttgart test that.

What would bring the model closer, in the order of what it gains: a rope law
that is right in ordinary falls as well as in the drop test (it needs more
than the paper's two terms; the measured curves of four drop tests wait in
`ift-en892-drops.json`), then the body fitted again to Petzl's and Schad's
falls on that rope. Both are the owner's to decide.

### Videos

Read for common sense, as the owner asked: Hard Is Easy's fall-physics and
soft-catch studies (transcripts), Edelrid's tower test (transcript and
frames), the DAV's weight-difference film. What they show and the model has:
a longer fall on more rope is the softer one; friction low on the route acts
like a heavier belayer, and with a zigzag at the start the belayer is not
lifted at all and the catch is hard; any soft catch beats standing still, and
a jump beats a step forward; a rope pulled fast to 2 to 4 kN stretches about
20 % and gives way under a held load, then takes time to come back (the
model has the 20 %, not the rest). What they
show and the model has not: a heavy belayer bending the knees before the
catch, rope let slide through a tube on purpose, a belayer dragged into the
wall from far out. Well-belayed falls measured there are mostly under 2 kN on
the climber; the model's example has 2.1 kN with a soft catch.

### The gates

`make test` is the quick gate (25 to 45 s once built, as this sandbox's speed
comes and goes): 120 Rust tests, wasm against native, the measured falls
against their baseline, 180 random falls, failing on any finding outside
three known classes. `make deep` is the slow one (2 minutes): lint, 300 random falls, corner cases, the
UI test, bench. The fuzz shares its cases among processes; this sandbox gains a factor
of two from that and no more.

### Decided by the owner

- The rope is the paper's; no second rope law.
- No setting for a new or a used rope, no braking quickdraws on the page:
  everything the old model had, correct and fast, and new things later.

### Next

Speed on long routes, where laying the way on every step is the time. With
the owner: the rope in ordinary falls and then the body's give ("Against the
measured falls", above).

## To reproduce

    cargo build --release && python3 tests/e2e/validate.py     # measured falls
    node tests/web/fuzz.js --seed 1 --cases 300                # the 300 setups
    cargo run --release --example bench
    python3 docs/plan/convex_rope.py                           # the prototype, 10 s

The sandbox's own Rust (Debian's 1.85) is too old for the repo; a current one
from rustup builds it as it is.
The papers the searches downloaded are in `data/external/literature/`, which
git ignores.
