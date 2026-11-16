"""All presentation charts, one shared style. Run: python3 presentation/charts.py"""
import csv, glob, json, os, re
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt

HERE = os.path.dirname(os.path.abspath(__file__))
RUNS = os.path.join(HERE, '..', 'ml', 'runs')
LOGS = os.path.join(RUNS, 'logs')

INK, MUTE, GRID = '#2B2420', '#857A6E', '#E4D8C4'
BASE, SEARCH, ACC = '#CFC3B2', '#7A6F64', '#E0483C'
COL = {'mc': '#F0883A', 'sarsa': '#3D85C6', 'q': '#4BA86B', 'dqn': '#8A5CC2'}
NAME = {'mc': 'MC control', 'sarsa': 'SARSA', 'q': 'Q-learning', 'dqn': 'DQN'}

plt.rcParams.update({
    'font.family': 'Liberation Sans', 'font.size': 18, 'text.color': INK,
    'axes.labelcolor': MUTE, 'axes.edgecolor': INK, 'xtick.color': INK, 'ytick.color': INK,
    'axes.spines.top': False, 'axes.spines.right': False, 'axes.spines.left': False,
    'xtick.major.size': 0, 'ytick.major.size': 0, 'axes.axisbelow': True,
    'legend.frameon': False, 'savefig.transparent': True, 'figure.dpi': 220,
})
SIZE = (6.7, 4.2)
ERR = dict(ecolor=INK, elinewidth=1.4, capsize=5, capthick=1.4)
SMALL, VAL = 18, 22  # smallest text and bar value labels, in points on the slide


def save(fig, name):
    fig.savefig(os.path.join(HERE, name))
    plt.close(fig)


def evals(*files):
    out = {}
    for f in files:
        for l in open(os.path.join(LOGS, f)):
            if l.startswith('{'):
                d = json.loads(l)
                if 'meanMargin' in d:
                    out[(d['a'], d['b'])] = d
    return out


RES = evals('heldout.log', 'dqn_final.log')
AG = lambda a: f'dqn:ml/runs/dqn.json' if a == 'dqn' else f'linear:ml/runs/{a}.json'
margin = lambda a, b: RES[(a, b)]['meanMargin']
ci = lambda a, b: 1.96 * RES[(a, b)]['se']


def curve(path, limit=None):
    rows = [r for r in csv.DictReader(open(os.path.join(RUNS, path)))]
    if limit:
        rows = [r for r in rows if int(r['rounds']) <= limit]
    return [int(r['rounds']) / 1000 for r in rows], [float(r['margin_vs_rule']) for r in rows]


def value_axis(ax, axis='y'):
    ax.grid(axis=axis, color=GRID, lw=1)
    (ax.axhline if axis == 'y' else ax.axvline)(0, color=INK, lw=1.2)


def learning_curve():
    fig, ax = plt.subplots(figsize=SIZE)
    for a in ['mc', 'sarsa', 'q']:
        x, y = curve(f'early_{a}.curve.csv', 200000)
        ax.plot(x, y, color=COL[a], lw=2.4, label=NAME[a])
    value_axis(ax)
    ax.text(198, 1.2, 'rule-based bot level', ha='right', va='bottom', color=MUTE, fontsize=SMALL, style='italic')
    ax.set_xlabel('training rounds (thousands)')
    ax.set_ylabel('points per round')
    ax.set_ylim(-42, 18); ax.set_xlim(-4, 204); ax.set_xticks([0, 50, 100, 150, 200])
    ax.legend(loc='lower right', fontsize=SMALL, bbox_to_anchor=(1, 0.04))
    fig.tight_layout(); save(fig, 'curve.png')


def head_to_head():
    fig, ax = plt.subplots(figsize=SIZE)
    ags = ['mc', 'sarsa', 'q']
    m = [margin(AG(a), 'mc') for a in ags]; e = [ci(AG(a), 'mc') for a in ags]
    win = [RES[(AG(a), 'mc')]['roundWinRate'] for a in ags]
    ax.bar(range(3), m, yerr=e, color=[COL[a] for a in ags], width=0.62, error_kw=ERR)
    for i in range(3):
        ax.text(i, m[i] + e[i] + 0.2, f'{m[i]:+.2f}', ha='center', va='bottom', fontsize=VAL, fontweight='bold')
    ax.set_xticks(range(3))
    ax.set_xticklabels([f'{NAME[a]}\nwins {w:.1%}' for a, w in zip(ags, win)], fontsize=SMALL)
    value_axis(ax); ax.set_ylim(0, 7.6); ax.set_yticks([0, 2, 4, 6])
    ax.set_ylabel('points per round')
    fig.tight_layout(); save(fig, 'h2h.png')


def hypothesis():
    fig, ax = plt.subplots(figsize=SIZE)
    vals = [(4.14, 0.85), (-4.76, 0.76)]
    ax.bar([0, 1], [v[0] for v in vals], yerr=[v[1] for v in vals], color=[BASE, ACC], width=0.5, error_kw=ERR)
    for i, (m, e) in enumerate(vals):
        ax.text(i, m + (e + 0.3 if m > 0 else -e - 0.3), f'{m:+.2f}'.replace('-', '\u2212'), ha='center',
                va='bottom' if m > 0 else 'top', fontsize=VAL, fontweight='bold')
    ax.text(2.2, 0.3, 'RL ahead', color=MUTE, fontsize=SMALL, style='italic', ha='right', va='bottom')
    ax.text(2.2, -0.3, 'search ahead', color=MUTE, fontsize=SMALL, style='italic', ha='right', va='top')
    ax.set_xlim(-0.55, 2.22)
    ax.set_xticks([0, 1]); ax.set_xticklabels(['Search with\nrule-based rollouts', 'Search with\nRL rollouts'], fontsize=SMALL)
    ax.xaxis.set_ticks_position('top'); ax.spines['bottom'].set_visible(False)
    value_axis(ax); ax.set_ylim(-7.6, 7.0); ax.set_yticks([-5, 0, 5]); ax.set_yticklabels(['\u22125', '0', '+5'])
    ax.set_ylabel('RL points per round')
    fig.tight_layout(); save(fig, 'hyp.png')


def hbars(names, vals, colors, xlabel, xmax, fname, fmt='{:+.2f}'):
    fig, ax = plt.subplots(figsize=SIZE)
    y = range(len(names))[::-1]
    ax.barh(list(y), [v[0] for v in vals], xerr=[v[1] for v in vals], color=colors, height=0.62, error_kw=ERR)
    for yi, (m, e) in zip(y, vals):
        ax.text(m + e + xmax * 0.015, yi, fmt.format(m), va='center', fontsize=VAL, fontweight='bold')
    ax.set_yticks(list(y)); ax.set_yticklabels(names, fontsize=SMALL)
    value_axis(ax, 'x'); ax.spines['bottom'].set_visible(False)
    ax.set_xlim(0, xmax); ax.set_xticks(range(0, int(xmax) + 1, 5)); ax.set_xlabel(xlabel)
    fig.tight_layout(); save(fig, fname)


def ablation():
    hbars(['All features', 'No hand sizes', 'No card memory', 'No hand shape'],
          [(10.75, 0.34), (8.53, 0.36), (4.64, 0.36), (0.25, 0.35)],
          [COL['sarsa'], BASE, BASE, BASE], 'SARSA points per round', 14.6, 'abl.png')


def fiveshi_vals():
    tab = {}
    for l in open(os.path.join(LOGS, 'fiveshi_table.log')):
        m = re.match(r'(.+?)\s+value .*vsContinue (-?[\d.]+)', l)
        if m:
            tab[m.group(1).strip()] = float(m.group(2))
    last = lambda f: float(re.findall(r'vsContinue (-?[\d.]+)', open(f).read())[-1])
    def mean(p):
        fs = sorted(glob.glob(os.path.join(LOGS, p)))
        return sum(last(f) for f in fs) / len(fs)
    return [('Old rule', tab['legacy rule'], BASE), ('Always redeal', tab['always redeal'], BASE),
            ('Monte Carlo search', tab['production search'], SEARCH),
            ('\u03b5-greedy', mean('fiveshi_egreedy_s*.log'), '#EE9A92'), ('LinUCB', mean('fiveshi_linucb_s*.log'), ACC)]


def fiveshi():
    v = fiveshi_vals(); half = [0.24, 0.78, 0.61, 0.68, 0.70]
    hbars([n for n, _, _ in v], [(m, h) for (_, m, _), h in zip(v, half)], [c for _, _, c in v],
          'points vs always continue', 20.5, 'fiveshi.png', '{:+.1f}')


def dqn_curve():
    fig, ax = plt.subplots(figsize=SIZE)
    x, y = curve('dqn.curve.csv')
    best = margin(AG('sarsa'), 'rule')
    ax.axhline(best, color=COL['sarsa'], lw=2, ls=(0, (5, 3)))
    ax.plot(x, y, color=COL['dqn'], lw=2.6, marker='o', ms=5)
    ax.text(392, y[-1] + 1.6, 'DQN', color=COL['dqn'], fontsize=20, fontweight='bold', ha='right', va='bottom')
    ax.text(392, best - 1.6, 'best linear agent (SARSA)', color=COL['sarsa'], fontsize=SMALL, fontweight='bold', ha='right', va='top')
    value_axis(ax)
    ax.set_xlabel('training rounds (thousands)'); ax.set_ylabel('points per round')
    ax.set_ylim(-28, 24); ax.set_xlim(-8, 408); ax.set_xticks([0, 100, 200, 300, 400])
    fig.tight_layout(); save(fig, 'dqn.png')


def behavior():
    rows = {}
    for l in open(os.path.join(LOGS, 'behavior_dqn.log')):
        m = re.match(r'\s*([\d.]+)%\s+([\d.]+)%\s+\d+\s+(.+)', l)
        if m:
            rows[m.group(3).strip()] = (float(m.group(1)), float(m.group(2)))
    pick = [('Passes an attack\nit could receive', 'opponent attacks, I can receive: passes'),
            ('Uses the King when\nonly it can receive', 'opponent attacks, only my King can receive: uses King'),
            ('Attacks with a kind\nnobody else holds', 'attack, has a kind nobody else can hold: uses it'),
            ('Leaves the attack\nto the partner', 'partner attacks, I can receive: passes')]
    fig, ax = plt.subplots(figsize=SIZE)
    h = 0.36
    for i, (label, key) in enumerate(pick):
        y = len(pick) - 1 - i
        for dy, v, col, name in [(h / 2, rows[key][0], COL['dqn'], 'DQN'), (-h / 2, rows[key][1], BASE, 'Rule-based bot')]:
            ax.barh(y + dy, v, height=h, color=col, label=name if i == 0 else None)
            ax.text(v + 1.5, y + dy, f'{v:.0f}%', va='center', fontsize=SMALL, fontweight='bold')
    ax.set_yticks(range(len(pick))); ax.set_yticklabels([p[0] for p in pick][::-1], fontsize=SMALL, linespacing=1.05)
    value_axis(ax, 'x'); ax.spines['bottom'].set_visible(False)
    ax.set_xlim(0, 126); ax.set_xticks([0, 50, 100]); ax.set_xticklabels(['0%', '50%', '100%'])
    ax.set_xlabel('share of such situations'); ax.set_ylim(-0.5, len(pick) - 0.5)
    ax.legend(loc='lower right', fontsize=SMALL, ncol=2, bbox_to_anchor=(1.0, 0.99), columnspacing=1.2, handlelength=1.2)
    fig.tight_layout(); save(fig, 'behavior.png')
    print('behavior', {k: rows[k] for _, k in pick})


def overview():
    groups = [
        ('vs rule-based bot', 'points per round',
         [('Monte Carlo search', margin('mc', 'rule'), SEARCH)] + [(NAME[a], margin(AG(a), 'rule'), COL[a]) for a in COL]),
        ('vs Monte Carlo search', 'points per round',
         [(NAME[a], margin(AG(a), 'mc'), COL[a]) for a in COL]),
        ('Five-Pawn choice vs always continue', 'points per decision', fiveshi_vals()),
    ]
    fig, ax = plt.subplots(figsize=(12.1, 4.85))
    y = 0.0; ticks = []; labels = []
    for gi, (title, unit, data) in enumerate(groups):
        t = ax.text(0.15, y, title, ha='left', va='center', fontsize=19, fontweight='bold')
        ax.annotate(unit, xy=(1, 0.5), xycoords=t, xytext=(10, 0), textcoords='offset points', va='center', fontsize=SMALL, color=MUTE)
        y -= 1
        for n, v, c in data:
            ax.barh(y, v, color=c, height=0.7)
            ax.text(v + 0.2, y, f'{v:+.1f}', ha='left', va='center', fontsize=SMALL, fontweight='bold')
            ticks.append(y); labels.append(n); y -= 1
        y -= 0.35
    ax.axvline(0, color=INK, lw=1.2)
    for s in ['bottom']: ax.spines[s].set_visible(False)
    ax.set_xticks([]); ax.set_yticks(ticks); ax.set_yticklabels(labels, fontsize=SMALL)
    ax.set_xlim(0, 18.2); ax.set_ylim(y + 0.75, 0.6)
    fig.tight_layout(pad=0.2); save(fig, 'overview.png')
    for title, _, data in groups:
        print(title, [(n.replace('\n', ' '), round(v, 2)) for n, v, _ in data])


if __name__ == '__main__':
    learning_curve(); head_to_head(); hypothesis(); ablation(); fiveshi(); dqn_curve(); behavior(); overview()
