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
//! straight down and do not swing; on a slab they never swing) and how fast
//! they leave the wall in m/s, belay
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
//! (one more piece than there are quickdraws).

use crate::lead::{simulate, survey, Body, Catch, LeadFall, Point, Rock, Sample, Swing};
use crate::rope::{Rope, G};
use std::sync::Mutex;

static INPUT: Mutex<Vec<f64>> = Mutex::new(Vec::new());
static OUTPUT: Mutex<Vec<f64>> = Mutex::new(Vec::new());
static MESSAGE: Mutex<String> = Mutex::new(String::new());

/// Numbers before the per-quickdraw loads, and numbers per sample.
const HEADER: usize = 27;
const SAMPLE: usize = 10;
/// Input numbers before the belay position.
const FIXED_INPUTS: usize = 23;
/// Input numbers for each point of the route above the belay.
const PER_POINT: usize = 8;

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
    answer(lead)
}

#[no_mangle]
pub extern "C" fn rf_route() -> i32 {
    answer(route)
}

fn answer(work: fn(&[f64]) -> Result<Vec<f64>, String>) -> i32 {
    let input = INPUT.lock().unwrap();
    match work(&input) {
        Ok(numbers) => {
            *OUTPUT.lock().unwrap() = numbers;
            MESSAGE.lock().unwrap().clear();
            0
        }
        Err(message) => {
            OUTPUT.lock().unwrap().clear();
            *MESSAGE.lock().unwrap() = message;
            1
        }
    }
}

/// The fall the input describes, with time step, duration and sampling.
fn parse(input: &[f64]) -> Result<(LeadFall, f64, f64, f64), String> {
    if input.len() < FIXED_INPUTS + 3 || !(input.len() - FIXED_INPUTS - 3).is_multiple_of(PER_POINT)
    {
        return Err("the input does not have the expected length".into());
    }
    let (settings, points) = input.split_at(FIXED_INPUTS);
    let (belay, points) = points.split_at(3);
    let points = points.as_chunks::<PER_POINT>().0;
    let &[rope, climber_mass, belayer_mass, catch, device_slip, above, slack, friction, friction_load_exponent, ground_friction, draw_length, jump_height, jump_delay, reaction, ledge, dt, t_end, sample_every, wall_degrees, body_stiffness, body_damping, standoff, push_off] =
        settings
    else {
        unreachable!()
    };
    let belay = Point::at(belay[0], belay[1], belay[2]);
    let body = (body_stiffness > 0.0).then_some(Body {
        stiffness: body_stiffness,
        damping: body_damping,
    });

    let fall = LeadFall {
        rope: match rope as i64 {
            0 => Rope::cobra(),
            1 => Rope::joker(),
            _ => return Err("unknown rope".into()),
        },
        climber_mass,
        belay,
        belayer_mass: (belayer_mass > 0.0).then_some(belayer_mass),
        belayer_tether: None,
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
        wall_overhang: (wall_degrees.abs() < 90.0).then(|| wall_degrees.to_radians()),
        climber_body: body,
        belayer_body: body,
        // On a slab the climber slides down the rock, which a swing does not
        // describe: there they fall straight down as before.
        climber_swing: (standoff >= 0.0 && wall_degrees >= 0.0)
            .then_some(Swing { standoff, push_off }),
    }
    .with_catch(match catch as i64 {
        0 => Catch::Braced,
        1 => Catch::Soft,
        2 => Catch::Hard,
        3 => Catch::Rescue,
        _ => return Err("unknown catch".into()),
    });
    // A soft catch jumps as high and as early as the page says; a rescue
    // catch reacts as fast as it says and has the drop it says to jump off.
    let fall = if fall.jump_height > 0.0 {
        LeadFall {
            jump_height,
            jump_delay,
            ..fall
        }
    } else if catch as i64 == 3 {
        fall.with_rescue(reaction, ledge)
    } else {
        fall
    };
    Ok((fall, dt, t_end, sample_every))
}

fn route(input: &[f64]) -> Result<Vec<f64>, String> {
    let (fall, ..) = parse(input)?;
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
    Ok(out)
}

fn lead(input: &[f64]) -> Result<Vec<f64>, String> {
    let (fall, dt, t_end, sample_every) = parse(input)?;
    let outcome =
        simulate(&fall, dt, t_end, sample_every.max(1.0) as usize).map_err(|e| e.to_string())?;

    let spans = outcome.peak_draw_loads.len() + 1;
    let mut out = Vec::with_capacity(
        HEADER + outcome.peak_draw_loads.len() + (SAMPLE + spans) * outcome.samples.len(),
    );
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
        fall.rope_out(),
        // Ground fall: 1 if it happened, then when and how fast.
        f64::from(u8::from(outcome.ground_hit.is_some())),
        outcome.ground_hit.map_or(0.0, |hit| hit.t),
        outcome.ground_hit.map_or(0.0, |hit| hit.speed),
        // Belayer into the first quickdraw: 1 if it happened, then how fast.
        f64::from(u8::from(outcome.belayer_hit_draw.is_some())),
        outcome.belayer_hit_draw.unwrap_or(0.0),
        outcome.belayer_dragged,
        // Speed on arriving under the first quickdraw, or 0.
        outcome.belayer_ran_in.unwrap_or(0.0),
        // Speed into the rock face, or 0.
        outcome.belayer_hit_wall.unwrap_or(0.0),
        // The climber: 1 if they swing, then when and how fast they met
        // the wall hardest, or 0 and 0 if they never did.
        f64::from(u8::from(fall.climber_swing.is_some())),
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
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The numbers a page would send for the built-in example route.
    fn example_input() -> Vec<f64> {
        let fall = LeadFall::example();
        let mut input = vec![
            0.0, 80.0, 80.0, 0.0, 0.0, 1.5, 0.5, 0.17, 0.22, 0.6, 0.25, 0.5, 0.0, 0.3, 0.0, 1e-4,
            2.0, 100.0, 90.0, 0.0, 0.0, -1.0, 0.0,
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
        assert_eq!(out.len(), HEADER + 6 + (SAMPLE + 7) * direct.samples.len());
        let last = &out[out.len() - SAMPLE - 7..];
        assert_eq!(last[1], direct.samples.last().unwrap().climber_height);
        // The pieces of rope follow the sample: the first is the belayer's
        // and the last the climber's.
        assert_eq!(last[SAMPLE], last[4]);
        assert_eq!(last[SAMPLE + 6], last[3]);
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
        assert_eq!(plain[24..27], [0.0, 0.0, 0.0]);
        // A wall that overhangs by 10 degrees and a climber 0.3 m out from
        // it who pushes off at 1 m/s.
        let mut input = example_input();
        input[18] = 10.0;
        input[21] = 0.3;
        input[22] = 1.0;
        let swung = lead(&input).unwrap();
        assert_eq!(swung[24], 1.0);
        assert!(swung[25] > 0.3 && swung[26] > 1.5, "{:?}", &swung[24..27]);
        // Every sample says how far out the climber is, and it changes.
        let (samples, draws) = (swung[0] as usize, swung[1] as usize);
        let width = SAMPLE + draws + 1;
        let out = |i: usize| swung[HEADER + draws + i * width + SAMPLE - 1];
        assert!((out(0) - out(samples - 1)).abs() > 0.3);
        // On a slab nobody swings, whatever the page asks for.
        input[18] = -10.0;
        assert_eq!(lead(&input).unwrap()[24], 0.0);
    }

    #[test]
    fn a_refused_setup_comes_back_as_a_message() {
        let mut input = example_input();
        input[1] = 170.0; // more than twice the belayer
        assert!(lead(&input).unwrap_err().contains("twice"));
    }
}
