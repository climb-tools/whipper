#!/usr/bin/env python3
"""End-to-end check of the model against measured falls.

    python3 tests/e2e/validate.py              # simulate every case, compare, fail on a regression
    python3 tests/e2e/validate.py --update     # accept the model's present numbers as the baseline
    python3 tests/e2e/validate.py --only petzl # cases whose name contains a word
    python3 tests/e2e/validate.py --bin other/whipper --no-baseline   # another engine, against the measurements only

Every file in data/cases/ describes falls somebody measured: the setup, the
measured numbers and how far off a model may be before it counts as wrong
(the measurement's own uncertainty). This script simulates each fall with the
model's command line (`whipper lead --json`, `whipper drop --json`) and puts
the model's number next to the measured one.

It fails when
  - a number the model gave moves away from tests/e2e/baseline.json
    (the regression test: nothing changes unnoticed), or
  - a number that was within the measurement's tolerance no longer is.
A number that is outside the tolerance and was so before is shown as "off"
and does not fail: that is the model's known distance from the measurement.

Needs only Python 3 and the built program (cargo build --release).
"""
import argparse
import concurrent.futures
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
CASES = ROOT / "data" / "cases"
EXTERNAL = ROOT / "data" / "external"
BASELINE = pathlib.Path(__file__).with_name("baseline.json")
# The model's numbers are the same on every machine to many digits; this
# leaves room for another compiler's rounding and no more.
DRIFT = 1e-6


def command(binary, setup):
    """The command line that simulates `setup`. Another engine needs only another one of these."""
    s = dict(setup)
    model = s.pop("model")
    args = [str(binary), model, "--json"]

    def take(key, flag, text=str):
        if key in s:
            args.extend([flag, text(s.pop(key))])

    point = lambda p: ",".join(str(x) for x in p)
    take("rope", "--rope")
    take("duration_s", "--duration")
    take("dt_s", "--dt")
    if model == "drop":
        take("mass_kg", "--mass")
        take("rope_length_m", "--length")
        take("fall_height_m", "--height")
    else:
        take("climber_kg", "--climber")
        take("belayer_kg", "--belayer")
        take("belay", "--belay", point)
        for draw in s.pop("draws", []):
            args.extend(["--draw", point(draw)])
        take("draw_length_m", "--draw-length")
        take("draw_lengths_m", "--draw-lengths", point)
        take("above_m", "--above")
        take("slack_m", "--slack")
        take("friction", "--friction")
        take("friction_exponent", "--friction-exponent")
        take("device_slip_kN", "--device-slip")
        take("tether_m", "--tether")
        take("ground_friction", "--ground-friction")
        take("catch", "--catch")
        for rock in s.pop("rock", []):
            args.extend(["--rock", point([rock["point"], rock["friction"], *rock["out"]])])
        for brake in s.pop("brakes", []):
            args.extend(["--brake", point([brake["point"], *brake["factors"]])])
        if s.pop("rigid", False):
            args.append("--rigid")
    if s:
        raise ValueError(f"setup has entries this script cannot pass on: {sorted(s)}")
    return args


def quantity(out, setup, measured):
    """A measured quantity as the model gives it, in the unit the measurement is in."""
    name, index = measured["quantity"], measured.get("index")
    table = {
        "peak_force_kN": lambda: out["peak_force_N"] / 1e3,
        "t_peak_ms": lambda: out["t_peak_s"] * 1e3,
        "max_stretch_m": lambda: out["max_stretch_m"],
        "static_stretch_m": lambda: out["static_stretch_m"],
        "dynamic_elongation_percent": lambda: 100 * out["max_stretch_m"] / setup["rope_length_m"],
        "peak_climber_force_kN": lambda: out["peak_climber_force_N"] / 1e3,
        "peak_belayer_force_kN": lambda: out["peak_belayer_force_N"] / 1e3,
        "peak_draw_load_kN": lambda: out["peak_draw_loads_N"][index] / 1e3,
        "fall_distance_m": lambda: out["fall_distance_m"],
        "fall_at_end_m": lambda: out["fall_at_end_m"],
        "belayer_lift_at_end_m": lambda: out["belayer_lift_at_end_m"],
        "belayer_lift_max_m": lambda: out["belayer_lift_max_m"],
        "device_slip_m": lambda: out["device_slip_m"],
    }
    if name not in table:
        raise ValueError(f"unknown quantity '{name}'")
    return table[name]()


def label(measured):
    index = measured.get("index")
    return measured["quantity"] + ("" if index is None else f"[{index}]")


def load(only):
    """Every case of every file: (name, set, case, setup)."""
    jobs = []
    for path in sorted(CASES.glob("*.json")):
        dataset = json.loads(path.read_text())
        for case in dataset["cases"]:
            name = f"{dataset['id']}/{case['id']}"
            if only and not any(word in name for word in only):
                continue
            setup = {**dataset.get("defaults", {}), **case.get("setup", {})}
            jobs.append((name, dataset, case, setup))
    return jobs


def simulate(binary, setup):
    done = subprocess.run(command(binary, setup), capture_output=True, text=True, timeout=600)
    if done.returncode != 0:
        raise RuntimeError(done.stderr.strip().splitlines()[0] if done.stderr.strip() else f"exit {done.returncode}")
    return json.loads(done.stdout)


def raw_curves():
    """The fetched raw curves agree with the numbers the case files hold. Returns lines to print and whether all agree."""
    lines, good = [], True
    dataset = json.loads((CASES / "ift-en892-drops.json").read_text())
    for case in dataset["cases"]:
        path = EXTERNAL / "ift-en892" / case["raw_file"]
        if not path.exists():
            lines.append(f"  {case['id']:<16} raw curve not fetched (data/fetch.sh)")
            continue
        filtered = []
        for row in path.read_text(encoding="latin-1").splitlines()[1:]:
            cells = row.split(";")
            try:
                filtered.append(float(cells[3].replace(",", ".")))
            except (IndexError, ValueError):
                continue
        peak, rated = max(filtered), case["ratings"]["impact_force_kN"]
        agree = abs(peak - rated) <= 0.02
        good &= agree
        lines.append(f"  {case['id']:<16} raw curve peaks at {peak:.2f} kN, the report's header says {rated:.2f} kN: "
                     f"{'agrees' if agree else 'DISAGREES'} ({len(filtered)} samples)")
    return lines, good


def main():
    parser = argparse.ArgumentParser(description="Simulate the measured falls in data/cases and compare.")
    parser.add_argument("--bin", default=str(ROOT / "target" / "release" / "whipper"), help="the model's program")
    parser.add_argument("--update", action="store_true", help="write the model's present numbers to the baseline")
    parser.add_argument("--no-baseline", action="store_true", help="compare with the measurements only")
    parser.add_argument("--only", action="append", help="only cases whose name contains this; may be repeated")
    parser.add_argument("--report", help="also write every number to this JSON file")
    options = parser.parse_args()
    if not pathlib.Path(options.bin).exists():
        sys.exit(f"{options.bin} is not there: build it first (cargo build --release)")

    jobs = load(options.only)
    live = [job for job in jobs if job[1].get("status") != "pending"]
    with concurrent.futures.ThreadPoolExecutor() as pool:
        futures = {job[0]: pool.submit(simulate, options.bin, job[3]) for job in live}

    baseline = {} if options.no_baseline or not BASELINE.exists() else json.loads(BASELINE.read_text())
    fresh, report, failures, rows = {}, [], [], []
    counts = {"ok": 0, "off": 0, "pending": 0}
    per_set = {}
    for name, dataset, case, setup in jobs:
        if dataset.get("status") == "pending":
            counts["pending"] += len(case["measured"])
            rows.append((name, "", None, None, None, "pending: " + dataset.get("pending_reason", "")))
            continue
        try:
            out = futures[name].result()
        except Exception as error:  # the model refused the setup, or broke
            failures.append(f"{name}: the model did not simulate it: {error}")
            rows.append((name, "", None, None, None, f"FAILED: {error}"))
            continue
        kept = fresh.setdefault(name, {})
        if out.get("unsettled_steps"):
            kept["unsettled_steps"] = out["unsettled_steps"]
        was = baseline.get(name, {})
        for measured in case["measured"]:
            key, value = label(measured), quantity(out, setup, measured)
            target, tolerance = measured["value"], measured["tolerance"]
            within = abs(value - target) <= tolerance
            kept[key] = {"model": value, "within": within}
            status = "ok" if within else "off"
            counts[status] += 1
            per_set.setdefault(dataset["id"], []).append(abs(value - target) / abs(target) if target else 0.0)
            note = status
            if key in was and not options.update:
                before = was[key]
                if abs(value - before["model"]) > DRIFT * max(1.0, abs(before["model"])):
                    note += f"  CHANGED from {before['model']:.6g}"
                    failures.append(f"{name} {key}: the model gave {before['model']:.6g}, now {value:.6g}")
                if before["within"] and not within:
                    failures.append(f"{name} {key}: was within the measurement's tolerance, now {value:.4g} against {target} ± {tolerance}")
            elif baseline and not options.update and name not in baseline:
                note += "  (new: not in the baseline)"
            rows.append((name, key, value, target, tolerance, note))
            report.append({"case": name, "quantity": key, "model": value, "measured": target, "tolerance": tolerance, "within": within})
        if baseline and not options.update and was.get("unsettled_steps", 0) != kept.get("unsettled_steps", 0):
            failures.append(f"{name}: {kept.get('unsettled_steps', 0)} steps the solver could not settle, {was.get('unsettled_steps', 0)} before")

    width = max(len(row[0]) for row in rows) if rows else 10
    print(f"{'case':<{width}}  {'quantity':<26}{'model':>9}{'measured':>10}{'± tol':>8}{'off by':>9}  ")
    last = None
    for name, key, value, target, tolerance, note in rows:
        shown = name if name != last else ""
        last = name
        if value is None:
            print(f"{shown:<{width}}  {note}")
            continue
        off = (value - target) / target * 100 if target else 0.0
        print(f"{shown:<{width}}  {key:<26}{value:>9.3f}{target:>10.3f}{tolerance:>8.3f}{off:>+8.0f}%  {note}")

    print("\nmean distance from the measurement, by set:")
    for dataset_id, errors in per_set.items():
        print(f"  {dataset_id:<28}{100 * sum(errors) / len(errors):>5.1f} %  over {len(errors)} numbers")
    print(f"\n{counts['ok']} numbers within the measurement's tolerance, {counts['off']} outside it, {counts['pending']} pending")

    if not options.only:
        lines, good = raw_curves()
        print("\nraw curves behind data/cases/ift-en892-drops.json:")
        print("\n".join(lines))
        if not good:
            failures.append("a fetched raw curve disagrees with the numbers in data/cases/ift-en892-drops.json")

    if options.report:
        pathlib.Path(options.report).write_text(json.dumps(report, indent=1) + "\n")
    if options.update:
        if options.only:
            fresh = {**baseline, **fresh}
        BASELINE.write_text(json.dumps(fresh, indent=1, sort_keys=True) + "\n")
        print(f"\nbaseline written: {BASELINE.relative_to(ROOT)}")
        failures = [f for f in failures if "did not simulate" in f or "raw curve" in f]
    elif not baseline and not options.no_baseline:
        failures.append(f"no baseline at {BASELINE.relative_to(ROOT)}: make one with --update")
    elif baseline and not options.only:
        for name in sorted(set(baseline) - set(fresh)):
            failures.append(f"{name}: in the baseline, but no longer simulated")

    if failures:
        print("\nFAILED:")
        for failure in failures:
            print("  " + failure)
        sys.exit(1)
    print("\nno regression" if baseline or options.update else "\ndone (no baseline compared)")


if __name__ == "__main__":
    main()
