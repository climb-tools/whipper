//! The three falls Petzl measured with real people, run through the model.
//!
//!     cargo run --release --example petzl
//!
//! Source: Petzl, "Forces at work in a real fall". Climber and belayer 80 kg,
//! Volta 9.2 mm rope, Grigri 2 (which locks). Petzl gives rope length and
//! fall length; the positions below are one geometry that matches them. The
//! values are averages rounded to 0.5 kN, with an uncertainty of 0.3 kN.
//!
//! Each fall is run twice: with climber and belayer as rigid masses, and
//! with bodies that give in the harness (`Body::person`, which was fitted
//! to these nine numbers).

use whipper::lead::{simulate, Body, LeadFall, Point, DEFAULT_FRICTION};
use whipper::{Rope, G};

struct Test {
    name: &'static str,
    /// Rope between belayer and the redirect point, in m.
    to_redirect: f64,
    /// Climber's height above the redirect point, in m.
    above: f64,
    /// Lanyard holding the belayer to the station, in m.
    tether: Option<f64>,
    /// Measured peaks in kN: climber, belayer, redirect point.
    measured: [f64; 3],
}

fn main() {
    let tests = [
        Test {
            name: "factor 0.3",
            to_redirect: 5.9,
            above: 1.0,
            tether: None,
            measured: [2.5, 1.5, 4.0],
        },
        Test {
            name: "factor 0.7",
            to_redirect: 2.0,
            above: 1.0,
            tether: Some(0.8),
            measured: [3.0, 2.0, 5.0],
        },
        Test {
            name: "factor 1",
            to_redirect: 1.8,
            above: 1.8,
            tether: Some(0.8),
            measured: [4.0, 2.0, 6.0],
        },
    ];
    println!(
        "{:<12}{:<8}{:<8}{:>22}{:>22}{:>22}",
        "", "rope", "bodies", "climber sim / meas", "belayer sim / meas", "redirect sim / meas"
    );
    let cases = [Rope::joker(), Rope::cobra()]
        .into_iter()
        .flat_map(|rope| [(rope, None), (rope, Some(Body::person()))]);
    for test in &tests {
        for (rope, body) in cases.clone() {
            let fall = LeadFall {
                rope,
                climber_mass: 80.0,
                // On a test tower, high enough that nobody reaches the ground.
                belay: Point::new(0.0, 21.0),
                belayer_mass: Some(80.0),
                belayer_tether: test.tether,
                belayer_start_speed: 0.0,
                belayer_step_back: 0.0,
                jump_height: 0.0,
                jump_delay: 0.0,
                sit_depth: 0.0,
                belayer_head_start: 0.0,
                belayer_drop: 0.0,
                belayer_fall_speed: 0.0,
                ledge_height: 0.0,
                ground_friction: whipper::lead::DEFAULT_GROUND_FRICTION,
                draw_length: 0.0,
                draw_lengths: Vec::new(),
                rock: Vec::new(),
                friction_load_exponent: whipper::lead::DEFAULT_FRICTION_LOAD_EXPONENT,
                device_slip_force: None,
                draws: vec![Point::new(0.0, 21.0 + test.to_redirect)],
                height_above_last_draw: test.above,
                slack: 0.0,
                friction: DEFAULT_FRICTION,
                g: G,
                wall_overhang: None,
                climber_body: body,
                belayer_body: body,
                climber_rock_friction: whipper::lead::DEFAULT_CLIMBER_ROCK_FRICTION,
                wall_profile: Vec::new(),
                follow_slide: false,
                climber_swing: None,
            };
            let o = simulate(&fall, 1e-4, 3.0, 10).unwrap();
            let sim = [
                o.peak_climber_force,
                o.peak_belayer_force,
                o.peak_draw_loads[0],
            ];
            print!(
                "{:<12}{:<8}{:<8}",
                test.name,
                rope.name.split(' ').nth(1).unwrap(),
                if body.is_some() { "people" } else { "rigid" }
            );
            for (s, m) in sim.iter().zip(test.measured) {
                print!("{:>12.1} /{:>4.1} kN  ", s / 1e3, m);
            }
            println!();
        }
    }
}
