//! A belayer standing far out from the wall: does the model stay reliable?
//!
//!     cargo run --release --example far_belayer [quick]
//!
//! The page lets the belayer stand 0.8 to 5 m out. This runs falls with the
//! belayer 1 to 30 m out, every one set up as the page sends it (bodies that
//! give, the climber's swing, the page's time step and duration from `pace`
//! in `web/src/0_model.js`), and prints:
//!
//! 1. the page's example (25 m wall, 10° past vertical, ten quickdraws 2 m
//!    apart, 70 kg on 70 kg) for every catch, by distance;
//! 2. what the survey makes of the first quickdraw by distance;
//! 3. a grid over catches, people, walls, the first quickdraw's height,
//!    ropes, devices, slack and grip, summed up by distance: refusals,
//!    unsettled steps, second and third attempts, numbers that are not
//!    finite or not positive, the fastest belayer, belayers still moving
//!    when the simulated time ends, and the time per fall;
//! 4. the largest jumps between neighbouring distances in that grid.
//!
//! 5. the example simulated for 12 s instead of the page's 2.5 s.
//!
//! Every fall of section 1 is also run through `wasm::rf_lead`, the page's
//! own entry point, and must give the same peaks.
//!
//! What it showed (December 2026): the solver copes at every distance (no
//! refusals, no more unsettled steps far out than near), and the peak forces
//! fall smoothly with the distance. The belayer does not: once pulled off
//! their feet they slide on at half their grip, and with 70 kg on 70 kg the
//! hanging climber pulls about as hard as that, so they slide all the way in
//! under the first quickdraw from any distance, at 15 to 25 km/h, and the
//! climber is lowered by every metre of it. Up to 5 m out that slide is over
//! within the catch; from 6 to 7.5 m it adds metres to the fall, from about
//! 10 m it outlasts the page's 2.5 s, and from 20 m the climber reaches the
//! ground. A fixed belay stays smooth at every distance.

use ropefall::lead::{simulate, survey, Body, Catch, LeadFall, Outcome, Point, Swing};
use ropefall::Rope;
use std::time::Instant;

const DISTANCES: [f64; 9] = [1.0, 2.0, 3.0, 5.0, 7.5, 10.0, 15.0, 20.0, 30.0];
/// The page's belay height and the climber's distance from the rock.
const BELAY_Y: f64 = 1.0;
const STANDOFF: f64 = 0.34;

#[derive(Clone, Copy, PartialEq)]
enum Kind {
    Braced,
    Soft,
    Hard,
    /// Rescue with this drop, in m (0: runs out over flat ground).
    Rescue(f64),
}

impl Kind {
    fn name(self) -> String {
        match self {
            Kind::Braced => "static".into(),
            Kind::Soft => "soft".into(),
            Kind::Hard => "hard".into(),
            Kind::Rescue(drop) if drop > 0.0 => format!("rescue {drop:.0} m"),
            Kind::Rescue(_) => "rescue run".into(),
        }
    }
}

const KINDS: [Kind; 5] = [
    Kind::Braced,
    Kind::Soft,
    Kind::Hard,
    Kind::Rescue(3.0),
    Kind::Rescue(0.0),
];

/// One fall as the page describes it.
#[derive(Clone)]
struct Case {
    joker: bool,
    climber: f64,
    /// 0: a fixed belay.
    belayer: f64,
    kind: Kind,
    tube: bool,
    slack: f64,
    grip: f64,
    /// Degrees past vertical, negative for a slab.
    angle: f64,
    /// Bolts, in m along the wall from its foot.
    bolts: Vec<f64>,
    above: f64,
    belay_x: f64,
}

impl Case {
    fn example(belay_x: f64, kind: Kind) -> Case {
        Case {
            joker: false,
            climber: 70.0,
            belayer: 70.0,
            kind,
            tube: false,
            slack: 0.5,
            grip: 0.6,
            angle: 10.0,
            bolts: (0..10).map(|i| 3.3 + 2.0 * i as f64).collect(),
            above: 1.5,
            belay_x,
        }
    }

    fn points(&self) -> Vec<Point> {
        let a = self.angle.to_radians();
        self.bolts
            .iter()
            .map(|&d| Point::at(d * a.sin(), d * a.cos(), 0.0))
            .collect()
    }

    /// Time step, duration and steps per sample, as `pace` in `0_model.js`.
    fn pace(&self) -> (f64, f64, usize) {
        let points = self.points();
        let top = points.last().map_or(0.0, |p| p.y);
        let long = points.len() > 10;
        let end = if top <= 20.0 {
            2.5
        } else {
            (((2.5 + (top - 20.0) * 0.02) * 10.0).round() / 10.0).min(4.0)
        };
        if long {
            (2.5e-4, end, 40)
        } else {
            (1e-4, end, 100)
        }
    }

    /// The fall, built as `parse` in `src/wasm.rs` builds it.
    fn fall(&self) -> LeadFall {
        let fall = LeadFall {
            rope: if self.joker {
                Rope::joker()
            } else {
                Rope::cobra()
            },
            climber_mass: self.climber,
            belay: Point::at(self.belay_x, BELAY_Y, 0.0),
            belayer_mass: (self.belayer > 0.0).then_some(self.belayer),
            belayer_tether: None,
            ground_friction: self.grip,
            draw_length: 0.25,
            draw_lengths: vec![0.25; self.bolts.len()],
            rock: vec![None; self.bolts.len()],
            friction: 0.17,
            friction_load_exponent: 0.22,
            device_slip_force: self.tube.then_some(1500.0),
            draws: self.points(),
            height_above_last_draw: self.above,
            slack: self.slack,
            wall_overhang: (self.angle.abs() < 90.0).then(|| self.angle.to_radians()),
            climber_body: Some(Body::person()),
            belayer_body: Some(Body::person()),
            wall_profile: Vec::new(),
            follow_slide: false,
            climber_swing: (self.angle >= 0.0).then_some(Swing {
                standoff: STANDOFF,
                push_off: 0.5,
            }),
            ..LeadFall::example()
        };
        match self.kind {
            Kind::Braced => fall.with_catch(Catch::Braced),
            Kind::Soft => LeadFall {
                jump_height: 0.3,
                jump_delay: 0.0,
                ..fall.with_catch(Catch::Soft)
            },
            Kind::Hard => fall.with_catch(Catch::Hard),
            Kind::Rescue(drop) => fall.with_rescue(0.5, drop),
        }
    }

    /// The page's input buffer for `wasm::rf_lead`, as `writeInput` writes it.
    fn page_input(&self) -> Vec<f64> {
        let (dt, end, every) = self.pace();
        let (catch, reaction, ledge) = match self.kind {
            Kind::Braced => (0.0, 0.5, 3.0),
            Kind::Soft => (1.0, 0.5, 3.0),
            Kind::Hard => (2.0, 0.5, 3.0),
            Kind::Rescue(drop) => (3.0, 0.5, drop),
        };
        let mut input = vec![
            f64::from(u8::from(self.joker)),
            self.climber,
            self.belayer,
            catch,
            if self.tube { 1500.0 } else { 0.0 },
            self.above,
            self.slack,
            0.17,
            0.22,
            self.grip,
            0.25,
            0.3,
            0.0,
            reaction,
            ledge,
            dt,
            end,
            every as f64,
            self.angle,
            10_000.0,
            800.0,
            STANDOFF,
            0.5,
            self.belay_x,
            BELAY_Y,
            0.0,
        ];
        for p in self.points() {
            input.extend_from_slice(&[p.x, p.y, p.z, 0.25, 0.0, 0.0, 0.0, 0.0]);
        }
        input
    }
}

/// What one fall gave.
struct Row {
    o: Outcome,
    ms: f64,
    /// Belayer's speed over the last sample, in m/s.
    end_speed: f64,
    /// Something not finite, or a peak that is zero or negative.
    bad: bool,
}

fn run(case: &Case) -> Result<Row, String> {
    let (dt, end, every) = case.pace();
    let start = Instant::now();
    let o = simulate(&case.fall(), dt, end, every).map_err(|e| e.to_string())?;
    let ms = start.elapsed().as_secs_f64() * 1e3;
    let n = o.samples.len();
    let end_speed = if n >= 2 {
        let (a, b) = (&o.samples[n - 2], &o.samples[n - 1]);
        (b.belayer_along - a.belayer_along).hypot(b.belayer_up - a.belayer_up) / (b.t - a.t)
    } else {
        0.0
    };
    let finite = o.samples.iter().all(|s| {
        [
            s.climber_height,
            s.climber_speed,
            s.climber_force,
            s.belayer_force,
            s.top_draw_load,
            s.belayer_along,
            s.belayer_up,
            s.climber_out,
        ]
        .iter()
        .all(|v| v.is_finite())
    }) && o.span_tension_samples.iter().all(|v| v.is_finite())
        && o.peak_draw_loads.iter().all(|v| v.is_finite() && *v > 0.0);
    let positive = o.peak_climber_force > 0.0
        && (o.peak_belayer_force > 0.0 || case.belayer == 0.0 && o.peak_belayer_force >= 0.0);
    let bad = !finite || !positive;
    Ok(Row {
        o,
        ms,
        end_speed,
        bad,
    })
}

/// Peaks through the page's own entry point: climber, belayer, unsettled.
fn through_wasm(case: &Case) -> Result<[f64; 3], String> {
    use ropefall::wasm::{rf_input, rf_lead, rf_message, rf_message_len, rf_output, rf_output_len};
    let input = case.page_input();
    let at = rf_input(input.len());
    // SAFETY: `rf_input` has just made room for exactly this many numbers.
    unsafe { std::slice::from_raw_parts_mut(at, input.len()) }.copy_from_slice(&input);
    if rf_lead() != 0 {
        // SAFETY: pointer and length of the module's own message.
        let bytes = unsafe { std::slice::from_raw_parts(rf_message(), rf_message_len()) };
        return Err(String::from_utf8_lossy(bytes).into_owned());
    }
    // SAFETY: pointer and length of the module's own output.
    let out = unsafe { std::slice::from_raw_parts(rf_output(), rf_output_len()) };
    Ok([out[4], out[6], out[14]])
}

const KMH: f64 = 3.6;

fn example_table() {
    println!("1. The page's example, 70 kg on 70 kg, Cobra, locking device, 0.5 m slack, grip 0.6");
    println!("   forces in kN, speeds in km/h; ran in: arriving under the first quickdraw; draw: into it;");
    println!("   wall: into the rock; end: belayer's speed when the simulated time ends");
    for kind in KINDS {
        println!("\n   {}", kind.name());
        println!(
            "   {:>5} {:>6} {:>6} {:>6} {:>6} {:>7} {:>6} {:>6} {:>6} {:>5} {:>6} {:>4} {:>4} {:>4} {:>6}",
            "out", "climb", "belay", "top", "fall", "dragged", "ranin", "draw", "wall", "end", "climbW", "uns", "2nd", "3rd", "ms"
        );
        for x in DISTANCES {
            let case = Case::example(x, kind);
            match run(&case) {
                Err(e) => println!("   {x:>5.1} refused: {e}"),
                Ok(r) => {
                    let o = &r.o;
                    let page = through_wasm(&case).expect("the page's entry point refused");
                    assert!(
                        (page[0] - o.peak_climber_force).abs() < 1e-6
                            && (page[1] - o.peak_belayer_force).abs() < 1e-6
                            && page[2] == o.solver.unsettled_steps as f64,
                        "the page's entry point gives other numbers at {x} m"
                    );
                    println!(
                        "   {:>5.1} {:>6.2} {:>6.2} {:>6.2} {:>6.2} {:>7.2} {:>6.1} {:>6.1} {:>6.1} {:>5.1} {:>6.1} {:>4} {:>4} {:>4} {:>6.1}{}",
                        x,
                        o.peak_climber_force / 1e3,
                        o.peak_belayer_force / 1e3,
                        o.peak_draw_loads.last().unwrap() / 1e3,
                        o.fall_distance,
                        o.belayer_dragged,
                        o.belayer_ran_in.unwrap_or(0.0) * KMH,
                        o.belayer_hit_draw.unwrap_or(0.0) * KMH,
                        o.belayer_hit_wall.unwrap_or(0.0) * KMH,
                        r.end_speed * KMH,
                        o.climber_hit_wall.map_or(0.0, |h| h.speed) * KMH,
                        o.solver.unsettled_steps,
                        o.solver.second_attempts,
                        o.solver.third_attempts,
                        r.ms,
                        if r.bad { "  NOT FINITE OR NOT POSITIVE" } else { "" }
                    );
                }
            }
        }
    }
}

fn survey_table() {
    println!("\n2. The survey of the example: the first quickdraw by distance");
    println!(
        "   {:>5} {:>8} {:>8} {:>8} {:>7} {:>7} {:>7}",
        "out", "carab x", "carab y", "turn°", "hold", "rope", "drag"
    );
    for x in DISTANCES {
        let s = survey(&Case::example(x, Kind::Braced).fall()).unwrap();
        println!(
            "   {:>5.1} {:>8.3} {:>8.3} {:>8.1} {:>7.3} {:>7.2} {:>7.3}",
            x,
            s.carabiners[0].x,
            s.carabiners[0].y,
            s.turn_angles[0].to_degrees(),
            s.hold_ratios[0],
            s.rope_out,
            s.climbing_drag
        );
    }
}

/// The grid of section 3, without the distance.
fn grid(quick: bool) -> Vec<(String, Case)> {
    let walls: [(&str, f64, usize, f64); 6] = [
        ("example 25 m 10°", 10.0, 10, 2.0),
        ("10 m wall 10°", 10.0, 3, 2.0),
        ("100 m 30 draws 10°", 10.0, 30, 3.245),
        ("slab -10°", -10.0, 10, 2.0),
        ("overhang 30°", 30.0, 10, 2.0),
        ("overhang 45°", 45.0, 10, 2.0),
    ];
    let people: [(f64, f64); 7] = [
        (70.0, 70.0),
        (50.0, 40.0),
        (79.0, 40.0),
        (100.0, 55.0),
        (100.0, 120.0),
        (50.0, 120.0),
        (80.0, 0.0),
    ];
    let gear: [(bool, bool, f64, f64); 6] = [
        (false, false, 0.5, 0.6),
        (true, true, 0.0, 0.6),
        (false, true, 2.0, 0.3),
        (true, false, 1.0, 0.3),
        (false, false, 2.0, 0.6),
        (true, true, 0.5, 0.3),
    ];
    let firsts = [2.3, 3.3, 5.0];
    let mut cases = Vec::new();
    let mut k = 0;
    for (wall, angle, n, gap) in walls {
        for first in firsts {
            for (climber, belayer) in people {
                for kind in KINDS {
                    k += 1;
                    if quick && k % 7 != 0 {
                        continue;
                    }
                    if belayer == 0.0 && kind != Kind::Braced {
                        continue;
                    }
                    let (joker, tube, slack, grip) = gear[k % gear.len()];
                    let case = Case {
                        joker,
                        climber,
                        belayer,
                        kind,
                        tube,
                        slack,
                        grip,
                        angle,
                        bolts: (0..n).map(|i| first + gap * i as f64).collect(),
                        above: 1.5,
                        belay_x: 0.0,
                    };
                    let name = format!(
                        "{wall}, first bolt {first} m, {climber:.0} on {belayer:.0} kg, {}, {}, {}, slack {slack}, grip {grip}",
                        kind.name(),
                        if joker { "Joker" } else { "Cobra" },
                        if tube { "tube" } else { "locking" },
                    );
                    cases.push((name, case));
                }
            }
        }
    }
    // The whole gear cross on the example, static and soft.
    for kind in [Kind::Braced, Kind::Soft] {
        for joker in [false, true] {
            for tube in [false, true] {
                for slack in [0.0, 0.5, 1.0, 2.0] {
                    for grip in [0.6, 0.3, 0.15] {
                        k += 1;
                        if quick && k % 7 != 0 {
                            continue;
                        }
                        let case = Case {
                            joker,
                            tube,
                            slack,
                            grip,
                            ..Case::example(0.0, kind)
                        };
                        let name = format!(
                            "example, {}, {}, {}, slack {slack}, grip {grip}",
                            kind.name(),
                            if joker { "Joker" } else { "Cobra" },
                            if tube { "tube" } else { "locking" },
                        );
                        cases.push((name, case));
                    }
                }
            }
        }
    }
    cases
}

/// The fastest the belayer arrived anywhere, in m/s.
fn arrival(r: &Row) -> f64 {
    r.o.belayer_ran_in
        .unwrap_or(0.0)
        .max(r.o.belayer_hit_draw.unwrap_or(0.0))
        .max(r.o.belayer_hit_wall.unwrap_or(0.0))
}

/// Results of one case at every distance.
type Series = Vec<Result<Row, String>>;

fn breadth(quick: bool) {
    let cases = grid(quick);
    let threads = std::thread::available_parallelism().map_or(1, |n| n.get());
    let next = std::sync::atomic::AtomicUsize::new(0);
    let results: Vec<(usize, Series)> = std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                scope.spawn(|| {
                    let mut mine = Vec::new();
                    loop {
                        let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                        let Some((_, case)) = cases.get(i) else { break };
                        let series = DISTANCES
                            .iter()
                            .map(|&x| {
                                run(&Case {
                                    belay_x: x,
                                    ..case.clone()
                                })
                            })
                            .collect();
                        mine.push((i, series));
                    }
                    mine
                })
            })
            .collect();
        workers
            .into_iter()
            .flat_map(|w| w.join().unwrap())
            .collect()
    });

    println!(
        "\n3. {} cases at each distance ({} falls)",
        cases.len(),
        cases.len() * DISTANCES.len()
    );
    println!(
        "   {:>5} {:>7} {:>6} {:>5} {:>6} {:>5} {:>4} {:>7} {:>7} {:>6} {:>7} {:>6} {:>6} {:>6}",
        "out",
        "refused",
        "uns",
        "in",
        "2nd",
        "3rd",
        "bad",
        "ranin",
        "draw",
        "wall",
        "moving",
        "endmax",
        "ms",
        "msmax"
    );
    for (d, x) in DISTANCES.iter().enumerate() {
        let (mut refused, mut uns, mut uns_cases, mut second, mut third, mut bad) =
            (0, 0, 0, 0, 0, 0);
        let (mut ran_in, mut draw, mut wall, mut moving, mut end_max) =
            (0.0f64, 0.0f64, 0.0f64, 0, 0.0f64);
        let mut times = Vec::new();
        for (_, series) in &results {
            match &series[d] {
                Err(_) => refused += 1,
                Ok(r) => {
                    let s = &r.o.solver;
                    uns += s.unsettled_steps;
                    uns_cases += (s.unsettled_steps > 0) as u32;
                    second += s.second_attempts;
                    third += s.third_attempts;
                    bad += r.bad as u32;
                    ran_in = ran_in.max(r.o.belayer_ran_in.unwrap_or(0.0));
                    draw = draw.max(r.o.belayer_hit_draw.unwrap_or(0.0));
                    wall = wall.max(r.o.belayer_hit_wall.unwrap_or(0.0));
                    moving += (r.end_speed > 0.3) as u32;
                    end_max = end_max.max(r.end_speed);
                    times.push(r.ms);
                }
            }
        }
        times.sort_by(f64::total_cmp);
        println!(
            "   {:>5.1} {:>7} {:>6} {:>5} {:>6} {:>5} {:>4} {:>7.1} {:>7.1} {:>6.1} {:>7} {:>6.1} {:>6.1} {:>6.1}",
            x,
            refused,
            uns,
            uns_cases,
            second,
            third,
            bad,
            ran_in * KMH,
            draw * KMH,
            wall * KMH,
            moving,
            end_max * KMH,
            times.get(times.len() / 2).copied().unwrap_or(0.0),
            times.last().copied().unwrap_or(0.0),
        );
    }

    // Ground falls inside the simulated time, and belayers still moving at
    // its end, by distance.
    println!(
        "\n   {:>5} {:>7} {:>9} {:>9}",
        "out", "ground", "end >1m/s", "end >3m/s"
    );
    for (d, x) in DISTANCES.iter().enumerate() {
        let ok = || results.iter().filter_map(|(_, s)| s[d].as_ref().ok());
        println!(
            "   {:>5.1} {:>7} {:>9} {:>9}",
            x,
            ok().filter(|r| r.o.ground_hit.is_some()).count(),
            ok().filter(|r| r.end_speed > 1.0).count(),
            ok().filter(|r| r.end_speed > 3.0).count()
        );
    }

    // The fastest belayer at each distance, and what they ran into.
    println!("\n   Fastest belayer at each distance (km/h: arriving under the first quickdraw / into it / into the rock)");
    for (d, x) in DISTANCES.iter().enumerate() {
        let fastest = results
            .iter()
            .filter_map(|(i, s)| s[d].as_ref().ok().map(|r| (i, r)))
            .max_by(|a, b| arrival(a.1).total_cmp(&arrival(b.1)));
        if let Some((i, r)) = fastest {
            println!(
                "   {:>5.1}  {:.0} / {:.0} / {:.0}, peak {:.2} kN: {}",
                x,
                r.o.belayer_ran_in.unwrap_or(0.0) * KMH,
                r.o.belayer_hit_draw.unwrap_or(0.0) * KMH,
                r.o.belayer_hit_wall.unwrap_or(0.0) * KMH,
                r.o.peak_climber_force / 1e3,
                cases[*i].0
            );
        }
    }

    // Refusals, bad numbers and falls with more than a few unsettled steps.
    let mut messages: Vec<(u64, String)> = Vec::new();
    for (i, series) in &results {
        for (d, r) in series.iter().enumerate() {
            let at = format!("{} m out: {}", DISTANCES[d], cases[*i].0);
            match r {
                Err(e) => messages.push((u64::MAX, format!("   refused, {at}: {e}"))),
                Ok(r) if r.bad => {
                    messages.push((u64::MAX - 1, format!("   not finite or not positive, {at}")))
                }
                Ok(r) if r.o.solver.unsettled_steps > 5 => messages.push((
                    r.o.solver.unsettled_steps,
                    format!("   {} unsettled, {at}", r.o.solver.unsettled_steps),
                )),
                Ok(_) => {}
            }
        }
    }
    messages.sort_by_key(|a| std::cmp::Reverse(a.0));
    println!(
        "\n   Refusals, bad numbers, falls with more than 5 unsettled steps ({}):",
        messages.len()
    );
    for (_, m) in messages.iter().take(40) {
        println!("{m}");
    }

    // The largest jumps between neighbouring distances: in the climber's
    // peak, and in how far they fall.
    let arrive = arrival;
    for (title, measure) in [
        (
            "the climber's peak",
            (|r: &Row| r.o.peak_climber_force) as fn(&Row) -> f64,
        ),
        ("the fall distance", |r: &Row| r.o.fall_distance),
    ] {
        let mut jumps: Vec<(f64, String)> = Vec::new();
        for (i, series) in &results {
            for d in 1..DISTANCES.len() {
                if let (Ok(a), Ok(b)) = (&series[d - 1], &series[d]) {
                    let (fa, fb) = (measure(a), measure(b));
                    jumps.push((
                        (fb - fa).abs() / fa.abs().max(fb.abs()).max(1e-9),
                        format!(
                            "climber {:.2} -> {:.2} kN, fall {:.1} -> {:.1} m, belayer arrives {:.0} -> {:.0} km/h, {} -> {} m out: {}",
                            a.o.peak_climber_force / 1e3,
                            b.o.peak_climber_force / 1e3,
                            a.o.fall_distance,
                            b.o.fall_distance,
                            arrive(a) * KMH,
                            arrive(b) * KMH,
                            DISTANCES[d - 1],
                            DISTANCES[d],
                            cases[*i].0
                        ),
                    ));
                }
            }
        }
        jumps.sort_by(|a, b| b.0.total_cmp(&a.0));
        println!("\n4. Largest changes of {title} between neighbouring distances");
        for (rel, line) in jumps.iter().take(8) {
            println!("   {:>4.0} % {line}", rel * 100.0);
        }
    }
}

/// The page's example with more simulated time than the page gives it: how
/// far the belayer really slides, and whether the climber reaches the ground.
fn longer() {
    println!("\n5. The example simulated for 12 s instead of the page's 2.5 s");
    println!(
        "   {:>12} {:>5} {:>8} {:>8} {:>7} {:>7} {:>7}",
        "catch", "out", "stops s", "dragged", "ranin", "lowest", "ground"
    );
    for kind in [Kind::Braced, Kind::Soft] {
        for x in DISTANCES {
            let case = Case::example(x, kind);
            let (dt, _, every) = case.pace();
            let o = simulate(&case.fall(), dt, 12.0, every).unwrap();
            let stops = o
                .samples
                .windows(2)
                .filter(|w| {
                    (w[1].belayer_along - w[0].belayer_along).abs() > 0.05 * (w[1].t - w[0].t)
                })
                .map(|w| w[1].t)
                .fold(0.0, f64::max);
            println!(
                "   {:>12} {:>5.1} {:>8.2} {:>8.2} {:>7.1} {:>7.2} {:>7}",
                kind.name(),
                x,
                stops,
                o.belayer_dragged,
                o.belayer_ran_in.unwrap_or(0.0) * KMH,
                o.lowest_height,
                o.ground_hit
                    .map_or("-".into(), |g| format!("{:.0} km/h", g.speed * KMH))
            );
        }
    }
}

fn main() {
    let quick = std::env::args().nth(1).as_deref() == Some("quick");
    example_table();
    survey_table();
    longer();
    breadth(quick);
}
