//! What a zigzag of quickdraws does to a fall, in the model.
//!
//!     cargo run --release --example zigzag
//!
//! The page's example route (25 m wall, 10° past vertical, ten quickdraws
//! 2 m apart, 70 kg on 70 kg, half a metre of slack, the climber 1.5 m above
//! the last bolt), with every second quickdraw moved sideways.
//!
//! The second half takes the fall distance apart at the climber's lowest
//! point: free fall, the belayer's move toward the first quickdraw, rope
//! stretch (the piece above the last quickdraw and all pieces below it),
//! the give of both bodies, and the swing. Then it raises the carabiner
//! friction until the rope is as good as tied to the last quickdraw, the
//! most any friction could do, and lays the rope over bulges of rock
//! between the quickdraws.
//!
//! What it showed (December 2026): about half of the fall is free fall,
//! which friction cannot touch. At the forces of a catch a quickdraw where
//! the rope turns 60–70° holds back only a fifth to a third of the pull,
//! so in a zigzag the top four or five pieces of rope still stretch. A
//! zigzag of ±1 m takes 1.0 m off the fall; rope tied to the last
//! quickdraw would take 2.3 m.

use whipper::lead::{
    simulate, survey, Body, Catch, LeadFall, Point, Rock, Swing, BODY_STIFFNESS, DEFAULT_FRICTION,
};
use whipper::Rope;

fn route(sideways: f64, draw_length: f64, friction: f64, exponent: f64) -> LeadFall {
    let lean = 10.0_f64.to_radians();
    LeadFall {
        rope: Rope::cobra(),
        climber_mass: 70.0,
        belayer_mass: Some(70.0),
        belay: Point::at(1.5, 1.0, 0.0),
        draws: (0..10)
            .map(|i| {
                let along = 3.3 + 2.0 * i as f64;
                let z = if i % 2 == 1 { sideways } else { -sideways };
                // The first and the last stay in line, as someone would set a
                // route that wanders in the middle.
                let z = if i == 0 { 0.0 } else { z };
                Point::at(along * lean.sin(), along * lean.cos(), z)
            })
            .collect(),
        draw_length,
        height_above_last_draw: 1.5,
        slack: 0.5,
        friction,
        friction_load_exponent: exponent,
        wall_overhang: Some(lean),
        climber_body: Some(Body::person()),
        belayer_body: Some(Body::person()),
        climber_rock_friction: whipper::lead::DEFAULT_CLIMBER_ROCK_FRICTION,
        wall_profile: Vec::new(),
        follow_slide: false,
        climber_swing: Some(Swing {
            standoff: 0.34,
            push_off: 0.5,
        }),
        ..LeadFall::example()
    }
}

/// Rope rubbing on rock: in every span above the first quickdraw, a bulge
/// `bump` m out of the wall at mid-height, with rope-on-rock friction `mu`.
fn with_rock(mut fall: LeadFall, bump: f64, mu: f64) -> LeadFall {
    let lean = 10.0_f64.to_radians();
    let out = Point::at(lean.cos(), -lean.sin(), 0.0);
    let mut draws = vec![fall.draws[0]];
    let mut rock = vec![None];
    for pair in fall.draws.windows(2) {
        let (a, b) = (pair[0], pair[1]);
        draws.push(Point::at(
            0.5 * (a.x + b.x) + bump * out.x,
            0.5 * (a.y + b.y) + bump * out.y,
            0.5 * (a.z + b.z),
        ));
        rock.push(Some(Rock { friction: mu, out }));
        draws.push(b);
        rock.push(None);
    }
    fall.draws = draws;
    fall.rock = rock;
    fall
}

fn distance(a: Point, b: Point) -> f64 {
    ((a.x - b.x).powi(2) + (a.y - b.y).powi(2) + (a.z - b.z).powi(2)).sqrt()
}

/// Where the fall distance goes, at the climber's lowest point.
///
/// The belay device holds, so the rope between belayer and climber keeps
/// its unstretched length: all its stretch together is the path it runs
/// along minus that length, less the give of the two bodies (tension over
/// their stiffness; at the lowest point they hardly move). The piece above
/// the last quickdraw is still stretching there, so its stretch follows
/// from its tension; the pieces below may already be contracting, where
/// tension no longer tells the stretch, so they get the rest. The quickdraws
/// are taken where they hung as the rope came taut, which is exact for a
/// belayer who is not moved and within centimetres otherwise.
fn parts(label: &str, fall: &LeadFall) {
    let (seen, out) = match (survey(fall), simulate(fall, 1e-4, 4.0, 10)) {
        (Ok(seen), Ok(out)) => (seen, out),
        _ => {
            println!("{label:<26} refused");
            return;
        }
    };
    let c = &seen.carabiners;
    let n = c.len();
    let (low, lowest) = out
        .samples
        .iter()
        .enumerate()
        .min_by(|a, b| a.1.climber_height.total_cmp(&b.1.climber_height))
        .unwrap();
    let tensions = &out.span_tension_samples[low * (n + 1)..(low + 1) * (n + 1)];
    // The belayer moves in the vertical plane toward the first quickdraw.
    let reach = (c[0].x - fall.belay.x).hypot(c[0].z - fall.belay.z);
    let belayer = Point::at(
        fall.belay.x + (c[0].x - fall.belay.x) / reach * lowest.belayer_along,
        fall.belay.y + lowest.belayer_up,
        fall.belay.z + (c[0].z - fall.belay.z) / reach * lowest.belayer_along,
    );
    let between: f64 = c.windows(2).map(|pair| distance(pair[0], pair[1])).sum();
    let top = c[n - 1];
    let top_then = seen.rope_out - distance(fall.belay, c[0]) - between;
    let top_now = (lowest.climber_out - top.x).hypot(top.y - lowest.climber_height);
    let toward_wall = distance(fall.belay, c[0]) - distance(belayer, c[0]);
    let gives = [tensions[0], tensions[n]].map(|t| t / BODY_STIFFNESS);
    let stretch = distance(belayer, c[0]) + between + top_now - gives[0] - gives[1] - seen.rope_out;
    let strain = fall.rope.static_strain(tensions[n]);
    let stretch_top = (top_now - gives[1]) * strain / (1.0 + strain);
    // The climber's drop after the rope came taut, less the growth of the
    // rope from the last quickdraw to them: what the swing adds.
    let swing = out.fall_distance - out.free_fall - (top_now - top_then);
    println!(
        "{label:<26}{:>7.2}{:>7.2}{:>9.2}{:>9.2}{:>9.2}{:>7.2}{:>9.2}{:>7.2}{:>8.2}{:>9.2}",
        out.fall_distance,
        out.free_fall,
        toward_wall,
        stretch_top,
        stretch - stretch_top,
        gives[1],
        gives[0],
        swing,
        out.peak_climber_force / 1000.0,
        tensions[0] / 1000.0,
    );
}

fn parts_head(title: &str) {
    println!("\n{title}");
    println!(
        "{:<26}{:>7}{:>7}{:>9}{:>9}{:>9}{:>7}{:>9}{:>7}{:>8}{:>9}",
        "",
        "fall m",
        "free",
        "belayer",
        "top rope",
        "rope bel",
        "climbr",
        "belayer",
        "swing",
        "peak kN",
        "bel kN"
    );
    println!(
        "{:<26}{:>7}{:>7}{:>9}{:>9}{:>9}{:>7}{:>9}{:>7}{:>8}{:>9}",
        "", "", "", "to wall", "stretch", "stretch", "gives", "gives", "", "climber", "at low"
    );
}

fn line(label: &str, fall: &LeadFall) {
    let seen = match survey(fall) {
        Ok(seen) => seen,
        Err(error) => {
            println!("{label:<26} refused: {error}");
            return;
        }
    };
    let turn: f64 = seen.turn_angles[..seen.turn_angles.len() - 1]
        .iter()
        .sum::<f64>()
        .to_degrees();
    let out = match simulate(fall, 1e-4, 6.0, 100) {
        Ok(out) => out,
        Err(error) => {
            println!("{label:<26} refused: {error}");
            return;
        }
    };
    let at_peak = &out.span_tensions_at_peak;
    let rest = out.samples.last().unwrap();
    println!(
        "{label:<26}{turn:>7.0}{:>8.1}{:>9.2}{:>9.2}{:>8.2}{:>8.2}{:>8.2}{:>8.2}{:>9.2}{:>8.2}{:>8.2}",
        seen.climbing_drag,
        out.peak_climber_force / 1000.0,
        out.peak_belayer_force / 1000.0,
        at_peak[at_peak.len() - 1] / at_peak[0],
        out.fall_distance,
        seen.start_height - rest.climber_height,
        out.belayer_lift,
        rest.belayer_up,
        rest.climber_force / 1000.0,
        rest.belayer_force / 1000.0,
    );
}

fn head(title: &str) {
    println!("\n{title}");
    println!(
        "{:<26}{:>7}{:>8}{:>9}{:>9}{:>8}{:>8}{:>8}{:>8}{:>9}{:>8}{:>8}",
        "",
        "turn°",
        "drag×",
        "climb kN",
        "belay kN",
        "ratio",
        "fall m",
        "rest m",
        "lift m",
        "lift@rest",
        "T clim",
        "T bel"
    );
}

fn main() {
    for catch in [Catch::Braced, Catch::Soft] {
        head(&format!(
            "{catch:?}: quickdraws 25 cm, friction {DEFAULT_FRICTION}, load exponent 0.22"
        ));
        for sideways in [0.0, 0.25, 0.5, 1.0, 1.5, 2.0, 2.5] {
            line(
                &format!("±{sideways} m sideways"),
                &route(sideways, 0.25, DEFAULT_FRICTION, 0.22).with_catch(catch),
            );
        }
    }
    head("Braced: ±1.5 m sideways, what the friction rule does");
    for (label, friction, exponent) in [
        ("no friction", 0.0, 0.22),
        ("0.13", 0.13, 0.22),
        ("0.17 (default)", 0.17, 0.22),
        ("0.20", 0.20, 0.22),
        ("0.25", 0.25, 0.22),
        ("0.30", 0.30, 0.22),
        ("0.17 plain capstan", 0.17, 0.0),
        ("0.25 plain capstan", 0.25, 0.0),
        ("0.35 plain capstan", 0.35, 0.0),
    ] {
        line(label, &route(1.5, 0.25, friction, exponent));
    }
    head("Braced: ±1.5 m sideways, quickdraw length");
    for length in [0.0, 0.12, 0.25, 0.6, 1.2] {
        line(
            &format!("{length} m quickdraws"),
            &route(1.5, length, DEFAULT_FRICTION, 0.22),
        );
    }
    head("Braced: straight, friction");
    for friction in [0.0, 0.17, 0.25, 0.35] {
        line(&format!("{friction}"), &route(0.0, 0.25, friction, 0.22));
    }

    // Where the fall distance goes. The columns after "free" add up to the
    // fall after the rope came taut.
    for catch in [Catch::Braced, Catch::Soft] {
        parts_head(&format!(
            "{catch:?}: the fall at the climber's lowest point, in m"
        ));
        for sideways in [0.0, 0.5, 1.0, 1.5, 2.5] {
            parts(
                &format!("±{sideways} m sideways"),
                &route(sideways, 0.25, DEFAULT_FRICTION, 0.22).with_catch(catch),
            );
        }
    }
    parts_head(
        "Braced, ±1 m: carabiner friction raised until the rope is held at the last quickdraw",
    );
    for friction in [0.17, 0.25, 0.35, 0.5, 1.0, 5.0] {
        parts(&format!("{friction}"), &route(1.0, 0.25, friction, 0.22));
    }
    parts_head("Braced: rope over a bulge of rock between each pair of quickdraws (μ 0.30)");
    for sideways in [0.0, 0.5, 1.0] {
        for bump in [0.1, 0.2, 0.3] {
            parts(
                &format!("±{sideways} m, bulge {bump} m"),
                &with_rock(route(sideways, 0.25, DEFAULT_FRICTION, 0.22), bump, 0.30),
            );
        }
    }
}
