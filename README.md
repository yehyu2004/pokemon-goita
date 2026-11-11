# ポケモンごいた — Pokémon Goita

能登傳承桌遊「ごいた」× 寶可夢的 4 人 2v2 線上對戰遊戲。

- 完整官方規則：攻め/受け/伏せ駒、王（超夢・夢幻）特殊限制、手役（5し〜10し）宣言、上がり計分、150 分制
- 房間制連線對戰：建立房間 → 分享 4 碼代碼或連結給朋友
- 內建 CPU 玩家：人數不足可補位；搜尋 CPU 以蒙地卡羅模擬決定五し，RL 與 DQN CPU 使用學習式 LinUCB 情境 bandit
- 動畫：發牌、出牌飛行、翻開伏せ駒、パス印章、上がり彩帶、計分動效 + WebAudio 合成音效
- 支援 Discord Activity：可在語音頻道內直接開玩

## 玩法速覽

1. 每次由「親」攻め時，必須先伏下一張牌，再打出一張攻め牌。
2. 攻め牌依序問其他 3 人要不要「受け」（用同種類或王接；王攻めは誰も受けられない）。
3. 有人受け → 該玩家收下攻め牌、蓋上自己那張，接著攻め。
4. 沒人受け → 原攻め方再伏下一張牌，並以新牌續攻。
5. 手牌出完 = あがり，得分 = 最後打出的牌的分數；第 7+8 張同種類連打 → 2 倍。
6. 隊伍先到 150 分獲勝。

王（超夢/夢幻）：可接一般攻め，但**不能**接 し・香或王攻め；王攻め時無人可受け，攻め方須伏下一張牌再攻。攻め出王須滿足：場上有翻開的王、手上有兩張王、或是最後一張あがり牌。

## 本機執行

需要 Node.js ≥ 18：

```bash
npm install
npm start
# 開 http://localhost:3000
```

開 4 個瀏覽器分頁（或用 CPU 補位）即可測試。

## 部署到公網（讓朋友連線）

### 方法一：Render / Fly.io / 任何 Node 主機

```bash
# Render.com：New Web Service → 連 GitHub repo
# Build Command: npm install
# Start Command: npm start
# 加環境變數 PORT（Render 自動給）
```

或用 Docker：

```bash
docker build -t pokemon-goita .
docker run -p 3000:3000 pokemon-goita
```

### 方法二：自己電腦 + cloudflared 臨時隧道（最快）

```bash
npm install && npm start &
# 另開終端：
brew install cloudflared        # Mac
cloudflared tunnel --url http://localhost:3000
# 把 https://xxx.trycloudflare.com 丟給朋友
```

## Discord Activity 設定

1. 到 [Discord Developer Portal](https://discord.com/developers/applications) → New Application
2. **OAuth2** → 記下 **Client ID** 與 **Client Secret**
3. **Activities → URL Mappings**：
   - Root URL：`https://你的遊戲網域`
   - 加入 `/` 對應到你的部署網址
4. 伺服器設環境變數：

```bash
DISCORD_CLIENT_ID=你的ClientID
DISCORD_CLIENT_SECRET=你的ClientSecret
```

5. 在語音頻道 → 火箭圖示「啟動活動」→ 選你的 App → 同頻道的人加入就會自動進同一間房。

不設 Discord 的話，直接把房間連結貼到 Discord 聊天也能玩。

## 環境變數

| 變數 | 說明 |
|---|---|
| `PORT` | 監聽埠（預設 3000）|
| `DISCORD_CLIENT_ID` | Discord Application ID（選用）|
| `DISCORD_CLIENT_SECRET` | Discord OAuth Secret（選用）|

## 測試

```bash
npm test   # 規則引擎隨機對局測試 + socket E2E
```

## 技術

- 後端：Express + Socket.IO（server-authoritative，防作弊）
- 前端：Vanilla JS + Web Animations API，無 build step
- 音效：WebAudio 即時合成，無音檔
- 圖像：寶可夢官方立繪（自架於 `public/sprites/`，版權說明見下方）

## 版權說明 / Copyright

這是非營利的粉絲專案，與任天堂、Creatures、GAME FREAK、The Pokémon Company 無關。寶可夢名稱與 `public/sprites/` 內的圖片版權屬於上述公司，不適用本專案的 MIT 授權。MIT 授權只涵蓋本專案自己寫的程式碼。

This is a non-commercial fan project and is not affiliated with Nintendo, Creatures, GAME FREAK, or The Pokémon Company. Pokémon names and the images in `public/sprites/` are the property of their respective owners and are not covered by this project's MIT license. The MIT license applies only to the original code in this repository.
