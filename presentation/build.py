"""Builds the deck. Run charts.py and tiles.py first, then: python3 presentation/build.py"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_CONNECTOR, MSO_SHAPE
from pptx.enum.text import PP_ALIGN
from pptx.oxml.ns import qn
from notes import NOTES

HERE = os.path.dirname(os.path.abspath(__file__))
IMG = lambda n: os.path.join(HERE, n)
SPRITE = lambda n: os.path.join(HERE, '..', 'public', 'sprites', n + '.png')
TILE = lambda n: os.path.join(HERE, 'tiles', n + '.png')
rgb = lambda h: RGBColor.from_string(h)
BG, INK, MUTE, RULE = rgb('FBF6EC'), rgb('2B2420'), rgb('857A6E'), rgb('DCCFBA')
ACC, BLUE, BASE, SEARCH = rgb('E0483C'), rgb('2F6FB3'), rgb('CFC3B2'), rgb('7A6F64')
AGENT = {'mc': rgb('F0883A'), 'sarsa': rgb('3D85C6'), 'q': rgb('4BA86B'), 'dqn': rgb('8A5CC2')}
FONT, MATH = 'Arial', 'Times New Roman'
L, C, RT = PP_ALIGN.LEFT, PP_ALIGN.CENTER, PP_ALIGN.RIGHT
W, H, M, TOTAL = 13.333, 7.5, 0.6, 19
DECK = 'Learning to Play Goita with Reinforcement Learning'
MASCOT = {'MOTIVATION': '25', 'THE GAME': '16', 'PROBLEM': '77', 'METHOD': '26', 'EVALUATION': '19',
          'RESULTS': '6', 'ANALYSIS': '149', 'EXTENSION': '151', 'SUMMARY': '150'}

prs = Presentation(); prs.slide_width = Inches(W); prs.slide_height = Inches(H)
TITLES = []


def tb(s, x, y, w, h, text, size, bold=False, color=INK, align=L, font=FONT, italic=False, spc=None, gap=0):
    """text: str, or list of paragraphs; a paragraph is a str or a list of (text, bold, color[, baseline]) runs."""
    t = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = t.text_frame; tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    for i, para in enumerate(text if isinstance(text, list) else [text]):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); p.alignment = align; p.space_after = Pt(gap)
        for run in ([(para, bold, color)] if isinstance(para, str) else para):
            r = p.add_run(); r.text = run[0]; f = r.font
            f.size = Pt(size); f.bold = run[1]; f.color.rgb = run[2]; f.name = font; f.italic = italic
            rpr = r._r.get_or_add_rPr()
            if spc: rpr.set('spc', str(spc))
            if len(run) > 3: rpr.set('baseline', str(run[3]))
    return t


def bullets(s, x, y, w, items, size=24, gap=13):
    """items: str, (bold_prefix, rest), or a list of runs."""
    paras = []
    for it in items:
        runs = it if isinstance(it, list) else ([(it[0], True, INK), (it[1], False, INK)] if isinstance(it, tuple) else [(it, False, INK)])
        paras.append([('•  ', True, ACC)] + runs)
    return tb(s, x, y, w, 4, paras, size, gap=gap)


def line(s, x1, y1, x2, y2, color=RULE, w=1):
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = color; c.line.width = Pt(w)
    c._element.spPr.append(c._element.makeelement(qn('a:effectLst'), {}))


def dot(s, x, y, d, color):
    o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    o.fill.solid(); o.fill.fore_color.rgb = color; o.line.fill.background(); o.shadow.inherit = False
    return o


def blank():
    s = prs.slides.add_slide(prs.slide_layouts[6]); f = s.background.fill; f.solid(); f.fore_color.rgb = BG
    n = len(prs.slides)
    s.notes_slide.notes_text_frame.text = NOTES[n - 1]
    line(s, 0, H - 0.03, W * n / TOTAL, H - 0.03, ACC, 4)
    return s


def page(kicker, title):
    s = blank(); n = len(prs.slides); TITLES.append(title)
    tb(s, M, 0.48, 9, 0.3, kicker, 13, True, ACC, spc=220)
    tb(s, M, 0.8, 10.9, 0.7, title, 34, True)
    s.shapes.add_picture(SPRITE(MASCOT[kicker]), Inches(W - M - 1.0), Inches(0.42), height=Inches(1.0))
    line(s, M, 1.6, W - M, 1.6); line(s, M, 1.6, M + 1.1, 1.6, ACC, 3)
    tb(s, M, 6.98, 8, 0.25, DECK, 11, color=MUTE)
    tb(s, W - M - 2, 6.98, 2, 0.25, f'{n:02d} / {TOTAL}', 11, color=MUTE, align=RT)
    return s


def foot(s, text, y=6.5):
    tb(s, M, y, W - 2 * M, 0.3, text, 15, color=MUTE)


def head(s, x, y, w, text):
    tb(s, x, y, w, 0.4, text, 14, True, ACC, spc=180)


def chart_slide(kicker, title, img, stat, cap, items, note, stat_size=54):
    s = page(kicker, title)
    s.shapes.add_picture(IMG(img), Inches(M), Inches(1.9), width=Inches(7.3))
    line(s, 8.2, 2.0, 8.2, 6.2)
    tb(s, 8.5, 1.9, 4.25, 1.0, stat, stat_size, True, ACC)
    tb(s, 8.5, 2.98, 4.25, 0.4, cap, 18, color=MUTE)
    line(s, 8.5, 3.6, W - M, 3.6)
    bullets(s, 8.5, 3.85, 4.25, items, 24, 12)
    foot(s, note)
    return s


def table(s, y, cols, header, rows, row_h=0.7, size=23):
    """cols: (x, w, align). rows: (dot_color, [cells], bold_from_col or None, muted_suffix)."""
    for (x, w, al), h in zip(cols, header):
        tb(s, x, y, w, 0.3, h, 14, True, MUTE, al, spc=120)
    line(s, M, y + 0.42, W - M, y + 0.42, INK, 1.25)
    for i, (color, cells, strong, suffix) in enumerate(rows):
        yy = y + 0.6 + i * row_h
        dot(s, M + 0.05, yy + 0.12, 0.2, color)
        for j, ((x, w, al), v) in enumerate(zip(cols, cells)):
            b = j == 0 or (strong is not None and j >= strong)
            runs = [(v, b, ACC if (b and j and strong == 1) else INK)] + ([(suffix, False, MUTE)] if suffix and j == 0 else [])
            tb(s, x + (0.42 if j == 0 else 0), yy, w, 0.45, [runs], size, align=al)
        if i < len(rows) - 1: line(s, M, yy + row_h - 0.12, W - M, yy + row_h - 0.12)


# 1 title
s = blank(); TITLES.append('Title')
tb(s, 0.9, 0.95, 11.5, 0.3, 'FINAL PROJECT  ·  INTRODUCTION TO MACHINE LEARNING 2026', 14, True, ACC, spc=260)
tb(s, 0.9, 1.45, 11.6, 1.9, ['Learning to Play Goita', 'with Reinforcement Learning'], 50, True)
line(s, 0.9, 3.35, 2.4, 3.35, ACC, 4)
tb(s, 0.9, 3.6, 11.5, 0.5, 'Self-Play RL vs. Monte Carlo Search', 28, color=INK)
tb(s, 0.9, 4.3, 11.5, 0.4, [[('Betty', True, INK), ('    Goita: a 4-player Japanese team card game with hidden information', False, MUTE)]], 18)
for i, (n, rot) in enumerate(zip(['150', '6', '149', '26', '25', '77', '19', '16'], [-5, 3, -2, 4, -4, 2, -3, 5])):
    p = s.shapes.add_picture(TILE(n), Inches(0.75 + i * 1.5), Inches(5.05 + (0.08 if i % 2 else 0)), height=Inches(1.7)); p.rotation = rot

# 2
s = page('MOTIVATION', 'I built an online Goita game')
p = s.shapes.add_picture(IMG('game.png'), Inches(M), Inches(1.95), width=Inches(7.3)); p.line.color.rgb = RULE; p.line.width = Pt(1)
line(s, 8.2, 2.0, 8.2, 6.5)
bullets(s, 8.5, 1.95, 4.25, ['Online or in Discord', 'CPU fills empty seats', ('CPU: ', 'Monte Carlo search'), 'It never learns'], 24, 11)
tb(s, 8.5, 4.22, 4.25, 0.5, 'Can RL learn to beat it?', 26, True, ACC)
line(s, 8.5, 4.9, W - M, 4.9)
s.shapes.add_picture(IMG('qr.png'), Inches(8.5), Inches(5.05), height=Inches(1.45))
tb(s, 10.2, 5.35, 2.6, 0.4, 'Play it now', 24, True)
tb(s, 10.2, 5.85, 2.6, 0.5, ['pokemon-goita', '.onrender.com'], 14, color=MUTE)

# 3
s = page('THE GAME', 'Goita in one minute')
bullets(s, M, 1.9, 8.0, ['4 players, 2 teams, partners sit opposite', '8 hidden tiles each, 32 tiles in total',
        'Attack: one tile face-down, then one face-up', 'Others receive with the same kind, or pass',
        'Empty your hand: your team scores the last tile', 'First team to 150 points wins'], 22, 7)
cx, cy = 10.75, 3.3
o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(cx - 0.85), Inches(cy - 0.85), Inches(1.7), Inches(1.7))
o.fill.background(); o.line.color.rgb = RULE; o.line.width = Pt(1.5); o.shadow.inherit = False
tb(s, cx - 0.85, cy - 0.17, 1.7, 0.35, '2 vs 2', 18, True, MUTE, C)
for dx, dy, col, lab in [(0, -1.1, BLUE, 'Partner'), (0, 1.1, BLUE, 'You'), (-1.1, 0, ACC, 'Opponent'), (1.1, 0, ACC, 'Opponent')]:
    dot(s, cx + dx - 0.17, cy + dy - 0.17, 0.34, col)
    if dx == 0: tb(s, cx + 0.3, cy + dy - 0.15, 1.5, 0.3, lab, 15, True, col)
    else: tb(s, cx + dx - 0.75, cy + 0.25, 1.5, 0.3, lab, 15, True, col, C)
line(s, M, 4.95, W - M, 4.95)
for i, (n, c) in enumerate([('150', '×2'), ('6', '×2'), ('149', '×2'), ('26', '×4'), ('25', '×4'), ('77', '×4'), ('19', '×4'), ('16', '×10')]):
    x = M + 0.25 + i * 1.5
    s.shapes.add_picture(TILE(n), Inches(x), Inches(5.08), height=Inches(1.35))
    tb(s, x, 6.43, 1.13, 0.3, c, 16, True, MUTE, C)

# 4
s = page('PROBLEM', 'RL formulation')
y = 1.95
for i, (k, v) in enumerate([('Episode', 'One round (median 16 decisions)'), ('State', 'Only what I see: my hand, face-up tiles, hand sizes'),
                            ('Action', 'A legal move: attack, receive, or pass'), ('Reward', 'At the end: own team points − opponent points')]):
    tb(s, M, y, 2.3, 0.5, k, 26, True, ACC); tb(s, 3.0, y, 9.7, 0.5, v, 26)
    y += 0.92
    line(s, M, y - 0.2, W - M, y - 0.2)
for i, t in enumerate(['Partially observable', '4 agents, 2 teams', 'Delayed reward']):
    x = M + i * 4.1
    tb(s, x, 5.8, 3.9, 0.4, t, 22, True, MUTE, C)
    if i: line(s, x - 0.1, 5.75, x - 0.1, 6.3)

# 5
s = page('METHOD', 'Linear action-value function')
tb(s, M, 1.85, W - 2 * M, 0.9, 'Q(s, a) = w · φ(s, a)', 44, True, BLUE, C, MATH, italic=True)
line(s, M, 2.95, W - M, 2.95)
head(s, M, 3.2, 5.8, 'SETUP')
bullets(s, M, 3.65, 5.8, ['Sparse binary features', [('2', False, INK), ('20', False, INK, 30000), (' hashed weights', False, INK)],
        'Four seats share one model', 'ε-greedy, 0.2 to 0.02'], 24, 9)
line(s, 6.65, 3.2, 6.65, 6.3)
head(s, 6.95, 3.2, 5.8, 'FEATURES  φ(s, a)')
bullets(s, 6.95, 3.65, 5.8, ['Move type and tile kind', 'Tiles left per player', 'Unseen tiles (card counting)'], 24, 9)

# 6
s = page('METHOD', 'How the agent picks a move')
for i, n in enumerate(['16', '16', '16', '77', '6', '150']):
    s.shapes.add_picture(TILE(n), Inches(M - 0.05 + i * 1.0), Inches(1.8), height=Inches(1.15))
tb(s, M, 3.0, 7.3, 0.3, 'My hand, my turn to attack (real test deal, SARSA)', 15, color=MUTE)
for x, w, t, al in [(M, 2.6, 'FACE-DOWN', L), (3.4, 2.6, 'FACE-UP', L), (6.0, 1.9, 'Q(s, a)', RT)]:
    tb(s, x, 3.55, w, 0.3, t, 14, True, MUTE, al, spc=120)
line(s, M, 3.95, 7.9, 3.95, INK, 1.25)
for j, (d, dn, u, un, q) in enumerate([('16', 'Pidgey', '6', 'Charizard', '+1.42'), ('16', 'Pidgey', '16', 'Pidgey', '−0.48'),
                                      ('77', 'Ponyta', '6', 'Charizard', '−2.37'), ('150', 'Mewtwo', '77', 'Ponyta', '−16.19')]):
    y = 4.08 + j * 0.6; best = j == 0; col = ACC if best else INK
    for x, n, t in [(M, d, dn), (3.4, u, un)]:
        s.shapes.add_picture(SPRITE(n), Inches(x), Inches(y - 0.02), height=Inches(0.46))
        tb(s, x + 0.6, y + 0.03, 2.1, 0.4, t, 22, best, col)
    tb(s, 6.0, y + 0.03, 1.9, 0.4, q, 22, best, col, RT)
    if j < 3: line(s, M, y + 0.52, 7.9, y + 0.52)
tb(s, M, 6.5, 7.3, 0.3, 'Top row: the move the agent plays.', 15, color=MUTE)
line(s, 8.2, 2.0, 8.2, 6.2)
bullets(s, 8.5, 2.0, 4.25, ['10 legal moves', [('Q = w · φ', True, INK), (' for each', False, INK)], 'Play the highest Q', 'No search at play time'], 24, 14)

# 7
s = page('METHOD', 'Three RL algorithms from the course')
for i, (a, n, t, d) in enumerate([('mc', 'Monte Carlo control', [('target = G', True, INK)], ['Final margin of the round', 'Unbiased, noisy']),
                                  ('sarsa', 'SARSA', [('target = Q(s′, a′)', True, INK)], ['Next action taken', 'On-policy']),
                                  ('q', 'Q-learning', [('target = max', True, INK), ('a', True, INK, -25000), (' Q(s′, a)', True, INK)], ['Best next action', 'Off-policy'])]):
    x = M + i * 4.1
    dot(s, x, 2.08, 0.22, AGENT[a]); tb(s, x + 0.38, 1.97, 3.5, 0.5, n, 24, True)
    tb(s, x, 2.7, 3.9, 0.5, [t], 26, font=MATH, italic=True)
    tb(s, x, 3.4, 3.8, 0.9, d, 20, color=MUTE, gap=4)
    if i: line(s, x - 0.22, 2.0, x - 0.22, 4.25)
line(s, M, 4.5, W - M, 4.5)
tb(s, M, 4.8, W - 2 * M, 0.7, 'w ← w + α ( target − Q(s, a) ) φ(s, a)', 34, True, BLUE, C, MATH, italic=True)
tb(s, M, 5.75, W - 2 * M, 0.4, 'Same update rule, different target', 20, color=MUTE, align=C)
foot(s, '1,000,000 self-play rounds each, about 85 s per run.')

# 8
s = page('EVALUATION', 'Baselines and evaluation')
head(s, M, 1.95, 5.8, 'OPPONENTS')
for i, (col, b, r) in enumerate([(BASE, 'Random', 'any legal move'), (BASE, 'Rule bot', 'hand-written rules'), (SEARCH, 'Search bot', 'the game CPU')]):
    y = 2.45 + i * 0.75
    dot(s, M + 0.03, y + 0.1, 0.22, col); tb(s, M + 0.45, y, 5.4, 0.5, [[(b, True, INK), ('   ' + r, False, INK)]], 24)
line(s, 6.65, 1.95, 6.65, 5.2)
head(s, 6.95, 1.95, 5.8, 'PAIRED-DEAL EVALUATION')
bullets(s, 6.95, 2.45, 5.8, ['Each deal played twice', 'Seats swapped', 'Unseen test deals only', 'Team margin, 95% CI'], 24, 11)
line(s, M, 5.45, W - M, 5.45)
tb(s, M, 5.7, W - 2 * M, 0.5, [[('Search bot  ', True, INK), ('samples hidden hands and simulates every move', False, MUTE)]], 20)

# 9
s = page('EVALUATION', 'How sure are we?')
tb(s, M, 1.85, W - 2 * M, 0.9, '95% CI = mean ± 1.96 · SD / √n', 40, True, BLUE, C, MATH, italic=True)
line(s, M, 2.95, W - M, 2.95)
for i, (big, cap, sub) in enumerate([('20,000', 'rounds per comparison', '2,000 vs search, which is slow'),
                                     ('35%', 'less variance', 'Paired deals. One round: SD 31'),
                                     ('+3.08', 'smallest result', 'CI 1.9 to 4.3, zero is outside')]):
    x = M + i * 4.1
    tb(s, x, 3.35, 3.8, 1.0, big, 60, True, ACC)
    tb(s, x, 4.6, 3.8, 0.5, cap, 24, True)
    tb(s, x, 5.2, 3.8, 0.5, sub, 18, color=MUTE)
    if i: line(s, x - 0.22, 3.4, x - 0.22, 5.7)
foot(s, 'Test deals are never seen in training.')

# 10
chart_slide('RESULTS', 'Learning curve', 'curve.png', '5k rounds', 'of self-play to pass the rule bot',
            ['Starts at −38 per round', 'Flat after about 20k', 'MC control noisier early'],
            'Each point: 2,000 paired deals vs the rule bot. First 200k of 1M rounds shown.')

# 11
s = page('RESULTS', 'RL matches search against the rule bot')
table(s, 1.95, [(M, 3.6, L), (4.3, 2.8, C), (7.2, 2.8, C), (10.0, 2.7, C)], ['AGENT', 'VS RANDOM', 'VS RULE BOT', 'WIN % VS RULE'],
      [(BASE, ['Rule bot', '+17.97 ± 0.33', '', ''], None, ''), (SEARCH, ['Search bot', '', '+10.66 ± 1.11', '62.0%'], None, ''),
       (AGENT['mc'], ['MC control', '+24.55 ± 0.28', '+10.77 ± 0.35', '66.0%'], 0, ''),
       (AGENT['sarsa'], ['SARSA', '+25.11 ± 0.28', '+10.75 ± 0.34', '66.5%'], 0, ''),
       (AGENT['q'], ['Q-learning', '+24.02 ± 0.29', '+10.34 ± 0.35', '66.5%'], 0, '')], 0.72)
foot(s, 'Points per round (team margin). ± is the 95% CI. 10,000 paired deals (search bot: 1,000).')

# 12
chart_slide('RESULTS', 'RL beats the search bot head-to-head', 'h2h.png', '+3 to +5', 'points per round over the search bot',
            ['No CI includes 0', 'RL: one dot product', 'Search: 200 deals'], '1,000 paired deals never seen in training.')

# 13
chart_slide('ANALYSIS', 'Testing the hypothesis', 'hyp.png', '+4.1 → −4.8', 'RL margin flips with RL rollouts',
            ['Same search, 100 deals', 'Only rollouts change', 'Search misjudged others'],
            '2,000 paired deals. With RL rollouts, search scores +13.6 vs the rule bot (was +10.1).', 44)

# 14
chart_slide('ANALYSIS', 'Which features matter?', 'abl.png', '+10.8 → +0.3', 'without the hand shape features',
            ['Drop one group, retrain', 'Card memory: half the gain', 'Hand sizes: small'],
            'SARSA, 1M rounds per model, 10,000 paired deals vs the rule bot.', 44)

# 15
s = page('RESULTS', 'Full matches to 150 points')
table(s, 1.95, [(M, 4.4, L), (5.2, 3.6, C), (9.0, 3.6, C)], ['AGENT', 'VS RULE BOT', 'VS SEARCH BOT'],
      [(AGENT['mc'], ['MC control', '86.8% ± 1.8', '70.9% ± 2.8'], None, ''), (AGENT['sarsa'], ['SARSA', '86.1% ± 1.8', '67.8% ± 3.1'], None, ''),
       (AGENT['q'], ['Q-learning', '86.3% ± 1.8', '64.7% ± 3.1'], None, ''),
       (AGENT['dqn'], ['DQN', '94.0% ± 1.2', '81.0% ± 2.5'], 1, '  (extension)')], 0.72)
tb(s, M, 5.55, W - 2 * M, 0.5, [[('Small margins add up: ', True, INK), ('about 7 rounds per match', False, INK)]], 22)
foot(s, 'Match win rate, 95% CI. 2,000 matches vs rule bot, 1,000 vs search bot, teams swapped.')

# 16
chart_slide('EXTENSION', 'Deep Q-Network', 'dqn.png', '+16.4', 'vs the rule bot (linear: +10.8)',
            ['MLP 79 → 64 → 64 → 1', 'Replay + target net', '+10.3 vs search bot', '+5.4 vs linear agent'],
            '400k self-play rounds, about 100 min on one core. Curve: 2,000 pairs per point.')

# 17
chart_slide('EXTENSION', 'Learning the redeal choice: a bandit', 'fiveshi.png', '+1.8', 'per decision, LinUCB over search',
            ['Partner has 5 Pawns', 'Arms: continue, redeal', 'Continuing costs 13', 'King in hand: continue'],
            '10,000 held-out deals, DQN plays the round. 40k training draws, 3 seeds.')

# 18
s = page('SUMMARY', 'Results at a glance')
s.shapes.add_picture(IMG('overview.png'), Inches(M), Inches(1.82), width=Inches(W - 2 * M))
foot(s, 'Average points gained over the baseline (0). One shared scale.')

# 19
s = page('SUMMARY', 'Conclusion')
for i, t in enumerate(['Linear Q learns by self-play in about 20k rounds', 'Beats search by 3 to 5 per round, wins 65 to 71%',
                       'Search loses: its rollouts assume the rule bot', 'DQN is stronger still: +16.4 vs the rule bot', 'LinUCB learns the five-Pawn redeal choice']):
    y = 1.95 + i * 0.66
    tb(s, M, y, 0.7, 0.5, f'{i + 1:02d}', 24, True, ACC); tb(s, M + 0.8, y, 9.2, 0.5, t, 24)
s.shapes.add_picture(IMG('qr.png'), Inches(10.95), Inches(1.95), height=Inches(1.75))
tb(s, 10.5, 3.8, 2.65, 0.4, 'Play it now', 20, True, align=C)
line(s, M, 5.45, W - M, 5.45)
for y, k, v in [(5.7, 'LIMITS', 'Hand-made features, one bandit context, no tests vs humans'), (6.25, 'CODE', 'github.com/yehyu2004/pokemon-goita')]:
    tb(s, M, y + 0.05, 1.2, 0.3, k, 13, True, ACC, spc=180); tb(s, M + 1.3, y, 11, 0.4, v, 19)

assert len(prs.slides) == TOTAL == len(NOTES)
OUT = IMG('goita_rl_presentation.pptx')
prs.save(OUT)
bad = []
out = [f'# Speaker script: {DECK}', '', 'Target: about 13 min talk + 4 min Q&A (17 min total).', '']
for i, sl in enumerate(prs.slides, 1):
    nt = sl.notes_slide.notes_text_frame.text
    for t in [sh.text_frame.text for sh in sl.shapes if sh.has_text_frame] + [nt]:
        if '—' in t or '–' in t or '--' in t: bad.append((i, t[:60]))
    out += [f'## Slide {i}: {TITLES[i - 1]}', '', nt, '']
open(IMG('speaker_script.md'), 'w').write('\n'.join(out))
print('dash hits:', bad)
