import json, matplotlib
import os
matplotlib.use('Agg')
import matplotlib.pyplot as plt
HERE=os.path.dirname(os.path.abspath(__file__))
R=os.path.join(HERE,'..','ml','runs','logs')
res={}
for f in ['heldout.log','dqn_final.log']:
    for l in open(f'{R}/{f}'):
        if l.startswith('{'):
            d=json.loads(l)
            if 'meanMargin' in d: res[(d['a'],d['b'])]=d['meanMargin']
L=lambda a:f'linear:ml/runs/{a}.json'; D='dqn:ml/runs/dqn.json'
vs_rule=[('Random',-res[('rule','random')]),('Rule bot',0),('Search bot',res[('mc','rule')]),
 ('MC control',res[(L('mc'),'rule')]),('SARSA',res[(L('sarsa'),'rule')]),('Q-learning',res[(L('q'),'rule')]),('DQN',res[(D,'rule')])]
vs_search=[('Rule bot',-res[('mc','rule')]),('Search bot',0),
 ('MC control',res[(L('mc'),'mc')]),('SARSA',res[(L('sarsa'),'mc')]),('Q-learning',res[(L('q'),'mc')]),('DQN',res[(D,'mc')])]
import re,glob
def last(f):
    return float(re.findall(r'vsContinue (-?[\d.]+)',open(f).read())[-1])
tab={}
for l in open(f'{R}/fiveshi_table.log'):
    m=re.match(r'(.+?)\s+value .*vsContinue (-?[\d.]+)',l)
    if m: tab[m.group(1).strip()]=float(m.group(2))
mean=lambda p:sum(last(f) for f in sorted(glob.glob(f'{R}/{p}')))/3
five=[('Always\ncontinue',0),('Old rule',tab['legacy rule']),('Always\nredeal',tab['always redeal']),('Search bot',tab['production search']),
 ('ε-greedy',mean('fiveshi_egreedy_s*.log')),('LinUCB',mean('fiveshi_linucb_s*.log'))]
col={'Always\ncontinue':'#B9AFA3','Old rule':'#B9AFA3','Always\nredeal':'#B9AFA3','ε-greedy':'#7FB0DD','LinUCB':'#3B82C4','Random':'#B9AFA3','Rule bot':'#B9AFA3','Search bot':'#8C8178','MC control':'#E8743B','SARSA':'#3B82C4','Q-learning':'#4CAF50','DQN':'#8E5CC2'}
plt.rcParams.update({'figure.facecolor':'#FBF6EC','axes.facecolor':'#FBF6EC','savefig.facecolor':'#FBF6EC','font.size':29,'axes.spines.top':False,'axes.spines.right':False,'axes.spines.left':False})
fig,axs=plt.subplots(1,3,figsize=(22,7.6),dpi=200,gridspec_kw={'width_ratios':[1.15,1,1]})
for ax,data,title,xl in [(axs[0],vs_rule,'Points per round\nvs rule bot',(-20,24)),(axs[1],vs_search,'Points per round\nvs search bot (game CPU)',(-12,15.5)),(axs[2],five,'Five-Pawn choice\nvs always continue  ',(0,21.5))]:
    names=[n for n,_ in data][::-1]; vals=[v for _,v in data][::-1]
    ax.barh(names,vals,color=[col[n] for n in names],height=0.65)
    for i,v in enumerate(vals):
        if v==0: ax.text(0.3,i,'baseline',va='center',ha='left',fontsize=25,color='#807468',style='italic'); continue
        if v>0: ax.text(v+0.4,i,f'{v:+.1f}',va='center',ha='left',fontsize=30,fontweight='bold')
        else: ax.text(v+0.5,i,f'{v:+.1f}',va='center',ha='left',fontsize=30,fontweight='bold',color='white')
    ax.axvline(0,color='#3A2E24',lw=1.5); ax.set_xlim(*xl); ax.set_xticks([])
    ax.spines['bottom'].set_visible(False); ax.tick_params(axis='y',length=0)
    ax.set_title(title,fontsize=31,fontweight='bold',color='#3A2E24',pad=12)
fig.tight_layout(w_pad=3,rect=(0,0,0.97,1)); fig.savefig(os.path.join(HERE,'overview.png'))
print(vs_rule); print(vs_search); print(five)
