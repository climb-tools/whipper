//! Cost per time step, and how the results depend on the step size.
//!
//!     cargo run --release --example bench

use ropefall::drop::{self, Fall, SlackModel};
use ropefall::lead::{self, LeadFall};
use ropefall::Rope;
use std::hint::black_box;
use std::time::Instant;

/// Run `f` often enough to take about half a second; return seconds per run.
fn time<T>(mut f: impl FnMut() -> T) -> f64 {
    let mut runs = 1;
    loop {
        let start = Instant::now();
        for _ in 0..runs {
            black_box(f());
        }
        let seconds = start.elapsed().as_secs_f64();
        if seconds > 0.5 {
            return seconds / runs as f64;
        }
        runs *= 4;
    }
}

fn main() {
    let steps = [1e-5, 1e-4, 1e-3];

    println!("drop: one mass on a fixed rope, 1.5 s simulated");
    println!(
        "{:>8}{:>10}{:>10}{:>12}{:>12}",
        "dt", "steps", "ns/step", "falls/s", "Fmax err"
    );
    let (rope, fall) = (Rope::cobra(), Fall::uiaa());
    // usize::MAX: record nothing but the phase changes.
    let run = |dt| drop::simulate(&rope, &fall, SlackModel::Unilateral, dt, 1.5, usize::MAX);
    let reference = run(1e-6).peak_force;
    for dt in steps {
        let seconds = time(|| run(black_box(dt)));
        println!(
            "{:>8.0e}{:>10.0}{:>10.1}{:>12.0}{:>12.1e}",
            dt,
            1.5 / dt,
            seconds / (1.5 / dt) * 1e9,
            1.0 / seconds,
            (run(dt).peak_force / reference - 1.0).abs()
        );
    }

    println!("\nlead: example route with six quickdraws, 3 s simulated");
    println!(
        "{:>8}{:>10}{:>10}{:>12}{:>12}{:>12}",
        "dt", "steps", "ns/step", "falls/s", "Fmax err", "iter/step"
    );
    let fall = LeadFall::example();
    let run = |dt| lead::simulate(&fall, dt, 3.0, usize::MAX).unwrap();
    let reference = run(1e-6).peak_climber_force;
    for dt in steps {
        let seconds = time(|| run(black_box(dt)));
        let o = run(dt);
        println!(
            "{:>8.0e}{:>10.0}{:>10.1}{:>12.0}{:>12.1e}{:>12.2}",
            dt,
            3.0 / dt,
            seconds / (3.0 / dt) * 1e9,
            1.0 / seconds,
            (o.peak_climber_force / reference - 1.0).abs(),
            o.solver.iterations as f64 / (3.0 / dt)
        );
    }
}
