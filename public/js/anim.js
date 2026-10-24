// 動畫：飛駒（FLIP）、なし戳章、紙花、分數跳動、發牌
import { tileEl, ptileEl } from './meta.js';
import { sfx } from './sfx.js';

const stage = () => document.getElementById('stage');
const fx = () => document.getElementById('fx');

// viewport rect → 舞台座標（中心點 + CSS 像素寬高）
function toStage(rect) {
  const root = stage().getBoundingClientRect();
  return {
    x: rect.left - root.left + rect.width / 2,
    y: rect.top - root.top + rect.height / 2,
    w: rect.width,
    h: rect.height,
    rotation: rect.rotation || 0,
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
  stage().appendChild(el);
  const rect = el.getBoundingClientRect();
  const ew = rect.width, eh = rect.height;
  const fx0 = f.x - ew / 2, fy0 = f.y - eh / 2;
  const tx = t.x - ew / 2, ty = t.y - eh / 2;
  const dx = tx - fx0, dy = ty - fy0;
  const mx = fx0 + dx * 0.55, my = fy0 + dy * 0.55 - lift;
  const sideways = Math.abs(t.rotation) === 90;
  const scaleX = (sideways ? t.h : t.w) / ew;
  const scaleY = (sideways ? t.w : t.h) / eh;
  const transform = (x, y, factor) => `translate(${x}px,${y}px) rotate(${t.rotation}deg) scale(${scaleX * factor},${scaleY * factor})`;
  sfx.whoosh();
  const anim = el.animate([
    { transform: `${transform(fx0, fy0, .92)} rotate(-10deg)`, opacity: .75 },
    { transform: `${transform(mx, my, 1.04)} rotate(6deg)`, opacity: 1, offset: 0.62 },
    { transform: transform(tx, ty, 1), opacity: 1 },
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
  const box = (slot.querySelector('.ptile') || slot).getBoundingClientRect();
  return {
    top: box.top, left: box.left, width: box.width, height: box.height,
    rotation: pos === 'top' ? 180 : pos === 'left' ? 90 : pos === 'right' ? -90 : 0,
  };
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
  const bounds = stage().getBoundingClientRect();
  const width = bounds.width, height = bounds.height;
  const c = { x: width / 2, y: height / 2 };
  let i = 0;
  const iv = setInterval(() => {
    const seat = (i + yourSeat) % 4;
    const pos = ['bottom', 'right', 'top', 'left'][(seat - yourSeat + 4) % 4];
    const el = tileEl(null, { back: true });
    el.classList.add('fly-tile', 'deal-tile');
    el.style.left = '0'; el.style.top = '0';
    stage().appendChild(el);
    const targets = {
      bottom: { x: width * (.42 + Math.random() * .16), y: height * .82 },
      right:  { x: width * .78, y: height * (.42 + Math.random() * .16) },
      top:    { x: width * (.42 + Math.random() * .16), y: height * .16 },
      left:   { x: width * .22, y: height * (.42 + Math.random() * .16) },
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
  const { width, height } = stage().getBoundingClientRect();
  cvs.width = Math.round(width); cvs.height = Math.round(height);
  const ctx = cvs.getContext('2d');
  const parts = [];
  for (let i = 0; i < 160; i++) {
    parts.push({
      x: width / 2 + (Math.random() - .5) * Math.min(200, width * .16),
      y: height / 2 + (Math.random() - .5) * Math.min(80, height * .1),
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
    ctx.clearRect(0, 0, width, height);
    let alive = false;
    for (const p of parts) {
      p.vy += 22 * dt; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= dt * 0.55;
      if (p.life > 0 && p.y < height + 30) {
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
    else ctx.clearRect(0, 0, width, height);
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
