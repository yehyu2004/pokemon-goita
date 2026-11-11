set -e
export PATH=~/node22/bin:$PATH
cd /home/ubuntu/repos/pokemon-goita
E="node ml/eval.js --pairs 2000 --workers 4 --seed 2000000000"
$E --a linear:ml/runs/mc.json --b mcfix:100
$E --a linear:ml/runs/mc.json --b mcrl:100:ml/runs/mc.json
$E --a mcfix:100 --b rule
$E --a mcrl:100:ml/runs/mc.json --b rule
M="node ml/match.js --pairs 1000 --workers 4 --seed 3000000000"
for a in mc sarsa q; do $M --a linear:ml/runs/$a.json --b rule; done
