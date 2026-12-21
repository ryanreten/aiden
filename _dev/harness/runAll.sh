#!/bin/bash
NODE="/c/Users/thisi/AppData/Local/node-portable/node-v26.13.1-win-x64/node.exe"
cd /c/Users/thisi/.claude/jobs/9fc45d8a/tmp/harness
rm -f rg2_done.txt rg2_summary.txt
for t in tilesTest tilesTest2 lootTest lagTest botsTest walkTest buildTest moveJitterTest lobbyRoamTest renderCheck netTest arcTest netLoad; do
  timeout 420 "$NODE" $t.mjs > rg2_$t.out 2> rg2_$t.err
  code=$?
  echo "$t exit=$code pass=$(grep -c '^PASS' rg2_$t.out) fail=$(grep -c '^FAIL' rg2_$t.out) $(tail -1 rg2_$t.out)" >> rg2_summary.txt
done
echo done > rg2_done.txt
