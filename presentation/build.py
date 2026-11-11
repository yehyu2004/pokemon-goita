import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR
from pptx.enum.text import PP_ALIGN
HERE=os.path.dirname(os.path.abspath(__file__))
SPRITE=lambda n: os.path.join(HERE,'..','public','sprites',n+'.png')
IMG=lambda n: os.path.join(HERE,n)
INK=RGBColor(0x3A,0x2E,0x24); ACC=RGBColor(0xD9,0x4F,0x3D); BLUE=RGBColor(0x2F,0x6F,0xB3)
BG=RGBColor(0xFB,0xF6,0xEC); MUTE=RGBColor(0x80,0x74,0x68); RULE=RGBColor(0xCF,0xC0,0xA8)
prs=Presentation(); prs.slide_width=Inches(13.333); prs.slide_height=Inches(7.5)
BL=prs.slide_layouts[6]
BIG={12:15,13:16,14:18,15:18,16:19,18:22,19:22,20:26,22:28,32:36}
Z=lambda n:BIG.get(n,n)
def tb(s,x,y,w,h,text,size=20,bold=False,color=INK,align=PP_ALIGN.LEFT,font='Calibri'):
    t=s.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h)); tf=t.text_frame; tf.word_wrap=True
    for i,l in enumerate(text if isinstance(text,list) else [text]):
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph(); p.alignment=align
        r=p.add_run(); r.text=l; r.font.size=Pt(Z(size)); r.font.bold=bold; r.font.color.rgb=color; r.font.name=font
    return t
def rich(s,x,y,w,h,items,size=20,gap=12,bullet=True):
    """items: list of (bold_prefix, rest)"""
    t=s.shapes.add_textbox(Inches(x),Inches(y),Inches(w),Inches(h)); tf=t.text_frame; tf.word_wrap=True
    for i,it in enumerate(items):
        b,rest=it if isinstance(it,tuple) else ('',it)
        p=tf.paragraphs[0] if i==0 else tf.add_paragraph(); p.space_after=Pt(gap*1.2)
        for txt,bold,col in [(('• ' if bullet else ''),False,ACC),(b,True,INK),(rest,False,INK)]:
            if not txt: continue
            r=p.add_run(); r.text=txt; r.font.size=Pt(Z(size)); r.font.bold=bold; r.font.color.rgb=col; r.font.name='Calibri'
    return t
def line(s,x1,y1,x2,y2,color=RULE,w=1.25):
    c=s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT,Inches(x1),Inches(y1),Inches(x2),Inches(y2)); c.line.color.rgb=color; c.line.width=Pt(w)
def page(text,num):
    s=prs.slides.add_slide(BL); f=s.background.fill; f.solid(); f.fore_color.rgb=BG
    tb(s,0.6,0.35,12.1,0.9,text,32,True)
    line(s,0.6,1.2,12.73,1.2,ACC,2)
    tb(s,12.3,6.95,0.8,0.4,str(len(prs.slides)),11,color=MUTE,align=PP_ALIGN.RIGHT)
    return s
def notes(s,t): s.notes_slide.notes_text_frame.text=t
def head(s,x,y,w,text,color=ACC): tb(s,x,y,w,0.5,text,20,True,color)

# 1
s=prs.slides.add_slide(BL); f=s.background.fill; f.solid(); f.fore_color.rgb=BG
for i,n in enumerate(['150','151','6','149','26','25','77','19','16']):
    s.shapes.add_picture(SPRITE(n),Inches(0.9+i*1.3),Inches(0.6),height=Inches(1.1))
tb(s,0.8,2.3,11.7,1.6,'Learning to Play Goita with Reinforcement Learning',44,True)
tb(s,0.8,3.95,11.7,0.7,'Self-Play RL vs. Monte Carlo Search',28,color=ACC)
line(s,0.8,4.85,12.5,4.85)
tb(s,0.8,5.05,11.7,0.6,'Goita: a 4-player Japanese team card game with hidden information',23,color=MUTE)
tb(s,0.8,5.9,11.7,0.5,'Betty  ·  Introduction to Machine Learning 2026  ·  Final Project',18)
notes(s,"""(about 30 s)
Hi everyone, I'm Betty. My project is about teaching a computer to play Goita, a Japanese card game, using reinforcement learning.
Goita is a 4-player team game where you cannot see the other players' hands, so it is a step up from the fully observable games we used in class.
I will compare three RL methods from the course against a Monte Carlo search player.""")

# 2
s=page('Motivation: I built an online Goita game',2)
s.shapes.add_picture(IMG('game.png'),Inches(0.6),Inches(1.6),width=Inches(6.8))
line(s,7.65,1.6,7.65,6.4)
rich(s,7.9,1.5,5.3,3.2,['Online or in Discord','CPU fills empty seats',('CPU: ','Monte Carlo search'),'It never learns',('Can RL learn to beat it?','')],size=24,gap=8)
s.shapes.add_picture(IMG('qr.png'),Inches(7.95),Inches(4.95),height=Inches(1.45))
tb(s,9.6,5.4,3.0,0.5,'Play it now',24,True,ACC)
notes(s,"""(about 45 s)
This is a game I built myself. You can play it online with friends in the browser or inside Discord, and CPU players fill empty seats. The QR code opens the game, so you can try it right now. The CPU there is the search bot, not the RL agent.
On every move the CPU imagines many possible hidden hands, simulates the rest of the round, and picks the best average move. It plays well, but it never learns.
So my question was: if an agent learns only from playing against itself, can it beat this CPU?""")

# 3
s=page('Goita in one minute',3)
rich(s,0.6,1.5,12,3.6,['4 players, 2 teams, partners sit opposite','8 hidden tiles each, 32 tiles in total',
 'Attack: one tile face-down, then one face-up','Others receive with the same kind, or pass',
 'Empty your hand first: your team scores the last tile','First team to 150 points wins'],size=20,gap=8)
line(s,0.6,5.05,12.73,5.05)
kinds=[('150','50','×2'),('6','40','×2'),('149','40','×2'),('26','30','×4'),('25','30','×4'),('77','20','×4'),('19','20','×4'),('16','10','×10')]
for i,(n,p,c) in enumerate(kinds):
    x=0.75+i*1.5
    s.shapes.add_picture(SPRITE(n),Inches(x+0.2),Inches(5.2),height=Inches(0.8))
    tb(s,x,6.05,1.2,0.4,f'{p} pts  {c}',15,False,INK,PP_ALIGN.CENTER)
notes(s,"""(about 45 s)
Four players in two teams, partners sit across. Everyone gets 8 of the 32 tiles, and nobody sees anyone else's hand.
To attack, you place one tile face-down and one face-up. The others answer with the same kind, or pass.
The first player to empty their hand wins the round, and their team scores the last tile. The bottom row shows the points of each kind.
For RL this is interesting: hidden information, a teammate, and a reward only at the end.""")

# 4
s=page('RL formulation',4)
rows=[('Episode','One round (median 16 decisions)'),('State','Only what I see: my hand, face-up tiles, hand sizes'),
 ('Action','A legal move: attack, receive, or pass'),('Reward','At the end: own team points − opponent points')]
y=1.55
for i,(k,v) in enumerate(rows):
    tb(s,0.6,y,2.3,0.6,k,26,True,ACC); tb(s,2.9,y,9.9,0.6,v,26)
    y+=0.95
    if i<3: line(s,0.6,y-0.2,12.73,y-0.2)
tb(s,0.6,y+0.3,12.1,0.6,'Partially observable  ·  4 agents  ·  delayed reward',20,False,MUTE)
notes(s,"""(about 45 s)
One episode is one round, about 16 decisions.
The state is only what the acting player can see: their own hand, their own face-down tiles, all face-up tiles, and how many tiles each player has left. So the agent has the same information as a human.
The actions are the legal moves: attack, receive, or pass.
The reward is zero during the round, and at the end it is my team's points minus the other team's points, with no discounting.""")

# 5
s=page('Linear action-value function',5)
tb(s,0.6,1.45,12.1,0.9,'Q(s, a) = w · φ(s, a)',36,True,BLUE,PP_ALIGN.CENTER,'Cambria Math')
line(s,0.6,2.55,12.73,2.55)
head(s,0.6,2.8,5.8,'Setup')
rich(s,0.6,3.4,5.8,3,['Sparse binary features','2²⁰ hashed weights','Four seats share one model','ε-greedy, 0.2 to 0.02'],size=24,gap=8)
line(s,6.65,2.85,6.65,5.6)
head(s,6.9,2.8,5.8,'Features φ(s, a)')
rich(s,6.9,3.4,5.8,3,['Move type and tile kind','Tiles left per player','Unseen tiles (card counting)'],size=24,gap=8)
notes(s,"""(about 45 s)
Hidden hands make almost every state unique, so a Q table would never generalize. I use linear function approximation from the lectures: Q is a weight vector times a feature vector.
The binary features describe the move, my hand after the move, how many tiles each player has left, and how many tiles of each kind are still unseen, which is card counting. They are hashed into about one million weights.
All four seats share the weights, so the agent plays against copies of itself, with epsilon-greedy exploration.""")

# 5b
s=page('How the agent picks a move',0)
for i,n in enumerate(['16','16','16','77','6','150']):
    s.shapes.add_picture(SPRITE(n),Inches(0.75+i*1.15),Inches(1.45),height=Inches(0.9))
tb(s,0.6,2.4,7.4,0.4,'My hand, my turn to attack (real test deal, SARSA)',16,False,MUTE)
rows=[('Face-down','Face-up','Q(s, a)'),('Pidgey','Charizard','+1.42'),('Pidgey','Pidgey','−0.48'),('Ponyta','Charizard','−2.37'),('Mewtwo','Ponyta','−16.19')]
for j,(d,u,q) in enumerate(rows):
    y=3.0+j*0.6
    hdr=j==0; best=j==1
    col=MUTE if hdr else (ACC if best else INK)
    for x,w,t,al in [(0.6,2.6,d,PP_ALIGN.LEFT),(3.2,2.6,u,PP_ALIGN.LEFT),(5.8,1.9,q,PP_ALIGN.RIGHT)]:
        tb(s,x,y,w,0.5,t,18 if hdr else 20,hdr or best,col,al)
    if hdr: line(s,0.6,3.52,7.7,3.52,INK,1)
line(s,8.35,1.6,8.35,6.2)
rich(s,8.6,1.8,4.5,4,['10 legal moves','Q = w · φ for each','Play the highest Q','No search at play time'],size=24,gap=12)
notes(s,"""(about 1 min)
Here is what the agent actually does on one move. This is a real position from a test deal, using the SARSA model. It is my turn to attack, and my hand is three Pidgeys, a Ponyta, a Charizard, and Mewtwo, the King.
There are 10 legal pairs of a face-down tile and a face-up tile. For each one, the agent builds the feature vector and computes Q, which is its predicted final point margin for the round.
It plays the highest one: Pidgey face-down and Charizard face-up, at plus 1.4. The moves that hide Mewtwo face-down get the lowest values, from minus 9 to minus 16, so the model values keeping the King.
There is no search and no simulation at play time. Training only changed the weights w.""")

# 6
s=page('Three RL algorithms from the course',6)
cols=[('Monte Carlo control','target = G','Final margin of the round'),('SARSA','target = Q(s′, a′)','Next action taken (on-policy)'),('Q-learning','target = maxₐ Q(s′, a)','Best next action (off-policy)')]
for i,(n,t,d) in enumerate(cols):
    x=0.6+i*4.1
    tb(s,x,1.55,3.95,0.5,n,23,True,ACC); tb(s,x,2.25,3.95,0.5,t,21,True,BLUE); tb(s,x,2.95,3.9,0.8,d,21)
    if i: line(s,x-0.2,1.6,x-0.2,3.75)
line(s,0.6,3.9,12.73,3.9)
tb(s,0.6,4.2,12.1,0.6,'w ← w + α ( target − Q(s, a) ) φ(s, a)',28,True,INK,PP_ALIGN.CENTER,'Cambria Math')
tb(s,0.6,5.2,12.1,0.5,'1,000,000 self-play rounds each, about 85 s per run',20,False,MUTE,PP_ALIGN.CENTER)
notes(s,"""(about 1 min)
I trained three algorithms from lectures 10 and 11. They share the same update rule and only differ in the target.
Monte Carlo control waits until the round is over and uses the actual final margin. It is unbiased but noisy.
SARSA uses the Q value of the next action the player actually takes, so it is on-policy. Q-learning uses the best next action, so it is off-policy.
Here, s-prime means the same player's next decision, because other players act in between.
Each one was trained for one million self-play rounds, which takes less than a minute and a half on one CPU core.""")

# 7
s=page('Baselines and evaluation',7)
head(s,0.6,1.5,5.8,'Opponents')
rich(s,0.6,2.1,5.8,3,[('Random: ','any legal move'),('Rule bot: ','hand-written rules'),('Search bot: ','game CPU')],size=24,gap=10)
line(s,6.65,1.55,6.65,4.4)
head(s,6.9,1.5,5.8,'Paired-deal evaluation',BLUE)
rich(s,6.9,2.1,5.8,3,['Each deal played twice','Seats swapped','Unseen test deals only','Team margin, 95% CI'],size=24,gap=10)
line(s,0.6,4.85,12.73,4.85)
tb(s,0.6,5.1,12.1,0.9,'Search bot: samples hidden hands and simulates every move',18,False,MUTE)
notes(s,"""(about 30 s)
I compare against three opponents. A random player as a floor. A rule bot with a few hand-written rules, for example attack with your most common kind and save the King.
And the Monte Carlo search bot my game uses now. On each move it samples hidden hands that fit what it can see, up to 200 deals or 400 milliseconds, plays every candidate move to the end of the round with the rule bot, and keeps the best average.
The next slide explains why we can trust the numbers.""")

# 7b
s=page('How sure are we?',0)
tb(s,0.6,1.45,12.1,0.9,'95% CI = mean ± 1.96 · SD / √n',32,True,BLUE,PP_ALIGN.CENTER,'Cambria Math')
line(s,0.6,2.55,12.73,2.55)
head(s,0.6,2.8,5.8,'Sample size')
rich(s,0.6,3.4,5.8,3,['20,000 rounds vs rule, random','2,000 rounds vs search (slow)','Smallest: +3.08, CI 1.9 to 4.3'],size=24,gap=10)
line(s,6.65,2.85,6.65,5.6)
head(s,6.9,2.8,5.8,'Less card luck')
rich(s,6.9,3.4,5.8,3,['One round: SD about 31','Paired: 35% less variance','Test deals unseen in training'],size=24,gap=10)
notes(s,"""(about 45 s)
How do we know these differences are real? One round is very noisy: the standard deviation is about 31 points, while the average difference is about 11.
So I play every deal twice with the teams swapped and average the pair. This removes much of the card luck: 35% less variance.
Against random and the rule bot I used 10,000 deals, 20,000 rounds. The search bot is slow, so 1,000 deals. Even the smallest result, plus 3.08, has an interval from 1.9 to 4.3, which does not include zero. All test deals are different from the training deals.""")

# 8
s=page('Learning curve',8)
s.shapes.add_picture(IMG('curve.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['Starts at −38 per round','Beats rule bot by 5k','Flat after about 20k'],size=24,gap=14)
tb(s,0.6,6.45,11.5,0.4,'Each point: 2,000 paired deals vs the rule bot. First 200k of 1M rounds shown.',13,color=MUTE)
notes(s,"""(about 1 min)
This is the learning curve, measured against the rule bot every 2,500 rounds.
With untrained weights the agent loses about 38 points per round. It overtakes the rule bot within five thousand rounds. SARSA and Q-learning level off around plus 10 to plus 11 points per round by about twenty thousand rounds, and the rest of training up to one million rounds stays roughly flat.
Monte Carlo control is lower and noisier early on, which matches what we learned: the Monte Carlo target has higher variance than the TD targets. By the end of training it reaches the same level.""")

# 9
s=page('RL matches search against the rule bot',9)
hdr=['Agent','vs Random','vs Rule bot','Win % vs Rule']
data=[['Rule bot','+17.97 ± 0.33','',''],['Search bot','','+10.66 ± 1.11','62.0%'],
 ['MC control','+24.55 ± 0.28','+10.77 ± 0.35','66.0%'],['SARSA','+25.11 ± 0.28','+10.75 ± 0.34','66.5%'],['Q-learning','+24.02 ± 0.29','+10.34 ± 0.35','66.5%']]
xs=[0.6,4.0,7.0,10.0]; ws=[3.2,3.0,3.0,2.8]
y=1.55
for j,h in enumerate(hdr): tb(s,xs[j],y,ws[j],0.5,h,19,True,MUTE,PP_ALIGN.LEFT if j==0 else PP_ALIGN.CENTER)
line(s,0.6,y+0.6,12.73,y+0.6,INK,1.25)
for i,r in enumerate(data):
    yy=y+0.8+i*0.68
    rl=i>=2
    for j,v in enumerate(r): tb(s,xs[j],yy,ws[j],0.5,v,23,rl,ACC if (rl and j==0) else INK,PP_ALIGN.LEFT if j==0 else PP_ALIGN.CENTER)
    if i==1: line(s,0.6,yy+0.6,12.73,yy+0.6)
tb(s,0.6,6.3,12.1,0.5,'Points per round (team margin). ± is the 95% CI. 10,000 paired deals (search bot: 1,000).',14,color=MUTE)
notes(s,"""(about 1 min)
Here are the final numbers on deals the agents never saw. The numbers are average team margins in points per round, and plus or minus is the 95% confidence interval.
Against the random player, all RL agents win by about 24 to 25 points per round, better than the rule bot's 18.
Against the rule bot, all three RL agents win by about 10 to 11 points per round, and about two thirds of the rounds. That is the same level as the Monte Carlo search bot, which gets plus 10.7.
So against this opponent, learning and search are equally strong. The real test is to make them play each other.""")

# 10
s=page('RL beats the search bot head-to-head',10)
s.shapes.add_picture(IMG('h2h.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['+3 to +5 per round','No CI includes 0','RL: one dot product','Search: 200 deals'],size=24,gap=14)
tb(s,0.6,6.45,11.5,0.4,'1,000 paired deals never seen in training.',13,color=MUTE)
notes(s,"""(about 1 min)
This is the main result. When the RL agents play directly against the Monte Carlo search bot, all three win, by about 3 to 5 points per round and about 59 to 60 percent of rounds. None of the confidence intervals include zero.
Monte Carlo control and SARSA are slightly ahead of Q-learning, but their intervals overlap, so I would not claim one is better than the other.
And the RL agent is much cheaper at play time: one dot product per move, while the search bot simulates up to 200 deals per move.""")

# 11
s=page('Testing the hypothesis',0)
s.shapes.add_picture(IMG('hyp.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['Same search, 100 deals','Only rollouts change','Rule rollouts: RL +4.1','RL rollouts: search +4.8'],size=24,gap=14)
tb(s,0.6,6.45,11.5,0.4,'2,000 paired deals. With RL rollouts, search scores +13.6 vs the rule bot (was +10.1).',13,color=MUTE)
notes(s,"""(about 1 min)
Why does RL beat the search bot? My hypothesis was that the search bot simulates the future as if every player were the rule bot. That guess is right against the rule bot, but wrong against the RL agent.
To test it, I fixed the search bot to 100 sampled deals per move and changed only one thing: the policy it uses to simulate the rest of the round.
With rule bot rollouts, the RL agent still wins by about 4 points per round. With RL rollouts, the result flips: the search bot now wins by about 4.8. It also gets stronger against the rule bot, from plus 10.1 to plus 13.6.
So the search bot was losing mainly because it modeled the other players wrongly. Search plus a learned policy is the strongest player I have, which is the same idea as AlphaGo.""")

# 12
s=page('Which features matter?',0)
s.shapes.add_picture(IMG('abl.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['Drop one group, retrain','Hand shape: most of it','Card memory: half','Hand sizes: small'],size=24,gap=14)
tb(s,0.6,6.45,11.5,0.4,'SARSA, 1M rounds per model, 10,000 paired deals vs the rule bot.',13,color=MUTE)
notes(s,"""(about 1 min)
Next, which information does the agent actually use? I removed one group of features at a time, retrained SARSA for one million rounds, and tested against the rule bot.
The hand shape features describe what my hand looks like after the move. Without them, the agent drops from plus 10.8 to almost zero, so they carry most of the skill.
Card memory, meaning how many tiles of each kind are still unseen, is worth about half of the gain: without it the agent gets only plus 4.6.
The number of tiles each other player has left helps a little, about 2 points per round.""")

# 13
s=page('Full matches to 150 points',0)
hdr=['Agent','vs Rule bot','vs Search bot']
data=[['MC control','86.8% ± 1.8','70.9% ± 2.8'],['SARSA','86.1% ± 1.8','67.8% ± 3.1'],['Q-learning','86.3% ± 1.8','64.7% ± 3.1'],['DQN (extension)','94.0% ± 1.2','81.0% ± 2.5']]
xs=[0.6,4.6,8.6]; ws=[3.8,3.8,3.8]
y=1.55
for j,h in enumerate(hdr): tb(s,xs[j],y,ws[j],0.5,h,19,True,MUTE,PP_ALIGN.LEFT if j==0 else PP_ALIGN.CENTER)
line(s,0.6,y+0.6,12.73,y+0.6,INK,1.25)
for i,r in enumerate(data):
    yy=y+0.8+i*0.68
    for j,v in enumerate(r): tb(s,xs[j],yy,ws[j],0.5,v,20,j==0,ACC if j==0 else INK,PP_ALIGN.LEFT if j==0 else PP_ALIGN.CENTER)
    if i==2: line(s,0.6,yy+0.6,12.73,yy+0.6)
tb(s,0.6,5.3,12.1,0.5,'Small margins per round add up: about 7 rounds per match',20,False,INK)
tb(s,0.6,6.3,12.1,0.5,'Match win rate, 95% CI. 2,000 matches vs rule bot, 1,000 vs search bot, teams swapped.',14,color=MUTE)
notes(s,"""(about 1 min)
So far I measured points per round. But players care about winning the match, which ends when a team reaches 150 points. So I also played full matches, again with each deal played twice and teams swapped.
Against the rule bot, all three linear agents win about 86 percent of matches. Against the search bot, the linear agents win 65 to 71 percent of matches.
A margin of 3 to 5 points per round looks small, but a match lasts about 7 rounds, so it adds up to a clear match advantage.
The last row is the deep Q-network, which I explain next.""")

# 14
s=page('Extension: Deep Q-Network',0)
s.shapes.add_picture(IMG('dqn.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['MLP 79 → 64 → 64 → 1','Replay + target net','+16.4 vs rule bot','+10.3 vs search bot','+5.4 vs linear agent'],size=24,gap=10)
tb(s,0.6,6.45,11.5,0.4,'400k self-play rounds, about 100 min on one core. Curve: 2,000 pairs per point.',13,color=MUTE)
notes(s,"""(about 45 s)
Deep learning is not part of this course, so this is an extension. I replaced the linear model with a small neural network: 79 inputs, two hidden layers of 64 units, and one Q value output. It is trained with Q-learning, a replay buffer, and a target network, like the Atari DQN.
It passes the best linear model within 25 thousand rounds. On held-out deals it wins by 16.4 points per round against the rule bot, 10.3 against the search bot, and 5.4 against the linear agent.
The cost: about 100 minutes of training instead of 85 seconds, and it is harder to explain.""")

# 14b
s=page('Learning the redeal choice: a bandit',0)
s.shapes.add_picture(IMG('fiveshi.png'),Inches(0.5),Inches(1.55),width=Inches(7.3))
line(s,8.05,1.6,8.05,5.9)
rich(s,8.3,1.8,4.9,4,['Partner has 5 Pawns','Arms: continue, redeal','Continuing costs 13','LinUCB beats search +1.8','King in hand: continue'],size=24,gap=10)
tb(s,0.6,6.45,11.5,0.4,'10,000 held-out deals, DQN plays the round. 40k training draws, 3 seeds.',13,color=MUTE)
notes(s,"""(about 40 s)
One decision the play agents never learned: when my partner holds five Pawns, I choose to continue or to redeal. This is a contextual bandit with two arms. The context is my own hand and the dealer seat, and the reward is the round margin.
Continuing loses about 13 points on average, so redealing is usually right. The search bot is no better than always redealing.
LinUCB, trained on 40 thousand draws, beats the search bot by 1.8 points per decision in a paired test. It learned a simple rule: continue when I hold the King.""")

# 14c
s=page('Results at a glance',0)
s.shapes.add_picture(IMG('overview.png'),Inches(0.5),Inches(1.45),width=Inches(12.3))
tb(s,0.6,6.1,12.1,0.5,'Average points gained over the baseline (0). Five-Pawn panel: per decision.',15,color=MUTE)
notes(s,"""(about 30 s)
Here is everything on one picture. Each bar is how many points a player gains over a baseline, which is zero.
Against the rule bot, the linear agents gain about 11 points per round, the same as the search bot, and DQN gains 16.
Against the search bot, which is the CPU in my game, the linear agents gain 3 to 5 points per round, and DQN gains 10.
For the five-Pawn choice, LinUCB gains 15 points per decision over always continuing, a bit more than the search bot's 13.""")

# 15
s=page('Conclusion',0)
rich(s,0.6,1.6,10.0,3,['Linear Q learns by self-play in about 20k rounds','Beats search by 3 to 5 per round, wins 65 to 71%','Search loses: its rollouts assume the rule bot','DQN is stronger still: +16.4 vs the rule bot','LinUCB learns the five-Pawn redeal choice'],size=25,gap=12)
s.shapes.add_picture(IMG('qr.png'),Inches(11.05),Inches(1.5),height=Inches(1.6))
tb(s,10.6,3.15,2.5,0.5,'Play it now',18,True,ACC,PP_ALIGN.CENTER)
line(s,0.6,5.35,12.73,5.35)
tb(s,0.6,5.55,12.1,0.4,'Limits: hand-made features, one bandit context, no tests vs humans',18,False,MUTE)
tb(s,0.6,6.2,12.1,0.5,'Code: github.com/yehyu2004/pokemon-goita',20,False,INK)
notes(s,"""(about 45 s)
To conclude: a simple linear Q function trained by self-play learns Goita quickly, and all three methods from the course beat the Monte Carlo search player my game uses, both per round and in full matches.
The rollout experiment shows why: the search bot assumes everyone plays like the rule bot. Giving it the RL policy makes it the strongest player.
The DQN extension is stronger still, at a much higher training cost.
Limitations: the features are hand-made, the bandit only sees my own hand, and I have not tested against human players.
The QR code opens the game, and the code is on GitHub. Thank you, I am happy to take questions.""")

OUT=IMG('goita_rl_presentation.pptx')
prs.save(OUT)
P=Presentation(OUT)
bad=[]
out=['# Speaker script: Learning to Play Goita with Reinforcement Learning','','Target: about 13 min talk + 4 min Q&A (17 min total).','']
for i,sl in enumerate(P.slides,1):
    texts=[sh.text_frame.text for sh in sl.shapes if sh.has_text_frame]
    nt=sl.notes_slide.notes_text_frame.text
    for t in texts+[nt]:
        if '—' in t or '–' in t or '--' in t: bad.append((i,t[:60]))
    ttl='Title' if i==1 else texts[0]
    out+=[f'## Slide {i}: {ttl}','',nt,'']
open(IMG('speaker_script.md'),'w').write('\n'.join(out))
print('dash hits:',bad)
