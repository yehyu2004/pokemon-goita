// i18n：繁中 / English / 日本語
const DICT = {
  tagline:    { zh: '能登傳承桌遊 ごいた × 寶可夢 — 4 人連線 2v2 對戰', en: 'Noto heritage board game Goita × Pokémon — 4-player online 2v2', ja: '能登の伝承ボードゲーム ごいた × ポケモン — オンライン4人2v2対戦' },
  discordLoading: { zh: '連接 Discord 中…', en: 'Connecting to Discord…', ja: 'Discord に接続中…' },
  namePh:     { zh: '你的名字', en: 'Your name', ja: 'あなたの名前' },
  create:     { zh: '建立房間', en: 'Create room', ja: 'ルームを作成' },
  codePh:     { zh: '房間代碼', en: 'Room code', ja: 'ルームコード' },
  join:       { zh: '加入', en: 'Join', ja: '参加' },
  rules:      { zh: '📖 玩法說明', en: '📖 How to play', ja: '📖 ルール' },
  rulesTitle: { zh: '玩法說明', en: 'How to play', ja: 'ルール説明' },
  hint:       { zh: '支援 Discord 活動（在語音頻道啟動）或直接分享房間連結', en: 'Works as a Discord Activity or via shareable room links', ja: 'Discord アクティビティ対応・ルームリンク共有可能' },
  roomCode:   { zh: '房間代碼', en: 'Room code', ja: 'ルームコード' },
  copyLink:   { zh: '複製邀請連結', en: 'Copy invite link', ja: '招待リンクをコピー' },
  leave:      { zh: '離開', en: 'Leave', ja: '退出' },
  seatTop:    { zh: '對面 · 隊友', en: 'Across · Partner', ja: '対面・パートナー' },
  seatRight:  { zh: '右', en: 'Right', ja: '右' },
  seatLeft:   { zh: '左', en: 'Left', ja: '左' },
  seatYou:    { zh: '你', en: 'You', ja: 'あなた' },
  teamMine:   { zh: '我方（你＋對面隊友）', en: 'Your team (you + across)', ja: '味方（あなた＋向かい）' },
  teamOpp:    { zh: '對手（左右）', en: 'Opponents (left/right)', ja: '相手（左右）' },
  addCpu:     { zh: '＋ CPU 加入', en: '＋ Add CPU', ja: '＋ CPU追加' },
  cpuTypeLabel: { zh: '電腦類型', en: 'CPU type', ja: 'CPUタイプ' },
  cpuTypeSearch: { zh: '蒙地卡羅搜尋（普通）', en: 'Monte Carlo search (normal)', ja: 'モンテカルロ探索（普通）' },
  cpuTypeRl: { zh: '強化學習・線性（較強）', en: 'RL linear (strong)', ja: '強化学習・線形（強い）' },
  cpuTypeDqn: { zh: '強化學習・DQN（最強）', en: 'RL DQN (strongest)', ja: '強化学習・DQN（最強）' },
  cpuTypeFail: { zh: '無法更改電腦類型', en: 'Could not change CPU type', ja: 'CPUタイプを変更できませんでした' },
  startWait:  { zh: '開始遊戲（需 4 人）', en: 'Start game (needs 4)', ja: '開始（4人必要）' },
  us:         { zh: '我方', en: 'Us', ja: '味方' },
  usWho:      { zh: '你＋對面隊友', en: 'You + partner', ja: 'あなた＋パートナー' },
  them:       { zh: '敵方', en: 'Them', ja: '相手' },
  themWho:    { zh: '對手兩人', en: 'Opponents', ja: '相手2人' },
  target:     { zh: '先搶 150', en: 'First to 150', ja: '150点先取' },
  chatPh:     { zh: '說點什麼…', en: 'Say something…', ja: 'メッセージ…' },
  chatTitle:  { zh: '聊天', en: 'Chat', ja: 'チャット' },

  // 動態字串
  code4:        { zh: '房間代碼是 4 個字', en: 'Room code is 4 characters', ja: 'ルームコードは4文字です' },
  createFail:   { zh: '建房失敗', en: 'Failed to create room', ja: 'ルーム作成失敗' },
  joinFail:     { zh: '加入失敗', en: 'Failed to join', ja: '参加失敗' },
  copied:       { zh: '邀請連結已複製', en: 'Invite link copied', ja: 'リンクをコピーしました' },
  connFail:     { zh: '連線失敗，稍後再試', en: 'Connection failed, retrying…', ja: '接続失敗、再接続中…' },
  connLost:     { zh: '連線中斷，嘗試重連…', en: 'Disconnected, reconnecting…', ja: '切断、再接続中…' },
  reconnecting: { zh: '重新連線中…', en: 'Reconnecting…', ja: '再接続中…' },
  redealToast:  { zh: '重新發牌…', en: 'Redealing…', ja: '配り直し…' },
  waitPartner:  { zh: '等待搭檔決定…', en: 'Waiting for partner…', ja: 'パートナーの決定待ち…' },
  cantAttack:   { zh: '這張不能當攻め', en: 'Cannot attack with this', ja: 'この駒は攻めに使えません' },
  cantUse:      { zh: '這張不能用', en: 'Cannot use this tile', ja: 'この駒は使えません' },
  invalid:      { zh: '不能這樣出', en: 'Invalid move', ja: 'その手は無効です' },
  joinRoomFail: { zh: '加入房間失敗', en: 'Failed to join room', ja: 'ルーム参加失敗' },

  // 大廳
  emptySeat:    { zh: '空位 — 點擊入座', en: 'Empty — click to sit', ja: '空席 — クリックで着席' },
  host:         { zh: '房主', en: 'Host', ja: 'ホスト' },
  cpu:          { zh: 'CPU', en: 'CPU', ja: 'CPU' },
  you:          { zh: '你', en: 'You', ja: 'あなた' },
  offline:      { zh: '（離線）', en: ' (offline)', ja: '（オフライン）' },
  remove:       { zh: '移除', en: 'Remove', ja: '削除' },
  waitingN:     { zh: '等待玩家（{n}/4）', en: 'Waiting ({n}/4)', ja: '待機中（{n}/4）' },
  startRandomTeams: { zh: '開始（隨機分隊）', en: 'Start (random teams)', ja: '開始（ランダムチーム）' },
  rename:       { zh: '改名', en: 'Rename', ja: '名前変更' },
  renamePh:     { zh: '新名字', en: 'New name', ja: '新しい名前' },
  renameFail:   { zh: '名稱需為 1–16 個字', en: 'Name must be 1–16 characters', ja: '名前は1〜16文字で入力してください' },
  renamed:      { zh: '已更新名字', en: 'Name updated', ja: '名前を変更しました' },
  playersN:     { zh: '上場玩家（{n}/4）', en: 'Players ({n}/4)', ja: '参加プレイヤー（{n}/4）' },
  waitingJoin:  { zh: '等待加入…', en: 'Waiting to join…', ja: '参加待ち…' },
  noSpectators: { zh: '沒有觀戰者', en: 'No spectators', ja: '観戦者はいません' },
  spectators:   { zh: '觀戰', en: 'Spectators', ja: '観戦者' },
  watch:        { zh: '觀戰', en: 'Spectate', ja: '観戦する' },
  joinPlay:     { zh: '上場', en: 'Join players', ja: '参加する' },
  spectatorTag: { zh: '觀戰', en: 'Spectating', ja: '観戦' },
  spectatorBadge: { zh: '觀戰中', en: 'Spectating', ja: '観戦中' },
  emptyMembers: { zh: '尚無玩家', en: 'No players yet', ja: 'プレイヤーはいません' },
  teamA:        { zh: '隊伍 A', en: 'Team A', ja: 'チーム A' },
  teamB:        { zh: '隊伍 B', en: 'Team B', ja: 'チーム B' },
  teamAssignedToast: { zh: '你和 {name} 同隊', en: 'You and {name} are teammates', ja: 'あなたと{name}は同じチームです' },
  matchEndNeutral: { zh: '本場結束', en: 'Match ended', ja: '試合終了' },

  // 對局
  down:         { zh: '伏せ駒', en: 'Facedown', ja: '伏せ駒' },
  up:           { zh: '攻め', en: 'Attack', ja: '攻め' },
  recv:         { zh: '受け', en: 'Receive', ja: '受け' },
  pickTile:     { zh: '（選擇駒）', en: '(pick a tile)', ja: '（駒を選択）' },
  play:         { zh: '出牌', en: 'Play', ja: '出す' },
  passBtn:      { zh: 'なし', en: 'Pass', ja: 'なし' },
  openHint:     { zh: '親：先選一張伏せ駒，再選攻め駒', en: 'Lead: pick a facedown tile, then an attack tile', ja: '親：伏せ駒を選んでから攻め駒を選ぶ' },
  contHint:     { zh: '續攻：先選一張伏せ駒，再出一張攻め', en: 'Continue: pick a facedown tile, then attack again', ja: '続けて攻め：伏せ駒を選んでから攻める' },
  needDown:     { zh: '請選伏せ駒', en: 'Pick a facedown tile', ja: '伏せ駒を選んでください' },
  needUp:       { zh: '請選攻め駒', en: 'Pick an attack tile', ja: '攻め駒を選んでください' },
  onlyAttackTile: { zh: '這張蓋掉就沒有能攻め的牌了', en: 'Covering this tile would leave no legal attack', ja: 'この駒を伏せると攻めに使える駒がなくなります' },
  waitAct:      { zh: '等待 {name} {mode}…', en: 'Waiting for {name} to {mode}…', ja: '{name} の{mode}待ち…' },
  modeRespond:  { zh: '應對', en: 'respond', ja: '応対' },
  modeOpen:     { zh: '出牌', en: 'play', ja: '手番' },
  attackBanner: { zh: '{name} 的攻め', en: "{name}'s attack", ja: '{name} の攻め' },
  youTag:       { zh: '（你）', en: ' (You)', ja: '（あなた）' },
  gap:          { zh: '還差 {n} 分', en: '{n} to go', ja: 'あと{n}点' },

  // 記錄 / 事件
  roundStart:   { zh: '第 {n} 回合開始，親：{name}', en: 'Round {n} — dealer: {name}', ja: '第{n}ラウンド開始、親：{name}' },
  attackLog:    { zh: '{name} 攻め {tile}', en: '{name} attacks {tile}', ja: '{name} が {tile} で攻め' },
  contLog:      { zh: '（續攻）', en: ' (continue)', ja: '（続行）' },
  respondLog:   { zh: '{name} 受け {recv} → 攻め {up}', en: '{name} receives {recv} → attacks {up}', ja: '{name} が {recv} で受け → {up} で攻め' },
  recvOnlyLog:  { zh: '{name} 用 {tile} 受け — あがり！', en: '{name} receives with {tile} — agari!', ja: '{name} が {tile} で受け — あがり！' },
  passLog:      { zh: '{name} なし', en: '{name} passes', ja: '{name} なし' },
  mustCont:     { zh: '{name} 的攻め沒人能接 — 續攻！', en: "No one could receive {name}'s attack — continue!", ja: '{name} の攻めは受けられず — 続行！' },
  agariLog:     { zh: 'あがり！{name} 以 {tile} 得 {pts} 分{dbl}', en: 'Agari! {name} scores {pts} with {tile}{dbl}', ja: 'あがり！{name} が {tile} で {pts}点{dbl}' },
  dbl2:         { zh: '（×2）', en: ' (×2)', ja: '（×2）' },
  fiveShiLog:   { zh: '{name} 宣言 5し', en: '{name} declares 5-shi', ja: '{name} が5し宣言' },
  fiveShiToast: { zh: '{name} 宣言「5し」！', en: '{name} declares "5-shi"!', ja: '{name} が「5し」宣言！' },
  handDeclLog:  { zh: '{name} {shi}し → {pts} 分', en: '{name}: {shi}-shi → {pts} pts', ja: '{name} {shi}し → {pts}点' },
  choseRedeal:  { zh: '{name} 選擇重新發牌', en: '{name} chose redeal', ja: '{name} が配り直しを選択' },
  choseCont:    { zh: '{name} 選擇繼續遊戲', en: '{name} chose continue', ja: '{name} が続行を選択' },

  // 覆疊
  fiveShiTitle: { zh: '搭檔宣言了「5し」', en: 'Partner declared "5-shi"', ja: 'パートナーが「5し」宣言' },
  fiveShiSub:   { zh: '手牌有 5 張「し」。要繼續這一局，還是全部重發？', en: 'Hand has five "shi". Continue or redeal?', ja: '「し」が5枚。続行？配り直し？' },
  contBtn:      { zh: '繼續遊戲', en: 'Continue', ja: '続行' },
  redealBtn:    { zh: '重新發牌', en: 'Redeal', ja: '配り直し' },
  handDeclTitle:{ zh: '{name} — {shi}し！', en: '{name} — {shi}-shi!', ja: '{name} — {shi}し！' },
  handDeclSub:  { zh: '手役成立，直接獲得點數（並成為下回合的親）', en: 'Hand yaku scores instantly (deals next round)', ja: '手役成立で即得点（次の親になる）' },
  tenShiSub:    { zh: '兩人都是 5し — 隊伍獲得 150 分！', en: 'Both partners have 5-shi — team gets 150!', ja: '二人とも5し — チームに150点！' },
  roundEndHand: { zh: '本回合結束（手役）', en: 'Round over (hand yaku)', ja: 'ラウンド終了（手役）' },
  scoreLine:    { zh: '比數 {a} : {b}（我方 : 敵方）', en: 'Score {a} : {b} (us : them)', ja: 'スコア {a} : {b}（味方 : 相手）' },
  scoreLineNeutral: { zh: '比數 {a} : {b}（隊伍 A : 隊伍 B）', en: 'Score {a} : {b} (Team A : Team B)', ja: 'スコア {a} : {b}（チーム A : チーム B）' },
  waitingNextRound: { zh: '等待玩家進入下一回合…', en: 'Waiting for players to proceed to the next round…', ja: 'プレイヤーが次のラウンドへ進むのを待っています…' },
  nextRound:    { zh: '下一回合', en: 'Next round', ja: '次のラウンド' },
  agariTitle:   { zh: 'あがり！', en: 'Agari!', ja: 'あがり！' },
  agariSub:     { zh: '{name} 出完手牌', en: '{name} emptied their hand', ja: '{name} があがり' },
  dblSub:       { zh: ' — 伏せ駒同種，點數翻倍！', en: ' — same kind facedown, doubled!', ja: ' — 伏せ駒同種で倍！' },
  formula:      { zh: '{base} 分{dbl} = {pts} 分', en: '{base} pts{dbl} = {pts} pts', ja: '{base}点{dbl} = {pts}点' },
  win:          { zh: '勝利！', en: 'Victory!', ja: '勝利！' },
  lose:         { zh: '惜敗', en: 'Defeat', ja: '敗北' },
  winSub:       { zh: '你們隊先達 150 分', en: 'Your team reached 150 first', ja: 'チームが先に150点' },
  loseSub:      { zh: '對手隊先達 150 分', en: 'Opponents reached 150 first', ja: '相手が先に150点' },
  rematch:      { zh: '再來一場（同隊）', en: 'Rematch (same teams)', ja: 'もう一局（同じチーム）' },
  rematchShuffle: { zh: '隨機換隊友', en: 'Shuffle teams', ja: 'チームをランダムに変更' },
  returnLobby:  { zh: '回大廳換座位', en: 'Back to lobby & change seats', ja: 'ロビーに戻って席替え' },
  waitingHostChoice: { zh: '等待房主選擇下一步…', en: 'Waiting for the host to choose what’s next…', ja: 'ホストが次の行動を選ぶのを待っています…' },
  shufflePartnerToast: { zh: '隊伍重新分配！你的隊友是 {name}', en: 'Teams reshuffled! Your partner is {name}', ja: 'チームを再編成しました！パートナーは{name}です' },
};

export const LANG_NAMES = { zh: '中文', en: 'EN', ja: '日本語' };
let lang = localStorage.getItem('pgoita-lang') || 'zh';

export function getLang() { return lang; }
export function setLang(l) {
  lang = LANG_NAMES[l] ? l : 'zh';
  localStorage.setItem('pgoita-lang', lang);
  applyStatic();
}
export function cycleLang() {
  const order = ['zh', 'en', 'ja'];
  setLang(order[(order.indexOf(lang) + 1) % 3]);
}
export function t(key, vars) {
  const entry = DICT[key];
  let s = entry ? (entry[lang] || entry.zh) : key;
  if (vars) for (const k in vars) s = s.replaceAll('{' + k + '}', vars[k]);
  return s;
}
// 靜態 data-i18n / data-i18n-ph 套用
export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
}
