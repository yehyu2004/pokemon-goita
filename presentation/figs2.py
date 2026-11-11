import csv, matplotlib
import os
matplotlib.use('Agg')
import matplotlib.pyplot as plt
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.path.join(HERE,'..','ml','runs')
plt.rcParams.update({'figure.facecolor':'#FBF6EC','axes.facecolor':'#FBF6EC','savefig.facecolor':'#FBF6EC','font.size':20,'axes.spines.top':False,'axes.spines.right':False})
# hypothesis
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
names=['Search with\nrule-bot rollouts','Search with\nRL rollouts']
vals=[(4.14,0.85),(-4.76,0.76)]
ax.bar(names,[v[0] for v in vals],yerr=[v[1] for v in vals],capsize=8,color=['#E8743B','#3B82C4'],width=0.55)
for i,(m,e) in enumerate(vals): ax.text(i,m+(e+0.4 if m>0 else -e-1.0),f'{m:+.2f}',ha='center',fontsize=20,fontweight='bold')
ax.axhline(0,color='#666',lw=1); ax.set_ylim(-7,7)
ax.set_ylabel('RL margin vs search\n(points per round, 95% CI)')
fig.tight_layout(); fig.savefig(os.path.join(HERE,'hyp.png'))
# ablation
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
names=['All features','No hand sizes','No card memory','No hand shape']
vals=[(10.75,0.34),(8.53,0.36),(4.64,0.36),(0.25,0.35)]
ax.barh(names[::-1],[v[0] for v in vals][::-1],xerr=[v[1] for v in vals][::-1],capsize=6,color=['#C9B9A0','#C9B9A0','#C9B9A0','#3B82C4'])
for i,(m,e) in enumerate(vals[::-1]): ax.text(m+e+0.3,i,f'{m:+.2f}',va='center',fontsize=20,fontweight='bold')
ax.set_xlim(0,13.5); ax.set_xlabel('SARSA margin vs rule bot')
fig.tight_layout(); fig.savefig(os.path.join(HERE,'abl.png'))
# dqn curve
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
rows=list(csv.DictReader(open(f'{R}/dqn.curve.csv')))
x=[int(r['rounds'])/1000 for r in rows]; y=[float(r['margin_vs_rule']) for r in rows]
ax.plot(x,y,'-o',ms=4,color='#8E44AD',label='DQN (MLP 64×64)')
ax.axhline(10.75,color='#3B82C4',lw=2,ls='--',label='Best linear (SARSA)')
ax.axhline(0,color='#999',lw=1)
ax.set_xlabel('training rounds (thousands)'); ax.set_ylabel('margin vs rule bot\n(points per round)')
ax.set_ylim(-28,20); ax.legend(loc='lower right',frameon=False,fontsize=16)
fig.tight_layout(); fig.savefig(os.path.join(HERE,'dqn.png'))
