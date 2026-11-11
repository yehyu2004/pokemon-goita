import csv, json, matplotlib
import os
matplotlib.use('Agg')
import matplotlib.pyplot as plt
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.path.join(HERE,'..','ml','runs')
plt.rcParams.update({'figure.facecolor':'#FBF6EC','axes.facecolor':'#FBF6EC','savefig.facecolor':'#FBF6EC','font.size':20,'axes.spines.top':False,'axes.spines.right':False})
col={'mc':'#E8743B','sarsa':'#3B82C4','q':'#4CAF50'}
lab={'mc':'Monte Carlo control','sarsa':'SARSA','q':'Q-learning'}
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
for a in ['mc','sarsa','q']:
    rows=[r for r in csv.DictReader(open(f'{R}/early_{a}.curve.csv')) if int(r['rounds'])<=200000]
    x=[int(r['rounds'])/1000 for r in rows]; y=[float(r['margin_vs_rule']) for r in rows]
    ax.plot(x,y,'-o',ms=3,color=col[a],label=lab[a])
ax.axhline(0,color='#999',lw=1)
ax.set_xlabel('training rounds (thousands)'); ax.set_ylabel('margin vs rule bot\n(points per round)')
ax.set_ylim(-42,16); ax.legend(loc='lower right',frameon=False,fontsize=16)
fig.tight_layout(); fig.savefig(os.path.join(HERE,'curve.png'))

res={}
for line in open(f'{R}/logs/heldout.log'):
    if line.startswith('{'):
        d=json.loads(line); res[(d['a'],d['b'])]=d
def g(a,b): d=res[(a,b)]; return d['meanMargin'],1.96*d['se']
L=lambda a:f'linear:ml/runs/{a}.json'
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
names=['Monte Carlo\ncontrol\n(60.1% of rounds)','SARSA\n\n(59.8%)','Q-learning\n\n(58.9%)']
vals=[g(L(a),'mc') for a in ['mc','sarsa','q']]
ax.bar(names,[v[0] for v in vals],yerr=[v[1] for v in vals],capsize=8,color=[col[a] for a in ['mc','sarsa','q']])
for i,(m,e) in enumerate(vals): ax.text(i,m+e+0.25,f'+{m:.2f}',ha='center',fontsize=20,fontweight='bold')
ax.axhline(0,color='#666',lw=1)
ax.set_ylabel('margin vs search bot\n(points per round, 95% CI)'); ax.set_ylim(0,7.5)
fig.tight_layout(); fig.savefig(os.path.join(HERE,'h2h.png'))
print({f'{a}|{b}':(round(d['meanMargin'],2),round(1.96*d['se'],2),round(d['roundWinRate'],3),d['pairs']) for (a,b),d in res.items()})
