//! Simulate, in the native program, a fall as the page hands it to the
//! WebAssembly module: for profiling and for looking into one setup.
//!
//!   cargo run --release --example replay -- <file> [times] [step in s]
//!
//! The file holds two lines of numbers: the wall's outline (may be empty),
//! and the input of `rf_lead` as `src/wasm.rs` documents it.
use std::time::Instant;
use whipper::wasm::{rf_input, rf_lead, rf_output, rf_output_len, rf_wall};

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let text = std::fs::read_to_string(&args[1]).expect("the file");
    let mut lines = text.lines().map(|line| {
        line.split_whitespace()
            .map(|n| n.parse::<f64>().expect("a number"))
            .collect::<Vec<f64>>()
    });
    let (wall, mut input) = (
        lines.next().expect("the wall"),
        lines.next().expect("the input"),
    );
    let times: usize = args.get(2).map_or(1, |n| n.parse().expect("times"));
    if let Some(step) = args.get(3) {
        // The step, and with it the samples, still 10 ms apart.
        let step: f64 = step.parse().expect("the step");
        input[15] = step;
        input[17] = (0.01 / step).round().max(1.0);
    }
    let began = Instant::now();
    let mut answer = 0;
    for _ in 0..times {
        // SAFETY: the module's buffers, as long as asked for, written and
        // read here and nowhere else.
        unsafe {
            std::slice::from_raw_parts_mut(rf_wall(wall.len()), wall.len()).copy_from_slice(&wall);
            std::slice::from_raw_parts_mut(rf_input(input.len()), input.len())
                .copy_from_slice(&input);
        }
        answer = rf_lead();
    }
    let each = began.elapsed().as_secs_f64() * 1e3 / times as f64;
    let output = unsafe { std::slice::from_raw_parts(rf_output(), rf_output_len()) };
    println!(
        "answer {answer}, {each:.1} ms a fall at a step of {} s; the first numbers out: {:?}",
        input[15],
        &output[..output.len().min(8)]
    );
}
