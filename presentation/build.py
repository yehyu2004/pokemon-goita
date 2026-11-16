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
W, H, M, MAIN, TOTAL = 13.333, 7.5, 0.6, 18, 23
DECK = 'Learning to Play Goita with Reinforcement Learning'
MASCOT = {'MOTIVATION': '25', 'THE GAME': '16', 'PROBLEM': '77', 'METHOD': '26', 'EVALUATION': '19',
          'RESULTS': '6', 'ANALYSIS': '149', 'EXTENSION': '151', 'SUMMARY': '150', 'BACKUP': '19'}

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


def arrow(s, x1, y1, x2, y2, color=MUTE, w=1.5):
    c = s.shapes.add_connector(MSO_CONNECTOR.STRAIGHT, Inches(x1), Inches(y1), Inches(x2), Inches(y2))
    c.line.color.rgb = color; c.line.width = Pt(w)
    ln = c.line._get_or_add_ln(); ln.append(ln.makeelement(qn('a:tailEnd'), {'type': 'triangle'}))
    c._element.spPr.append(c._element.makeelement(qn('a:effectLst'), {}))


def dot(s, x, y, d, color):
    o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(x), Inches(y), Inches(d), Inches(d))
    o.fill.solid(); o.fill.fore_color.rgb = color; o.line.fill.background(); o.shadow.inherit = False
    return o


def blank():
    s = prs.slides.add_slide(prs.slide_layouts[6]); f = s.background.fill; f.solid(); f.fore_color.rgb = BG
    n = len(prs.slides)
    s.notes_slide.notes_text_frame.text = NOTES[n - 1]
    line(s, 0, H - 0.03, W * min(n, MAIN) / MAIN, H - 0.03, ACC, 4)
    return s


def page(kicker, title):
    s = blank(); n = len(prs.slides); TITLES.append(title)
    tb(s, M, 0.43, 9, 0.3, kicker, 16, True, ACC, spc=220)
    tb(s, M, 0.8, 10.9, 0.7, title, 34, True)
    s.shapes.add_picture(SPRITE(MASCOT[kicker]), Inches(W - M - 1.0), Inches(0.42), height=Inches(1.0))
    line(s, M, 1.6, W - M, 1.6); line(s, M, 1.6, M + 1.1, 1.6, ACC, 3)
    tb(s, M, 6.95, 8, 0.25, DECK, 14, color=MUTE)
    tb(s, W - M - 2, 6.98, 2, 0.25, f'{n:02d} / {MAIN}' if n <= MAIN else 'Backup', 14, color=MUTE, align=RT)
    return s


def foot(s, text, y=6.45):
    tb(s, M, y, W - 2 * M, 0.3, text, 18, color=MUTE)


def head(s, x, y, w, text):
    tb(s, x, y - 0.05, w, 0.4, text, 17, True, ACC, spc=160)


def chart_slide(kicker, title, img, items, note):
    s = page(kicker, title)
    s.shapes.add_picture(IMG(img), Inches(M), Inches(1.9), width=Inches(6.7))
    line(s, 7.6, 2.0, 7.6, 6.2)
    bullets(s, 7.9, 2.05, 4.83, items, 24, 16)
    foot(s, note)
    return s


def table(s, y, cols, header, rows, row_h=0.7, size=23):
    """cols: (x, w, align). rows: (dot_color, [cells], bold_from_col or None, muted_suffix)."""
    for (x, w, al), h in zip(cols, header):
        tb(s, x, y - 0.03, w, 0.3, h, 18, True, MUTE, al)
    line(s, M, y + 0.42, W - M, y + 0.42, INK, 1.25)
    for i, (color, cells, strong, suffix) in enumerate(rows):
        yy = y + 0.6 + i * row_h
        dot(s, M + 0.05, yy + 0.12, 0.2, color)
        for j, ((x, w, al), v) in enumerate(zip(cols, cells)):
            b = j == 0 or (strong is not None and j >= strong)
            runs = [(v, b, INK)] + ([(suffix, False, MUTE)] if suffix and j == 0 else [])
            tb(s, x + (0.42 if j == 0 else 0), yy, w, 0.45, [runs], size, align=al)
        if i < len(rows) - 1: line(s, M, yy + row_h - 0.12, W - M, yy + row_h - 0.12)


# 1 title
s = blank(); TITLES.append('Title')
tb(s, 0.9, 0.95, 11.5, 0.3, 'FINAL PROJECT  ·  INTRODUCTION TO MACHINE LEARNING 2026', 18, True, ACC, spc=220)
tb(s, 0.9, 1.45, 11.6, 1.9, ['Learning to Play Goita', 'with Reinforcement Learning'], 50, True)
line(s, 0.9, 3.35, 2.4, 3.35, ACC, 4)
tb(s, 0.9, 3.6, 11.5, 0.5, 'Self-Play RL vs. Monte Carlo Search', 28, color=INK)
tb(s, 0.9, 4.3, 11.5, 0.4, [[('Betty', True, INK), ('    Goita: a 4-player Japanese team card game with hidden information', False, MUTE)]], 21)
for i, (n, rot) in enumerate(zip(['150', '6', '149', '26', '25', '77', '19', '16'], [-5, 3, -2, 4, -4, 2, -3, 5])):
    p = s.shapes.add_picture(TILE(n), Inches(0.75 + i * 1.5), Inches(5.05 + (0.08 if i % 2 else 0)), height=Inches(1.7)); p.rotation = rot

# 2
s = page('MOTIVATION', 'I built an online Goita game')
p = s.shapes.add_picture(IMG('game.png'), Inches(M), Inches(1.95), width=Inches(6.9)); p.line.color.rgb = RULE; p.line.width = Pt(1)
line(s, 7.8, 2.0, 7.8, 6.5)
bullets(s, 8.1, 1.95, 4.65, ['Online or in Discord', 'CPU fills empty seats', ('CPU: ', 'Monte Carlo search'), 'Up to 200 deals per move',
        'It never learns', ('Goal: ', 'beat it by self-play')], 24, 9)
line(s, 8.1, 5.1, W - M, 5.1)
s.shapes.add_picture(IMG('qr.png'), Inches(8.1), Inches(5.25), height=Inches(1.3))
tb(s, 9.6, 5.35, 3.15, 0.4, 'Play it now', 24, True)
tb(s, 9.6, 5.85, 3.15, 0.6, ['pokemon-goita', '.onrender.com'], 18, color=MUTE)

# 3
s = page('THE GAME', 'Goita rules')
bullets(s, M, 1.9, 8.0, ['4 players, 2 teams, partners sit opposite', '8 hidden tiles each, 32 tiles in total',
        'Attack: one tile face-down, then one face-up', 'Others receive with the same kind, or pass',
        'Empty your hand: your team scores the last tile', 'First team to 150 points wins'], 22, 7)
cx, cy = 10.75, 3.3
o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(cx - 0.85), Inches(cy - 0.85), Inches(1.7), Inches(1.7))
o.fill.background(); o.line.color.rgb = RULE; o.line.width = Pt(1.5); o.shadow.inherit = False
tb(s, cx - 0.85, cy - 0.17, 1.7, 0.35, '2 vs 2', 18, True, MUTE, C)
for dx, dy, col, lab in [(0, -1.1, BLUE, 'Partner'), (0, 1.1, BLUE, 'You'), (-1.1, 0, ACC, 'Opponent'), (1.1, 0, ACC, 'Opponent')]:
    dot(s, cx + dx - 0.17, cy + dy - 0.17, 0.34, col)
    if dx == 0: tb(s, cx + 0.3, cy + dy - 0.17, 1.5, 0.3, lab, 18, True, col)
    else: tb(s, cx + dx - 0.75, cy + 0.25, 1.5, 0.3, lab, 18, True, col, C)
line(s, M, 4.95, W - M, 4.95)
for i, (n, c) in enumerate([('150', '×2'), ('6', '×2'), ('149', '×2'), ('26', '×4'), ('25', '×4'), ('77', '×4'), ('19', '×4'), ('16', '×10')]):
    x = M + 0.25 + i * 1.5
    s.shapes.add_picture(TILE(n), Inches(x), Inches(5.08), height=Inches(1.35))
    tb(s, x, 6.42, 1.13, 0.3, c, 18, True, MUTE, C)

# 4
s = page('PROBLEM', 'RL formulation')
y = 1.95
for i, (k, v) in enumerate([('Episode', 'One round (median 16 decisions)'), ('State', 'Only what I see: my hand, face-up tiles, hand sizes'),
                            ('Action', 'A legal move: attack, receive, or pass'), ('Reward', 'At the end: own team points − opponent points')]):
    tb(s, M, y, 2.3, 0.5, k, 26, True, ACC); tb(s, 3.0, y, 9.7, 0.5, v, 26)
    y += 0.92
    line(s, M, y - 0.2, W - M, y - 0.2)
for i, t in enumerate(['24 of 32 tiles hidden', 'Reward 0 until round end', 'No discounting (γ = 1)']):
    x = M + i * 4.1
    tb(s, x, 5.82, 3.9, 0.4, t, 20, True, MUTE, C)
    if i: line(s, x - 0.1, 5.75, x - 0.1, 6.3)

# 5
s = page('METHOD', 'Linear action-value function')
tb(s, M, 1.85, W - 2 * M, 0.9, 'Q(s, a) = w · φ(s, a)', 44, True, BLUE, C, MATH, italic=True)
line(s, M, 2.95, W - M, 2.95)
head(s, M, 3.2, 5.8, 'SETUP')
bullets(s, M, 3.65, 5.8, ['Sparse binary features', [('2', False, INK), ('20', False, INK, 30000), (' hashed weights', False, INK)],
        'Four seats share one model', 'ε-greedy 0.2 to 0.02, α = 0.02'], 24, 9)
line(s, 6.65, 3.2, 6.65, 6.3)
head(s, 6.95, 3.2, 5.8, 'FEATURES  φ(s, a)')
bullets(s, 6.95, 3.65, 5.8, ['Move type and tile kind', 'My hand after the move', 'Tiles left per player', 'Unseen tiles (card counting)'], 24, 9)

# 6
s = page('METHOD', 'How the agent picks a move')
for i, n in enumerate(['16', '16', '16', '77', '6', '150']):
    s.shapes.add_picture(TILE(n), Inches(M - 0.05 + i * 1.0), Inches(1.8), height=Inches(1.15))
tb(s, M, 3.0, 7.3, 0.3, 'My hand, my turn to attack (real test deal, SARSA)', 18, color=MUTE)
for x, w, t, al in [(M, 2.6, 'Face-down', L), (3.4, 2.6, 'Face-up', L), (6.0, 1.9, 'Q(s, a)', RT)]:
    tb(s, x, 3.52, w, 0.3, t, 18, True, MUTE, al)
line(s, M, 3.95, 7.9, 3.95, INK, 1.25)
for j, (d, dn, u, un, q) in enumerate([('16', 'Pidgey', '6', 'Charizard', '+1.42'), ('16', 'Pidgey', '16', 'Pidgey', '−0.48'),
                                      ('77', 'Ponyta', '6', 'Charizard', '−2.37'), ('150', 'Mewtwo', '77', 'Ponyta', '−16.19')]):
    y = 4.08 + j * 0.6; best = j == 0; col = ACC if best else INK
    for x, n, t in [(M, d, dn), (3.4, u, un)]:
        s.shapes.add_picture(SPRITE(n), Inches(x), Inches(y - 0.02), height=Inches(0.46))
        tb(s, x + 0.6, y + 0.03, 2.1, 0.4, t, 22, best, col)
    tb(s, 6.0, y + 0.03, 1.9, 0.4, q, 22, best, col, RT)
    if j < 3: line(s, M, y + 0.52, 7.9, y + 0.52)
tb(s, M, 6.45, 7.3, 0.3, 'Top row: the move the agent plays.', 18, color=MUTE)
line(s, 8.2, 2.0, 8.2, 6.2)
bullets(s, 8.45, 2.0, 4.3, ['10 legal moves', '33 active features each', [('Q = w · φ', True, INK), (' for each', False, INK)], 'King face-down: −9 to −16', 'No search at play time'], 24, 14)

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
tb(s, M, 5.75, W - 2 * M, 0.4, 's′ is the same player’s next decision. α = 0.02, no discounting.', 20, color=MUTE, align=C)
foot(s, '1,000,000 self-play rounds each, about 85 s per run.')

# 8
s = page('EVALUATION', 'Baselines and evaluation')
head(s, M, 1.95, 5.8, 'OPPONENTS')
for i, (col, b, r) in enumerate([(BASE, 'Random', 'uniform over the legal moves'), (BASE, 'Rule-based bot', 'fixed hand-written rules'),
                                 (SEARCH, 'Monte Carlo search bot', 'game CPU: up to 200 deals per move, no learning')]):
    y = 2.45 + i * 0.98
    dot(s, M + 0.03, y + 0.1, 0.22, col); tb(s, M + 0.45, y, 6.4, 0.4, b, 24, True); tb(s, M + 0.45, y + 0.45, 6.4, 0.35, r, 18, color=MUTE)
line(s, 7.7, 1.95, 7.7, 5.25)
head(s, 8.0, 1.95, 4.7, 'PAIRED-DEAL EVALUATION')
bullets(s, 8.0, 2.45, 4.7, ['Each deal played twice', 'Seats swapped', 'Unseen test deals only', 'Team margin, 95% CI'], 24, 11)
line(s, M, 5.5, W - M, 5.5)
tb(s, M, 5.75, W - 2 * M, 0.5, [[('Team margin  ', True, INK), ('my team’s points minus the other team’s, per round', False, MUTE)]], 20)

# 9
s = page('EVALUATION', 'Sample sizes and confidence intervals')
tb(s, M, 1.85, W - 2 * M, 0.9, '95% CI = mean ± 1.96 · SD / √n', 40, True, BLUE, C, MATH, italic=True)
line(s, M, 2.95, W - M, 2.95)
head(s, M, 3.2, 5.8, 'SAMPLE SIZE')
bullets(s, M, 3.65, 5.8, ['Rule-based, random: 20,000 rounds', 'Monte Carlo search: 2,000 rounds', 'Smallest: +3.08, CI 1.9 to 4.3'], 24, 11)
line(s, 6.65, 3.2, 6.65, 5.6)
head(s, 6.95, 3.2, 5.8, 'LESS CARD LUCK')
bullets(s, 6.95, 3.65, 5.8, ['One round: SD about 31', 'Paired: 35% less variance', 'Test deals unseen in training'], 24, 11)

# 10
chart_slide('RESULTS', 'Passes the rule-based bot in 5k rounds', 'curve.png',
            ['Starts at −38 per round', 'Flat after about 20k', 'MC control noisier early'],
            'Points per round vs the rule-based bot, 2,000 paired deals per point. First 200k of 1M rounds.')

# 12
chart_slide('RESULTS', 'RL beats Monte Carlo search head-to-head', 'h2h.png',
            ['Tied vs rule-based bot: +10.5', 'Head-to-head: RL +3 to +5', 'No CI includes 0', 'RL move: one dot product', 'Search move: up to 200 deals'], 'Points per round vs Monte Carlo search. 1,000 unseen paired deals. Wins: share of rounds won.')

# 13
chart_slide('ANALYSIS', 'Search loses: rollouts assume rule-based play', 'hyp.png',
            ['Rollouts use rule-based play', 'Test: roll out with RL', 'Same search, 100 deals', 'RL margin: +4.1 to −4.8'],
            '2,000 paired deals. With RL rollouts, search scores +13.6 vs the rule-based bot (was +10.1).')

# 15
s = page('RESULTS', '65 to 71% match wins vs Monte Carlo search')
table(s, 1.95, [(M, 4.4, L), (5.2, 3.6, C), (9.0, 3.6, C)], ['Agent', 'vs rule-based bot', 'vs Monte Carlo search'],
      [(AGENT['mc'], ['MC control', '86.8% ± 1.8', '70.9% ± 2.8'], None, ''), (AGENT['sarsa'], ['SARSA', '86.1% ± 1.8', '67.8% ± 3.1'], None, ''),
       (AGENT['q'], ['Q-learning', '86.3% ± 1.8', '64.7% ± 3.1'], None, ''),
       (AGENT['dqn'], ['DQN', '94.0% ± 1.2', '81.0% ± 2.5'], None, '  (extension)')], 0.72)
tb(s, M, 5.55, W - 2 * M, 0.5, [[('About 7 rounds per match: ', True, INK), ('a +3 to +5 edge per round adds up', False, INK)]], 22)
foot(s, 'Match win rate, 95% CI. 2,000 matches vs rule-based bot, 1,000 vs Monte Carlo search, teams swapped.')

# 16
chart_slide('EXTENSION', 'DQN: +16.4 vs the rule-based bot', 'dqn.png',
            ['MLP 79 → 64 → 64 → 1', 'Replay buffer, target net', 'Linear agents: +10.8', '+10.3 vs Monte Carlo search', '+5.4 vs linear agent'],
            'Points per round vs the rule-based bot. 400k self-play rounds, about 100 min (linear: 85 s).')

# 16b
chart_slide('EXTENSION', 'DQN counts cards and saves the King', 'behavior.png',
            ['Matches rule-based bot: 49%', 'Attacks kinds others lack', 'Keeps the King for later', 'Passes 28% of receives', 'Blocks 95% at 2 tiles left'],
            '5,000 DQN self-play rounds, 59,403 decisions. The rule-based bot is asked in the same state.')

# 17
chart_slide('EXTENSION', 'Learning the redeal choice: a bandit', 'fiveshi.png',
            ['Partner declares 5 Pawns', 'Arms: continue or redeal', 'Context: hand, dealer seat', '+1.8 over Monte Carlo search', 'King in hand: continue'],
            'Points per decision. 10,000 held-out deals, DQN plays the round. 40k training draws, 3 seeds.')

# 18
s = page('SUMMARY', 'All results against their baselines')
s.shapes.add_picture(IMG('overview.png'), Inches(M), Inches(1.68), width=Inches(W - 2 * M))
foot(s, 'Bars: average points gained over the baseline in each heading. Baseline = 0.', 6.55)

# 19
s = page('SUMMARY', 'Conclusion')
for i, t in enumerate(['Linear Q by self-play: +10.8 vs the rule-based bot', 'Beats Monte Carlo search by 3 to 5 points per round',
                       'With RL rollouts, Monte Carlo search goes from −4.1 to +4.8', 'DQN: +16.4 vs rule-based bot, +10.3 vs Monte Carlo search', 'LinUCB redeal choice: +1.8 over Monte Carlo search']):
    y = 1.95 + i * 0.66
    tb(s, M, y, 0.7, 0.5, f'{i + 1:02d}', 24, True, ACC); tb(s, M + 0.8, y, 9.2, 0.5, t, 24)
s.shapes.add_picture(IMG('qr.png'), Inches(10.95), Inches(1.95), height=Inches(1.75))
tb(s, 10.5, 3.8, 2.65, 0.4, 'Play it now', 20, True, align=C)
line(s, M, 5.45, W - M, 5.45)
for y, k, v in [(5.7, 'LIMITS', 'Hand-made features, one bandit context, no tests vs humans'), (6.25, 'CODE', 'github.com/yehyu2004/pokemon-goita')]:
    tb(s, M, y + 0.04, 1.3, 0.3, k, 16, True, ACC, spc=160); tb(s, M + 1.4, y, 10.7, 0.4, v, 20)

# backup 1
s = page('BACKUP', 'RL ties Monte Carlo search vs rule-based bot')
table(s, 1.95, [(M, 3.6, L), (4.3, 2.8, C), (7.2, 2.8, C), (10.0, 2.7, C)], ['Agent', 'vs random', 'vs rule-based bot', 'Win % vs rule-based'],
      [(BASE, ['Rule-based bot', '+17.97 ± 0.33', '0 (itself)', '50% (itself)'], None, ''), (SEARCH, ['Monte Carlo search', '+25.66 ± 1.02', '+10.66 ± 1.11', '62.0%'], None, ''),
       (AGENT['mc'], ['MC control', '+24.55 ± 0.28', '+10.77 ± 0.35', '66.0%'], 0, ''),
       (AGENT['sarsa'], ['SARSA', '+25.11 ± 0.28', '+10.75 ± 0.34', '66.5%'], 0, ''),
       (AGENT['q'], ['Q-learning', '+24.02 ± 0.29', '+10.34 ± 0.35', '66.5%'], 0, '')], 0.72)
foot(s, 'Points per round, ± 95% CI. 10,000 paired deals (Monte Carlo search: 1,000).')

# backup 2
chart_slide('BACKUP', 'Hand shape features carry most of the skill', 'abl.png',
            ['Drop one group, retrain', 'Hand shape: my tiles left', 'Card memory: unseen tiles', 'Hand sizes: others’ tiles'],
            'SARSA vs the rule-based bot, 1M training rounds per model, 10,000 paired deals.')

# backup 3
s = page('BACKUP', 'Every agent against every other')
names = ['Random', 'Rule-based bot', 'Monte Carlo search', 'MC control', 'SARSA', 'Q-learning', 'DQN']
heads = ['Random', 'Rule-based', 'Search', 'MC control', 'SARSA', 'Q-learning']
dots = [BASE, BASE, SEARCH, AGENT['mc'], AGENT['sarsa'], AGENT['q'], AGENT['dqn']]
grid = [['+17.97'], ['+25.66', '+10.66'], ['+24.55', '+10.77', '+4.80'], ['+25.11', '+10.75', '+4.45', '−0.29'],
        ['+24.02', '+10.34', '+3.08', '−0.87', '−1.41'], ['+30.07', '+16.43', '+10.28', '+5.37', '+4.89', '+6.27']]
cx = lambda j: 4.0 + j * 1.44
tb(s, M, 1.92, 2.9, 0.3, 'Row vs column', 18, True, MUTE)
for j in range(6): tb(s, cx(j), 1.92, 1.5, 0.3, heads[j], 18, True, MUTE, C)
line(s, M, 2.37, W - M, 2.37, INK, 1.25)
for i, row in enumerate(grid):
    y = 2.55 + i * 0.62
    dot(s, M + 0.05, y + 0.11, 0.2, dots[i + 1]); tb(s, M + 0.42, y, 3.2, 0.4, names[i + 1], 22, True)
    for j, v in enumerate(row): tb(s, cx(j), y, 1.5, 0.4, v, 22, align=C)
    if i < 5: line(s, M, y + 0.52, W - M, y + 0.52)
foot(s, 'Row agent’s points per round vs the column agent. 10,000 paired deals (search: 1,000).')

# backup 4
s = page('BACKUP', 'How Monte Carlo search picks a move')
steps = [('See', ['My hand and the', 'face-up tiles']), ('Guess', ['Deal the unseen tiles', 'to the other three']),
         ('Simulate', ['Try each legal move,', 'then rule-based play']), ('Average', ['Up to 200 guesses,', 'play the best mean'])]
for i, (t, d) in enumerate(steps):
    x = M + i * 3.1
    tb(s, x, 1.9, 2.7, 0.45, [[(f'{i + 1}  ', True, ACC), (t, True, INK)]], 24)
    tb(s, x, 2.45, 2.75, 0.8, d, 18, color=MUTE, gap=2)
    if i: arrow(s, x - 0.42, 2.14, x - 0.12, 2.14)
line(s, M, 3.45, W - M, 3.45)
for i, n in enumerate(['16', '16', '16', '77', '6', '150']):
    s.shapes.add_picture(TILE(n), Inches(M - 0.05 + i * 0.8), Inches(3.7), height=Inches(0.95))
tb(s, M, 4.75, 4.9, 0.6, ['Same position as slide 6.', 'Linear RL plays Pidgey, Charizard.'], 18, color=MUTE, gap=3)
x0, x1, x2, xr = 6.0, 8.5, 10.2, W - M
for x, w, t, al in [(x0, 2.4, 'Face-down', L), (x1, 2.4, 'Face-up', L), (x2, xr - x2, 'Mean of 200 deals', RT)]:
    tb(s, x, 3.67, w, 0.3, t, 18, True, MUTE, al)
line(s, x0, 4.1, xr, 4.1, INK, 1.25)
for j, (d, dn, u, un, v) in enumerate([('77', 'Ponyta', '16', 'Pidgey', '+15.7'), ('16', 'Pidgey', '16', 'Pidgey', '+8.0'),
                                      ('16', 'Pidgey', '6', 'Charizard', '+1.0'), ('150', 'Mewtwo', '77', 'Ponyta', '−6.6')]):
    y = 4.22 + j * 0.56; best = j == 0; col = ACC if best else INK
    for x, n, t in [(x0, d, dn), (x1, u, un)]:
        s.shapes.add_picture(SPRITE(n), Inches(x), Inches(y - 0.02), height=Inches(0.44))
        tb(s, x + 0.58, y + 0.03, 1.8, 0.4, t, 21, best, col)
    tb(s, x2, y + 0.03, xr - x2, 0.4, v, 21, best, col, RT)
    if j < 3: line(s, x0, y + 0.5, xr, y + 0.5)
foot(s, 'Mean team margin over 200 sampled deals, rule-based rollouts. Top row: the move it plays.')

# backup 5
s = page('BACKUP', 'What each algorithm uses as its target')
xa, xb, xe, ty = 3.6, 7.6, 12.3, 2.75
line(s, xa, ty, xe, ty, MUTE, 1.5)
for x, lab, col, d in [(xa, 'My move (s, a)', INK, 0.24), (xb, 'My next move (s′)', INK, 0.24), (xe, 'Round ends: G', ACC, 0.24)]:
    dot(s, x - d / 2, ty - d / 2, d, col)
    tb(s, x - 1.6 if x < xe else xe - 2.9, ty - 0.62, 3.2 if x < xe else 3.05, 0.35, lab, 18, True, col, C if x < xe else RT)
for x in [4.6, 5.6, 6.6, 8.75, 9.9, 11.05]: dot(s, x - 0.07, ty - 0.07, 0.14, BASE)
tb(s, 4.6, ty + 0.14, 2.0, 0.3, 'other players', 18, color=MUTE, align=C)
tb(s, 8.75, ty + 0.14, 2.3, 0.3, 'rest of the round', 18, color=MUTE, align=C)
tb(s, M, ty - 0.17, 2.6, 0.35, 'ONE ROUND', 17, True, ACC, spc=160)
for x in [xb, xe]: line(s, x, ty + 0.12, x, 6.25)
for i, (a, name, end, t, desc) in enumerate([
        ('mc', 'MC control', xe, [('target = G', True, INK)], 'the final margin'),
        ('sarsa', 'SARSA', xb, [('target = Q(s′, a′)', True, INK)], 'the move I play next'),
        ('q', 'Q-learning', xb, [('target = max', True, INK), ('a', True, INK, -25000), (' Q(s′, a)', True, INK)], 'my best legal move')]):
    y = 3.75 + i * 0.95
    dot(s, M, y - 0.11, 0.22, AGENT[a]); tb(s, M + 0.38, y - 0.2, 2.5, 0.4, name, 22, True)
    line(s, xa, y, end, y, AGENT[a], 4); dot(s, end - 0.1, y - 0.1, 0.2, AGENT[a]); dot(s, xa - 0.1, y - 0.1, 0.2, AGENT[a])
    tb(s, xa, y + 0.14, 3.6, 0.4, [t], 22, font=MATH, italic=True)
    tb(s, M + 0.38, y + 0.22, 2.6, 0.3, desc, 18, color=MUTE)
foot(s, 'Each bar ends where the target is read. Last move of the round: all three use G.')

assert len(prs.slides) == TOTAL == len(NOTES)
OUT = IMG('goita_rl_presentation.pptx')
prs.save(OUT)
bad = []
out = [f'# Speaker script: {DECK}', '', 'Target: about 12.5 min talk + 4.5 min Q&A (17 min total). The last five slides are backup for Q&A.', '']
for i, sl in enumerate(prs.slides, 1):
    nt = sl.notes_slide.notes_text_frame.text
    for t in [sh.text_frame.text for sh in sl.shapes if sh.has_text_frame] + [nt]:
        if '—' in t or '–' in t or '--' in t: bad.append((i, t[:60]))
    out += [f'## Slide {i}: {TITLES[i - 1]}', '', nt, '']
open(IMG('speaker_script.md'), 'w').write('\n'.join(out))
print('dash hits:', bad)
