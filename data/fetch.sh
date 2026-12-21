#!/usr/bin/env bash
# Download measured data that is public but has no licence that lets this
# repository hold a copy. It goes to data/external/, which git ignores.
#
#     data/fetch.sh
#
# tests/e2e/validate.py uses these files where they are and says so where
# they are not.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p external/ift-en892

# Four EN 892 drop tests, force and position every 0.5 ms. IFT Stuttgart
# gave them to github.com/M-FF-M/climbing-fall-simulation; that repository's
# MIT licence covers its code, not these files.
# Pinned to the commit the case file's numbers were taken at.
COMMIT=daa3fccfe611cb86c46ad863b7d97453d380a959
BASE=https://raw.githubusercontent.com/M-FF-M/climbing-fall-simulation/$COMMIT/measurements
FILES=(
  "1_Report_EN892_Einfachseil_d9,2mm.csv"
  "2_Report_EN892_Einfachseil_d8,7mm.csv"
  "3_Report_EN892_Einfachseil_d9,8mm.csv"
  "4_Report_EN892_Einfachseil_d8,9mm.csv"
)
for file in "${FILES[@]}"; do
  curl -fsSL -o "external/ift-en892/$file" "$BASE/${file//,/%2C}"
  echo "external/ift-en892/$file"
done
