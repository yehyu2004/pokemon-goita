# ML experiment reproduction

Run commands from the repository root with Node.js on `PATH`. Outputs are recorded under `ml/runs/logs/`; model and curve files are under `ml/runs/`. The [presentation assets and speaker script](../presentation/) contain the figures and course slides.

The `*.ckpt.json` files are intermediate training checkpoints and are intentionally not committed. The commands below reproduce the experiments; the long training runs are documented but were not rerun while preparing this guide.

## Held-out vs. random and rule

Paired-deal evaluations use the committed linear models and seed base 2,000,000,000. The `eval.js` flags `--a`, `--b`, `--pairs`, `--seed`, and `--workers` are parsed by the script; workers defaults to 8.

Recreate the final 1,000,000-round self-play models first if needed:

```sh
for algo in mc sarsa q; do
  node ml/train.js --algo "$algo" --rounds 1000000 --alpha 0.02 --eps0 0.2 \
    --epsMin 0.02 --opponent self --seed 1 --evalEvery 50000 --evalPairs 2000 \
    --out "ml/runs/${algo}.json" > "ml/runs/logs/${algo}.log"
done
```

Training outputs: [`mc.log`](runs/logs/mc.log), [`sarsa.log`](runs/logs/sarsa.log), and [`q.log`](runs/logs/q.log).

```sh
{
  for algo in mc sarsa q; do
    node ml/eval.js --a "linear:ml/runs/${algo}.json" --b rule --pairs 10000 --seed 2000000000
    node ml/eval.js --a "linear:ml/runs/${algo}.json" --b random --pairs 10000 --seed 2000000000
  done
  node ml/eval.js --a rule --b random --pairs 10000 --seed 2000000000
} > ml/runs/logs/heldout.log
```

Output: [`heldout.log`](runs/logs/heldout.log).

## Round robin: remaining pairings

`heldout.log` and `dqn_final.log` cover 15 of the 21 pairings among random, rule, search, MC control, SARSA, Q-learning, and DQN. This script runs the other six (linear agents against each other, DQN vs. SARSA and Q-learning, search vs. random) with the same seed base; search uses 1,000 paired deals, the rest 10,000.

```sh
sh ml/runs/logs/roundrobin.sh > ml/runs/logs/roundrobin.log
```

Output: [`roundrobin.log`](runs/logs/roundrobin.log).

## Head-to-head vs. search

Here `mc` is the production Monte Carlo search agent. Each seed is played twice with the teams swapped.

```sh
{
  for algo in mc sarsa q; do
    node ml/eval.js --a "linear:ml/runs/${algo}.json" --b mc --pairs 1000 --seed 2000000000
  done
} >> ml/runs/logs/heldout.log
```

Output: [`heldout.log`](runs/logs/heldout.log).

## Learning curves

The plotted early curves use the first 200,000 training rounds of the same 1,000,000-round self-play configuration, evaluated every 2,500 rounds against the rule bot. The training program writes a `.curve.csv` file beside each model output.

```sh
for algo in mc sarsa q; do
  node ml/train.js --algo "$algo" --rounds 1000000 --alpha 0.02 --eps0 0.2 \
    --epsMin 0.02 --opponent self --seed 1 --evalEvery 2500 --evalPairs 2000 \
    --out "ml/runs/early_${algo}.json" > "ml/runs/logs/early_${algo}.log"
done
```

Outputs: [`early_mc.log`](runs/logs/early_mc.log), [`early_sarsa.log`](runs/logs/early_sarsa.log), [`early_q.log`](runs/logs/early_q.log), and the matching `ml/runs/early_*.curve.csv` files. The saved progress logs stop around 230,000–235,000 rounds; the presentation chart uses only the first 200,000.

## Rollout hypothesis

The fixed-sample comparisons test search with rule-bot rollouts against search with the learned MC policy as the rollout policy. The existing batch script also records the full-match comparisons against the rule bot.

```sh
{
  node ml/eval.js --a linear:ml/runs/mc.json --b mcfix:100 --pairs 2000 --workers 4 --seed 2000000000
  node ml/eval.js --a linear:ml/runs/mc.json --b mcrl:100:ml/runs/mc.json --pairs 2000 --workers 4 --seed 2000000000
  node ml/eval.js --a mcfix:100 --b rule --pairs 2000 --workers 4 --seed 2000000000
  node ml/eval.js --a mcrl:100:ml/runs/mc.json --b rule --pairs 2000 --workers 4 --seed 2000000000
  for algo in mc sarsa q; do
    node ml/match.js --a "linear:ml/runs/${algo}.json" --b rule --pairs 1000 --workers 4 --seed 3000000000
  done
} > ml/runs/logs/hyp.log
```

These commands mirror [`hyp.sh`](runs/logs/hyp.sh). Output: [`hyp.log`](runs/logs/hyp.log).

## Feature ablation

`GOITA_ABLATE` supports `memory`, `counts`, and `hand`. Train each SARSA model with the same 1,000,000-round settings, then run the checked-in evaluation batch.

```sh
for group in memory counts hand; do
  GOITA_ABLATE="$group" node ml/train.js --algo sarsa --rounds 1000000 --alpha 0.02 \
    --eps0 0.2 --epsMin 0.02 --opponent self --seed 1 --evalEvery 1000000 \
    --evalPairs 2000 --out "ml/runs/abl_${group}.json" \
    > "ml/runs/logs/abl_${group}.log"
done
{
  for group in memory counts hand; do
    GOITA_ABLATE="$group" node ml/eval.js --a "linear:ml/runs/abl_${group}.json" \
      --b rule --pairs 10000 --workers 3 --seed 2000000000
  done
} > ml/runs/logs/abl_eval.log
```

These commands mirror [`abl_eval.sh`](runs/logs/abl_eval.sh). Outputs: [`abl_eval.log`](runs/logs/abl_eval.log) and the individual [`abl_memory.log`](runs/logs/abl_memory.log), [`abl_counts.log`](runs/logs/abl_counts.log), and [`abl_hand.log`](runs/logs/abl_hand.log). The evaluation uses 10,000 pairs, three workers, and seed base 2,000,000,000.

## Full matches to 150

The `match.js` CLI accepts `--a`, `--b`, `--pairs`, `--workers`, and `--seed`. The rule-bot match runs are included in `hyp.sh`/`hyp.log`. To reproduce the linear-agent results against production search:

```sh
{
  for algo in mc sarsa q; do
    node ml/match.js --a "linear:ml/runs/${algo}.json" --b mc \
      --pairs 500 --workers 4 --seed 3000000000
  done
} > ml/runs/logs/lin_match_mc.log
```

Output: [`lin_match_mc.log`](runs/logs/lin_match_mc.log). DQN full-match commands and results are included in the DQN section and [`dqn_final.log`](runs/logs/dqn_final.log).

## DQN

Train the 79-64-64-1 network for 400,000 self-play rounds, then evaluate the saved model on held-out paired deals and full matches.

```sh
node ml/dqn.js --rounds 400000 --hidden 64,64 --lr 0.0003 --batch 32 \
  --updatesPerRound 4 --replay 100000 --warmup 5000 --targetEvery 2000 \
  --eps0 0.2 --epsMin 0.02 --seed 1 --evalEvery 25000 --evalPairs 2000 \
  --out ml/runs/dqn.json > ml/runs/logs/dqn.log
{
  node ml/eval.js --a dqn:ml/runs/dqn.json --b rule --pairs 10000 --workers 8 --seed 2000000000
  node ml/eval.js --a dqn:ml/runs/dqn.json --b random --pairs 10000 --workers 8 --seed 2000000000
  node ml/eval.js --a dqn:ml/runs/dqn.json --b linear:ml/runs/mc.json --pairs 10000 --workers 8 --seed 2000000000
  node ml/eval.js --a dqn:ml/runs/dqn.json --b mc --pairs 1000 --workers 8 --seed 2000000000
  node ml/match.js --a dqn:ml/runs/dqn.json --b rule --pairs 1000 --workers 8 --seed 3000000000
  node ml/match.js --a dqn:ml/runs/dqn.json --b mc --pairs 500 --workers 8 --seed 3000000000
} > ml/runs/logs/dqn_final.log
```

Outputs: [`dqn.log`](runs/logs/dqn.log) and [`dqn_final.log`](runs/logs/dqn_final.log).

## Five-shi contextual bandit

Build the 10,000-situation table using eight redeal rollouts per situation, then train each policy for 40,000 steps. The `table` mode supports `--n`, `--R`, `--workers`, and `--out`; `train` supports `--algo`, `--steps`, `--eps`, `--alpha`, `--seed`, `--evalEvery`, `--table`, and `--out`.

```sh
node ml/fiveshi.js table --n 10000 --R 8 --workers 8 \
  --out ml/runs/fiveshi_table.json > ml/runs/logs/fiveshi_table.log
for algo in egreedy linucb; do
  for seed in 1 2 3; do
    node ml/fiveshi.js train --algo "$algo" --steps 40000 --eps 0.1 --alpha 1 \
      --seed "$seed" --evalEvery 2500 --table ml/runs/fiveshi_table.json \
      --out "ml/runs/fiveshi_${algo}_s${seed}.json" \
      > "ml/runs/logs/fiveshi_${algo}_s${seed}.log"
  done
done
```

Outputs: [`fiveshi_table.log`](runs/logs/fiveshi_table.log), [`fiveshi_egreedy_s1.log`](runs/logs/fiveshi_egreedy_s1.log), [`fiveshi_egreedy_s2.log`](runs/logs/fiveshi_egreedy_s2.log), [`fiveshi_egreedy_s3.log`](runs/logs/fiveshi_egreedy_s3.log), [`fiveshi_linucb_s1.log`](runs/logs/fiveshi_linucb_s1.log), [`fiveshi_linucb_s2.log`](runs/logs/fiveshi_linucb_s2.log), and [`fiveshi_linucb_s3.log`](runs/logs/fiveshi_linucb_s3.log).

## Paired-deal statistics

Run the paired standard-deviation analysis from the repository root; it uses the SARSA model and 10,000 seed-paired deals starting at 2,000,000,000.

```sh
node ml/paired_stats.js > ml/runs/logs/paired_stats.log
```

Output: [`paired_stats.log`](runs/logs/paired_stats.log).

## Example Q values

The script scans the first 50 seeds from 2,000,000,000 and prints the first qualifying six-tile open/continue situation for seat 0, scoring candidates with the SARSA model.

```sh
node ml/example_q.js > ml/runs/logs/example_q.log
```

Output: [`example_q.log`](runs/logs/example_q.log).

## DQN behaviour vs. the rule bot

Four DQN seats play 5,000 held-out rounds from seed 2,000,000,000. At every decision with more than one legal move, the rule bot is asked for its move in the same state, and both choices are tallied per situation (for example passing a receivable attack, receiving with the King, attacking with a kind nobody else can hold).

```sh
node ml/behavior.js --agent dqn:ml/runs/dqn.json --rounds 5000 > ml/runs/logs/behavior_dqn.log
```

Output: [`behavior_dqn.log`](runs/logs/behavior_dqn.log). Columns are the agent's rate, the rule bot's rate, and the number of times the situation came up.

## Example Monte Carlo search values

Same position as the example Q values. `Math.random` is seeded, the search bot samples 200 deals, and the script prints its mean margin for each legal move next to the SARSA Q value. `server/bot.js` fills `opts.stats` with these means when the caller passes it.

```sh
node ml/example_search.js > ml/runs/logs/example_search.log
```

Output: [`example_search.log`](runs/logs/example_search.log).
