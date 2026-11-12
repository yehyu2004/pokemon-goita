#!/bin/sh
# Pairings missing from heldout.log and dqn_final.log, to complete the 7-agent round robin.
# Run from the repository root: sh ml/runs/logs/roundrobin.sh > ml/runs/logs/roundrobin.log
set -e
L=linear:ml/runs
D=dqn:ml/runs/dqn.json
S=2000000000
node ml/eval.js --a $L/sarsa.json --b $L/mc.json --pairs 10000 --seed $S
node ml/eval.js --a $L/q.json --b $L/mc.json --pairs 10000 --seed $S
node ml/eval.js --a $L/q.json --b $L/sarsa.json --pairs 10000 --seed $S
node ml/eval.js --a $D --b $L/sarsa.json --pairs 10000 --seed $S
node ml/eval.js --a $D --b $L/q.json --pairs 10000 --seed $S
node ml/eval.js --a mc --b random --pairs 1000 --seed $S
