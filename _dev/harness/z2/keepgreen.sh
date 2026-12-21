#!/bin/bash
NODE="/c/Users/thisi/AppData/Local/node-portable/node-v26.13.1-win-x64/node.exe"
cd /c/Users/thisi/Downloads/PROjects/aidens-birthday-royale/_dev/harness
rm -f z2/kg_summary.txt
run() { name=$1; shift; timeout 600 "$NODE" --import ./register.mjs "$@" > z2/kg_$name.out 2> z2/kg_$name.err; code=$?; echo "$name exit=$code pass=$(grep -c '^PASS' z2/kg_$name.out) fail=$(grep -c '^FAIL' z2/kg_$name.out) | $(tail -1 z2/kg_$name.out | cut -c1-120)" >> z2/kg_summary.txt; }

run cameraStab cameraStab.mjs 3981
run runAroundTest runAroundTest.mjs 3740
run gliderTest gliderTest.mjs
run featuresTest featuresTest.mjs
run clientTiles clientTiles.mjs 3983

run jitterDeterministic jitterDeterministic.mjs 3985
echo done >> z2/kg_summary.txt
