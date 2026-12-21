use std::fs::{self, File};
use std::io::{self, BufWriter, Write};
use std::path::Path;
use std::process::exit;
use whipper::drop::{self, Fall, Phase, SlackModel};
use whipper::lead::{self, Catch, LeadFall, Point};
use whipper::Rope;

const USAGE: &str = "\
whipper: climbing fall simulation built on Leuthäusser's rope model

USAGE
  whipper paper            reproduce the paper's two drop tests and compare
  whipper drop [OPTIONS]   one mass falling onto a rope tied to a fixed anchor
  whipper lead [OPTIONS]   a lead fall with quickdraws, belayer and belay device

OPTIONS FOR BOTH
  --rope <cobra|joker>     rope to use                        [default: cobra]
  --duration <s>           simulated time after the rope comes taut
  --dt <s>                 time step                          [default: 1e-4]
  --csv <file>             write one row per millisecond
  --json                   print the result as one JSON object and nothing else
                           (what tests/e2e/validate.py reads)

OPTIONS FOR drop
  --mass <kg>              falling mass                       [default: 80]
  --length <m>             rope between anchor and mass       [default: 2.6]
  --height <m>             free fall before the rope is taut  [default: 4.6]
  --paper-exact            integrate the paper's equation as written, which
                           lets the rope push on the rebound

OPTIONS FOR lead           (with no --draw, a six-bolt example route is used)
  --climber <kg>           climber's mass                     [default: 80]
  --belayer <kg|fixed>     belayer's mass, or a fixed anchor  [default: 80]
  --belay <x,y>            position of the belay device, in m [default: 1,1]
  --draw <x,y>             a quickdraw; repeat from the bottom up
  --draw-lengths <m,m,..>  a length for each quickdraw, from the bottom up,
                           where they are not all --draw-length long
  --above <m>              climber's height above the last quickdraw  [1.5]
  --slack <m>              slack in the rope                  [default: 0.5]
  --friction <mu>          rope on carabiner                  [default: 0.17]
  --device-slip <kN>       tension at which the belay device slips;
                           leave out for a device that locks
  --tether <m>             how far a tethered belayer can be pulled
  --ground-friction <mu>   grip of the belayer's shoes on the ground (default 0.6)
  --draw-length <m>        length of every quickdraw, bolt to rope (default 0.25)
  --jump-height <m>        with --catch soft: how high the belayer jumps (default 0.3)
  --jump-delay <s>         with --catch soft: when the push-off starts after the rope comes taut (default 0)
  --reaction <s>           with --catch rescue: how long the belayer takes to react (default 0.5)
  --ledge <m>              with --catch rescue: height of the drop the belayer falls off (default 3; 0: runs instead)
  --friction-exponent <q>  how fast carabiner friction falls with load (default 1/3, 0 = plain capstan)
  --rock <i,mu,x,y>        point i of the route (--draw, counted from 1) is not a quickdraw:
                           the rope rubs there with coefficient mu while it presses against
                           it, and x,y points out of it. Give it a --draw-lengths of 0.
                           Also a device clipped to a bolt that holds the rope back
  --wall <degrees>         the rock face, for a belayer pulled into it: degrees past
                           vertical (negative: slab), rising from x = 0 on the ground.
                           Leave out and only their grip and the first quickdraw stop the belayer
  --rigid                  climber and belayer are rigid masses, as in a drop test;
                           otherwise their bodies give in the harness
  --push-off <m/s>         the climber swings: they start 0.3 m out from the rock (give
                           --wall, vertical or overhanging), leave it at this speed, and
                           the speed they swing back into it at is reported. The built-in
                           route is leaned onto the wall for this; bolts given with --draw
                           must lie on it. Leave out and they fall straight down under
                           the last quickdraw
  --catch <braced|soft|hard|rescue>
                           what the belayer does as the rope comes taut:
                           stands still, jumps with the pull, sits down
                           against it, or drops off their stance before it
                           (soft, hard and rescue use placeholder values) [default: braced]

  x is the distance out from the wall, y the height above the ground.
";

fn fail(msg: &str) -> ! {
    eprintln!("error: {msg}\n\nRun 'whipper --help' for the options.");
    exit(2)
}

/// The options after the subcommand, as (flag, value) pairs.
struct Options(Vec<(String, Option<String>)>);

impl Options {
    fn parse(args: &[String], switches: &[&str]) -> Options {
        let mut pairs = Vec::new();
        let mut it = args.iter();
        while let Some(flag) = it.next() {
            if !flag.starts_with("--") {
                fail(&format!("unexpected argument '{flag}'"));
            }
            let value = match switches.contains(&flag.as_str()) {
                true => None,
                false => Some(
                    it.next()
                        .unwrap_or_else(|| fail(&format!("{flag} needs a value")))
                        .clone(),
                ),
            };
            pairs.push((flag.clone(), value));
        }
        Options(pairs)
    }

    /// Stop if an option is not one of `known`.
    fn allow(&self, known: &[&str]) {
        for (flag, _) in &self.0 {
            if !known.contains(&flag.as_str()) {
                fail(&format!("unknown option '{flag}'"));
            }
        }
    }

    fn has(&self, flag: &str) -> bool {
        self.0.iter().any(|(f, _)| f == flag)
    }

    /// Every value given for `flag`, in order.
    fn all<'a>(&'a self, flag: &str) -> Vec<&'a str> {
        let pairs = self.0.iter().filter(|(f, _)| f == flag);
        pairs.filter_map(|(_, v)| v.as_deref()).collect()
    }

    fn text(&self, flag: &str) -> Option<&str> {
        self.all(flag).last().copied()
    }

    fn number(&self, flag: &str) -> Option<f64> {
        self.text(flag).map(|value| parse_number(flag, value))
    }
}

fn parse_number(flag: &str, value: &str) -> f64 {
    match value.parse::<f64>() {
        Ok(x) if x.is_finite() && x >= 0.0 => x,
        _ => fail(&format!(
            "{flag} needs a number that is not negative, got '{value}'"
        )),
    }
}

fn parse_signed(flag: &str, value: &str) -> f64 {
    match value.parse::<f64>() {
        Ok(x) if x.is_finite() => x,
        _ => fail(&format!("{flag} needs a number, got '{value}'")),
    }
}

fn parse_point(flag: &str, value: &str) -> Point {
    let numbers: Option<Vec<f64>> = value
        .split(',')
        .map(|part| part.trim().parse().ok().filter(|x: &f64| x.is_finite()))
        .collect();
    match numbers.as_deref() {
        Some(&[x, y]) => Point::new(x, y),
        Some(&[x, y, z]) => Point::at(x, y, z),
        _ => fail(&format!(
            "{flag} needs a position like 0.5,3 or 0.5,3,-0.4 (out, up, sideways) but got '{value}'"
        )),
    }
}

fn parse_rope(options: &Options) -> Rope {
    match options.text("--rope") {
        None | Some("cobra") => Rope::cobra(),
        Some("joker") => Rope::joker(),
        // a rope the paper did not fit, from its data sheet: impact force,
        // dynamic and static elongation, as `8.6kN,33%,7.5%`
        Some(other) => {
            let parts: Vec<&str> = other.split(',').collect();
            let number = |i: usize, unit: &str| {
                parts
                    .get(i)
                    .and_then(|part| part.trim().strip_suffix(unit))
                    .and_then(|value| value.parse::<f64>().ok())
            };
            match (parts.len(), number(0, "kN"), number(1, "%"), number(2, "%")) {
                (3, Some(force), Some(dynamic), Some(hanging))
                    if (5.0..=12.0).contains(&force)
                        && (15.0..=45.0).contains(&dynamic)
                        && (2.0..=12.0).contains(&hanging) =>
                {
                    drop::rope_from_data_sheet(force, dynamic, hanging)
                }
                _ => fail(&format!(
                    "unknown rope '{other}': cobra, joker, or a data sheet such as 8.6kN,33%,7.5%"
                )),
            }
        }
    }
}

/// Time step, and how many steps make a millisecond of output.
fn parse_step(options: &Options) -> (f64, usize) {
    let dt = options.number("--dt").unwrap_or(1e-4);
    if dt <= 0.0 {
        fail("--dt must be positive");
    }
    (dt, ((1e-3 / dt).round() as usize).max(1))
}

fn write_csv(path: &str, header: &str, rows: impl Iterator<Item = String>) -> io::Result<()> {
    let mut w = BufWriter::new(File::create(path)?);
    writeln!(w, "{header}")?;
    for row in rows {
        writeln!(w, "{row}")?;
    }
    w.flush()
}

fn save_csv(path: Option<&str>, header: &str, rows: impl Iterator<Item = String>) {
    let Some(path) = path else { return };
    match write_csv(path, header, rows) {
        Ok(()) => println!("  wrote         {path}"),
        Err(e) => {
            eprintln!("error: could not write {path}: {e}");
            exit(1)
        }
    }
}

const DROP_HEADER: &str = "t_s,position_m,velocity_m_s,rope_stretch_m,tension_N,phase";

/// As [`save_csv`], without the line that says so: for `--json`, whose
/// output is the JSON object alone.
fn save_csv_quietly(path: Option<&str>, header: &str, rows: impl Iterator<Item = String>) {
    let Some(path) = path else { return };
    if let Err(e) = write_csv(path, header, rows) {
        eprintln!("error: could not write {path}: {e}");
        exit(1);
    }
}

/// A number as JSON has it: `null` where there is none to give.
fn json_number(value: f64) -> String {
    if value.is_finite() {
        format!("{value}")
    } else {
        "null".into()
    }
}

/// One JSON object from names and values already written as JSON.
fn json_object(fields: &[(&str, String)]) -> String {
    let fields: Vec<String> = fields
        .iter()
        .map(|(name, value)| format!("\"{name}\":{value}"))
        .collect();
    format!("{{{}}}", fields.join(","))
}

fn drop_rows(o: &drop::Outcome) -> impl Iterator<Item = String> + '_ {
    o.samples.iter().map(|s| {
        let phase = match s.phase {
            Phase::Loading => "loading",
            Phase::Taut => "taut",
            Phase::Slack => "slack",
        };
        format!(
            "{:.6},{:.6},{:.6},{:.6},{:.3},{}",
            s.t, s.position, s.velocity, s.stretch, s.tension, phase
        )
    })
}

fn run_paper() {
    // (rope, measured Fmax in kN, measured ymax in m, csv name)
    let cases = [
        (Rope::cobra(), 9.2, 1.14, "cobra_uiaa.csv"),
        (Rope::joker(), 8.1, 1.36, "joker_uiaa.csv"),
    ];
    let fall = Fall::uiaa();
    println!(
        "UIAA drop: {} kg, {} m free fall, {} m rope\n",
        fall.mass, fall.fall_height, fall.rope_length
    );
    println!(
        "{:<24}{:>12}{:>12}{:>12}{:>12}{:>10}",
        "rope", "Fmax sim", "Fmax paper", "ymax sim", "ymax paper", "t peak"
    );
    // the tables go to the repository's ignored out/ folder, wherever the program is started
    let dir = Path::new(env!("CARGO_MANIFEST_DIR")).join("out");
    if let Err(e) = fs::create_dir_all(&dir) {
        eprintln!("could not make {}: {e}", dir.display());
    }
    for (rope, f_paper, y_paper, csv) in cases {
        let o = drop::simulate(&rope, &fall, SlackModel::Unilateral, 1e-4, 1.5, 10);
        println!(
            "{:<24}{:>9.2} kN{:>9.2} kN{:>10.3} m{:>10.2} m{:>7.0} ms",
            rope.name,
            o.peak_force / 1e3,
            f_paper,
            o.max_stretch,
            y_paper,
            o.t_peak * 1e3
        );
        let file = dir.join(csv);
        if let Err(e) = write_csv(&file.to_string_lossy(), DROP_HEADER, drop_rows(&o)) {
            eprintln!("could not write {}: {e}", file.display());
        }
    }
    println!(
        "\nwrote cobra_uiaa.csv and joker_uiaa.csv in {}",
        dir.display()
    );
}

fn run_drop(args: &[String]) {
    let options = Options::parse(args, &["--paper-exact", "--json"]);
    options.allow(&[
        "--rope",
        "--duration",
        "--dt",
        "--csv",
        "--json",
        "--mass",
        "--length",
        "--height",
        "--paper-exact",
    ]);
    let rope = parse_rope(&options);
    let mut fall = Fall::uiaa();
    fall.mass = options.number("--mass").unwrap_or(fall.mass);
    fall.rope_length = options.number("--length").unwrap_or(fall.rope_length);
    fall.fall_height = options.number("--height").unwrap_or(fall.fall_height);
    if fall.mass <= 0.0 || fall.rope_length <= 0.0 {
        fail("--mass and --length must be positive");
    }
    let model = match options.has("--paper-exact") {
        true => SlackModel::PaperExact,
        false => SlackModel::Unilateral,
    };
    let (dt, per_millisecond) = parse_step(&options);
    let duration = options.number("--duration").unwrap_or(1.5);
    if duration <= 0.0 {
        fail("--duration must be positive");
    }
    let o = drop::simulate(&rope, &fall, model, dt, duration, per_millisecond);

    if options.has("--json") {
        println!(
            "{}",
            json_object(&[
                ("model", "\"drop\"".into()),
                ("rope", format!("\"{}\"", rope.name)),
                ("mass_kg", json_number(fall.mass)),
                ("rope_length_m", json_number(fall.rope_length)),
                ("fall_height_m", json_number(fall.fall_height)),
                ("dt_s", json_number(dt)),
                ("duration_s", json_number(duration)),
                ("peak_force_N", json_number(o.peak_force)),
                ("t_peak_s", json_number(o.t_peak)),
                ("max_stretch_m", json_number(o.max_stretch)),
                ("static_stretch_m", json_number(o.static_stretch)),
                ("time_slack_s", json_number(o.time_slack)),
            ])
        );
        save_csv_quietly(options.text("--csv"), DROP_HEADER, drop_rows(&o));
        return;
    }
    println!("{}", rope.name);
    println!(
        "  fall          {:.1} kg, {:.2} m free fall on {:.2} m of rope (fall factor {:.2})",
        fall.mass,
        fall.fall_height,
        fall.rope_length,
        fall.fall_factor()
    );
    println!(
        "  peak force    {:.2} kN at {:.0} ms",
        o.peak_force / 1e3,
        o.t_peak * 1e3
    );
    println!(
        "  max stretch   {:.3} m ({:.1} % of rope)",
        o.max_stretch,
        100.0 * o.max_stretch / fall.rope_length
    );
    println!(
        "  hangs at      {:.3} m ({:.1} % of rope)",
        o.static_stretch,
        100.0 * o.static_stretch / fall.rope_length
    );
    println!(
        "  peak decel    {:.1} g",
        (o.peak_force / fall.mass - fall.g) / fall.g
    );
    if o.time_slack > 0.0 {
        println!(
            "  rope slack    {:.0} ms on the rebound",
            o.time_slack * 1e3
        );
    } else if o.min_tension_after_peak < 0.0 {
        println!(
            "  rope pushes   down to {:.2} kN on the rebound",
            o.min_tension_after_peak / 1e3
        );
    }
    save_csv(options.text("--csv"), DROP_HEADER, drop_rows(&o));
}

fn run_lead(args: &[String]) {
    let options = Options::parse(args, &["--rigid", "--json"]);
    options.allow(&[
        "--rope",
        "--duration",
        "--dt",
        "--csv",
        "--json",
        "--rock",
        "--brake",
        "--climber",
        "--belayer",
        "--belay",
        "--draw",
        "--above",
        "--slack",
        "--friction",
        "--device-slip",
        "--tether",
        "--ground-friction",
        "--draw-length",
        "--draw-lengths",
        "--jump-height",
        "--jump-delay",
        "--reaction",
        "--ledge",
        "--friction-exponent",
        "--catch",
        "--wall",
        "--push-off",
        "--rigid",
        "--body",
    ]);

    let mut fall = LeadFall::example();
    fall.rope = parse_rope(&options);
    fall.climber_mass = options.number("--climber").unwrap_or(fall.climber_mass);
    fall.belayer_mass = match options.text("--belayer") {
        None => fall.belayer_mass,
        Some("fixed") => None,
        Some(value) => Some(parse_number("--belayer", value)),
    };
    if let Some(value) = options.text("--belay") {
        fall.belay = parse_point("--belay", value);
    }
    if options.has("--draw") {
        fall.draws = options
            .all("--draw")
            .into_iter()
            .map(|v| parse_point("--draw", v))
            .collect();
    }
    fall.height_above_last_draw = options
        .number("--above")
        .unwrap_or(fall.height_above_last_draw);
    fall.slack = options.number("--slack").unwrap_or(fall.slack);
    fall.friction = options.number("--friction").unwrap_or(fall.friction);
    fall.device_slip_force = options.number("--device-slip").map(|kn| kn * 1e3);
    fall.belayer_tether = options.number("--tether");
    if let Some(length) = options.number("--draw-length") {
        fall.draw_length = length;
    }
    if let Some(exponent) = options.number("--friction-exponent") {
        fall.friction_load_exponent = exponent;
    }
    if let Some(grip) = options.number("--ground-friction") {
        fall.ground_friction = grip;
    }
    if let Some(list) = options.text("--draw-lengths") {
        fall.draw_lengths = list
            .split(',')
            .map(|length| {
                length.trim().parse().unwrap_or_else(|_| {
                    eprintln!("--draw-lengths takes numbers separated by commas, got '{length}'");
                    std::process::exit(2)
                })
            })
            .collect();
    }
    for value in options.all("--rock") {
        let numbers: Option<Vec<f64>> = value
            .split(',')
            .map(|part| part.trim().parse().ok().filter(|x: &f64| x.is_finite()))
            .collect();
        let Some(&[index, friction, x, y]) = numbers.as_deref() else {
            fail(&format!(
                "--rock needs a point, a coefficient and the way out of the rock, like 2,0.3,-1,0, but got '{value}'"
            ))
        };
        let i = index as usize;
        if index.fract() != 0.0 || i < 1 || i > fall.draws.len() || friction < 0.0 {
            fail(&format!(
                "--rock {value}: the point is counted from 1 along the --draw points, and the coefficient is not negative"
            ));
        }
        if fall.rock.is_empty() {
            fall.rock = vec![None; fall.draws.len()];
        }
        fall.rock[i - 1] = Some(lead::Rock {
            friction,
            out: Point::new(x, y),
        });
    }
    for value in options.all("--brake") {
        let numbers: Option<Vec<f64>> = value
            .split(',')
            .map(|part| part.trim().parse().ok().filter(|x: &f64| x.is_finite()))
            .collect();
        let (index, toward_climber, toward_belayer) = match numbers.as_deref() {
            Some(&[index, factor]) => (index, factor, factor),
            Some(&[index, up, down]) => (index, up, down),
            _ => fail(&format!(
                "--brake needs a point and the factor it holds the rope back by, like 1,1.7, or one factor each way (toward the climber, toward the belayer), but got '{value}'"
            )),
        };
        let i = index as usize;
        if index.fract() != 0.0 || i < 1 || i > fall.draws.len() {
            fail(&format!(
                "--brake {value}: the point is counted from 1 along the --draw points"
            ));
        }
        if fall.brakes.is_empty() {
            fall.brakes = vec![None; fall.draws.len()];
        }
        fall.brakes[i - 1] = Some(lead::Brake {
            toward_climber,
            toward_belayer,
        });
    }
    fall.wall_overhang = options
        .text("--wall")
        .map(|value| parse_signed("--wall", value).to_radians());
    fall.climber_swing = options.number("--push-off").map(|push_off| lead::Swing {
        standoff: lead::CLIMBER_STANDOFF,
        push_off,
    });
    if let (Some(_), Some(tilt), false) = (
        fall.climber_swing,
        fall.wall_overhang,
        options.has("--draw"),
    ) {
        for bolt in &mut fall.draws {
            bolt.x += bolt.y * tilt.tan();
        }
    }
    // `--body` is for fitting the body's give to measured falls, not for use
    let body = (!options.has("--rigid")).then(|| match options.text("--body") {
        None => lead::Body::person(),
        Some(pair) => {
            let numbers: Vec<f64> = pair
                .split(',')
                .map(|x| {
                    x.trim()
                        .parse()
                        .unwrap_or_else(|_| fail(&format!("--body: not a number: {x}")))
                })
                .collect();
            if numbers.len() != 2 {
                fail("--body takes stiffness in kN/m and damping in N s/m, as 8,800");
            }
            lead::Body {
                stiffness: numbers[0] * 1e3,
                damping: numbers[1],
            }
        }
    });
    fall.climber_body = body;
    fall.belayer_body = body;
    fall = fall.with_catch(match options.text("--catch") {
        None | Some("braced") => Catch::Braced,
        Some("soft") => Catch::Soft {
            height: options
                .number("--jump-height")
                .unwrap_or(lead::DEFAULT_JUMP_HEIGHT),
            delay: options
                .text("--jump-delay")
                .map_or(lead::DEFAULT_JUMP_DELAY, |delay| {
                    parse_signed("--jump-delay", delay)
                }),
        },
        Some("hard") => Catch::Hard,
        Some("rescue") => Catch::Rescue {
            reaction: options
                .number("--reaction")
                .unwrap_or(lead::DEFAULT_REACTION),
            ledge: options
                .number("--ledge")
                .unwrap_or(lead::DEFAULT_RESCUE_DROP),
        },
        Some(other) => fail(&format!("unknown catch '{other}'")),
    });

    let (dt, per_millisecond) = parse_step(&options);
    let duration = options.number("--duration").unwrap_or(3.0);
    let o = match lead::simulate(&fall, dt, duration, per_millisecond) {
        Ok(o) => o,
        Err(e) => fail(&e.to_string()),
    };

    let g = fall.g;
    let header = "t_s,climber_height_m,climber_speed_m_s,climber_force_N,belayer_force_N,\
                  top_draw_load_N,belayer_toward_wall_m,belayer_lift_m,device_slip_m";
    let rows = o.samples.iter().map(|s| {
        format!(
            "{:.6},{:.6},{:.6},{:.3},{:.3},{:.3},{:.6},{:.6},{:.6}",
            s.t,
            s.climber_height,
            s.climber_speed,
            s.climber_force,
            s.belayer_force,
            s.top_draw_load,
            s.belayer_along,
            s.belayer_up,
            s.device_slip
        )
    });
    if options.has("--json") {
        // Where everything is when the simulated time is over: at rest, if
        // the duration was long enough for that.
        let (first, last) = (o.samples[0], *o.samples.last().unwrap());
        let list = |values: &[f64]| {
            let items: Vec<String> = values.iter().map(|&v| json_number(v)).collect();
            format!("[{}]", items.join(","))
        };
        let speed = |hit: Option<f64>| hit.map_or("null".into(), json_number);
        println!(
            "{}",
            json_object(&[
                ("model", "\"lead\"".into()),
                ("rope", format!("\"{}\"", fall.rope.name)),
                ("dt_s", json_number(dt)),
                ("duration_s", json_number(duration)),
                ("simulated_s", json_number(o.simulated_time)),
                ("rope_out_m", json_number(o.rope_out)),
                ("free_fall_m", json_number(o.free_fall)),
                ("fall_factor", json_number(o.free_fall / o.rope_out)),
                ("impact_speed_m_s", json_number(o.impact_speed)),
                ("peak_climber_force_N", json_number(o.peak_climber_force)),
                ("t_peak_s", json_number(o.t_peak)),
                ("peak_belayer_force_N", json_number(o.peak_belayer_force)),
                ("peak_draw_loads_N", list(&o.peak_draw_loads)),
                ("span_tensions_at_peak_N", list(&o.span_tensions_at_peak)),
                ("fall_distance_m", json_number(o.fall_distance)),
                ("lowest_height_m", json_number(o.lowest_height)),
                (
                    "fall_at_end_m",
                    json_number(first.climber_height + o.free_fall - last.climber_height)
                ),
                ("climber_speed_at_end_m_s", json_number(last.climber_speed)),
                ("climber_force_at_end_N", json_number(last.climber_force)),
                ("belayer_force_at_end_N", json_number(last.belayer_force)),
                ("belayer_lift_max_m", json_number(o.belayer_lift)),
                ("belayer_lift_at_end_m", json_number(last.belayer_up)),
                ("belayer_dragged_max_m", json_number(o.belayer_dragged)),
                ("belayer_dragged_at_end_m", json_number(last.belayer_along)),
                ("device_slip_m", json_number(o.device_slip)),
                ("time_slack_s", json_number(o.time_slack)),
                (
                    "ground_hit_speed_m_s",
                    speed(o.ground_hit.map(|hit| hit.speed))
                ),
                (
                    "climber_hit_wall_m_s",
                    speed(o.climber_hit_wall.map(|hit| hit.speed))
                ),
                ("belayer_hit_wall_m_s", speed(o.belayer_hit_wall)),
                ("belayer_hit_draw_m_s", speed(o.belayer_hit_draw)),
                ("belayer_reached_limit", o.belayer_reached_limit.to_string()),
                ("steps", json_number((duration / dt).round())),
                (
                    "unsettled_steps",
                    json_number(o.solver.unsettled_steps as f64)
                ),
                ("solver_iterations", json_number(o.solver.iterations as f64)),
            ])
        );
        save_csv_quietly(options.text("--csv"), header, rows);
        return;
    }
    println!("Lead fall on {}", fall.rope.name);
    println!(
        "  setup         {:.0} kg climber, {}, {} quickdraw{}, {:.1} m of rope out",
        fall.climber_mass,
        match fall.belayer_mass {
            Some(m) => format!("{m:.0} kg belayer"),
            None => "fixed belay".to_string(),
        },
        fall.draws.len(),
        if fall.draws.len() == 1 { "" } else { "s" },
        o.rope_out
    );
    println!(
        "  free fall     {:.2} m (fall factor {:.2}), reaching {:.1} m/s",
        o.free_fall,
        o.free_fall / o.rope_out,
        o.impact_speed
    );
    println!(
        "  climber       {:.2} kN peak, {:.0} ms after the rope comes taut ({:.1} g)",
        o.peak_climber_force / 1e3,
        o.t_peak * 1e3,
        (o.peak_climber_force / fall.climber_mass - g) / g
    );
    match fall.belayer_mass {
        Some(_) => println!(
            "  belayer       {:.2} kN peak, lifted {:.2} m, pulled {:.2} m toward the wall",
            o.peak_belayer_force / 1e3,
            o.belayer_lift,
            o.belayer_dragged
        ),
        None => println!("  belay         {:.2} kN peak", o.peak_belayer_force / 1e3),
    }
    if !o.peak_draw_loads.is_empty() {
        let loads: Vec<String> = o
            .peak_draw_loads
            .iter()
            .map(|f| format!("{:.2}", f / 1e3))
            .collect();
        println!(
            "  quickdraws    {} kN peak, bottom to top",
            loads.join("  ")
        );
        let pieces: Vec<String> = o
            .span_tensions_at_peak
            .iter()
            .zip(&o.span_strains_at_peak)
            .map(|(t, e)| format!("{:.2} kN {:.1}%", t / 1e3, e * 100.0))
            .collect();
        println!(
            "  rope pieces   {} at the climber's peak: tension and stretch, belayer to climber",
            pieces.join(" | ")
        );
    }
    println!(
        "  total fall    {:.2} m, lowest point {:.2} m above the ground",
        o.fall_distance, o.lowest_height
    );
    if fall.device_slip_force.is_some() {
        println!("  device slip   {:.2} m of rope", o.device_slip);
    }
    if o.time_slack > 0.0 {
        println!(
            "  rope slack    {:.0} ms on the rebound",
            o.time_slack * 1e3
        );
    }

    if let Some(hit) = o.ground_hit {
        let when = if hit.t < 0.0 {
            "before the rope comes taut".to_string()
        } else {
            format!("{:.0} ms after the rope comes taut", hit.t * 1e3)
        };
        println!(
            "  GROUND FALL   the climber lands at {:.1} m/s ({:.0} km/h), {when}; \
             like an unroped fall from {:.1} m. Everything above is up to that moment.",
            hit.speed,
            hit.speed * 3.6,
            hit.speed * hit.speed / (2.0 * g)
        );
    }
    if fall.climber_swing.is_some() {
        match o.climber_hit_wall.filter(|hit| hit.speed >= 0.3) {
            Some(hit) => println!(
                "  into the wall {:.1} m/s ({:.0} km/h), {:.2} s after the rope comes taut; \
                 like a jump down from {:.2} m",
                hit.speed,
                hit.speed * 3.6,
                hit.t,
                hit.speed * hit.speed / (2.0 * g)
            ),
            None => println!("  into the wall the climber swings clear of it, or only touches it"),
        }
    }
    // the page's warning scale: from 10 km/h as shown, in whole km/h
    let warns = |v: f64| (v * 3.6).round() >= 10.0;
    if let Some(speed) = o.belayer_hit_wall.filter(|&v| warns(v)) {
        println!(
            "  WARNING       the belayer is pulled into the wall and hits it at {speed:.1} m/s"
        );
    }
    if let Some(speed) = o.belayer_hit_draw {
        if warns(speed) {
            println!(
                "  WARNING       the belayer is pulled into the first quickdraw at {speed:.1} m/s; \
                 from then on the belay acts as a fixed point"
            );
        }
    } else if o.belayer_reached_limit {
        println!("  WARNING       the belayer is pulled to the end of the tether");
    }
    if o.solver.unsettled_steps > 0 {
        println!(
            "  NOTE          {} of {} steps could not be solved exactly and were taken \
             with the rope held in the quickdraws",
            o.solver.unsettled_steps,
            (duration / dt).round()
        );
    }

    save_csv(options.text("--csv"), header, rows);
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("paper") => run_paper(),
        Some("drop") => run_drop(&args[1..]),
        Some("lead") => run_lead(&args[1..]),
        None | Some("-h" | "--help" | "help") => print!("{USAGE}"),
        Some(other) => fail(&format!("unknown command '{other}'")),
    }
}
