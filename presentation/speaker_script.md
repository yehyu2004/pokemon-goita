# Speaker script: Learning to Play Goita with Reinforcement Learning

Target: about 12.5 min talk + 4.5 min Q&A (17 min total). The last five slides are backup for Q&A.

## Slide 1: Title

(about 30 s)
Hi everyone, I'm Betty. My project is about teaching a computer to play Goita, a Japanese card game, using reinforcement learning.
Goita is a 4-player team game where you cannot see the other players' hands, so it is a step up from the fully observable games we used in class.
I will compare three RL methods from the course against a Monte Carlo search bot.

## Slide 2: I built an online Goita game

(about 45 s)
This is a game I built myself. You can play it online with friends in the browser or inside Discord, and CPU players fill empty seats. The QR code opens the game, so you can try it right now. The CPU there is the Monte Carlo search bot, not the RL agent.
On every move the CPU imagines many possible hidden hands, simulates the rest of the round, and picks the best average move. It plays well, but it never learns.
So my question was: if an agent learns only from playing against itself, can it beat this CPU?

## Slide 3: Goita rules

(about 45 s)
Four players in two teams, partners sit across. Everyone gets 8 of the 32 tiles, and nobody sees anyone else's hand.
To attack, you place one tile face-down and one face-up. The others answer with the same kind, or pass.
The first player to empty their hand wins the round, and their team scores the last tile. The bottom row shows the points of each kind.
For RL this is interesting: hidden information, a teammate, and a reward only at the end.

## Slide 4: RL formulation

(about 45 s)
One episode is one round, about 16 decisions.
The state is only what the acting player can see: their own hand, their own face-down tiles, all face-up tiles, and how many tiles each player has left. So the agent has the same information as a human.
The actions are the legal moves: attack, receive, or pass.
The reward is zero during the round, and at the end it is my team's points minus the other team's points, with no discounting.

## Slide 5: Linear action-value function

(about 45 s)
Hidden hands make almost every state unique, so a Q table would never generalize. I use linear function approximation from the lectures: Q is a weight vector times a feature vector.
The binary features describe the move, my hand after the move, how many tiles each player has left, and how many tiles of each kind are still unseen, which is card counting. They are hashed into about one million weights.
All four seats share the weights, so the agent plays against copies of itself, with epsilon-greedy exploration.

## Slide 6: How the agent picks a move

(about 1 min)
Here is what the agent actually does on one move. This is a real position from a test deal, using the SARSA model. It is my turn to attack, and my hand is three Pidgeys, a Ponyta, a Charizard, and Mewtwo, the King.
There are 10 legal pairs of a face-down tile and a face-up tile. For each one, the agent builds the feature vector and computes Q, which is its predicted final point margin for the round.
It plays the highest one: Pidgey face-down and Charizard face-up, at plus 1.4. The moves that hide Mewtwo face-down get the lowest values, from minus 9 to minus 16, so the model values keeping the King.
There is no search and no simulation at play time. Training only changed the weights w.

## Slide 7: Three RL algorithms from the course

(about 1 min)
I trained three algorithms from lectures 10 and 11. They share the same update rule and only differ in the target.
Monte Carlo control waits until the round is over and uses the actual final margin. It is unbiased but noisy.
SARSA uses the Q value of the next action the player actually takes, so it is on-policy. Q-learning uses the best next action, so it is off-policy.
Here, s-prime means the same player's next decision, because other players act in between.
Each one was trained for one million self-play rounds, which takes less than a minute and a half on one CPU core.

## Slide 8: Baselines and evaluation

(about 30 s)
I compare against three opponents. A random player as a floor. A rule-based bot with a few hand-written rules, for example attack with your most common kind and save the King.
And the Monte Carlo search bot my game uses now. On each move it samples hidden hands that fit what it can see, up to 200 deals or 400 milliseconds, plays every candidate move to the end of the round with the rule-based bot, and keeps the best average.
The next slide explains why we can trust the numbers.

## Slide 9: Sample sizes and confidence intervals

(about 45 s)
How do we know these differences are real? One round is very noisy: the standard deviation is about 31 points, while the average difference is about 11.
So I play every deal twice with the teams swapped and average the pair. This removes much of the card luck: 35% less variance.
Against random and the rule-based bot I used 10,000 deals, 20,000 rounds. The Monte Carlo search bot is slow, so 1,000 deals. Even the smallest result, plus 3.08, has an interval from 1.9 to 4.3, which does not include zero. All test deals are different from the training deals.

## Slide 10: Passes the rule-based bot in 5k rounds

(about 1 min)
This is the learning curve, measured against the rule-based bot every 2,500 rounds.
With untrained weights the agent loses about 38 points per round. It overtakes the rule-based bot within five thousand rounds. SARSA and Q-learning level off around plus 10 to plus 11 points per round by about twenty thousand rounds, and the rest of training up to one million rounds stays roughly flat.
Monte Carlo control is lower and noisier early on, which matches what we learned: the Monte Carlo target has higher variance than the TD targets. By the end of training it reaches the same level.

## Slide 11: RL beats Monte Carlo search head-to-head

(about 1 min)
Against the rule-based bot, the RL agents and the Monte Carlo search bot score about the same, plus 10 to 11 points per round. So the real test is to make them play each other.
This is the main result. When the RL agents play directly against the Monte Carlo search bot, all three win, by about 3 to 5 points per round and about 59 to 60 percent of rounds. None of the confidence intervals include zero.
Monte Carlo control and SARSA are slightly ahead of Q-learning, but their intervals overlap, so I would not claim one is better than the other.
And the RL agent is much cheaper at play time: one dot product per move, while the Monte Carlo search bot simulates up to 200 deals per move.

## Slide 12: Search loses: rollouts assume rule-based play

(about 1 min)
Why does RL beat the Monte Carlo search bot? My hypothesis was that the Monte Carlo search bot simulates the future as if every player were the rule-based bot. That guess is right against the rule-based bot, but wrong against the RL agent.
To test it, I fixed the Monte Carlo search bot to 100 sampled deals per move and changed only one thing: the policy it uses to simulate the rest of the round.
With rule-based bot rollouts, the RL agent still wins by about 4 points per round. With RL rollouts, the result flips: the Monte Carlo search bot now wins by about 4.8. It also gets stronger against the rule-based bot, from plus 10.1 to plus 13.6.
So the Monte Carlo search bot was losing mainly because it modeled the other players wrongly. Search plus a learned policy is the strongest player I have, which is the same idea as AlphaGo.

## Slide 13: 65 to 71% match wins vs Monte Carlo search

(about 1 min)
So far I measured points per round. But players care about winning the match, which ends when a team reaches 150 points. So I also played full matches, again with each deal played twice and teams swapped.
Against the rule-based bot, all three linear agents win about 86 percent of matches. Against the Monte Carlo search bot, the linear agents win 65 to 71 percent of matches.
A margin of 3 to 5 points per round looks small, but a match lasts about 7 rounds, so it adds up to a clear match advantage.
The last row is the deep Q-network, which I explain next.

## Slide 14: DQN: +16.4 vs the rule-based bot

(about 45 s)
Deep learning is not part of this course, so this is an extension. I replaced the linear model with a small neural network: 79 inputs, two hidden layers of 64 units, and one Q value output. It is trained with Q-learning, a replay buffer, and a target network, like the Atari DQN.
It passes the best linear model within 25 thousand rounds. On held-out deals it wins by 16.4 points per round against the rule-based bot, 10.3 against the Monte Carlo search bot, and 5.4 against the linear agent.
The cost: about 100 minutes of training instead of 85 seconds, and it is harder to explain.

## Slide 15: DQN counts cards and saves the King

(about 40 s)
What did the network actually learn? I let four DQN players play 5,000 rounds, and at every decision I asked the rule-based bot what it would do in the same state. They choose the same move only 49 percent of the time.
First, card counting: when DQN holds a kind that nobody else can still have, it attacks with it 87 percent of the time, because only a King can stop it. The rule-based bot does that 31 percent of the time.
Second, it saves the King: when only the King can receive, DQN uses it 42 percent of the time. The rule-based bot always does.
Third, it does not receive everything. It passes 28 percent of the opponent attacks it could take, but when that opponent has two tiles left, it blocks 95 percent of the time.
These numbers are measured. The reasons are my reading of them.

## Slide 16: Learning the redeal choice: a bandit

(about 40 s)
One decision the play agents never learned: when my partner holds five Pawns, I choose to continue or to redeal. This is a contextual bandit with two arms. The context is my own hand and the dealer seat, and the reward is the round margin.
Continuing loses about 13 points on average, so redealing is usually right. The Monte Carlo search bot is no better than always redealing.
LinUCB, trained on 40 thousand draws, beats the Monte Carlo search bot by 1.8 points per decision in a paired test. It learned a simple rule: continue when I hold the King.

## Slide 17: All results against their baselines

(about 30 s)
Here is everything on one picture. Each bar is how many points a player gains over a baseline, which is zero.
Against the rule-based bot, the linear agents gain about 11 points per round, the same as the Monte Carlo search bot, and DQN gains 16.
Against the Monte Carlo search bot, which is the CPU in my game, the linear agents gain 3 to 5 points per round, and DQN gains 10.
For the five-Pawn choice, LinUCB gains 15 points per decision over always continuing, a bit more than the Monte Carlo search bot's 13.

## Slide 18: Conclusion

(about 45 s)
To conclude: a simple linear Q function trained by self-play learns Goita quickly, and all three methods from the course beat the Monte Carlo search bot my game uses, both per round and in full matches.
The rollout experiment shows why: the Monte Carlo search bot assumes everyone plays like the rule-based bot. Giving it the RL policy makes it the strongest player.
The DQN extension is stronger still, at a much higher training cost.
Limitations: the features are hand-made, the bandit only sees my own hand, and I have not tested against human players.
The QR code opens the game, and the code is on GitHub. Thank you, I am happy to take questions.

## Slide 19: RL ties Monte Carlo search vs rule-based bot

(backup, only if asked)
Here are the final numbers on deals the agents never saw. The numbers are average team margins in points per round, and plus or minus is the 95% confidence interval.
Against the random player, the RL agents and the Monte Carlo search bot all win by about 24 to 26 points per round, better than the rule-based bot's 18.
Against the rule-based bot, all three RL agents win by about 10 to 11 points per round, and about two thirds of the rounds. That is the same level as the Monte Carlo search bot, which gets plus 10.7.
So against this opponent, learning and search are equally strong. The real test is to make them play each other.

## Slide 20: Hand shape features carry most of the skill

(backup, only if asked)
Next, which information does the agent actually use? I removed one group of features at a time, retrained SARSA for one million rounds, and tested against the rule-based bot.
The hand shape features describe what my hand looks like after the move. Without them, the agent drops from plus 10.8 to almost zero, so they carry most of the skill.
Card memory, meaning how many tiles of each kind are still unseen, is worth about half of the gain: without it the agent gets only plus 4.6.
The number of tiles each other player has left helps a little, about 2 points per round.

## Slide 21: Every agent against every other

(backup, only if asked)
This is every pairing. Each number is the row agent's average margin per round against the column agent.
The three linear agents are within 1.5 points of each other, and SARSA against Monte Carlo control is minus 0.3 plus or minus 0.3, so I cannot rank them.
DQN beats every other agent, by 5 to 6 points against the linear agents and 10 against the Monte Carlo search bot.

## Slide 22: How Monte Carlo search picks a move

(backup, only if asked)
This is how the game CPU decides. It sees only its own hand and the face-up tiles. It deals the unseen tiles to the other three players at random, tries every legal move, and finishes the round with every player following the rule-based bot. It repeats this for up to 200 random deals and plays the move with the best average margin.
The table is the same position as slide 6. The search prefers Ponyta face-down and Pidgey face-up, while the linear agent prefers Pidgey and Charizard. Both put the moves that hide the King last.
It does not learn: the next game it starts from zero again.

## Slide 23: What each algorithm uses as its target

(backup, only if asked)
This shows where each algorithm reads its target on one round. The other players act between my move and my next move.
Monte Carlo control waits until the round ends and uses the final margin G for every move I made.
SARSA updates at my next move, using the Q value of the move I actually play there. Q-learning also updates at my next move, but uses the highest Q value among my legal moves.
For my last move of the round, all three use G.
