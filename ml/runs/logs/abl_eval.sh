export PATH=~/node22/bin:$PATH
cd /home/ubuntu/repos/pokemon-goita
for g in memory counts hand; do GOITA_ABLATE=$g node ml/eval.js --a linear:ml/runs/abl_$g.json --b rule --pairs 10000 --workers 3 --seed 2000000000; done
