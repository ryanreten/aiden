#!/bin/bash
# Linux gate (the .ps1 gates are Windows only). usage: _dev/cloud/gate.sh <work dir> [name-regex]
# Copies the project to <work dir>/aidens-birthday-royale (the suites match that folder name), rewrites the hard-coded Windows path in the COPY, runs the suites 3 at a time, re-runs failures alone.
SRC=$(cd "$(dirname "$0")/../.." && pwd); W=$1; F=${2:-.}; G=$W/aidens-birthday-royale; O=$W/out; mkdir -p $O $G
tar -C $SRC --exclude=.git -cf - . | tar -C $G -xf -
cd $G/_dev/harness
grep -rlE "C:[\\\\/]+Users" --include=*.mjs --include=*.cjs . | xargs sed -i -E "s#file:///C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale#file://$G#g; s#C:/Users/thisi/Downloads/PROjects/aidens-birthday-royale#$G#g"
run(){ IFS='|' read -r n x e to a <<<"$1"; r=""; [ $x = R ] && r="--import ./sessShim.mjs --import ./register.mjs"; t0=$SECONDS
timeout $to node $r $a > $O/$n.txt 2> $O/$n.err; c=$?; p=$(grep -cE '^\s*PASS' $O/$n.txt); f=$(grep -cE '^\s*FAIL' $O/$n.txt)
s=ok; { [ $f -gt 0 ] || [ $p -lt $e ]; } && s=BAD; printf '%-4s %-13s pass %3s/%3s fail %s exit %s (%ss)\n' $s $n $p $e $f $c $((SECONDS-t0)); }
export -f run; export O
cat > $O/list <<L
difficulty|S|39|600|difficultyTest.mjs
runAround|R|44|420|runAroundTest.mjs 3740
walkTest|S|3|420|walkTest.mjs
awards|S|69|420|awardsTest.mjs
tilesTest2|S|30|420|tilesTest2.mjs
buildClient|R|54|420|buildClientTest.mjs 3745
editClient|R|82|420|editClientTest.mjs 3754
dropTest|R|34|420|dropTest.mjs 3807
tilesTest|S|37|300|tilesTest.mjs
botsTest|S|23|300|botsTest.mjs
buildTest|S|46|300|buildTest.mjs
moveJitter|S|13|300|moveJitterTest.mjs
heroGlb|R|67|300|heroGlbTest.mjs
features|R|156|300|featuresTest.mjs 3860
cameraStab|R|15|300|cameraStab.mjs 3861
jitterDet|R|7|300|jitterDeterministic.mjs 3862
clientTiles|R|37|300|clientTiles.mjs 3596
glider|R|12|300|gliderTest.mjs 3598
clientNet|R|39|300|clientNetTest.mjs 3750
y2Perf|R|29|300|y2PerfTest.mjs
reconnect|S|64|300|reconnectTest.mjs
netResume|R|22|300|netResumeTest.mjs 3957
edit|S|46|300|editTest.mjs
orderCheck|S|6|240|orderCheck.mjs
lootTest|S|21|180|lootTest.mjs
lagTest|S|11|180|lagTest.mjs
lobbyRoam|S|16|180|lobbyRoamTest.mjs
arcLos|S|9|180|arcLosTest.mjs
arenaVisuals|R|55|180|arenaVisualsTest.mjs
gfxAFx|R|11|180|gfxAFxTest.mjs
governor|R|55|120|governorTest.mjs
L
[ -f miniTest.mjs ] && echo 'mini|S|32|300|miniTest.mjs' >> $O/list
echo 'gunFeel|S|29|60|gunFeelTest.mjs' >> $O/list
[ -f landmarkTest.mjs ] && echo 'landmark|R|28|300|landmarkTest.mjs' >> $O/list
grep -E "$F" $O/list | tr '\n' '\0' | xargs -0 -P 3 -I{} bash -c 'run "$1"' _ {} | tee $O/SUMMARY
echo "--- re-run alone"; grep ^BAD $O/SUMMARY | awk '{print $2}' | while read n; do run "$(grep "^$n|" $O/list)"; done | tee $O/RERUN
echo DONE ${SECONDS}s
