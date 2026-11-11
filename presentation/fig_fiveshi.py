import matplotlib
import os
matplotlib.use('Agg')
import matplotlib.pyplot as plt
HERE=os.path.dirname(os.path.abspath(__file__))
plt.rcParams.update({'figure.facecolor':'#FBF6EC','axes.facecolor':'#FBF6EC','savefig.facecolor':'#FBF6EC','font.size':20,'axes.spines.top':False,'axes.spines.right':False})
fig,ax=plt.subplots(figsize=(8,4.6),dpi=200)
names=['Old hand rule','Always redeal','Search bot','ε-greedy','LinUCB']
vals=[(1.35,0.24),(13.04,0.78),(13.24,0.61),(14.73,0.68),(15.04,0.70)]
cols=['#C9B9A0','#C9B9A0','#E8743B','#7FB0DD','#3B82C4']
ax.barh(names[::-1],[v[0] for v in vals][::-1],xerr=[v[1] for v in vals][::-1],capsize=6,color=cols[::-1])
for i,(m,e) in enumerate(vals[::-1]): ax.text(m+e+0.3,i,f'{m:+.1f}',va='center',fontsize=20,fontweight='bold')
ax.set_xlim(0,18.5); ax.set_xlabel('gain vs always continue (points)')
fig.tight_layout(); fig.savefig(os.path.join(HERE,'fiveshi.png'))
