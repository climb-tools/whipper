//! Falls on a slab: the climber who flies until they meet the rock and then
//! slides down it, against the climber of before, who fell down the plumb
//! line through the rock.
//!
//!     cargo run --release --example slab
//!
//! A slab leaning back `lean` degrees from vertical from the ground up, bolts on
//! the face every 2 m from 3 m to 11 m, 25 cm quickdraws, 75 kg climber on a
//! 70 kg belayer standing 1.5 m out, bodies that give. The page's setup: the
//! harness 0.34 m off the rock, letting go at 0.5 m/s. "plumb" is the same
//! fall without the swing, which is what the model did on a slab before.

use whipper::lead::{simulate, Body, LeadFall, Outcome, Point, Swing};

fn slab(lean_deg: f64, above: f64, slack: f64) -> LeadFall {
    let t = lean_deg.to_radians().tan();
    LeadFall {
        climber_mass: 75.0,
        belayer_mass: Some(70.0),
        belay: Point::new(1.5, 1.0),
        draws: (0..5)
            .map(|i| {
                let y = 3.0 + 2.0 * i as f64;
                Point::new(-y * t, y)
            })
            .collect(),
        height_above_last_draw: above,
        slack,
        climber_body: Some(Body::person()),
        belayer_body: Some(Body::person()),
        climber_swing: Some(Swing {
            standoff: 0.34,
            push_off: 0.5,
        }),
        wall_profile: vec![Point::new(0.0, 0.0), Point::new(-30.0 * t, 30.0)],
        ..LeadFall::example()
    }
}

/// How far a point lies out of the rock of `outline`, in m: negative
/// inside it. The rock is the outline closed far to the left.
fn gap(outline: &[Point], x: f64, y: f64) -> f64 {
    let mut d = f64::INFINITY;
    for w in outline.windows(2) {
        let (a, b) = (w[0], w[1]);
        let (dx, dy) = (b.x - a.x, b.y - a.y);
        let k = (((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)).clamp(0.0, 1.0);
        d = d.min((x - a.x - k * dx).hypot(y - a.y - k * dy));
    }
    let top = outline.last().unwrap().y;
    let mut rock: Vec<Point> = outline.to_vec();
    rock.extend([Point::new(-1e3, top), Point::new(-1e3, 0.0)]);
    // Ray casting to the right: inside if it crosses the boundary an odd
    // number of times.
    let mut inside = false;
    for i in 0..rock.len() {
        let (a, b) = (rock[i], rock[(i + 1) % rock.len()]);
        if (a.y > y) != (b.y > y) && x < a.x + (y - a.y) / (b.y - a.y) * (b.x - a.x) {
            inside = !inside;
        }
    }
    if inside {
        -d
    } else {
        d
    }
}

/// The climber's lowest distance out of the rock, over the flight and the
/// catch, in m.
fn closest(f: &LeadFall, o: &Outcome) -> f64 {
    let flight = o.flight.iter().map(|p| gap(&f.wall_profile, p[1], p[2]));
    let caught = o
        .samples
        .iter()
        .map(|s| gap(&f.wall_profile, s.climber_out, s.climber_height));
    flight.chain(caught).fold(f64::INFINITY, f64::min)
}

fn row(name: &str, f: &LeadFall) {
    let o = simulate(f, 1e-4, 4.0, 10).expect("refused");
    let flown = o.flight.last().map_or(0.0, |p| p[0]);
    let peak_draw = o.peak_draw_loads.last().copied().unwrap_or(0.0);
    let ground = match (o.ground_hit, o.ledge_hit) {
        (Some(_), Some(l)) => format!("ledge {l:.1} m"),
        (Some(_), None) => "ground".into(),
        _ => String::new(),
    };
    println!(
        "{name:<26} fall {:5.2}  C {:4.2}  B {:4.2}  QD {:4.2} kN  tight {:4.1} km/h after {:4.2} s  rock {:4.1} km/h  closest {:+5.2} m  {ground}",
        o.fall_distance,
        o.peak_climber_force / 1e3,
        o.peak_belayer_force / 1e3,
        peak_draw / 1e3,
        o.impact_speed * 3.6,
        if flown > 0.0 {
            flown
        } else {
            (2.0 * o.free_fall / f.g).sqrt()
        },
        o.climber_hit_wall.map_or(0.0, |h| h.speed * 3.6),
        closest(f, &o),
    );
}

fn main() {
    for lean in [10.0, 20.0, 30.0, 45.0] {
        for above in [1.0, 3.0] {
            for slack in [0.0, 1.0] {
                let f = slab(lean, above, slack);
                let name = format!("{lean}° {above} m above {slack} m slack");
                row(
                    &format!("{name} plumb"),
                    &LeadFall {
                        climber_swing: None,
                        ..f.clone()
                    },
                );
                row(&format!("{name} slide"), &f);
            }
        }
    }

    // A 30° slab with a ledge 1 m deep at 6 m: the slab above stands 1 m
    // farther in.
    let t = 30f64.to_radians().tan();
    let ledge = LeadFall {
        draws: (0..5)
            .map(|i| {
                let y = 3.0 + 2.0 * i as f64;
                Point::new(if y > 6.0 { -y * t - 1.0 } else { -y * t }, y)
            })
            .collect(),
        wall_profile: vec![
            Point::new(0.0, 0.0),
            Point::new(-6.0 * t, 6.0),
            Point::new(-6.0 * t - 1.0, 6.0),
            Point::new(-30.0 * t - 1.0, 30.0),
        ],
        ..slab(30.0, 3.0, 1.0)
    };
    row(
        "ledge at 6 m, plumb",
        &LeadFall {
            climber_swing: None,
            ..ledge.clone()
        },
    );
    row("ledge at 6 m, slide", &ledge);

    // Vertical to 8 m, then a 30° slab: the climber slides down the slab
    // and leaves it at the edge.
    let edge = 8.0;
    let vertical_below = LeadFall {
        draws: (0..5)
            .map(|i| {
                let y = 3.0 + 2.0 * i as f64;
                Point::new(-(y - edge).max(0.0) * t, y)
            })
            .collect(),
        wall_profile: vec![
            Point::new(0.0, 0.0),
            Point::new(0.0, edge),
            Point::new(-22.0 * t, 30.0),
        ],
        ..slab(30.0, 3.0, 1.0)
    };
    for (above, slack) in [(1.0, 0.0), (3.0, 1.0)] {
        let f = LeadFall {
            height_above_last_draw: above,
            slack,
            ..vertical_below.clone()
        };
        row(&format!("vertical below, {above}/{slack}"), &f);
    }
    // A 30° slab to 8 m, then 10° of overhang above: the climber falls clear
    // of the steep wall and lands on the slab below.
    let o = 10f64.to_radians().tan();
    let steep_above = LeadFall {
        draws: (0..5)
            .map(|i| {
                let y = 3.0 + 2.0 * i as f64;
                Point::new(
                    if y <= edge {
                        -y * t
                    } else {
                        -edge * t + (y - edge) * o
                    },
                    y,
                )
            })
            .collect(),
        wall_profile: vec![
            Point::new(0.0, 0.0),
            Point::new(-edge * t, edge),
            Point::new(-edge * t + 22.0 * o, 30.0),
        ],
        ..slab(30.0, 3.0, 1.0)
    };
    for (above, slack) in [(1.0, 0.0), (3.0, 1.0)] {
        let f = LeadFall {
            height_above_last_draw: above,
            slack,
            ..steep_above.clone()
        };
        row(&format!("slab below, {above}/{slack}"), &f);
    }
    // For comparison, a vertical wall.
    row("vertical 3 m, 1 m", &slab(0.0, 3.0, 1.0));
    // Friction from 0.2 to 0.6 on 45°, 3 m above, 1 m slack.
    for mu in [0.2, 0.4, 0.6] {
        let f = LeadFall {
            climber_rock_friction: mu,
            ..slab(45.0, 3.0, 1.0)
        };
        row(&format!("45° 3/1, friction {mu}"), &f);
    }
}
