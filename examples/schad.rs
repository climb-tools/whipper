//! Lead falls measured with belayers of different weight, run through the model.
//!
//!     cargo run --release --example schad
//!
//! Source: R. Schad et al., "Safety Analysis of Sport Climbing Falls"
//! (manuscript B at pages.physics.ua.edu/faculty/schad/research; published
//! as "Experimental Analysis of the Mechanics of Sport Climbing Falls",
//! J. Eng. Res. Rep. 24(2), 2023). Real falls at Sandrock, Alabama: the
//! carabiner that catches the fall 6.40 m above the ground, the rope bent a
//! little by one bolt below it, the belayer straight under that bolt, a
//! Grigri, a belayer who does nothing, no slack, a used Edelrid Cobra
//! 10.3 mm. The climber weighs 73.7 kg with gear.
//!
//! The numbers below are read off the paper's figures 2, 3, 5 and 6, to
//! about 50 N and 0.05 m. Fall length and lift were taken with a tape once
//! everything hung still. The forces are the largest acceleration of a
//! sensor on the hip times the person's mass, so they are less direct, and
//! two falls 0.6 m apart in length differ by 10 % the wrong way round.
//! Where the lower bolt hung is not given; it is put 3.9 m up and 0.4 m out
//! of line here, and moving it changes little, because the rope turns
//! through half a circle in all whatever the split.

use whipper::lead::{simulate, Body, LeadFall, Point, DEFAULT_FRICTION};

/// Belayer's mass in kg, the fall's nominal length in m (twice the height
/// above the carabiner), then measured: force on the climber and on the
/// belayer in N, the climber's fall and the belayer's lift at rest in m.
type Fall = (f64, f64, f64, f64, f64, f64);

const BY_MASS: [Fall; 4] = [
    (60.0, 2.54, 2300.0, 1280.0, 4.70, 1.50),
    (67.0, 2.54, 2230.0, 1340.0, 4.22, 1.10),
    (87.0, 2.54, 2490.0, 1640.0, 3.45, 0.60),
    (98.0, 2.54, 2760.0, 1860.0, 3.72, 0.55),
];
const BY_HEIGHT: [Fall; 4] = [
    (67.0, 1.32, 1800.0, 900.0, 2.30, 0.12),
    (67.0, 1.93, 2440.0, 1430.0, 3.80, 1.15),
    (67.0, 2.54, 2230.0, 1340.0, 4.25, 1.10),
    (67.0, 3.15, 2820.0, 1680.0, 5.35, 1.15),
];

fn fall(belayer: f64, nominal: f64, friction: f64) -> LeadFall {
    LeadFall {
        climber_mass: 73.7,
        belay: Point::new(0.4, 1.0),
        belayer_mass: Some(belayer),
        draws: vec![Point::new(0.4, 3.9), Point::new(0.0, 6.5)],
        draw_length: 0.1,
        // the nominal height is the free fall, and this counts from the bolt,
        // one quickdraw's length above the carabiner (data/cases has the
        // paper's geometry in full; this is the older, simpler reading)
        height_above_last_draw: nominal / 2.0 - 0.1,
        slack: 0.0,
        friction,
        climber_body: Some(Body::person()),
        belayer_body: Some(Body::person()),
        ..LeadFall::example()
    }
}

fn main() {
    for friction in [DEFAULT_FRICTION, 0.20] {
        println!("\nfriction {friction}: model / measured");
        println!(
            "{:>8}{:>8}{:>20}{:>20}{:>18}{:>18}",
            "belayer",
            "fall",
            "on climber, kN",
            "on belayer, kN",
            "fall at rest, m",
            "lift at rest, m"
        );
        for (series, falls) in [
            ("belayer's weight varied", BY_MASS),
            ("length of fall varied", BY_HEIGHT),
        ] {
            println!("  {series}");
            let mut on_climber = Vec::new();
            for (belayer, nominal, climber_n, belayer_n, fell, lifted) in falls {
                let o = simulate(&fall(belayer, nominal, friction), 1e-4, 8.0, 100).unwrap();
                let (first, last) = (o.samples[0], *o.samples.last().unwrap());
                let start = first.climber_height + o.free_fall;
                println!(
                    "{:>5} kg{:>6} m{:>12.2} /{:>5.2}{:>13.2} /{:>5.2}{:>11.2} /{:>5.2}{:>11.2} /{:>5.2}",
                    belayer,
                    nominal,
                    o.peak_climber_force / 1e3,
                    climber_n / 1e3,
                    o.peak_belayer_force / 1e3,
                    belayer_n / 1e3,
                    start - last.climber_height,
                    fell,
                    last.belayer_up,
                    lifted
                );
                on_climber.push((o.peak_climber_force, climber_n));
            }
            let (light, heavy) = (on_climber[0], on_climber[3]);
            if falls[0].0 != falls[3].0 {
                println!(
                    "  from the lightest belayer to the heaviest the climber's force rises {:.0} % in the model, {:.0} % as measured",
                    (heavy.0 / light.0 - 1.0) * 100.0,
                    (heavy.1 / light.1 - 1.0) * 100.0
                );
            }
        }
    }
}
