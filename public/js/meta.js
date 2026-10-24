// 客戶端共用：寶可夢對應表 & 駒工廠
export const MONS = {
  mewtwo:    { sprite: 150, glyph: '王', zh: '超夢',   en: 'Mewtwo',    ja: 'ミュウツー' },
  mew:       { sprite: 151, glyph: '玉', zh: '夢幻',   en: 'Mew',       ja: 'ミュウ' },
  charizard: { sprite: 6,   glyph: '飛', zh: '噴火龍', en: 'Charizard', ja: 'リザードン' },
  dragonite: { sprite: 149, glyph: '角', zh: '快龍',   en: 'Dragonite', ja: 'カイリュー' },
  raichu:    { sprite: 26,  glyph: '金', zh: '雷丘',   en: 'Raichu',    ja: 'ライチュウ' },
  pikachu:   { sprite: 25,  glyph: '銀', zh: '皮卡丘', en: 'Pikachu',   ja: 'ピカチュウ' },
  ponyta:    { sprite: 77,  glyph: '馬', zh: '小火馬', en: 'Ponyta',    ja: 'ポニータ' },
  rattata:   { sprite: 19,  glyph: '香', zh: '小拉達', en: 'Rattata',   ja: 'コラッタ' },
  pidgey:    { sprite: 16,  glyph: 'し', zh: '波波',   en: 'Pidgey',    ja: 'ポッポ' },
};
export const KIND_PTS = { ou: 50, hi: 40, kaku: 40, kin: 30, gin: 30, ba: 20, kyo: 20, shi: 10 };
export const KIND_COUNT = { ou: 2, hi: 2, kaku: 2, kin: 4, gin: 4, ba: 4, kyo: 4, shi: 10 };
export const KIND_NAME = {
  ou:   { zh: '王・玉', en: 'Ou',   ja: '王・玉' },
  hi:   { zh: '飛',     en: 'Hi',   ja: '飛' },
  kaku: { zh: '角',     en: 'Kaku', ja: '角' },
  kin:  { zh: '金',     en: 'Kin',  ja: '金' },
  gin:  { zh: '銀',     en: 'Gin',  ja: '銀' },
  ba:   { zh: '馬',     en: 'Ba',   ja: '馬' },
  kyo:  { zh: '香',     en: 'Kyo',  ja: '香' },
  shi:  { zh: 'し',     en: 'Shi',  ja: 'し' },
};
export const KIND_LIST = ['ou', 'hi', 'kaku', 'kin', 'gin', 'ba', 'kyo', 'shi'];

// 座位 → 畫面方位（自己永遠在下方；seat+1 右、+2 上=隊友、+3 左）
export function posOfSeat(seat, yourSeat) {
  return ['bottom', 'right', 'top', 'left'][(seat - yourSeat + 4) % 4];
}
export function seatOfPos(pos, yourSeat) {
  return (yourSeat + { bottom: 0, right: 1, top: 2, left: 3 }[pos]) % 4;
}

export function tileEl(tile, { back = false, cls = '', pts = true } = {}) {
  const el = document.createElement('div');
  el.className = 'tile ' + cls;
  if (!tile || tile.hidden || back) {
    el.classList.add('back');
    return el;
  }
  const m = MONS[tile.mon];
  el.classList.add('kind-' + tile.kind);
  el.dataset.tid = tile.id;
  el.innerHTML =
    `<span class="glyph">${m.glyph}</span>` +
    `<img class="mon" src="sprites/${m.sprite}.png" alt="${m.ja}" draggable="false">` +
    (pts ? `<span class="pts">${KIND_PTS[tile.kind]}</span>` : '');
  el.title = `${m.ja}（${KIND_PTS[tile.kind]}）`;
  return el;
}

export function ptileEl(tile, { back = false, cls = '' } = {}) {
  return tileEl(tile, { back, cls: 'ptile ' + cls });
}
