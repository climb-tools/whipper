#!/usr/bin/env python3
"""How far is the model from the measured falls for other coefficients?

Simulates every lead fall of data/cases/ for each combination of the
coefficients given and prints, set by set, how far the model is: the root
mean square of (model - measured) / tolerance, and the mean difference of
the forces in percent and of the lengths in metres. This is the tool the
engine's coefficients were chosen with; it changes nothing.

    python3 tests/e2e/calibrate.py                         # the engine as it is
    python3 tests/e2e/calibrate.py --friction 0.14,0.17,0.20 --exponent 0.22,0.3333
    python3 tests/e2e/calibrate.py --body-stiffness 6,8,10 --body-damping 400,800

--friction         carabiner friction at 2 kN (sets that state their own keep it)
--exponent         how fast friction falls with the load
--body-stiffness   a person's give, kN/m
--body-damping     a person's give, N s/m
--dt               time step in s (default 5e-4, the page's; the engine's gate uses 1e-4)
--only WORD        only the cases whose name has WORD
"""

import argparse
import importlib.util
import itertools
import math
import pathlib
import subprocess
import json
from concurrent.futures import ThreadPoolExecutor

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
spec = importlib.util.spec_from_file_location("validate", HERE / "validate.py")
validate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(validate)


def numbers(text):
    return [float(x) for x in text.split(",")] if text else [None]


def simulate(binary, setup, coefficients, dt):
    friction, exponent, stiffness, damping = coefficients
    setup = dict(setup, dt_s=dt)
    if friction is not None and "friction" not in setup:
        setup["friction"] = friction
    if exponent is not None:
        setup["friction_exponent"] = exponent
    extra = []
    if stiffness is not None or damping is not None:
        if not setup.get("rigid"):
            extra = ["--body", f"{8.0 if stiffness is None else stiffness},{800.0 if damping is None else damping}"]
    done = subprocess.run(validate.command(binary, setup) + extra, capture_output=True, text=True, timeout=600)
    if done.returncode != 0:
        raise RuntimeError(done.stderr.strip()[:200])
    return json.loads(done.stdout)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    for flag in ("--friction", "--exponent", "--body-stiffness", "--body-damping"):
        parser.add_argument(flag, default="")
    parser.add_argument("--dt", type=float, default=5e-4)
    parser.add_argument("--only", action="append", default=[])
    parser.add_argument("--rows", action="store_true", help="every number, not only the sets")
    args = parser.parse_args()
    binary = ROOT / "target/release/whipper"
    jobs = [j for j in validate.load(args.only) if j[3].get("model") == "lead" and j[1].get("status") != "pending" and j[2].get("status") != "pending"]
    grid = list(itertools.product(numbers(args.friction), numbers(args.exponent), numbers(args.body_stiffness), numbers(args.body_damping)))
    sets = sorted({j[1]["id"] for j in jobs})
    short = [s.split("-")[0] + ("-rigid" if "rigid" in s else "") for s in sets]
    print("for each set: rms of (model - measured) / tolerance | forces, mean % | lengths, mean m")
    print(f"{'friction':>8} {'expon.':>6} {'body k':>6} {'body c':>6}  " + "  ".join(f"{s:^22}" for s in short) + "    all")
    with ThreadPoolExecutor(max_workers=8) as pool:
        for coefficients in grid:
            outs = list(pool.map(lambda j: simulate(binary, j[3], coefficients, args.dt), jobs))
            per = {s: {"z": [], "force": [], "length": []} for s in sets}
            for (name, dataset, case, setup), out in zip(jobs, outs):
                for measured in case["measured"]:
                    if measured.get("status") == "pending":
                        continue
                    value = validate.quantity(out, setup, measured)
                    bucket = per[dataset["id"]]
                    bucket["z"].append((value - measured["value"]) / measured["tolerance"])
                    if measured["quantity"].endswith("_kN"):
                        bucket["force"].append(100 * (value / measured["value"] - 1))
                    elif measured["quantity"].endswith("_m"):
                        bucket["length"].append(value - measured["value"])
                    if args.rows:
                        print(f"    {name:<50} {validate.label(measured):<26} {value:8.3f} {measured['value']:8.3f}")
            mean = lambda xs: sum(xs) / len(xs) if xs else float("nan")
            rms = lambda xs: math.sqrt(mean([x * x for x in xs])) if xs else float("nan")
            cells = [f"{rms(per[s]['z']):5.2f} |{mean(per[s]['force']):+6.1f} |{mean(per[s]['length']):+6.2f}" for s in sets]
            everything = [z for s in sets for z in per[s]["z"]]
            shown = ["" if c is None else f"{c:g}" for c in coefficients]
            print(f"{shown[0]:>8} {shown[1]:>6} {shown[2]:>6} {shown[3]:>6}  " + "  ".join(f"{c:^22}" for c in cells) + f"  {rms(everything):5.2f}")


if __name__ == "__main__":
    main()
