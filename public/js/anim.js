// 動動畫：飛駒（FLIP）、なし戳章、紙花、分數跳動、發牌
// 所有座標以「舞台單位」（1280×760 邏輯像素）計算，與縮放無關
import { tileEl, ptileEl } from './meta.js';
import { sfx } from './sfx.js';

const stage = () => document.getElementById('stage');
const fx = () => document.getElementById('fx');
const scale = () => stage().getBoundingClientRect().width / 1280;

// viewport rect → 舞台座標（中心點 + 舞台單位寬高）
function toStage(rect) {
  const root = stage().getBoundingClientRect();
  const s = scale();
  return {
    x: (rect.left - root.left) / s + rect.width / s / 2,
    y: (rect.top - root.top) / s + rect.height / s / 2,
    w: rect.width / s,
    h: rect.height / s,
  };
}

export function flyEl(el, fromRect, toRect, { dur = 380, lift = 46, onLand } = {}) {
  if (!fromRect || !toRect) {
    onLand && onLand();
    return;
  }
  const f = toStage(fromRect), t = toStage(toRect);
  el.classList.add('fly-tile');
  el.style.left = '0px'; el.style.top = '0px';
  el.style.margin = '0';
  const s = scale();
  const ew = el.getBoundingClientRect().width / s, eh = el.getBoundingClientRect().height / s;
  stage().appendChild(el);
  const fx0 = f.x - ew / 2, fy0 = f.y - eh / 2;
  const tx = t.x - ew / 2, ty = t.y - eh / 2;
  const dx = tx - fx0, dy = ty - fy0;
  const mx = fx0 + dx * 0.55, my = fy0 + dy * 0.55 - lift;
  sfx.whoosh();
  const anim = el.animate([
    { transform: `translate(${fx0}px,${fy0}px) rotate(-10deg) scale(.92)`, opacity: .75 },
    { transform: `translate(${mx}px,${my}px) rotate(6deg) scale(1.04)`, opacity: 1, offset: 0.62 },
    { transform: `translate(${tx}px,${ty}px) rotate(0deg) scale(1)`, opacity: 1 },
  ], { duration: dur, easing: 'cubic-bezier(.22,.85,.3,1)' });
  anim.onfinish = () => {
    el.remove();
    sfx.snap();
    onLand && onLand();
  };
}

// 指定座位的第 i 個放牌格（row: 'recv'|'atk'）
export function slotRect(pos, row, i) {
  const slot = document.querySelector(`.p-slot[data-pos="${pos}"][data-row="${row}"][data-i="${i}"]`);
  if (!slot) return null;
  const r = slot.getBoundingClientRect();
  return { left: r.left + r.width / 2 - 23, top: r.top + r.height / 2 - 29, width: 46, height: 58 };
}

export function seatEdgeRect(pos) {
  const zone = document.getElementById('area-' + pos) || document.getElementById('info-' + pos);
  const r = zone.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export function handTileRect(tid) {
  const el = document.querySelector(`#hand .tile[data-tid="${tid}"]`);
  return el ? el.getBoundingClientRect() : null;
}

// 發牌：32 張由中央飛向四方（目標＝各方放牌區）
export function animateDeal(yourSeat, done) {
  const c = { x: 640, y: 334 };
  let i = 0;
  const iv = setInterval(() => {
    const seat = (i + yourSeat) % 4;
    const pos = ['bottom', 'right', 'top', 'left'][(seat - yourSeat + 4) % 4];
    const el = tileEl(null, { back: true });
    el.classList.add('fly-tile');
    el.style.left = '0'; el.style.top = '0';
    stage().appendChild(el);
    const targets = {
      bottom: { x: 520 + Math.random() * 240, y: 553 },
      right:  { x: 847, y: 220 + Math.random() * 230 },
      top:    { x: 520 + Math.random() * 240, y: 115 },
      left:   { x: 433, y: 220 + Math.random() * 230 },
    };
    const t = targets[pos];
    const dx = t.x - c.x, dy = t.y - c.y;
    el.animate([
      { transform: `translate(${c.x}px,${c.y}px) scale(.5) rotate(0deg)`, opacity: 0 },
      { transform: `translate(${c.x + dx * .5}px,${c.y + dy * .5 - 30}px) scale(.85) rotate(${(Math.random() - .5) * 30}deg)`, opacity: 1, offset: .5 },
      { transform: `translate(${t.x}px,${t.y}px) scale(1) rotate(0deg)`, opacity: .9 },
    ], { duration: 300, easing: 'cubic-bezier(.25,.8,.35,1)' }).onfinish = () => el.remove();
    sfx.dealTick();
    i++;
    if (i >= 32) { clearInterval(iv); setTimeout(done, 300); }
  }, 55);
}

export function passStamp(pos) {
  const zone = document.getElementById('area-' + pos);
  if (!zone) return;
  const p = toStage(zone.getBoundingClientRect());
  const s = document.createElement('div');
  s.className = 'pass-stamp';
  s.textContent = 'なし';
  stage().appendChild(s);
  // 落在放牌區靠場中央那一側的空位，不蓋已出的牌
  const w = s.offsetWidth, h = s.offsetHeight;
  let x = p.x - w / 2, y = p.y - h / 2;
  if (pos === 'top') y = p.y + p.h / 2 + 6;
  else if (pos === 'bottom') y = p.y - p.h / 2 - h - 6;
  else y = p.y + p.h / 2 + 6;
  s.style.left = x + 'px';
  s.style.top = y + 'px';
  sfx.pass();
  setTimeout(() => s.remove(), 1800);
}

export function confetti(colors = ['#ffb63d', '#38a9e0', '#ff7d9c', '#5ad07a', '#c9a9ef']) {
  const cvs = fx();
  cvs.width = 1280; cvs.height = 760;
  const ctx = cvs.getContext('2d');
  const parts = [];
  for (let i = 0; i < 160; i++) {
    parts.push({
      x: 640 + (Math.random() - .5) * 200,
      y: 380 + (Math.random() - .5) * 80,
      vx: (Math.random() - .5) * 14,
      vy: -Math.random() * 15 - 4,
      w: 6 + Math.random() * 7, h: 4 + Math.random() * 6,
      rot: Math.random() * Math.PI, vr: (Math.random() - .5) * .3,
      color: colors[i % colors.length], life: 1,
    });
  }
  let last = performance.now();
  function frame(t) {
    const dt = Math.min(0.05, (t - last) / 1000); last = t;
    ctx.clearRect(0, 0, 1280, 760);
    let alive = false;
    for (const p of parts) {
      p.vy += 22 * dt; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= dt * 0.55;
      if (p.life > 0 && p.y < 800) {
        alive = true;
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
        ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
    }
    if (alive) requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, 1280, 760);
  }
  requestAnimationFrame(frame);
}

export function scoreBump(el) {
  el.classList.remove('bump');
  void el.offsetWidth;
  el.classList.add('bump');
}

export function flipReveal(el, tileData) {
  el.animate([
    { transform: 'rotateY(0deg)' },
    { transform: 'rotateY(90deg)' },
  ], { duration: 160, easing: 'ease-in' }).onfinish = () => {
    const fresh = ptileEl(tileData);
    el.replaceWith(fresh);
    fresh.animate([
      { transform: 'rotateY(-90deg)' },
      { transform: 'rotateY(0deg)' },
    ], { duration: 160, easing: 'ease-out' });
  };
}
