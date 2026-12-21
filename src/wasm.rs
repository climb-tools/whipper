//! The model as a WebAssembly module, for a page to call.
//!
//! No bindings generator is used. Numbers go in and out through two buffers
//! of `f64` inside the module's memory:
//!
//! 1. `rf_input(n)` makes room for `n` numbers and returns where to write them;
//! 2. `rf_lead()` runs one lead fall and returns 0, or 1 if the setup was
//!    refused, in which case `rf_message()` / `rf_message_len()` say why;
//! 3. `rf_output()` / `rf_output_len()` say where the results are.
//!
//! The page-side half of this contract is `web/src/0_model.js`.
//!
//! Input, in order: rope (0 Cobra, 1 Joker), climber mass, belayer mass
//! (0 = fixed belay), catch (0 braced, 1 soft, 2 hard, 3 rescue), device slip force in N
//! (0 = locks), height above the last bolt, slack, friction at the
//! quickdraws and how fast it falls with load, friction between the
//! belayer's shoes and the ground, quickdraw length, height of a soft-catch
//! jump and when its push-off starts, reaction time of a rescue catch and
//! the height of the ledge it jumps off, time step, duration,
//! steps per sample, the wall's overhang in degrees past vertical (90 or
//! more: no wall), the stiffness in N/m and the damping in N·s/m of the
//! climber's and the belayer's body (stiffness 0: rigid masses), how far
//! out from the rock the climber's harness is in m (negative: they fall
//! straight down and do not swing; on a slab given as a plane they never
//! swing) and how fast they leave the wall in m/s, the friction between the
//! climber and rock that leans back, which they slide down (0.4), how far
//! a belayer tied to a ground anchor can move from where they stood, in m
//! (0 = not tied; negative or not a number: refused), the friction
//! coefficient at 2 kN of the rope on the rock of an outline (below), belay
//! x y z, then eight numbers for every point of the route, from the bottom:
//! x y z, the length of the quickdraw there (negative: no quickdraw, the
//! rope lies on the rock at this point), the friction coefficient of that
//! rock, and x y z of the direction out of it (all four zero at a quickdraw).
//!
//! `rf_route()` takes the same input and only measures the route: rope out,
//! free fall, starting height, the number of quickdraws, the leader's rope
//! drag, then for each quickdraw
//! the loaded carabiner's x y z, the angle the rope turns through there, and
//! the tension ratio it can hold at the reference load.
//!
//! Output: `HEADER` numbers (see `rf_lead`), the peak load on every
//! quickdraw, then for every recorded instant `SAMPLE` numbers followed by
//! the tension in every piece of rope, from the belayer up to the climber
//! (one more piece than there are quickdraws), and x y z of every point of
//! the route, from the bottom, where it is then.
//!
//! ## The wall as an outline
//!
//! A setting that a caller who does not know it never sees. It stays as it
//! is set, for every later `rf_lead` and `rf_route`, until changed:
//!
//! * `rf_wall(n)` makes room for `n` numbers and returns where to write
//!   them: the outline of the rock in the side view, `x y` for every point
//!   (so `n` is twice the points), in m, from the foot of the wall on the
//!   ground to the top; `x` out from the wall toward the belayer, `y` up,
//!   rock on the left walking up it. 2 to 32 points, sections at least
//!   10 cm, 10 to 100 m high, nothing below the ground, no crossing. While
//!   one is set, input 18 (the overhang) is ignored, and a climber with a
//!   standoff (input 21 not negative) swings, and slides down rock that
//!   leans back. `rf_wall(0)` clears it: the plane of input 18 again.
//!   As with `rf_input`, take `memory.buffer` only after the call.
//!
//! After every call, `rf_extra()` / `rf_extra_len()` give a few more
//! numbers (`EXTRA_LEAD` after `rf_lead`, `EXTRA_ROUTE` after `rf_route`,
//! none after a refusal):
//!
//! * after `rf_lead`: 0 always 0 (a slot kept so the rest stay where they
//!   are), 1 the time of the last step simulated in s, 2 whether the ground
//!   hit (header 16) was on a ledge of the outline (1 or 0), 3 that
//!   ledge's height in m (0 if not); then `PER_PIECE`
//!   numbers for every piece of rope, belayer to climber: its tension in N
//!   and its strain at the climber's peak force, and the unstretched rope
//!   it holds in m when the rope came taut, at that peak and at the end
//!   (only reported; the rope slid through each point follows from them);
//!   then, past an outline, the climber's way before the rope came taut:
//!   the number of points, then for each the time since letting go in s,
//!   how far out and how high the climber is in m, every 10 ms and at the
//!   moment the rope comes taut (or they land on a ledge); none without one;
//!   then how far the climber slid down the rock before the rope came
//!   taut, in m (0 without an outline), and last whether friction held
//!   them on the rock before it came taut (1 or 0): then nothing is caught;
//!   then the rock the rope pressed on during the catch, past an outline:
//!   the number of edges, and `PER_ROCK_LOAD` numbers for each, from the
//!   belayer's end of the route up: which point of the outline it is
//!   (counted from 0), where the rope lay on it (x, y, z in m), the point of
//!   the route the rope reached next (the number of points for the
//!   climber), the hardest it pressed there in N, the angle it turned
//!   through over that place then, in radians, and the place it was part
//!   of then (edges with rock under the rope all the way between them are
//!   one place, named by its lowest-numbered edge, and share load and
//!   angle);
//!   then the rope's way at every recorded instant: for each, the number of
//!   things the rope ran through or over between belayer and climber, and
//!   two numbers for each of them from the belayer's end: the number of the
//!   route's point (0 or more), or an edge of the outline as -1 less the
//!   number of its point, and how far along the wall it is there (z) in m;
//! * after `rf_route`: 0 whether the climber swings (1 or 0), 1 how far out
//!   from the foot of the wall their harness starts, in m (0 if they do not
//!   swing), 2 whether friction holds them on the rock before the rope
//!   comes taut (1 or 0), 3 at what height, in m (0 if not); then the rock
//!   the rope lies on as it comes taut, past an outline: the number of
//!   edges, and `PER_ROCK` numbers for each, from the belayer's end: which
//!   point of the outline it is, where the rope lies on it (x, y, z in m),
//!   the point of the route the rope reaches next, the angle it turns
//!   through there in radians, the tension ratio the rock holds there at
//!   2 kN, the friction coefficient and the length of rope on rock (in m)
//!   of the place it is part of, and that place (as above).
//!
//! Header 23 (whether the climber swings) is what the model did, so it is 0
//! on a slab given as a plane.
//! The climber's hardest meeting with the rock (24 and 25) can come before
//! the rope is taut past an outline; its time is then negative.

use crate::lead::{simulate, survey, Body, Catch, LeadFall, Point, Rock, Sample, Swing};
use crate::rope::{Rope, G};
use std::sync::Mutex;

static INPUT: Mutex<Vec<f64>> = Mutex::new(Vec::new());
static OUTPUT: Mutex<Vec<f64>> = Mutex::new(Vec::new());
static MESSAGE: Mutex<String> = Mutex::new(String::new());
static WALL: Mutex<Vec<f64>> = Mutex::new(Vec::new());
static EXTRA: Mutex<Vec<f64>> = Mutex::new(Vec::new());

/// Numbers before the per-quickdraw loads, and numbers per sample.
const HEADER: usize = 26;
const SAMPLE: usize = 10;
/// Input numbers before the belay position.
const FIXED_INPUTS: usize = 26;
/// Input numbers for each point of the route above the belay.
const PER_POINT: usize = 8;
/// Numbers in `rf_extra` after `rf_lead` and after `rf_route`.
const EXTRA_LEAD: usize = 4;

/// Numbers in `rf_extra` after `rf_lead` for every piece of rope, after those.
const PER_PIECE: usize = 5;
const EXTRA_ROUTE: usize = 4;
const PER_ROCK: usize = 10;
const PER_ROCK_LOAD: usize = 8;

/// The settings that stay between calls.
struct Settings<'a> {
    wall: &'a [f64],
}

#[cfg(test)]
const PLAIN: Settings = Settings { wall: &[] };

#[no_mangle]
pub extern "C" fn rf_wall(n: usize) -> *mut f64 {
    let mut wall = WALL.lock().unwrap();
    wall.clear();
    wall.resize(n, 0.0);
    wall.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn rf_extra() -> *const f64 {
    EXTRA.lock().unwrap().as_ptr()
}

#[no_mangle]
pub extern "C" fn rf_extra_len() -> usize {
    EXTRA.lock().unwrap().len()
}

#[no_mangle]
pub extern "C" fn rf_input(n: usize) -> *mut f64 {
    let mut input = INPUT.lock().unwrap();
    input.clear();
    input.resize(n, 0.0);
    input.as_mut_ptr()
}

#[no_mangle]
pub extern "C" fn rf_output() -> *const f64 {
    OUTPUT.lock().unwrap().as_ptr()
}

#[no_mangle]
pub extern "C" fn rf_output_len() -> usize {
    OUTPUT.lock().unwrap().len()
}

#[no_mangle]
pub extern "C" fn rf_message() -> *const u8 {
    MESSAGE.lock().unwrap().as_ptr()
}

#[no_mangle]
pub extern "C" fn rf_message_len() -> usize {
    MESSAGE.lock().unwrap().len()
}

#[no_mangle]
pub extern "C" fn rf_lead() -> i32 {
    answer(lead_with)
}

#[no_mangle]
pub extern "C" fn rf_route() -> i32 {
    answer(route_with)
}

type Work = fn(&[f64], &Settings) -> Result<(Vec<f64>, Vec<f64>), String>;

fn answer(work: Work) -> i32 {
    let input = INPUT.lock().unwrap();
    let wall = WALL.lock().unwrap();
    let settings = Settings { wall: &wall };
    match work(&input, &settings) {
        Ok((numbers, extra)) => {
            *OUTPUT.lock().unwrap() = numbers;
            *EXTRA.lock().unwrap() = extra;
            MESSAGE.lock().unwrap().clear();
            0
        }
        Err(message) => {
            OUTPUT.lock().unwrap().clear();
            EXTRA.lock().unwrap().clear();
            *MESSAGE.lock().unwrap() = message;
            1
        }
    }
}

/// The fall the input describes, with time step, duration and sampling.
fn parse(input: &[f64], kept: &Settings) -> Result<(LeadFall, f64, f64, f64), String> {
    if !kept.wall.len().is_multiple_of(2) {
        return Err("the wall's outline needs a distance out and a height for every point".into());
    }
    let outline = !kept.wall.is_empty();
    if input.len() < FIXED_INPUTS + 3 || !(input.len() - FIXED_INPUTS - 3).is_multiple_of(PER_POINT)
    {
        return Err("the input does not have the expected length".into());
    }
    let (settings, points) = input.split_at(FIXED_INPUTS);
    let (belay, points) = points.split_at(3);
    let points = points.as_chunks::<PER_POINT>().0;
    let &[rope, climber_mass, belayer_mass, catch, device_slip, above, slack, friction, friction_load_exponent, ground_friction, draw_length, jump_height, jump_delay, reaction, ledge, dt, t_end, sample_every, wall_degrees, body_stiffness, body_damping, standoff, push_off, rock_friction, tether, wall_friction] =
        settings
    else {
        unreachable!()
    };
    let belay = Point::at(belay[0], belay[1], belay[2]);
    let body = (body_stiffness > 0.0).then_some(Body {
        stiffness: body_stiffness,
        damping: body_damping,
    });

    if !rope.is_finite() || !catch.is_finite() {
        return Err("the rope and the catch must be numbers".into());
    }
    let fall = LeadFall {
        rope: match rope as i64 {
            0 => Rope::cobra(),
            1 => Rope::joker(),
            _ => return Err("unknown rope".into()),
        },
        climber_mass,
        belay,
        belayer_mass: (belayer_mass > 0.0).then_some(belayer_mass),
        belayer_tether: (tether != 0.0).then_some(tether),
        belayer_start_speed: 0.0,
        belayer_step_back: 0.0,
        jump_height: 0.0,
        jump_delay: 0.0,
        sit_depth: 0.0,
        belayer_head_start: 0.0,
        belayer_drop: 0.0,
        belayer_fall_speed: 0.0,
        ledge_height: 0.0,
        ground_friction,
        draw_length,
        draw_lengths: points.iter().map(|p| p[3].max(0.0)).collect(),
        brakes: Vec::new(),
        rock: points
            .iter()
            .map(|p| {
                (p[3] < 0.0).then(|| Rock {
                    friction: p[4],
                    out: Point::at(p[5], p[6], p[7]),
                })
            })
            .collect(),
        friction_load_exponent,
        device_slip_force: (device_slip > 0.0).then_some(device_slip),
        draws: points.iter().map(|p| Point::at(p[0], p[1], p[2])).collect(),
        height_above_last_draw: above,
        slack,
        friction,
        g: G,
        wall_overhang: (!outline && wall_degrees.abs() < 90.0).then(|| wall_degrees.to_radians()),
        climber_body: body,
        belayer_body: body,
        // On a slab given as a plane the climber falls straight down; past
        // an outline they slide down it.
        climber_swing: (standoff >= 0.0 && (outline || wall_degrees >= 0.0))
            .then_some(Swing { standoff, push_off }),
        climber_rock_friction: rock_friction,
        wall_friction,
        wall_profile: kept
            .wall
            .as_chunks::<2>()
            .0
            .iter()
            .map(|&[x, y]| Point::new(x, y))
            .collect(),
    }
    .with_catch(match catch as i64 {
        0 => Catch::Braced,
        1 => Catch::Soft {
            height: jump_height,
            delay: jump_delay,
        },
        2 => Catch::Hard,
        3 => Catch::Rescue { reaction, ledge },
        _ => return Err("unknown catch".into()),
    });
    Ok((fall, dt, t_end, sample_every))
}

#[cfg(test)]
fn route(input: &[f64]) -> Result<Vec<f64>, String> {
    route_with(input, &PLAIN).map(|(out, _)| out)
}

fn route_with(input: &[f64], settings: &Settings) -> Result<(Vec<f64>, Vec<f64>), String> {
    let (fall, ..) = parse(input, settings)?;
    let survey = survey(&fall).map_err(|e| e.to_string())?;
    let mut out = vec![
        survey.rope_out,
        survey.free_fall,
        survey.start_height,
        survey.carabiners.len() as f64,
        survey.climbing_drag,
    ];
    for (i, c) in survey.carabiners.iter().enumerate() {
        out.extend_from_slice(&[c.x, c.y, c.z, survey.turn_angles[i], survey.hold_ratios[i]]);
    }
    let mut extra = vec![
        f64::from(u8::from(survey.climber_start_out.is_some())),
        survey.climber_start_out.unwrap_or(0.0),
        f64::from(u8::from(survey.climber_rest_height.is_some())),
        survey.climber_rest_height.unwrap_or(0.0),
    ];
    debug_assert_eq!(extra.len(), EXTRA_ROUTE);
    extra.push(survey.rock.len() as f64);
    for rock in &survey.rock {
        let before = extra.len();
        extra.extend_from_slice(&[
            rock.corner as f64,
            rock.at.x,
            rock.at.y,
            rock.at.z,
            rock.before as f64,
            rock.turn_angle,
            rock.hold_ratio,
            rock.friction,
            rock.length,
            rock.place as f64,
        ]);
        debug_assert_eq!(extra.len() - before, PER_ROCK);
    }
    Ok((out, extra))
}

/// `rf_lead` without an outline.
#[cfg(test)]
fn lead(input: &[f64]) -> Result<Vec<f64>, String> {
    lead_with(input, &PLAIN).map(|(out, _)| out)
}

fn lead_with(input: &[f64], settings: &Settings) -> Result<(Vec<f64>, Vec<f64>), String> {
    let (fall, dt, t_end, sample_every) = parse(input, settings)?;
    let outcome =
        simulate(&fall, dt, t_end, sample_every.max(1.0) as usize).map_err(|e| e.to_string())?;

    let draws = outcome.peak_draw_loads.len();
    let spans = draws + 1;
    let points = 3 * draws;
    let mut out =
        Vec::with_capacity(HEADER + draws + (SAMPLE + spans + points) * outcome.samples.len());
    out.extend_from_slice(&[
        outcome.samples.len() as f64,
        outcome.peak_draw_loads.len() as f64,
        outcome.free_fall,
        outcome.impact_speed,
        outcome.peak_climber_force,
        outcome.t_peak,
        outcome.peak_belayer_force,
        outcome.fall_distance,
        outcome.lowest_height,
        outcome.belayer_travel,
        outcome.belayer_lift,
        f64::from(u8::from(outcome.belayer_reached_limit)),
        outcome.device_slip,
        outcome.time_slack,
        outcome.solver.unsettled_steps as f64,
        outcome.rope_out,
        // Ground fall: 1 if it happened, then when and how fast.
        f64::from(u8::from(outcome.ground_hit.is_some())),
        outcome.ground_hit.map_or(0.0, |hit| hit.t),
        outcome.ground_hit.map_or(0.0, |hit| hit.speed),
        // Belayer into the first quickdraw: 1 if it happened, then how fast.
        f64::from(u8::from(outcome.belayer_hit_draw.is_some())),
        outcome.belayer_hit_draw.unwrap_or(0.0),
        outcome.belayer_dragged,
        // Speed into the rock face, or 0.
        outcome.belayer_hit_wall.unwrap_or(0.0),
        // The climber: 1 if they swing, then when and how fast they met
        // the wall hardest, or 0 and 0 if they never did.
        f64::from(u8::from(outcome.climber_swings)),
        outcome.climber_hit_wall.map_or(0.0, |hit| hit.t),
        outcome.climber_hit_wall.map_or(0.0, |hit| hit.speed),
    ]);
    debug_assert_eq!(out.len(), HEADER);
    out.extend_from_slice(&outcome.peak_draw_loads);
    for (
        i,
        &Sample {
            t,
            climber_height,
            climber_speed,
            climber_force,
            belayer_force,
            top_draw_load,
            belayer_along,
            belayer_up,
            device_slip,
            climber_out,
        },
    ) in outcome.samples.iter().enumerate()
    {
        out.extend_from_slice(&[
            t,
            climber_height,
            climber_speed,
            climber_force,
            belayer_force,
            top_draw_load,
            belayer_along,
            belayer_up,
            device_slip,
            climber_out,
        ]);
        out.extend_from_slice(&outcome.span_tension_samples[i * spans..(i + 1) * spans]);
        out.extend_from_slice(&outcome.point_samples[i * points..(i + 1) * points]);
    }
    let mut extra = vec![
        0.0,
        outcome.simulated_time,
        f64::from(u8::from(outcome.ledge_hit.is_some())),
        outcome.ledge_hit.unwrap_or(0.0),
    ];
    debug_assert_eq!(extra.len(), EXTRA_LEAD);
    for i in 0..spans {
        let before = extra.len();
        extra.extend_from_slice(&[
            outcome.span_tensions_at_peak[i],
            outcome.span_strains_at_peak[i],
            outcome.span_materials_at_start[i],
            outcome.span_materials_at_peak[i],
            outcome.span_materials_at_end[i],
        ]);
        debug_assert_eq!(extra.len() - before, PER_PIECE);
    }
    extra.push(outcome.flight.len() as f64);
    extra.extend(outcome.flight.iter().flatten());
    extra.push(outcome.climber_slid);
    extra.push(f64::from(u8::from(outcome.climber_rest)));
    extra.push(outcome.rock_loads.len() as f64);
    for rock in &outcome.rock_loads {
        let before = extra.len();
        extra.extend_from_slice(&[
            rock.corner as f64,
            rock.at.x,
            rock.at.y,
            rock.at.z,
            rock.before as f64,
            rock.peak_load,
            rock.turn_angle,
            rock.place as f64,
        ]);
        debug_assert_eq!(extra.len() - before, PER_ROCK_LOAD);
    }
    let mut way = outcome.way_samples.as_chunks::<2>().0.iter();
    for &contacts in &outcome.way_counts {
        extra.push(contacts as f64);
        for contact in way.by_ref().take(contacts) {
            extra.extend_from_slice(contact);
        }
    }
    Ok((out, extra))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::hyp;

    /// The numbers a page would send for the built-in example route.
    fn example_input() -> Vec<f64> {
        let fall = LeadFall::example();
        let mut input = vec![
            0.0,
            80.0,
            80.0,
            0.0,
            0.0,
            1.5,
            0.5,
            0.17,
            1.0 / 3.0,
            0.6,
            0.25,
            0.5,
            0.0,
            0.3,
            0.0,
            1e-4,
            2.0,
            100.0,
            90.0,
            0.0,
            0.0,
            -1.0,
            0.0,
            0.4,
            0.0,
            0.3,
        ];
        input.extend_from_slice(&[fall.belay.x, fall.belay.y, fall.belay.z]);
        for p in &fall.draws {
            input.extend_from_slice(&[p.x, p.y, p.z, 0.25, 0.0, 0.0, 0.0, 0.0]);
        }
        input
    }

    #[test]
    fn page_interface_gives_the_same_numbers_as_the_library() {
        let direct = simulate(&LeadFall::example(), 1e-4, 2.0, 100).unwrap();
        let out = lead(&example_input()).unwrap();
        assert_eq!(out[0] as usize, direct.samples.len());
        assert_eq!(out[4], direct.peak_climber_force);
        assert_eq!(out[6], direct.peak_belayer_force);
        let width = SAMPLE + 7 + 3 * 6;
        assert_eq!(out.len(), HEADER + 6 + width * direct.samples.len());
        let last = &out[out.len() - width..];
        assert_eq!(last[1], direct.samples.last().unwrap().climber_height);
        // The pieces of rope follow the sample: the first is the belayer's
        // and the last the climber's. Then where the points are.
        assert_eq!(last[SAMPLE], last[4]);
        assert_eq!(last[SAMPLE + 6], last[3]);
        let points = &direct.point_samples;
        assert_eq!(last[SAMPLE + 7..], points[points.len() - 18..]);
    }

    #[test]
    fn a_point_of_rock_comes_through_as_one() {
        // The fourth point becomes rock that the rope presses on from the
        // climber's side of the wall: more friction there, so less of the
        // pull reaches the belayer.
        let plain = lead(&example_input()).unwrap();
        let mut input = example_input();
        let at = FIXED_INPUTS + 3 + 3 * PER_POINT;
        input[at] += 0.4;
        let moved = lead(&input).unwrap();
        input[at + 3..at + 8].copy_from_slice(&[-1.0, 0.6, -1.0, 0.0, 0.0]);
        let rock = lead(&input).unwrap();
        assert!(rock[6] < moved[6] - 5.0, "{} {}", rock[6], moved[6]);
        assert_ne!(plain[6], moved[6]);
    }

    #[test]
    fn a_climber_who_swings_comes_through_with_the_wall_they_meet() {
        // Straight down: no swing, nothing about a wall.
        let plain = lead(&example_input()).unwrap();
        assert_eq!(plain[23..26], [0.0, 0.0, 0.0]);
        // A wall that overhangs by 10 degrees and a climber 0.3 m out from
        // it who pushes off at 1 m/s.
        let mut input = example_input();
        input[18] = 10.0;
        input[21] = 0.3;
        input[22] = 1.0;
        let swung = lead(&input).unwrap();
        assert_eq!(swung[23], 1.0);
        assert!(swung[24] > 0.3 && swung[25] > 1.5, "{:?}", &swung[23..26]);
        // Every sample says how far out the climber is, and it changes.
        let (samples, draws) = (swung[0] as usize, swung[1] as usize);
        let width = SAMPLE + 4 * draws + 1;
        let out = |i: usize| swung[HEADER + draws + i * width + SAMPLE - 1];
        assert!((out(0) - out(samples - 1)).abs() > 0.3);
        // On a slab nobody swings, whatever the page asks for.
        input[18] = -10.0;
        assert_eq!(lead(&input).unwrap()[23], 0.0);
    }

    #[test]
    fn an_outline_comes_through_its_own_setting() {
        // A wall of 10 degrees and a climber who swings, sent as input 18...
        let mut input = example_input();
        input[18] = 10.0;
        input[21] = 0.3;
        input[22] = 1.0;
        let plane = lead(&input).unwrap();
        // ...and as an outline of one section, which takes input 18's place.
        let wall = [0.0, 0.0, 30.0 * 10.0_f64.to_radians().tan(), 30.0];
        let outlined = Settings { wall: &wall };
        input[18] = 90.0;
        let (out, extra) = lead_with(&input, &outlined).unwrap();
        assert_eq!(out.len(), plane.len());
        // The same but for the rounding in the rope's way.
        for (i, (a, b)) in plane.iter().zip(&out).enumerate() {
            assert!((a - b).abs() <= 1e-4 * a.abs().max(1.0), "{i}: {a} {b}");
        }
        assert_eq!(extra[..EXTRA_LEAD], [0.0, 2.0, 0.0, 0.0]);
        // Then each piece of rope: its tension at the climber's peak (the
        // last piece's is that peak), and its rope, which all together grows
        // by what slipped through the device and nothing else.
        let pieces = out[1] as usize + 1;
        // Then the way the climber flew, from where they let go.
        let flown = extra[EXTRA_LEAD + PER_PIECE * pieces] as usize;
        let way = &extra[EXTRA_LEAD + PER_PIECE * pieces + 1..];
        assert!(flown > 10 && way[0] == 0.0 && way[3] > 0.0, "{flown}");
        // Then no rock that the rope pressed on, and at every recorded
        // instant the rope's way: through the six quickdraws in their order.
        let samples = out[0] as usize;
        let rock = EXTRA_LEAD + PER_PIECE * pieces + 1 + 3 * flown + 2;
        assert_eq!(extra[rock], 0.0);
        assert_eq!(extra.len(), rock + 1 + samples * (1 + 2 * 6));
        let last = &extra[extra.len() - 13..];
        assert_eq!(last[0], 6.0);
        for i in 0..6 {
            assert_eq!(last[1 + 2 * i], i as f64);
        }
        let piece = |i: usize, k: usize| extra[EXTRA_LEAD + PER_PIECE * i + k];
        assert!((piece(pieces - 1, 0) - out[4]).abs() < 1e-9);
        for k in [3, 4] {
            let grown: f64 = (0..pieces).map(|i| piece(i, k) - piece(i, 2)).sum();
            assert!(grown.abs() < 1e-9 && out[12] == 0.0, "{grown}");
        }
        // The survey says where the climber starts: 0.3 m out from the face.
        let plain_route = route(&input).unwrap();
        let (survey, extra) = route_with(&input, &outlined).unwrap();
        assert_eq!(survey.len(), plain_route.len());
        assert_eq!(extra[0], 1.0);
        assert!((extra[1] - (14.5 * 10.0_f64.to_radians().tan() + 0.3)).abs() < 1e-12);
        // With no wall at all they start out from the last bolt's plumb line.
        let (_, extra) = route_with(&input, &PLAIN).unwrap();
        assert!(
            extra[0] == 1.0 && (extra[1] - 0.45).abs() < 1e-12,
            "{extra:?}"
        );
        // Half a point of outline is refused.
        let odd = Settings {
            wall: &[0.0, 0.0, 0.0],
        };
        assert!(lead_with(&input, &odd).unwrap_err().contains("outline"));
    }

    #[test]
    fn a_refused_setup_comes_back_as_a_message() {
        let mut input = example_input();
        input[1] = 170.0; // more than twice the belayer
        assert!(lead(&input).unwrap_err().contains("twice as heavy"));
    }

    #[test]
    fn an_anchor_sling_comes_through_and_holds_the_belayer() {
        let free = lead(&example_input()).unwrap();
        let mut input = example_input();
        input[24] = 0.3;
        let tied = lead(&input).unwrap();
        // Header 9: how far the belayer moved; 4 and 6: the peaks on the
        // climber and the belayer.
        assert!(free[9] > 0.5, "{}", free[9]);
        assert!(tied[9] <= 0.3 + 1e-9, "{}", tied[9]);
        assert!(tied[4] > free[4] && tied[6] > free[6]);
        // At every instant the belayer is within the sling of where they
        // stood (sample 6 and 7: along and up), and the top quickdraw takes
        // more.
        let (samples, draws) = (tied[0] as usize, tied[1] as usize);
        let width = SAMPLE + 4 * draws + 1;
        for i in 0..samples {
            let at = HEADER + draws + i * width;
            assert!(hyp(tied[at + 6], tied[at + 7]) <= 0.3 + 1e-9);
        }
        assert!(tied[HEADER + draws - 1] > free[HEADER + draws - 1]);
        for bad in [-0.1, f64::NAN, f64::INFINITY] {
            input[24] = bad;
            assert!(lead(&input).unwrap_err().contains("tether"));
        }
    }
}
