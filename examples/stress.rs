//! Run many random lead falls and report how the solver coped.
//!
//!     cargo run --release --example stress [cases] [realistic|extreme]

use std::time::Instant;
use whipper::lead::{simulate, LeadFall, Point};
use whipper::Rope;

/// Small deterministic random number generator, so runs are repeatable.
struct Random(u64);

impl Random {
    fn between(&mut self, low: f64, high: f64) -> f64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        low + (high - low) * (self.0 >> 11) as f64 / (1u64 << 53) as f64
    }
}

fn main() {
    let mut args = std::env::args().skip(1);
    let cases: usize = args
        .next()
        .map_or(2000, |s| s.parse().expect("number of cases"));
    let extreme = args.next().as_deref() == Some("extreme");
    let (dt, duration) = (1e-4, 6.0);

    let mut random = Random(0xDEAD_BEEF_CAFE_1234);
    let (mut skipped, mut unsettled_cases, mut unsettled, mut steps, mut iterations) =
        (0, 0, 0u64, 0u64, 0u64);
    let (mut slack_cases, mut limit_cases) = (0, 0);
    let (mut second, mut relaxed, mut third) = (0u64, 0u64, 0u64);
    let start = Instant::now();

    for case in 0..cases {
        // Ranges: (realistic, extreme).
        let pick = |r: &mut Random, realistic: (f64, f64), wild: (f64, f64)| {
            let (low, high) = if extreme { wild } else { realistic };
            r.between(low, high)
        };
        let draws = pick(&mut random, (1.0, 13.0), (0.0, 16.0)) as usize;
        let mut height = pick(&mut random, (0.8, 1.5), (0.3, 2.0));
        let belay = Point::new(pick(&mut random, (0.3, 2.0), (-3.0, 3.0)), height);
        let mut points = Vec::new();
        for _ in 0..draws {
            height += pick(&mut random, (1.0, 3.0), (0.3, 4.0));
            points.push(Point::new(
                pick(&mut random, (-0.6, 0.6), (-1.5, 1.5)),
                height,
            ));
        }
        let climber_mass = pick(&mut random, (50.0, 100.0), (40.0, 130.0));
        let fixed = draws == 0 || case % 6 == 0;
        let fall = LeadFall {
            rope: if case % 2 == 0 {
                Rope::cobra()
            } else {
                Rope::joker()
            },
            climber_mass,
            belay,
            belayer_mass: (!fixed).then(|| pick(&mut random, (50.0, 100.0), (35.0, 130.0))),
            belayer_tether: (case % 5 == 0).then(|| pick(&mut random, (0.3, 1.5), (0.0, 2.0))),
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
            device_slip_force: (case % 3 == 0)
                .then(|| pick(&mut random, (1500.0, 3500.0), (300.0, 4000.0))),
            draws: points,
            height_above_last_draw: pick(&mut random, (0.0, 3.0), (0.0, 5.0)),
            slack: pick(&mut random, (0.05, 1.5), (0.01, 3.0)),
            friction: pick(&mut random, (0.05, 0.4), (0.0, 0.6)),
            g: 9.81,
            wall_overhang: None,
            climber_body: None,
            belayer_body: None,
            climber_rock_friction: whipper::lead::DEFAULT_CLIMBER_ROCK_FRICTION,
            wall_profile: Vec::new(),
            follow_slide: false,
            climber_swing: None,
        };
        let Ok(o) = simulate(&fall, dt, duration, 100) else {
            skipped += 1;
            continue;
        };
        steps += (duration / dt) as u64;
        iterations += o.solver.iterations;
        unsettled += o.solver.unsettled_steps;
        second += o.solver.second_attempts;
        relaxed += o.solver.relaxed_steps;
        third += o.solver.third_attempts;
        unsettled_cases += (o.solver.unsettled_steps > 0) as u32;
        slack_cases += (o.time_slack > 0.0) as u32;
        limit_cases += o.belayer_reached_limit as u32;
        assert!(o.peak_climber_force.is_finite(), "case {case}");
    }

    let run = cases - skipped;
    println!("{run} falls simulated, {skipped} refused as outside the model's range");
    println!(
        "  time per fall         {:.1} ms",
        start.elapsed().as_secs_f64() * 1e3 / run as f64
    );
    println!(
        "  iterations per step   {:.2}",
        iterations as f64 / steps as f64
    );
    println!("  falls with slack rope after the catch  {slack_cases}");
    println!("  falls with belayer pulled to the limit {limit_cases}");
    println!(
        "  steps solved at the second attempt {}, by the fallback {}, with friction both ways {}",
        second - relaxed - third,
        relaxed,
        third - unsettled
    );
    println!("  unsettled steps       {unsettled} of {steps}, in {unsettled_cases} falls");
}
