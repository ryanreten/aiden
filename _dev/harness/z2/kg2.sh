#!/bin/bash
NODE="/c/Users/thisi/AppData/Local/node-portable/node-v26.13.1-win-x64/node.exe"
cd /c/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/harness
rm -f z2/kg2_summary.txt
run() { name=$1; shift; timeout 600 "$NODE" --import ./register.mjs "$@" > z2/kg2_$name.out 2> z2/kg2_$name.err; code=$?; echo "$name exit=$code pass=$(grep -c '^PASS' z2/kg2_$name.out) fail=$(grep -c '^FAIL' z2/kg2_$name.out) | $(tail -1 z2/kg2_$name.out | cut -c1-100)" >> z2/kg2_summary.txt; }
run heroGlbTest heroGlbTest.mjs
run cameraStab cameraStab.mjs 3991
run runAroundTest runAroundTest.mjs 3740
run gliderTest gliderTest.mjs
run featuresTest featuresTest.mjs
run clientTiles clientTiles.mjs 3993
run arenaVisualsTest arenaVisualsTest.mjs
run jitterDeterministic jitterDeterministic.mjs 3995
echo done >> z2/kg2_summary.txt
