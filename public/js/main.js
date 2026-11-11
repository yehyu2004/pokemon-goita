// ポケモンごいた — 主程式（連線 / 渲染 / 互動 / 動畫調度）
import { MONS, KIND_PTS, KIND_NAME, KIND_COUNT, KIND_LIST, posOfSeat, tileEl, ptileEl } from './meta.js';
import * as anim from './anim.js';
import { sfx, setMuted } from './sfx.js';
import { t, getLang, setLang, cycleLang, applyStatic, LANG_NAMES } from './i18n.js';

const $ = (id) => document.getElementById(id);
const socket = io();
let matchEndTimer = null;
let handDeclareAutoHideTimer = null;
let handDeclareTerminalTimer = null;
let overlayVersion = 0;
const HAND_DECLARE_OVERLAY_MS = 3200;

const S = {
  session: JSON.parse(localStorage.getItem('pgoita') || 'null'),
  attached: false,
  actionPending: false,
  overlayActionPending: false,
  terminalOverlayEventPending: false,
  you: null,
  me: null,
  spectator: false,
  room: null,
  view: null,
  sel: { down: null, up: null, receive: null },
  pendingEvents: [],
  dealAnimating: false,
  discord: null,
  discordLoading: false,
  chatOpen: false,
};

const saveSession = () => localStorage.setItem('pgoita', JSON.stringify(S.session));
const mySeat = () => (S.spectator ? 0 : (typeof S.you === 'number' ? S.you : 0));
const seatName = (s) => (S.room && S.room.seats[s] ? S.room.seats[s].name : `P${s + 1}`);
const myTeam = () => (mySeat() % 2 === 0 ? 0 : 1);
const L = () => getLang();
const tileName = (tile) => (tile ? `${MONS[tile.mon][L()]}（${KIND_NAME[tile.kind][L()]}）` : '');

// ═══ 小工具 ═══
function toast(msg) {
  const d = document.createElement('div');
  d.className = 'toast-item';
  d.textContent = msg;
  $('toast').appendChild(d);
  setTimeout(() => d.remove(), 2600);
}
function log(msg) {
  const d = document.createElement('div');
  d.textContent = msg;
  const box = $('gameLog');
  box.prepend(d);
  while (box.children.length > 30) box.lastChild.remove();
}
function showOverlay(html) {
  overlayVersion += 1;
  if (handDeclareAutoHideTimer) clearTimeout(handDeclareAutoHideTimer);
  handDeclareAutoHideTimer = null;
  $('overlayCard').innerHTML = html;
  $('overlay').classList.remove('hidden');
  return overlayVersion;
}
function hideOverlay() {
  overlayVersion += 1;
  if (handDeclareAutoHideTimer) clearTimeout(handDeclareAutoHideTimer);
  handDeclareAutoHideTimer = null;
  $('overlay').classList.add('hidden');
}
function clearTerminalOverlayTimers() {
  if (matchEndTimer) clearTimeout(matchEndTimer);
  if (handDeclareAutoHideTimer) clearTimeout(handDeclareAutoHideTimer);
  if (handDeclareTerminalTimer) clearTimeout(handDeclareTerminalTimer);
  matchEndTimer = null;
  handDeclareAutoHideTimer = null;
  handDeclareTerminalTimer = null;
}

// ═══ Socket ═══
socket.on('events', (evs) => S.pendingEvents.push(...evs));
socket.on('state', (st) => {
  S.actionPending = false;
  S.overlayActionPending = false;
  const previousSeat = mySeat();
  const previousPartner = S.room && S.room.seats[(previousSeat + 2) % 4];
  const startingFromLobby = !!S.room && !S.view && !!st.view;
  const returningToLobby = !!S.view && !st.view;
  let evs = S.pendingEvents.splice(0);
  const terminalPhase = st.view && (st.view.phase === 'roundEnd' || st.view.phase === 'matchEnd');
  if (terminalPhase && evs.some((ev) => ev.type === 'matchEnd' || ev.type === 'agari'
    || (ev.type === 'roundEnd' && ev.byHand))) {
    S.terminalOverlayEventPending = true;
  } else if (!terminalPhase) {
    S.terminalOverlayEventPending = false;
  }
  if (returningToLobby) {
    evs = [];
    S.pendingEvents.length = 0;
    clearTerminalOverlayTimers();
    S.sel = { down: null, up: null, receive: null };
    S.dealAnimating = false;
    S.terminalOverlayEventPending = false;
    hideOverlay();
    $('gameLog').innerHTML = '';
  }
  S.you = typeof st.you === 'number' ? st.you : null;
  S.me = Number.isInteger(st.me) ? st.me : null;
  S.spectator = !!st.spectator;
  if (S.session) {
    S.session.seat = S.you;
    S.session.me = S.me;
    saveSession();
  }
  const isNewMatch = S.view && S.view.phase === 'matchEnd' && evs.some((ev) => ev.type === 'dealt');
  S.room = st.room;
  if (S.discordLoading && S.discord) S.discordLoading = false;
  if (isNewMatch) $('gameLog').innerHTML = '';
  const animJobs = st.view ? prepareAnims(evs, st.view) : [];
  S.view = st.view;
  render();
  runAnims(animJobs);
  if (terminalPhase && evs.length === 0 && S.pendingEvents.length === 0
    && !S.terminalOverlayEventPending && !S.dealAnimating
    && $('overlay').classList.contains('hidden')) {
    restoreTerminalOverlay(st.view);
  }
  if (!S.spectator && st.view && st.view.awaiter && st.view.awaiter.mode === 'declareChoice'
    && st.view.awaiter.seat === mySeat() && !document.getElementById('dcCont')
    && !evs.some((ev) => ev.type === 'fiveShi')) {
    maybeDeclareChoice(st.view);
  }
  if ((startingFromLobby || isNewMatch) && S.you != null) {
    const newPartner = S.room.seats[(S.you + 2) % 4];
    if (newPartner && (!previousPartner || newPartner.name !== previousPartner.name)) {
      toast(t('teamAssignedToast', { name: newPartner.name }));
    }
  }
});
socket.on('chat', (msg) => addChat(msg));
socket.on('connect_error', () => {
  S.attached = false;
  updateAttachedUi();
  toast(t('connFail'));
});
socket.on('disconnect', () => {
  S.attached = false;
  updateAttachedUi();
  toast(t('connLost'));
});
socket.on('connect', () => {
  if (S.session && S.session.code && S.room) {
    rejoin(() => {});
  }
});

function send(ev, payload, cb) { socket.emit(ev, payload, cb || (() => {})); }
const membershipErrors = new Set(['NOT_IN_ROOM', 'NOT_SEATED']);

function appendReconnectHint(target) {
  if (S.attached || !target || target.querySelector('.reconnecting-hint')) return;
  const hint = document.createElement('span');
  hint.className = 'reconnecting-hint';
  hint.textContent = t('reconnecting');
  target.appendChild(hint);
}

function updateAttachedUi() {
  if ($('actionbar')) renderActionBar();
  for (const id of ['dcCont', 'dcRedeal', 'btnNext', 'btnRematch', 'btnShuffle', 'btnToLobby']) {
    const button = $(id);
    if (button) button.disabled = !S.attached || S.overlayActionPending;
  }
  const card = $('overlayCard');
  if (!card) return;
  const existing = card.querySelector('.reconnecting-hint');
  if (!S.attached && !$('overlay').classList.contains('hidden') && !existing) {
    const hint = document.createElement('p');
    hint.className = 'sub reconnecting-hint';
    hint.textContent = t('reconnecting');
    card.appendChild(hint);
  } else if (S.attached && existing) existing.remove();
}

function markAttached(result) {
  S.attached = true;
  if (result && S.session) {
    S.session = {
      ...S.session,
      code: result.code || S.session.code,
      token: result.token || S.session.token,
      seat: result.seat,
      me: result.me,
    };
    S.you = typeof result.seat === 'number' ? result.seat : null;
    S.me = result.me;
    saveSession();
  }
  updateAttachedUi();
}

function rejoin(cb = () => {}) {
  S.attached = false;
  updateAttachedUi();
  if (!S.session || !S.session.code || !S.session.token) {
    cb({ ok: false });
    return;
  }
  const joined = (result) => {
    if (!result.ok && S.discord) {
      send('dcJoin', {
        instanceId: S.discord.instanceId,
        name: S.session.name,
        token: S.session.token,
      }, finish);
      return;
    }
    finish(result);
  };
  const finish = (result) => {
    if (result && result.ok) markAttached(result);
    else updateAttachedUi();
    cb(result || { ok: false });
  };
  send('join', {
    code: S.session.code,
    name: S.session.name,
    token: S.session.token,
  }, joined);
}

function sendGameAction(ev, payload, cb = () => {}) {
  let retried = false;
  const emit = () => send(ev, payload, (result) => {
    if (result && !result.ok && result.error === 'STALE') {
      cb({ ...result, stale: true });
      return;
    }
    if (result && !result.ok && membershipErrors.has(result.error)) {
      if (!retried) {
        retried = true;
        rejoin((joined) => {
          if (joined.ok) emit();
          else {
            S.attached = false;
            updateAttachedUi();
            cb({ ok: false });
          }
        });
        return;
      }
      S.attached = false;
      updateAttachedUi();
      cb({ ok: false });
      return;
    }
    if (result && result.ok) S.attached = true;
    else updateAttachedUi();
    cb(result || { ok: false });
  });
  emit();
}

function setOverlayButtonsDisabled(disabled) {
  $('overlayCard').querySelectorAll('button').forEach((button) => {
    button.disabled = disabled || !S.attached || S.overlayActionPending;
  });
}

function sendOverlayAction(ev, payload, hideOnSuccess = false) {
  const sentOverlayVersion = overlayVersion;
  S.overlayActionPending = true;
  setOverlayButtonsDisabled(true);
  sendGameAction(ev, payload, (result) => {
    if (result.stale) {
      if (overlayVersion === sentOverlayVersion) hideOverlay();
      return;
    }
    if (result.ok) {
      if (hideOnSuccess && overlayVersion === sentOverlayVersion) hideOverlay();
      return;
    }
    S.overlayActionPending = false;
    if (overlayVersion === sentOverlayVersion) setOverlayButtonsDisabled(false);
    else updateAttachedUi();
    toast(result.error || t('invalid'));
  });
}

function renameFrom(inputId) {
  send('rename', { name: $(inputId).value }, (result) => {
    if (!result.ok) return toast(result.error || t('renameFail'));
    if (S.session) { S.session.name = result.name; saveSession(); }
    toast(t('renamed'));
  });
}

// ═══ 首頁 ═══
function bindHome() {
  const nameEl = $('nameInput');
  nameEl.value = (S.session && S.session.name) || '';
  const params = new URLSearchParams(location.search);
  const preset = params.get('room');
  if (preset) $('codeInput').value = preset.toUpperCase();

  $('btnCreate').onclick = () => {
    const name = nameEl.value.trim() || 'Trainer';
    sfx.unlock(); sfx.click();
    send('create', { name }, (r) => {
      if (!r.ok) return toast(r.error || t('createFail'));
      S.session = { name, code: r.code, seat: r.seat, token: r.token, me: r.me };
      S.you = typeof r.seat === 'number' ? r.seat : null;
      S.me = r.me;
      markAttached(r);
      saveSession(); setRoomUrl(r.code); render();
    });
  };
  const doJoin = () => {
    const name = nameEl.value.trim() || 'Trainer';
    const code = $('codeInput').value.trim().toUpperCase();
    if (code.length !== 4) return toast(t('code4'));
    sfx.unlock(); sfx.click();
    send('join', { code, name, token: S.session && S.session.code === code ? S.session.token : null }, (r) => {
      if (!r.ok) return toast(r.error || t('joinFail'));
      S.session = { name, code: r.code, seat: r.seat, token: r.token, me: r.me };
      S.you = typeof r.seat === 'number' ? r.seat : null;
      S.me = r.me;
      markAttached(r);
      saveSession(); setRoomUrl(r.code); render();
    });
  };
  $('btnJoin').onclick = doJoin;
  $('codeInput').addEventListener('keydown', (e) => e.key === 'Enter' && doJoin());
  $('nameInput').addEventListener('keydown', (e) => e.key === 'Enter' && (preset ? doJoin() : $('btnCreate').click()));
}
function setRoomUrl(code) {
  if (S.discord) return;
  try { history.replaceState(null, '', `?room=${code}`); } catch (e) {}
}

// ═══ 大廳 ═══
function renderLobby() {
  $('roomCode').textContent = S.room.code;
  $('btnCopyLink').onclick = () => {
    const url = `${location.origin}?room=${S.room.code}`;
    navigator.clipboard && navigator.clipboard.writeText(url);
    toast(t('copied'));
    sfx.click();
  };
  $('btnLeaveLobby').onclick = () => {
    send('leave', {});
    S.attached = false;
    S.session = null; S.you = null; saveSession();
    S.me = null; S.spectator = false; S.room = null; S.view = null;
    history.replaceState(null, '', location.pathname);
    render();
  };
  const members = S.room.members || [];
  const eligible = members.map((member, index) => member.eligible ? index : -1).filter((index) => index >= 0);
  const isHost = !!(members[S.me] && members[S.me].host);
  const own = members[S.me];
  $('eligibleTitle').textContent = t('playersN', { n: eligible.length });
  const renderMember = (member, index, spectator) => {
    const row = document.createElement('div');
    row.className = 'member-row' + (spectator ? ' member-chip' : '') + (member.connected ? '' : ' offline');
    const name = document.createElement('span');
    name.className = 'member-name';
    name.textContent = member.name + (member.connected ? '' : t('offline'));
    const spacer = document.createElement('span');
    spacer.className = 'member-spacer';
    spacer.setAttribute('aria-hidden', 'true');
    const tags = document.createElement('div');
    tags.className = 'member-tags';
    const addTag = (label, cls = '') => {
      const tag = document.createElement('span');
      tag.className = 'member-tag' + (cls ? ` ${cls}` : '');
      tag.textContent = label;
      tags.appendChild(tag);
    };
    if (member.host) addTag(t('host'), 'host');
    if (member.bot) addTag(t('cpu'), 'cpu');
    if (index === S.me) addTag(t('you'));
    if (spectator) addTag(t('spectatorTag'));
    row.append(name, spacer, tags);
    if (isHost && member.bot) {
      const remove = document.createElement('button');
      remove.className = 'btn btn-small member-remove';
      remove.textContent = t('remove');
      remove.onclick = () => send('removeMember', { index });
      row.appendChild(remove);
    }
    return row;
  };
  const playerList = $('playerList');
  const spectatorList = $('spectatorList');
  const spectatorSection = spectatorList.closest('.member-section');
  playerList.replaceChildren();
  spectatorList.replaceChildren();
  for (let slot = 0; slot < 4; slot++) {
    const index = eligible[slot];
    if (index == null) {
      const placeholder = document.createElement('div');
      placeholder.className = 'member-row placeholder';
      placeholder.textContent = t('waitingJoin');
      playerList.appendChild(placeholder);
    } else {
      playerList.appendChild(renderMember(members[index], index, false));
    }
  }
  const spectators = members.map((member, index) => ({ member, index })).filter(({ index }) => !eligible.includes(index));
  spectatorSection.classList.toggle('empty', !spectators.length);
  $('spectatorTitle').textContent = spectators.length ? t('spectators') : '';
  if (spectators.length) {
    for (const { member, index } of spectators) spectatorList.appendChild(renderMember(member, index, true));
  } else {
    const empty = document.createElement('span');
    empty.className = 'no-spectators';
    empty.textContent = t('noSpectators');
    spectatorList.appendChild(empty);
  }
  const count = eligible.length;
  $('btnAddBot').style.display = isHost && count < 4 ? '' : 'none';
  $('btnAddBot').onclick = () => send('addBot', {});
  $('btnStart').style.display = isHost ? '' : 'none';
  $('btnStart').disabled = count < 4;
  $('btnStart').textContent = count < 4 ? t('waitingN', { n: count }) : t('startRandomTeams');
  $('btnStart').onclick = () => send('start', {});
  $('startStatus').textContent = !isHost || count < 4 ? t('waitingN', { n: count }) : '';
  $('startStatus').style.display = isHost ? 'none' : 'block';
  const cpuTypeSelect = $('cpuTypeSelect');
  cpuTypeSelect.value = S.room.cpuType || 'search';
  cpuTypeSelect.disabled = !isHost;
  cpuTypeSelect.onchange = () => {
    send('setCpuType', { cpuType: cpuTypeSelect.value }, (result) => {
      if (result && result.ok) return;
      cpuTypeSelect.value = S.room.cpuType || 'search';
      toast(t('cpuTypeFail'));
    });
  };
  const renameInput = $('lobbyRenameInput');
  if (document.activeElement !== renameInput) renameInput.value = own ? own.name : '';
  renameInput.placeholder = t('renamePh');
  $('btnRenameLobby').onclick = () => renameFrom('lobbyRenameInput');
  renameInput.onkeydown = (event) => { if (event.key === 'Enter') renameFrom('lobbyRenameInput'); };
  $('btnSpectate').style.display = own ? '' : 'none';
  $('btnSpectate').textContent = own && own.spectate ? t('joinPlay') : t('watch');
  $('btnSpectate').onclick = () => own && send('spectate', { on: !own.spectate });
}

// ═══ 桌墊格子建立 ═══
function buildMatSlots() {
  for (const pos of ['top', 'bottom', 'left', 'right']) {
    for (const row of ['recv', 'atk']) {
      const rowEl = $(`row-${pos}`) || $(`${row}-${pos}`);
      if (!rowEl) continue;
      rowEl.innerHTML = '';
      for (let i = 0; i < 4; i++) {
        const d = document.createElement('div');
        d.className = 'p-slot';
        d.dataset.pos = pos; d.dataset.row = row; d.dataset.i = i;
        rowEl.appendChild(d);
      }
    }
  }
}

// ═══ 對局渲染 ═══
function renderGame() {
  const v = S.view;
  if (!v) return;
  const referenceSeat = S.spectator ? 0 : mySeat();
  const ownTeam = S.spectator ? 0 : myTeam();
  $('roundNum').textContent = 'R' + v.round;
  $('scoreA').textContent = v.scores[ownTeam];
  $('scoreB').textContent = v.scores[1 - ownTeam];
  const gap = v.target - v.scores[ownTeam];
  $('scoreGap').textContent = gap > 0 ? t('gap', { n: gap }) : '';
  $('spectatorBadge').classList.toggle('hidden', !S.spectator);
  $('scoreATitle').textContent = S.spectator ? t('teamA') : t('us');
  $('scoreBTitle').textContent = S.spectator ? t('teamB') : t('them');
  $('scoreANames').textContent = S.spectator ? `${seatName(0)} + ${seatName(2)}` : t('usWho');
  $('scoreBNames').textContent = S.spectator ? `${seatName(1)} + ${seatName(3)}` : t('themWho');
  const gameNameInput = $('gameRenameInput');
  const me = S.room.members && S.room.members[S.me];
  if (document.activeElement !== gameNameInput) gameNameInput.value = me ? me.name : '';
  gameNameInput.placeholder = t('renamePh');

  // 分數軌
  renderScoreTrack(v, ownTeam);

  // 各座位：標籤 / 手牌數 / 放牌區
  for (let s = 0; s < 4; s++) {
    const pos = posOfSeat(s, referenceSeat);
    const label = $('label-' + pos);
    const isMe = !S.spectator && s === mySeat();
    const isPartner = !S.spectator && s === (mySeat() + 2) % 4;
    label.textContent = seatName(s) + (isMe ? t('youTag') : '');
    const teamClass = S.spectator
      ? (s % 2 === 0 ? ' partner' : ' foe')
      : (isMe ? ' mine' : isPartner ? ' partner' : ' foe');
    label.className = 'seat-label' +
      teamClass +
      (v.awaiter && v.awaiter.seat === s ? ' turn' : '') +
      (v.dealer === s ? ' dealer' : '');
    const p = S.room.seats[s];
    if (p && !p.connected) label.textContent += ' ⚠';
    $('count-' + pos).textContent = '✋ ' + v.handCounts[s];

    // 放牌格：plays[i] → 第 i 格的 recv(down) + atk(up)
    const plays = v.plays[s] || [];
    const isLatestAtk = (i) => v.attackTile && v.attackFrom === s && i === plays.length - 1;
    for (let i = 0; i < 4; i++) {
      const recvSlot = document.querySelector(`.p-slot[data-pos="${pos}"][data-row="recv"][data-i="${i}"]`);
      const atkSlot = document.querySelector(`.p-slot[data-pos="${pos}"][data-row="atk"][data-i="${i}"]`);
      recvSlot.innerHTML = ''; recvSlot.classList.remove('filled');
      atkSlot.innerHTML = ''; atkSlot.classList.remove('filled');
      const f = plays[i];
      if (!f) continue;
      if (f.down) {
        const ownDown = !f.down.hidden && f.downFace === 'down';
        const el = ptileEl(f.down.hidden ? null : f.down, { back: f.down.hidden, cls: ownDown ? 'own-down' : '' });
        recvSlot.appendChild(el); recvSlot.classList.add('filled');
      }
      if (f.up) {
        const el = ptileEl(f.up, { cls: isLatestAtk(i) ? 'attack-now' : '' });
        atkSlot.appendChild(el); atkSlot.classList.add('filled');
      }
    }
  }

  // 中央攻め提示
  const banner = $('attackBanner');
  if (v.attackTile && v.phase === 'play') {
    banner.classList.remove('hidden');
    banner.innerHTML = `${t('attackBanner', { name: seatName(v.attackFrom) })}：<b style="color:var(--gold-hi)">${tileName(v.attackTile)}</b>`;
  } else banner.classList.add('hidden');

  renderHand();
  renderActionBar();
}

function renderScoreTrack(v, team = myTeam()) {
  const track = $('scoreTrack');
  if (!track) return;
  track.innerHTML = '<span class="track-end">150</span>';
  for (const [scoreTeam, cls] of [[team, 'm-a'], [1 - team, 'm-b']]) {
    const m = document.createElement('div');
    m.className = 'track-mark ' + cls;
    m.style.left = Math.min(100, (v.scores[scoreTeam] / v.target) * 100) + '%';
    m.title = v.scores[scoreTeam];
    track.appendChild(m);
  }
}

function renderHand() {
  const v = S.view;
  const hand = $('hand');
  hand.innerHTML = '';
  if (!v || S.dealAnimating) return;
  if (S.spectator) {
    for (let i = 0; i < v.handCounts[0]; i++) hand.appendChild(ptileEl(null, { back: true }));
    return;
  }
  const legal = v.legal || {};
  const mine = v.awaiter && v.awaiter.seat === mySeat();
  for (const tl of v.hand) {
    const el = tileEl(tl);
    el.dataset.tid = tl.id;
    if (mine) {
      if (legal.mode === 'respond') {
        if (S.sel.receive == null) {
          if (legal.receives.includes(tl.id)) el.classList.add('legal'); else el.classList.add('disabled');
        } else {
          if (S.sel.receive === tl.id) el.classList.add('selected');
          else if (S.sel.up === tl.id) el.classList.add('selected');
          else {
            const atks = legal.attacksByReceive[S.sel.receive] || [];
            if (atks.includes(tl.id)) el.classList.add('legal'); else el.classList.add('disabled');
          }
        }
      } else if (legal.mode === 'open' || legal.mode === 'continue') {
        if (S.sel.up === tl.id) el.classList.add('selected');
        else if (S.sel.down === tl.id) el.classList.add('sel-down');
        else if (S.sel.down != null && (legal.attacks || []).includes(tl.id)) el.classList.add('legal');
        else if (S.sel.down != null) el.classList.add('disabled');
      } else {
        el.classList.add('disabled');
      }
      el.onclick = () => onTileClick(tl.id);
    } else {
      el.classList.add('disabled');
    }
    hand.appendChild(el);
  }
}

function renderActionBar() {
  const v = S.view;
  const bar = $('actionbar');
  const info = $('slotInfo');
  const btns = $('actionButtons');
  info.innerHTML = ''; btns.innerHTML = '';
  if (S.spectator) { bar.classList.add('hidden'); return; }
  if (!v || !v.awaiter || v.awaiter.seat !== mySeat() || v.phase !== 'play') {
    bar.classList.add('hidden');
    if (v && v.awaiter && v.phase === 'play') {
      const who = v.awaiter.mode === 'respond' ? t('modeRespond') : t('modeOpen');
      info.innerHTML = `<span style="color:var(--ink-soft)">${t('waitAct', { name: seatName(v.awaiter.seat), mode: who })}</span>`;
      bar.classList.remove('hidden');
    }
    if (!S.attached && v) {
      bar.classList.remove('hidden');
      appendReconnectHint(info);
    }
    return;
  }
  bar.classList.remove('hidden');
  const legal = v.legal;

  const mkSlot = (label, selKey, cls = '') => {
    const d = document.createElement('div');
    d.className = 'pick-slot ' + cls;
    const tid = S.sel[selKey];
    if (tid != null) {
      d.classList.add('filled');
      const tl = v.hand.find((x) => x.id === tid);
      d.textContent = `${label}: ${tl ? tileName(tl) : '?'}`;
    } else d.textContent = `${label}${t('pickTile')}`;
    d.onclick = () => { S.sel[selKey] = null; render(); };
    return d;
  };

  if (legal.mode === 'open' || legal.mode === 'continue') {
    info.appendChild(mkSlot(t('down'), 'down', 'down-slot'));
    info.appendChild(mkSlot(t('up'), 'up'));
    const prompt = document.createElement('span');
    prompt.style.cssText = 'font-size:.72rem;color:var(--ink-soft)';
    prompt.textContent = legal.mode === 'open' ? t('openHint') : t('contHint');
    info.appendChild(prompt);
    const ok = document.createElement('button');
    ok.className = 'btn btn-primary';
    ok.textContent = t('play');
    ok.disabled = !S.attached || S.actionPending || !(S.sel.up != null && S.sel.down != null);
    if (S.sel.down == null) ok.textContent = t('needDown');
    else if (S.sel.up == null) ok.textContent = t('needUp');
    ok.onclick = () => {
      S.actionPending = true;
      btns.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      sendGameAction('act', { action: { type: 'open', downId: S.sel.down, upId: S.sel.up } }, (r) => {
        if (!r.ok) {
          S.actionPending = false;
          toast(r.error || t('invalid'));
          sfx.error();
          renderHand();
          renderActionBar();
        } else {
          S.sel = { down: null, up: null, receive: null };
        }
      });
    };
    btns.appendChild(ok);
  }

  if (legal.mode === 'respond') {
    info.appendChild(mkSlot(t('recv'), 'receive'));
    info.appendChild(mkSlot(t('up'), 'up'));
    const pass = document.createElement('button');
    pass.className = 'btn btn-ghost'; pass.textContent = t('passBtn');
    pass.disabled = !S.attached || S.actionPending;
    pass.onclick = () => {
      S.actionPending = true;
      btns.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      sendGameAction('act', { action: { type: 'pass' } }, (r) => {
        if (!r.ok) {
          S.actionPending = false;
          toast(r.error || t('invalid'));
          renderHand();
          renderActionBar();
          return;
        }
        S.sel = { down: null, up: null, receive: null };
      });
    };
    const ok = document.createElement('button');
    ok.className = 'btn btn-primary'; ok.textContent = t('play');
    const atkIds = S.sel.receive != null ? (legal.attacksByReceive[S.sel.receive] || []) : [];
    ok.disabled = !S.attached || S.actionPending || S.sel.receive == null || (atkIds.length > 0 && S.sel.up == null);
    ok.onclick = () => {
      S.actionPending = true;
      btns.querySelectorAll('button').forEach((button) => { button.disabled = true; });
      sendGameAction('act', { action: { type: 'respond', receiveId: S.sel.receive, upId: atkIds.length ? S.sel.up : null } }, (r) => {
        if (!r.ok) {
          S.actionPending = false;
          toast(r.error || t('invalid'));
          sfx.error();
          renderHand();
          renderActionBar();
        } else {
          S.sel = { down: null, up: null, receive: null };
        }
      });
    };
    btns.appendChild(pass);
    btns.appendChild(ok);
  }
  appendReconnectHint(info);
}

function onTileClick(tid) {
  const v = S.view;
  const legal = v.legal;
  if (!legal) return;
  sfx.click();
  if (legal.mode === 'open' || legal.mode === 'continue') {
    const attacks = legal.attacks || [];
    if (S.sel.down === tid) {
      S.sel.down = null;
      S.sel.up = null;
    } else if (S.sel.up === tid) S.sel.up = null;
    else if (S.sel.down == null) {
      if (attacks.includes(tid) && attacks.filter((id) => id !== tid).length === 0) {
        toast(t('onlyAttackTile'));
        sfx.error();
        return;
      }
      S.sel.down = tid;
    } else if (attacks.includes(tid) && tid !== S.sel.down) S.sel.up = tid;
    else { toast(t('cantAttack')); sfx.error(); return; }
  } else if (legal.mode === 'respond') {
    if (S.sel.receive === tid) { S.sel.receive = null; S.sel.up = null; }
    else if (S.sel.receive == null && legal.receives.includes(tid)) S.sel.receive = tid;
    else if (S.sel.receive != null && (legal.attacksByReceive[S.sel.receive] || []).includes(tid)) {
      S.sel.up = S.sel.up === tid ? null : tid;
    } else { toast(t('cantUse')); sfx.error(); return; }
  }
  renderHand(); renderActionBar();
}

// ═══ 事件 → 動畫 ═══
function prepareAnims(evs, newView) {
  const jobs = [];
  const myS = mySeat();
  const handDeclareIndex = evs.findIndex((ev) => ev.type === 'handDeclare');
  const handDeclareHasTerminal = handDeclareIndex >= 0 && evs.slice(handDeclareIndex + 1).some((ev) =>
    ev.type === 'matchEnd' || (ev.type === 'roundEnd' && ev.byHand));
  for (const ev of evs) {
    const pos = ev.seat != null ? posOfSeat(ev.seat, myS) : null;
    const playIdx = ev.seat != null && newView.plays ? newView.plays[ev.seat].length - 1 : 0;
    switch (ev.type) {
      case 'dealt':
        clearTerminalOverlayTimers();
        jobs.push({ run: () => { S.dealAnimating = true; render(); hideOverlay(); anim.animateDeal(myS, () => { S.dealAnimating = false; render(); }); } });
        jobs.push({ log: t('roundStart', { n: ev.round, name: seatName(ev.dealer) }) });
        break;
      case 'open': {
        const downRect = ev.seat === myS && ev.down ? anim.handTileRect(ev.down.id) : null;
        const upRect = ev.seat === myS ? anim.handTileRect(ev.up.id) : null;
        jobs.push({ run: () => {
          const from = anim.seatEdgeRect(pos);
          if (ev.down) {
            anim.flyEl(tileEl(null, { back: true }), downRect || from, anim.slotRect(pos, 'recv', playIdx));
          }
          anim.flyEl(tileEl(ev.up), upRect || from, anim.slotRect(pos, 'atk', playIdx), { dur: 400 });
        } });
        jobs.push({ log: t('attackLog', { name: seatName(ev.seat), tile: tileName(ev.up) }) + (ev.isContinue ? t('contLog') : '') });
        break;
      }
      case 'respond': {
        const rRect = ev.seat === myS ? anim.handTileRect(ev.receive.id) : null;
        const uRect = ev.seat === myS ? anim.handTileRect(ev.up.id) : null;
        jobs.push({ run: () => {
          const from = anim.seatEdgeRect(pos);
          anim.flyEl(tileEl(ev.receive), rRect || from, anim.slotRect(pos, 'recv', playIdx), { dur: 340 });
          setTimeout(() => anim.flyEl(tileEl(ev.up), uRect || from, anim.slotRect(pos, 'atk', playIdx), { dur: 340 }), 130);
        } });
        jobs.push({ log: t('respondLog', { name: seatName(ev.seat), recv: tileName(ev.receive), up: tileName(ev.up) }) });
        break;
      }
      case 'receivedOnly': {
        const rRect = ev.seat === myS ? anim.handTileRect(ev.tile.id) : null;
        jobs.push({ run: () => anim.flyEl(tileEl(ev.tile), rRect || anim.seatEdgeRect(pos), anim.slotRect(pos, 'recv', playIdx), { dur: 340 }) });
        jobs.push({ log: t('recvOnlyLog', { name: seatName(ev.seat), tile: tileName(ev.tile) }) });
        break;
      }
      case 'pass':
        jobs.push({ run: () => anim.passStamp(pos) });
        jobs.push({ log: t('passLog', { name: seatName(ev.seat) }) });
        break;
      case 'mustContinue':
        jobs.push({ run: () => toast(t('mustCont', { name: seatName(ev.seat) })) });
        break;
      case 'agari':
        jobs.push({ run: () => {
          sfx.agari();
          anim.confetti();
          setTimeout(() => {
            showRoundResult(ev);
            if (!S.view || S.view.phase !== 'matchEnd') S.terminalOverlayEventPending = false;
          }, 900);
        } });
        jobs.push({ log: t('agariLog', { name: seatName(ev.seat), tile: tileName(ev.tile), pts: ev.points, dbl: ev.doubled ? t('dbl2') : '' }) });
        break;
      case 'fiveShi':
        jobs.push({ run: () => { toast(t('fiveShiToast', { name: seatName(ev.seat) })); sfx.declare(); maybeDeclareChoice(newView); } });
        jobs.push({ log: t('fiveShiLog', { name: seatName(ev.seat) }) });
        break;
      case 'handDeclare':
        jobs.push({ run: () => showHandDeclare(ev, !handDeclareHasTerminal) });
        jobs.push({ log: t('handDeclLog', { name: seatName(ev.seat), shi: ev.shi, pts: ev.points }) });
        break;
      case 'tenShi':
        jobs.push({ run: () => { showOverlay(`<h2>10し！</h2><p class="sub">${t('tenShiSub')}</p>`); sfx.win(); } });
        break;
      case 'declareChoice':
        jobs.push({ run: () => { hideOverlay(); toast(ev.choice === 'redeal' ? t('choseRedeal', { name: seatName(ev.seat) }) : t('choseCont', { name: seatName(ev.seat) })); } });
        break;
      case 'redeal':
        jobs.push({ run: () => toast(t('redealToast')) });
        break;
      case 'declarationsDone':
        jobs.push({ run: () => hideOverlay() });
        break;
      case 'roundEnd':
        if (ev.byHand) jobs.push({ run: () => {
          if (handDeclareHasTerminal) {
            if (handDeclareTerminalTimer) clearTimeout(handDeclareTerminalTimer);
            handDeclareTerminalTimer = setTimeout(() => {
              handDeclareTerminalTimer = null;
              if (S.view && S.view.phase === 'roundEnd') showHandRoundEnd(ev);
              S.terminalOverlayEventPending = false;
            }, HAND_DECLARE_OVERLAY_MS);
          } else {
            showHandRoundEnd(ev);
            S.terminalOverlayEventPending = false;
          }
        } });
        break;
      case 'matchEnd':
        jobs.push({ run: () => {
          if (matchEndTimer) clearTimeout(matchEndTimer);
          matchEndTimer = setTimeout(() => {
            matchEndTimer = null;
            if (S.view && S.view.phase === 'matchEnd') showMatchEnd(ev);
            S.terminalOverlayEventPending = false;
          }, handDeclareHasTerminal ? Math.max(1400, HAND_DECLARE_OVERLAY_MS) : 1400);
        } });
        break;
    }
  }
  return jobs;
}

function runAnims(jobs) {
  for (const j of jobs) {
    if (j.log) log(j.log);
    if (j.run) {
      try {
        j.run();
      } catch (error) {
        console.error('animation job failed', error);
      }
    }
  }
}

function restoreTerminalOverlay(view) {
  const events = view.lastRoundEvents || [];
  if (view.phase === 'matchEnd') {
    const event = events.find((item) => item.type === 'matchEnd');
    if (event) showMatchEnd(event, true);
    return;
  }
  const handRoundEnd = events.find((item) => item.type === 'roundEnd' && item.byHand);
  if (handRoundEnd) {
    showHandRoundEnd(handRoundEnd, true);
    return;
  }
  const agari = events.find((item) => item.type === 'agari');
  if (agari) showRoundResult(agari, true);
}

function maybeDeclareChoice(view) {
  if (!S.spectator && view && view.awaiter && view.awaiter.mode === 'declareChoice' && view.awaiter.seat === mySeat()) {
    showOverlay(`
      <h2>${t('fiveShiTitle')}</h2>
      <p class="sub">${t('fiveShiSub')}</p>
      <div class="btn-row">
        <button class="btn btn-primary" id="dcCont">${t('contBtn')}</button>
        <button class="btn btn-ghost" id="dcRedeal">${t('redealBtn')}</button>
      </div>`);
    $('dcCont').onclick = () => sendOverlayAction('act', { action: { type: 'declareChoice', choice: 'continue' } }, true);
    $('dcRedeal').onclick = () => sendOverlayAction('act', { action: { type: 'declareChoice', choice: 'redeal' } }, true);
    updateAttachedUi();
  } else if (!S.spectator) {
    toast(t('waitPartner'));
  }
}

function showHandDeclare(ev, autoHide = true) {
  sfx.declare();
  const tiles = (ev.others || []).map((tl) => `<div class="ptile" style="position:static">${tileEl(tl).outerHTML}</div>`).join('');
  const shownOverlayVersion = showOverlay(`
    <h2>${t('handDeclTitle', { name: seatName(ev.seat), shi: ev.shi })}</h2>
    <p class="sub">${t('handDeclSub')}</p>
    <div class="res-tiles">${tiles || ''}</div>
    <div class="big-points">+${ev.points}</div>`);
  if (autoHide) {
    handDeclareAutoHideTimer = setTimeout(() => {
      handDeclareAutoHideTimer = null;
      if (shownOverlayVersion === overlayVersion && !$('overlay').classList.contains('hidden')) hideOverlay();
    }, HAND_DECLARE_OVERLAY_MS);
  }
}

function showHandRoundEnd(ev, silent = false) {
  const scoreLine = S.spectator
    ? t('scoreLineNeutral', { a: ev.scores[0], b: ev.scores[1] })
    : t('scoreLine', { a: ev.scores[myTeam()], b: ev.scores[1 - myTeam()] });
  const nextRound = S.spectator
    ? `<p class="sub">${t('waitingNextRound')}</p>`
    : `<div class="btn-row"><button class="btn btn-primary" id="btnNext">${t('nextRound')}</button></div>`;
  showOverlay(`
    <h2>${t('roundEndHand')}</h2>
    <p class="sub">${scoreLine}</p>
    ${nextRound}`);
  if (!S.spectator) $('btnNext').onclick = () => sendOverlayAction('nextRound', {});
  if (silent) S.terminalOverlayEventPending = false;
  updateAttachedUi();
}

function showRoundResult(ev, silent = false) {
  const tileHtml = ev.tile ? tileEl(ev.tile).outerHTML : '';
  const base = ev.doubled ? ev.points / 2 : ev.points;
  const team = S.spectator ? 0 : myTeam();
  const scoreLine = S.spectator
    ? t('scoreLineNeutral', { a: ev.scores[0], b: ev.scores[1] })
    : t('scoreLine', { a: ev.scores[team], b: ev.scores[1 - team] });
  const nextRound = S.spectator
    ? `<p class="sub">${t('waitingNextRound')}</p>`
    : `<div class="btn-row"><button class="btn btn-primary" id="btnNext">${t('nextRound')}</button></div>`;
  showOverlay(`
    <h2>${t('agariTitle')}</h2>
    <p class="sub">${t('agariSub', { name: seatName(ev.seat) })}${ev.doubled ? t('dblSub') : ''}</p>
    <div class="res-tiles">${tileHtml}</div>
    ${ev.doubled ? '<div class="dbl-badge">× 2</div>' : ''}
    <div class="formula">${t('formula', { base, dbl: ev.doubled ? ' ×2' : '', pts: ev.points })}</div>
    <div class="big-points">+${ev.points}</div>
    <p class="sub">${scoreLine}</p>
    ${nextRound}`);
  if (!S.spectator) $('btnNext').onclick = () => sendOverlayAction('nextRound', {});
  if (silent) S.terminalOverlayEventPending = false;
  updateAttachedUi();
}

function showMatchEnd(ev, silent = false) {
  if (!silent) {
    sfx.win();
    anim.confetti(['#ffb63d', '#ffd76a', '#fff']);
  }
  const team = S.spectator ? 0 : myTeam();
  const iWon = ev.winner === team;
  const isHost = !!(S.room.members && S.room.members[S.me] && S.room.members[S.me].host);
  showOverlay(`
    <h2>${S.spectator ? t('matchEndNeutral') : iWon ? t('win') : t('lose')}</h2>
    <p class="sub">${S.spectator ? t('waitingHostChoice') : iWon ? t('winSub') : t('loseSub')}</p>
    <div class="big-points">${ev.scores[team]} : ${ev.scores[1 - team]}</div>
    ${isHost ? `<div class="btn-row">
      <button class="btn btn-primary" id="btnRematch">${t('rematch')}</button>
      <button class="btn btn-ghost" id="btnShuffle">${t('rematchShuffle')}</button>
      <button class="btn btn-ghost" id="btnToLobby">${t('returnLobby')}</button>
    </div>` : ''}`);
  if (isHost) {
    $('btnRematch').onclick = () => sendOverlayAction('rematch', { mode: 'same' }, true);
    $('btnShuffle').onclick = () => sendOverlayAction('rematch', { mode: 'shuffle' }, true);
    $('btnToLobby').onclick = () => sendOverlayAction('toLobby', {}, true);
  }
  if (silent) S.terminalOverlayEventPending = false;
  updateAttachedUi();
}

// ═══ 玩法說明 ═══
const RULES = {
  zh: `
    <h3>目標</h3>
    <p>4 人 2v2（對面是隊友）。隊伍先累積 <b>150 分</b>獲勝。出完手牌 = <b>あがり</b>，得分＝最後打出那張的分數。</p>
    <h3>牌的種類（共 32 張）</h3>`,
  en: `
    <h3>Goal</h3>
    <p>4 players, 2v2 (partner sits across). First team to <b>150 pts</b> wins. Emptying your hand = <b>agari</b>, scoring the points of your last played tile.</p>
    <h3>Tiles (32 total)</h3>`,
  ja: `
    <h3>目的</h3>
    <p>4人・2v2（対面がパートナー）。先に<b>150点</b>で勝利。手札を出し切ると<b>あがり</b>＝最後の駒の点数。</p>
    <h3>駒の種類（全32枚）</h3>`,
};
const RULES2 = {
  zh: `
    <h3>回合流程</h3>
    <ul>
      <li><b>親</b>出牌：先伏下一枚<b>伏せ駒</b>（蓋牌），再出一枚<b>攻め</b>。</li>
      <li>攻め依序問其他 3 人：能用<b>同種或王</b>接的人可以<b>受け</b>（王攻め無人可受），也可以<b>なし</b>（パス）。</li>
      <li>有人受け → 那枚攻め被收走，受け的人蓋上自己的牌變新的攻め方，繼續攻め。</li>
      <li>三家都なし → 攻め方再伏下一枚，並出新的攻め駒。</li>
      <li>受け／攻め出的牌會累積排在自己面前的格子裡。</li>
    </ul>
    <h3>王（超夢・夢幻）規則</h3>
    <ul>
      <li>可以<b>受け一般攻め</b>，但只有 2 張、很珍貴 — <b>不能接 し、香或王攻め</b>。</li>
      <li>要<b>攻め出王</b>需滿足其中一項：場上有翻開的王 / 自己手上兩張王都在 / 它是最後一張あがり牌。</li>
      <li><b>王攻め無人能受け</b>；攻め方須再伏下一枚並繼續攻め。</li>
    </ul>
    <h3>手役（發牌後自動判定）</h3>
    <table class="yaku-table">
      <tr><th>手役</th><th>效果</th></tr>
      <tr><td>5し</td><td>由宣言者的隊友選擇：繼續這局，或全部重新發牌（不會自動重發）</td></tr>
      <tr><td>6し</td><td>剩下 2 張取較高分的分數（同種×2），宣言者下回合當親</td></tr>
      <tr><td>7し</td><td>最後 1 張分數 ×2</td></tr>
      <tr><td>8し</td><td>100 分</td></tr>
      <tr><td>10し</td><td>兩人合計 10 張し → 直接 150 分獲勝</td></tr>
    </table>
    <h3>計分</h3>
    <ul>
      <li>あがり分數 = 最後打出的牌分數。</li>
      <li>第 7（伏せ）+ 第 8（攻め）張同種連打あがり → <b>×2</b>。</li>
      <li>贏的人（或手役宣言者）當下一回合的親。</li>
      <li>搜尋 CPU 以蒙地卡羅模擬決定五し；RL 與 DQN CPU 使用學習式 LinUCB 情境 bandit。</li>
    </ul>`,
  en: `
    <h3>Turn flow</h3>
    <ul>
      <li><b>Dealer</b> places one <b>facedown tile</b>, then one <b>attack</b>.</li>
      <li>The attack asks the other 3 players in order: anyone holding the <b>same kind or an Ou</b> may <b>receive</b>, except against an Ou attack; players may also <b>pass</b>.</li>
      <li>A receiver takes the attack tile, covers it with their own tile, and becomes the new attacker.</li>
      <li>If all 3 pass, the attacker places another facedown tile and attacks again.</li>
      <li>Played tiles accumulate in the slots in front of each player.</li>
    </ul>
    <h3>Ou (Mewtwo / Mew) rules</h3>
    <ul>
      <li>Can <b>receive ordinary attacks</b>, but there are only 2 — they <b>cannot receive Shi, Kyo, or an Ou attack</b>.</li>
      <li><b>Attacking with Ou</b> requires one of: an Ou is face-up on the field / you hold both Ou / it is your last (agari) tile.</li>
      <li>An <b>Ou attack cannot be received</b>; the attacker places a facedown tile and attacks again.</li>
    </ul>
    <h3>Hand yaku (checked after dealing)</h3>
    <table class="yaku-table">
      <tr><th>Yaku</th><th>Effect</th></tr>
      <tr><td>5-shi</td><td>The declarer's partner chooses: keep playing or redeal (never automatic)</td></tr>
      <tr><td>6-shi</td><td>Higher of the 2 remaining tiles' points (×2 if same kind); declarer deals next</td></tr>
      <tr><td>7-shi</td><td>Last tile's points ×2</td></tr>
      <tr><td>8-shi</td><td>100 pts</td></tr>
      <tr><td>10-shi</td><td>Both partners total 10 shi → instant 150-pt win</td></tr>
    </table>
    <h3>Scoring</h3>
    <ul>
      <li>Agari score = points of the last played tile.</li>
      <li>7th (facedown) + 8th (attack) tiles of the same kind for agari → <b>×2</b>.</li>
      <li>The winner (or yaku declarer) deals next round.</li>
      <li>Search CPUs use Monte Carlo simulation for five-shi choices; RL and DQN CPUs use a learned LinUCB contextual bandit.</li>
    </ul>`,
  ja: `
    <h3>流れ</h3>
    <ul>
      <li><b>親</b>：<b>伏せ駒</b>を1枚伏せて置き、<b>攻め駒</b>を出す。</li>
      <li>攻めは他の3人に順番に聞く：<b>同種か王</b>で受けられる（ただし王の攻めは誰も受けられない）、または<b>なし</b>。</li>
      <li>受けた人は攻め駒を取り、自分の駒を出して新しい攻めになる。</li>
      <li>全員なし → 攻めた人が伏せ駒を1枚置いて、続けて攻める。</li>
      <li>出した駒は自分の前の枠に順番に並ぶ。</li>
    </ul>
    <h3>王（ミュウツー・ミュウ）ルール</h3>
    <ul>
      <li>通常の攻めは<b>受けられる</b>が、<b>し・香・王の攻めは受けられない</b>（2枚しかない貴重な駒）。</li>
      <li><b>王で攻める</b>には：場に表の王がある／手札に王2枚／それがあがり駒、のどれかが必要。</li>
      <li><b>王の攻めは誰も受けられず</b>、攻めた人が伏せ駒を1枚置いて再び攻める。</li>
    </ul>
    <h3>手役（配牌後に自動判定）</h3>
    <table class="yaku-table">
      <tr><th>手役</th><th>効果</th></tr>
      <tr><td>5し</td><td>宣言者のパートナーが続行か配り直しかを選ぶ（自動では配り直さない）</td></tr>
      <tr><td>6し</td><td>残り2枚の高い方の点数（同種なら×2）、宣言者が次の親</td></tr>
      <tr><td>7し</td><td>最後の1枚の点数×2</td></tr>
      <tr><td>8し</td><td>100点</td></tr>
      <tr><td>10し</td><td>二人で10枚のし → 即150点で勝利</td></tr>
    </table>
    <h3>得点</h3>
    <ul>
      <li>あがり点 ＝ 最後に出した駒の点数。</li>
      <li>7枚目（伏せ）＋8枚目（攻め）が同種であがり → <b>×2</b>。</li>
      <li>あがった人（手役宣言者）が次の親。</li>
      <li>探索CPUはモンテカルロ・シミュレーションで五しを判断し、RL・DQN CPUは学習済みLinUCBコンテキストバンディットを使います。</li>
    </ul>`,
};

function buildRules() {
  const unit = { zh: '枚', en: ' tiles', ja: '枚' }[L()];
  const rows = KIND_LIST.map((k) => {
    const m = MONS[KIND_MONS[k][0]];
    return `<div class="rules-tile-row">
      <img src="sprites/${m.sprite}.png">
      <div><b>${MONS_NAME_BY_KIND(k)} ${KIND_NAME[k][L()]}</b><small>${KIND_COUNT[k]}${unit}・${KIND_PTS[k]}pt</small></div>
    </div>`;
  }).join('');
  $('rulesBody').innerHTML = RULES[L()] + `<div class="rules-tiles">${rows}</div>` + RULES2[L()];
}
const KIND_MONS = { ou: ['mewtwo', 'mew'], hi: ['charizard'], kaku: ['dragonite'], kin: ['raichu'], gin: ['pikachu'], ba: ['ponyta'], kyo: ['rattata'], shi: ['pidgey'] };
function MONS_NAME_BY_KIND(k) {
  return KIND_MONS[k].map((m) => MONS[m][L()]).join('・');
}

function bindRules() {
  const open = () => { buildRules(); $('rulesModal').classList.remove('hidden'); sfx.click(); };
  $('btnRulesHome').onclick = open;
  $('btnRulesGame').onclick = open;
  $('btnRulesLobby').onclick = open;
  $('btnRulesClose').onclick = () => $('rulesModal').classList.add('hidden');
  $('rulesModal').onclick = (e) => { if (e.target.id === 'rulesModal') e.target.classList.add('hidden'); };
}

function bindLang() {
  const update = () => { $('btnLangHome').textContent = '🌐 ' + LANG_NAMES[getLang()]; };
  $('btnLangHome').onclick = () => { cycleLang(); update(); buildMatSlots(); render(); };
  $('btnLangGame').onclick = () => { cycleLang(); update(); buildMatSlots(); render(); };
  update();
}

// ═══ 聊天 ═══
function addChat(msg) {
  const box = $('chatLog');
  const d = document.createElement('div');
  d.className = 'chat-msg';
  d.innerHTML = `<span class="chat-name"></span><span class="chat-text"></span>`;
  d.querySelector('.chat-name').textContent = msg.name;
  d.querySelector('.chat-text').textContent = msg.text;
  box.appendChild(d);
  box.scrollTop = box.scrollHeight;
}
function bindChat() {
  $('btnChatToggle').onclick = () => {
    S.chatOpen = !S.chatOpen;
    $('chatPanel').classList.toggle('hidden', !S.chatOpen);
    sfx.click();
  };
  $('btnRenameGame').onclick = () => renameFrom('gameRenameInput');
  $('gameRenameInput').onkeydown = (event) => { if (event.key === 'Enter') renameFrom('gameRenameInput'); };
  const sendChat = () => {
    const txt = $('chatInput').value.trim();
    if (!txt) return;
    send('chat', { text: txt });
    $('chatInput').value = '';
  };
  $('btnChatSend').onclick = sendChat;
  $('chatInput').addEventListener('keydown', (e) => e.key === 'Enter' && sendChat());
}
$('btnMute').onclick = () => {
  const m = !window.__muted;
  window.__muted = m;
  setMuted(m);
  $('btnMute').textContent = m ? '🔇' : '🔊';
};

// ═══ 主渲染 ═══
function render() {
  const inGame = S.room && S.view;
  $('screen-home').classList.toggle('hidden', !!S.room || !!S.discord || S.discordLoading);
  $('screen-discord-loading').classList.toggle('hidden', !S.discordLoading);
  $('screen-lobby').classList.toggle('hidden', !(S.room && !S.view));
  $('screen-game').classList.toggle('hidden', !inGame);
  if (S.room && !S.view) renderLobby();
  if (inGame) renderGame();
  $('btnChatToggle').classList.toggle('hidden', !S.room);
}

// ═══ Discord ═══
async function tryDiscord() {
  const params = new URLSearchParams(location.search);
  if (!params.get('frame_id')) return null;
  try {
    const cfg = await fetch('/api/discord-config').then((r) => r.json());
    if (!cfg.clientId) return { error: 'no DISCORD_CLIENT_ID' };
    const { DiscordSDK } = await import('/vendor/discord-sdk.js');
    const sdk = new DiscordSDK(cfg.clientId);
    let readyTimer;
    try {
      await Promise.race([
        sdk.ready(),
        new Promise((_, reject) => {
          readyTimer = setTimeout(() => reject(new Error('Discord SDK ready timed out')), 10000);
        }),
      ]);
    } finally {
      clearTimeout(readyTimer);
    }
    const instanceId = sdk.instanceId || sdk.channelId;
    try {
      const { code } = await sdk.commands.authorize({
        client_id: cfg.clientId, response_type: 'code', state: '', prompt: 'none', scope: ['identify'],
      });
      const tokenResponse = await fetch('/api/token', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }),
      });
      const tok = await tokenResponse.json();
      if (!tokenResponse.ok) {
        throw new Error((tok && tok.error) || `Discord token exchange failed (${tokenResponse.status})`);
      }
      if (!tok || !tok.access_token) {
        throw new Error((tok && tok.error) || `Discord token response missing access_token (${tokenResponse.status})`);
      }
      const auth = await sdk.commands.authenticate({ access_token: tok.access_token });
      return { sdk, user: auth.user, instanceId };
    } catch (e) {
      return { sdk, user: null, instanceId, authError: String(e && e.message || e) };
    }
  } catch (e) {
    return { error: String(e && e.message || e) };
  }
}

// ═══ 啟動 ═══
async function boot() {
  applyStatic();
  buildMatSlots();
  bindHome();
  bindChat();
  bindRules();
  bindLang();
  S.discordLoading = !!new URLSearchParams(location.search).get('frame_id');
  render();

  const dc = await tryDiscord();
  if (dc && !dc.error) {
    S.discord = dc;
    const name = (dc.user
      ? (dc.user.global_name || dc.user.username || 'Trainer')
      : ((S.session && S.session.name) || ('Trainer ' + (100 + Math.floor(Math.random() * 900)))))
      .slice(0, 16);
    if (dc.authError) console.warn('discord auth failed, continuing as guest:', dc.authError);
    const token = S.session && S.session.dcInstance === dc.instanceId ? S.session.token : null;
    send('dcJoin', { instanceId: dc.instanceId, name, token }, (r) => {
      if (r.ok) {
        S.session = { name, code: r.code, seat: r.seat, token: r.token, me: r.me, dcInstance: dc.instanceId };
        S.you = typeof r.seat === 'number' ? r.seat : null;
        S.me = r.me;
        if (S.room) S.discordLoading = false;
        markAttached(r);
        saveSession(); render();
      } else {
        S.discord = null;
        S.discordLoading = false;
        toast(r.error || t('joinRoomFail'));
        render();
      }
    });
    return;
  }
  if (dc && dc.error) {
    console.warn('discord init failed:', dc.error);
    S.discord = null;
    S.discordLoading = false;
    toast(dc.error);
    render();
  }

  const params = new URLSearchParams(location.search);
  if (params.get('room') && S.session && S.session.name) {
    $('nameInput').value = S.session.name;
    $('btnJoin').click();
  }
}
boot();
