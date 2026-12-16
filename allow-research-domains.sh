#!/bin/sh
# Run this on the HOST (not inside the sandbox):
#
#     sh allow-research-domains.sh
#
# It lets the sandbox "fall-simulator", and only that one, read the sites below.
# They hold measured fall data with climbers and belayers of different weight,
# to compare the model against. Nothing else is opened.
#
# To take the rules away again afterwards:
#
#     sh allow-research-domains.sh remove
set -e

SANDBOX=fall-simulator

# One site per line, with what it is wanted for.
DOMAINS="
assets.bergundsteigen.com
www.bergundsteigen.com
pages.physics.ua.edu
journaljerr.com
doi.org
magazin.alpenverein.de
www.alpenverein.de
www.petzl.com
people.bath.ac.uk
staff.weber.edu
edelrid.com
"
# assets./www.bergundsteigen.com  bergundsteigen 132 (2025): DAV safety research and Uni Bayreuth,
#                                 drop tests with the falling mass raised in 5 kg steps; force on
#                                 the climber, pull on the belayer, anchor load, belayer lift
# pages.physics.ua.edu            Schad, "Safety Analysis of Sport Climbing Falls": real lead falls
#                                 with the belayer's mass varied from 80 % to 130 % of the climber's
# journaljerr.com, doi.org        the published version of that study (doi 10.9734/jerr/2023/v24i2800)
# magazin./www.alpenverein.de     DAV Panorama 6/2016 "Gewichtsunterschied beim Sichern" and the
#                                 2025 brake-assistant study
# www.petzl.com                   "Forces at work in a real fall" (the 80 kg / 80 kg reference)
# people.bath.ac.uk               multipitchclimbing.com physics chapter (collects measured forces)
# staff.weber.edu                 fixed-point belay study with load cells on climber, belayer, anchor
# edelrid.com                     Ohm / Ohmega test descriptions (weight difference, lift)

LIST=$(echo $DOMAINS | tr ' ' ',')

if [ "$1" = "remove" ]; then
    for d in $DOMAINS; do
        sbx policy rm network --sandbox "$SANDBOX" --resource "$d" || true
    done
else
    sbx policy allow network --sandbox "$SANDBOX" "$LIST"
fi

echo
echo "Rules for $SANDBOX now:"
sbx policy ls "$SANDBOX"
