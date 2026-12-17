//! Can a rope be built from the three numbers on its data sheet?
//!
//! The two ropes of the paper are calibrated on measured force curves of the
//! standard drop test. Their makers also publish impact force, dynamic and
//! static elongation. This compares what the calibrated model gives for those
//! three numbers with the published ones, then builds each rope back from
//! published numbers alone, in two ways, and looks at how far the result is
//! from the calibrated rope in the standard drop and in an ordinary lead fall.
//!
//! cargo run --release --example rope_fit

use ropefall::drop::{simulate, Fall, SlackModel};
use ropefall::rope::{Rope, G};

const DT: f64 = 1e-4;

fn drop(rope: &Rope, fall: &Fall) -> (f64, f64) {
    let o = simulate(rope, fall, SlackModel::Unilateral, DT, 1.5, 1000);
    (o.peak_force / 1e3, o.max_stretch)
}

/// Impact force in kN, dynamic elongation and static elongation (80 kg) as fractions.
fn sheet(rope: &Rope) -> [f64; 3] {
    let f = Fall::uiaa();
    let (kn, stretch) = drop(rope, &f);
    [kn, stretch / f.rope_length, rope.static_strain(80.0 * G)]
}

/// The paper found the same ratio of cubic to linear frequency in both ropes
/// (0.523 and 0.521) and a damping close to the linear frequency (1.00 and
/// 1.04 times). Holding those, a rope has one free number.
fn family(omega1: f64) -> Rope {
    Rope::from_paper_fit("family", omega1, 0.522 * omega1, 1.02 * omega1)
}

/// The rope of the family that gives this impact force.
fn from_impact_force(kn: f64) -> (f64, Rope) {
    let (mut lo, mut hi) = (3.0, 16.0);
    for _ in 0..50 {
        let mid = 0.5 * (lo + hi);
        if sheet(&family(mid))[0] < kn {
            lo = mid
        } else {
            hi = mid
        }
    }
    (lo, family(lo))
}

/// All three parameters from all three numbers: Newton's method with
/// differences, on the logarithms so that nothing turns negative.
fn from_three(target: [f64; 3], start: [f64; 3]) -> Option<([f64; 3], usize)> {
    let build = |p: [f64; 3]| Rope::from_paper_fit("fit", p[0].exp(), p[1].exp(), p[2].exp());
    let miss = |p: [f64; 3]| {
        let s = sheet(&build(p));
        [
            s[0] / target[0] - 1.0,
            s[1] / target[1] - 1.0,
            s[2] / target[2] - 1.0,
        ]
    };
    let mut p = [start[0].ln(), start[1].ln(), start[2].ln()];
    for it in 0..60 {
        let r = miss(p);
        if r.iter().all(|x| x.abs() < 1e-4) {
            return Some(([p[0].exp(), p[1].exp(), p[2].exp()], it));
        }
        let mut j = [[0.0; 3]; 3];
        for k in 0..3 {
            let mut q = p;
            q[k] += 1e-4;
            let rq = miss(q);
            for i in 0..3 {
                j[i][k] = (rq[i] - r[i]) / 1e-4;
            }
        }
        let det = j[0][0] * (j[1][1] * j[2][2] - j[1][2] * j[2][1])
            - j[0][1] * (j[1][0] * j[2][2] - j[1][2] * j[2][0])
            + j[0][2] * (j[1][0] * j[2][1] - j[1][1] * j[2][0]);
        if det.abs() < 1e-12 {
            return None;
        }
        let col = |k: usize| {
            let mut m = j;
            for i in 0..3 {
                m[i][k] = -r[i];
            }
            (m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
                - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
                + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]))
                / det
        };
        for (k, pk) in p.iter_mut().enumerate() {
            *pk += col(k).clamp(-0.4, 0.4);
            if !pk.is_finite() {
                return None;
            }
        }
    }
    None
}

fn main() {
    // An ordinary fall: 70 kg, 3 m of free fall on 20 m of rope, fixed at the far end.
    let mild = Fall {
        mass: 70.0,
        rope_length: 20.0,
        fall_height: 3.0,
        g: G,
    };
    // name, the calibrated rope, its three fitted numbers, and the data sheet: kN, dynamic, static
    let ropes = [
        (
            "Edelrid Cobra 10.3",
            Rope::cobra(),
            [8.6, 4.5, 8.6],
            [9.2, 0.325, 0.078],
        ),
        (
            "Beal Joker 9.1",
            Rope::joker(),
            [7.1, 3.7, 7.4],
            [8.2, 0.345, 0.082],
        ),
    ];
    for (name, cal, w, pubd) in ropes {
        let s = sheet(&cal);
        let (mk, ms) = drop(&cal, &mild);
        println!("\n{name}");
        println!(
            "  data sheet            {:.1} kN  dynamic {:.1} %  static {:.1} %",
            pubd[0],
            pubd[1] * 100.0,
            pubd[2] * 100.0
        );
        println!("  calibrated model      {:.2} kN  dynamic {:.1} %  static {:.1} %   (w1 {:.2} w3 {:.2} d {:.2})   ordinary fall {:.2} kN, {:.2} m stretch", s[0], s[1] * 100.0, s[2] * 100.0, w[0], w[1], w[2], mk, ms);
        let (w1, fam) = from_impact_force(pubd[0]);
        let (s, (k, st)) = (sheet(&fam), drop(&fam, &mild));
        println!("  from impact force     {:.2} kN  dynamic {:.1} %  static {:.1} %   (w1 {:.2} w3 {:.2} d {:.2})   ordinary fall {:.2} kN ({:+.1} %), {:.2} m ({:+.1} %)", s[0], s[1] * 100.0, s[2] * 100.0, w1, 0.522 * w1, 1.02 * w1, k, (k / mk - 1.0) * 100.0, st, (st / ms - 1.0) * 100.0);
        match from_three(pubd, w) {
            Some((p, it)) => {
                let r = Rope::from_paper_fit("fit", p[0], p[1], p[2]);
                let (s, (k, st)) = (sheet(&r), drop(&r, &mild));
                println!("  from all three        {:.2} kN  dynamic {:.1} %  static {:.1} %   (w1 {:.2} w3 {:.2} d {:.2}, {it} steps)   ordinary fall {:.2} kN ({:+.1} %), {:.2} m ({:+.1} %)", s[0], s[1] * 100.0, s[2] * 100.0, p[0], p[1], p[2], k, (k / mk - 1.0) * 100.0, st, (st / ms - 1.0) * 100.0);
            }
            None => {
                println!("  from all three        no rope of this model has these three numbers")
            }
        }
    }
}
