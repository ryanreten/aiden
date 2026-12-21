#!/bin/bash
# Round 5 agent S: regression run, one test process at a time.
cd /c/Users/thisi/.claude/jobs/9fc45d8a/tmp/harness
NODE="/c/Users/thisi/AppData/Local/node-portable/node-v26.13.1-win-x64/node.exe"
for t in "$@"; do
  timeout 560 "$NODE" $t.mjs > reg5S_$t.out 2> reg5S_$t.err
  echo "$t exit $? : $(tail -n 1 reg5S_$t.out)" >> reg5S_summary.txt
done
echo ALLDONE >> reg5S_summary.txt
