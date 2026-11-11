# Extra experiments (verified tool output)
## Hypothesis test (fixed 100 samples, no time limit; 2000 paired deals seed 2e9)
- linear MC-control vs search(rule rollouts, mcfix:100): +4.14 ± 0.85, round win 59.4%
- linear MC-control vs search(RL rollouts mc.json, mcrl:100): -4.76 ± 0.76, round win 46.8%
## Ablation (SARSA 1M rounds, eval 10000 pairs vs rule seed 2e9); full SARSA = +10.75 ± 0.34
- no card memory (unseen=0): +4.64 ± 0.36, 56.6%
- no opponent/partner hand sizes: +8.53 ± 0.36, 62.7%
- no hand-composition features: +0.25 ± 0.35, 52.9%
## DQN (MLP [79,64,64,1], replay 100k, target every 2000 updates, Adam 3e-4, batch 32, 4 upd/round), monitor seeds 1e9, 2000 pairs vs rule
- 25k rounds: +14.02 ± 0.84 ; 50k: +13.63 ± 0.87
- 75k: +15.60 ± 0.86 ; 100k: +16.38 ± 0.84
## Hypothesis sanity vs rule (2000 pairs seed 2e9)
- mcfix:100 vs rule: +10.12 ± 0.78, 61.2%
- mcrl:100 vs rule: +13.62 ± 0.84, 65.2%
## Full matches to 150 vs rule (1000 pairs = 2000 matches, seed 3e9), 7.2 rounds/match
- MC control 86.8% ± 1.8 ; SARSA 86.1% ± 1.8 ; Q-learning 86.3% ± 1.8
## DQN monitor: 125k +14.77 ± 0.85 ; 150k +14.48 ± 0.84
## Full matches MC-control vs production search (mc, 400ms), 500 pairs=1000 matches seed 3e9, 4 workers while DQN training
- 71.2% ± 2.9, 7.2 rounds/match
## DQN monitor: 175k +15.30 ; 200k +16.01 ± 0.85 ; 225k +16.05 ± 0.87
## DQN final (400k rounds, 6206s train), held-out seed 2e9
- 250k +15.73; 275k +16.34; 300k +17.23; 325k +15.50; 350k +17.01; 375k +15.94; 400k +17.00 (monitor)
- vs rule 10000 pairs: +16.43 ± 0.38, 69.9%
- vs random 10000 pairs: +30.07 ± 0.31, 89.4%
- vs linear MC-control 10000 pairs: +5.37 ± 0.37, 55.1%
- DQN vs production search 1000 pairs: +10.28 ± 1.22, 65.0%
- DQN full matches vs rule 2000 matches: 94.0% ± 1.2, 6.1 rounds/match
- DQN full matches vs production search, 1000 matches (500 pairs, 8 workers idle): 81.0% ± 2.5, 6.5 rounds/match
- linear MC-control vs search full matches, 8 workers idle: 70.9% ± 2.8, 7.2 rounds/match (used on slide)
- linear SARSA vs search full matches: 67.8% ± 3.1, 7.3 rounds/match
- linear Q vs search full matches: 64.7% ± 3.1, 7.4 rounds/match

## Five-shi contextual bandit
Final training summaries:
- `fiveshi_egreedy_s1.log`: `[egreedy] step 40000 vsContinue 14.645 ± 0.684 redeal 82.1%`
- `fiveshi_egreedy_s1.log`: `saved ml/runs/fiveshi_egreedy_s1.json; redeal pulls 32262/40000`
- `fiveshi_egreedy_s2.log`: `[egreedy] step 40000 vsContinue 14.717 ± 0.677 redeal 80.5%`
- `fiveshi_egreedy_s2.log`: `saved ml/runs/fiveshi_egreedy_s2.json; redeal pulls 30833/40000`
- `fiveshi_egreedy_s3.log`: `[egreedy] step 40000 vsContinue 14.838 ± 0.677 redeal 80.8%`
- `fiveshi_egreedy_s3.log`: `saved ml/runs/fiveshi_egreedy_s3.json; redeal pulls 31305/40000`
- `fiveshi_linucb_s1.log`: `[linucb] step 40000 vsContinue 14.979 ± 0.699 redeal 86.5%`
- `fiveshi_linucb_s1.log`: `saved ml/runs/fiveshi_linucb_s1.json; redeal pulls 34257/40000`
- `fiveshi_linucb_s2.log`: `[linucb] step 40000 vsContinue 15.093 ± 0.693 redeal 85.1%`
- `fiveshi_linucb_s2.log`: `saved ml/runs/fiveshi_linucb_s2.json; redeal pulls 33196/40000`
- `fiveshi_linucb_s3.log`: `[linucb] step 40000 vsContinue 15.062 ± 0.697 redeal 86.1%`
- `fiveshi_linucb_s3.log`: `saved ml/runs/fiveshi_linucb_s3.json; redeal pulls 33757/40000`

`fiveshi_table.log`:
- `always continue    value -13.01  vsContinue 0.00 ± 0.00  redeal 0.0%`
- `always redeal      value 0.03  vsContinue 13.04 ± 0.78  redeal 100.0%`
- `legacy rule        value -11.65  vsContinue 1.35 ± 0.24  redeal 7.1%`
- `production search  value 0.24  vsContinue 13.24 ± 0.61  redeal 64.7%`
- `saved ml/runs/fiveshi_table.json (10000 situations, 152.406s)`

## Paired-deal statistics / example Q
- `paired_stats.log`: `{"N":10000,"singleMean":10.7485,"singleSD":30.682597980628564,"unpairedSE_2N":0.21695873096523127,"pairAvgSD":17.526350591224112,"pairedSE":0.17526350591224113,"varianceRatio":0.6525724364976143}`; `1.96 × pairedSE ≈ 0.34`.
- `example_q.log`: (down shi, up hi) `+1.42099`; (shi, shi) `−0.47926`; (ba, hi) `−2.36765`; (ou, ba) `−16.19234`.
