//! A drop rig with weights, measured by the DAV's safety research, run
//! through the model.
//!
//!     cargo run --release --example dav
//!
//! Source: J. Janotte, L. Berker et al., "Gewichtsausgleich beim Klettern",
//! bergundsteigen 132 (2025), figures 6 and 7. Two rigid weights: 90 kg
//! falls, 80 kg belays. The belay weight hangs straight under the first
//! bolt, 3.10 m up, where one of twelve brake assistants is clipped. The
//! rope runs on to a redirect 6.0 m higher and 15 degrees out of line, and
//! the falling weight starts 1 m above that. Rope: Edelrid Tower 10.5 mm
//! (the model's Cobra 10.3 mm stands in for it).
//!
//! The article gives, for each device, how far the belay weight ended up
//! lifted, the rope's pull on it, the force on the falling weight, the load
//! on the redirect, and a brake factor: the tension above the device over
//! the tension below it. Here a device is a quickdraw that holds back by
//! exactly that factor at any load ([`Brake`]). So the rows with a factor
//! near 1 test the model (a quickdraw and a weight that is lifted), and
//! the rows with a large factor show what happens as the belay end is
//! held harder, which is what a heavier belayer does too.
//!
//! The measured force on the falling weight over the tension below the
//! redirect is 1.36 to 1.49 in eleven of the twelve, which is a friction
//! coefficient of 0.14 at 2 kN there, a new rope's; the model's 0.17 is a
//! rope that has been climbed on. Both are run.

use whipper::lead::{simulate, Brake, LeadFall, Point, DEFAULT_FRICTION};

/// Device, brake factor, then measured: lift in m, pull on the belay
/// weight, force on the falling weight and load on the redirect in kN.
const MEASURED: [(&str, f64, f64, f64, f64, f64); 12] = [
    ("Zaed 1", 1.06, 1.53, 2.22, 3.48, 5.84),
    ("Zaed 2", 1.07, 1.12, 2.25, 3.46, 5.82),
    ("Ohmega 1", 1.12, 1.42, 2.23, 3.52, 6.02),
    ("Zorro", 1.17, 1.15, 2.06, 3.42, 5.72),
    ("Espressi lite", 1.19, 1.29, 2.17, 3.54, 6.08),
    ("Espressi basic", 1.19, 1.12, 2.06, 3.40, 5.76),
    ("Zaed 3", 1.22, 0.71, 2.08, 3.60, 6.14),
    ("Ohmega 2", 1.61, 0.24, 1.70, 3.80, 6.54),
    ("Ohm", 1.72, 0.42, 1.81, 4.30, 7.34),
    ("Assist, carabiner", 1.88, 0.275, 1.69, 4.80, 6.88),
    ("Assist, quickdraw", 1.89, 0.459, 1.82, 4.32, 7.50),
    ("Ohmega 3", 2.10, 0.11, 1.52, 4.40, 7.58),
];

fn rig(brake_factor: f64, friction: f64) -> LeadFall {
    let bend = 15.0_f64.to_radians();
    LeadFall {
        climber_mass: 90.0,
        belay: Point::new(0.0, 0.6),
        // A carabiner the rope runs straight through, then the device as a
        // point with its own friction, then the redirect.
        draws: vec![
            Point::new(0.0, 2.95),
            Point::new(0.0, 3.1),
            Point::new(6.0 * bend.tan(), 9.2),
        ],
        draw_length: 0.1,
        draw_lengths: vec![0.1, 0.0, 0.1],
        brakes: vec![
            None,
            Some(Brake {
                toward_climber: brake_factor,
                toward_belayer: brake_factor,
            }),
            None,
        ],
        // 1 m above the redirect's carabiner, which hangs 0.1 m under its bolt
        height_above_last_draw: 0.9,
        slack: 0.0,
        friction,
        ..LeadFall::example()
    }
}

fn main() {
    for friction in [DEFAULT_FRICTION, 0.14] {
        println!("\nfriction at the redirect {friction}: model / measured");
        println!(
            "{:<19}{:>6}{:>16}{:>18}{:>20}{:>18}",
            "", "factor", "lift, m", "on belay, kN", "on faller, kN", "redirect, kN"
        );
        for (name, factor, lift, pull, catch, redirect) in MEASURED {
            let o = simulate(&rig(factor, friction), 1e-4, 8.0, 100).unwrap();
            println!(
                "{:<19}{:>6.2}{:>9.2} /{:>5.2}{:>11.2} /{:>5.2}{:>13.2} /{:>5.2}{:>11.2} /{:>5.2}",
                name,
                factor,
                o.samples.last().unwrap().belayer_up,
                lift,
                o.peak_belayer_force / 1e3,
                pull,
                o.peak_climber_force / 1e3,
                catch,
                o.peak_draw_loads[2] / 1e3,
                redirect
            );
        }
    }
}
