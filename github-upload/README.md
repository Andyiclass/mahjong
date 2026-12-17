# 🀄 香港麻雀 · 四人即時連線 (Mahjong Web App)

免註冊、開房即玩、支援 AI 補位、伺服器權威、斷線重連的網頁版香港麻雀（廣東牌）。

## 系統架構

```mermaid
flowchart LR
  subgraph Browser["瀏覽器 × 4 (React + Tailwind)"]
    UI[大廳 / 規則 / 牌桌 UI] --> LS[(LocalStorage<br/>playerId / roomId / 暱稱)]
  end
  UI <-- "Socket.io<br/>action / state(個人視角)" --> IO
  subgraph Server["Node.js 伺服器（權威）"]
    IO[Socket.io 事件層<br/>index.js] --> RM[Room 房間管理<br/>座位·規則·計時·AI 排程]
    RM --> MT[Match / Hand 引擎<br/>洗牌·派牌·動作判定·優先級]
    MT --> SC[計番引擎<br/>scoring.js]
    RM --> AI[AI Bot<br/>ai.js]
  end
```

- **伺服器權威**：洗牌（`crypto.randomInt`）、摸牌、上/碰/槓/糊判定、計番及計分全在後端完成。
- **最小資訊原則**：每位玩家只收到 `hand.view(seat)` —— 自己的手牌 + 公開資訊（他家只有張數、暗槓蓋牌）。
- **斷線重連**：前端以 LocalStorage 保存 `playerId` / `roomId` / 暱稱；重開頁面時自動 `join_room`，伺服器以 `playerId` 認回原座位。斷線玩家輪到時 10 秒後自動代打（摸打 / 過）。

## 資料夾結構

```
mahjong/
├── package.json              # 根目錄便利指令（build / start / test）
├── server/                   # Node.js + Socket.io
│   ├── src/
│   │   ├── tiles.js          # 牌庫 (136/144)、洗牌、排序、索引
│   │   ├── hand.js           # 胡牌拆解（面子+眼）、十三么
│   │   ├── scoring.js        # 香港麻雀計番、半辣/全辣/自訂倍率
│   │   ├── game.js           # Match(圈/莊/分數) + Hand(單局狀態機)
│   │   ├── ai.js             # AI 電腦玩家
│   │   ├── room.js           # 房間、規則同步、計時器、AI 排程、廣播
│   │   └── index.js          # HTTP + Socket.io 入口（亦可伺服前端 build）
│   └── test/engine.test.js   # 單元測試 + 整局 AI 自動對戰測試
└── client/                   # Vite + React + Tailwind
    └── src/
        ├── App.jsx           # 連線、重連、路由
        ├── socket.js         # Socket.io 客戶端、playerId
        ├── sound.js          # WebAudio 合成音效
        └── components/
            ├── Home.jsx      # 輸入暱稱、開房 / 加入
            ├── RoomLobby.jsx # 等待室、分享連結、加入電腦、規則設定
            ├── Table.jsx     # 四人牌桌、操作按鈕、倒數、動畫
            ├── ResultModal.jsx # 結算（牌型番數明細、四家加減）
            └── Tile.jsx      # 麻雀牌元件
```

## 本地啟動

需要 Node.js 18+。

```bash
# 1. 安裝依賴
cd server && npm install
cd ../client && npm install

# 2. 開兩個終端機
cd server && npm run dev      # 後端 http://localhost:3001
cd client && npm run dev      # 前端 http://localhost:5173（已設定 proxy 至後端）

# 3. 執行測試
cd server && npm test
```

> Windows PowerShell 若出現「running scripts is disabled」，請改用 `npm.cmd`，或執行 `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`。

同一區域網路的朋友可用 `http://<你的電腦IP>:5173/?room=XXXX` 加入。

**單一服務模式（模擬正式環境）：**
```bash
npm run build   # 於根目錄：安裝並建置前端
npm start       # 後端同時伺服 client/dist，打開 http://localhost:3001
```

## 免費部署

### 方案 0（零後端、純 GitHub Pages 直連，預設模式）
前端預設採用 **WebRTC（PeerJS）點對點架構**：由房主的瀏覽器執行完整麻雀引擎，其他玩家輸入 4 碼房號或點開分享連結即可透過 WebRTC 直連房主，**完全不需要另外架設後端伺服器**，永久免費且不會休眠。

1. 將整個專案（不含 `node_modules`）推上 GitHub Repo（例如 `Andyiclass/mahjong`）。
2. 到 GitHub Repo 的 **Settings → Pages**：
   - **Build and deployment → Source** 選擇 **GitHub Actions**。
3. 推送後 `.github/workflows/deploy-pages.yml` 會自動建置並發佈至 `https://<你的帳號>.github.io/mahjong/`（你亦可在 **Actions** 分頁手動按 **Run workflow** 觸發）。
4. 打開網址建立房間，按「一鍵複製連結」傳給朋友即可跨網路連線對戰！（注意：對局期間房主請保持該瀏覽器分頁開啟。）

### 方案 A：Render 單一 Web Service（獨立 Node.js 後端模式）
前後端同一網址，無需處理 CORS。

1. 把整個 `mahjong/` 推上 GitHub。
2. 到 [render.com](https://render.com) → **New → Web Service** → 連接 repo。
3. 設定：
   - Root Directory：（留空）
   - Build Command：`npm run build`
   - Start Command：`npm start`
   - Instance Type：Free
4. 部署完成後得到 `https://xxx.onrender.com`，開房後把連結分享給朋友即可。

> Render 免費方案閒置 15 分鐘會休眠，第一次打開需等約 30–60 秒喚醒。房間狀態保存在記憶體，伺服器重啟會清空。

### 方案 B：Vercel（前端）+ Render / Railway（後端）
1. **後端**：Render / Railway 新建服務，Root Directory 設為 `server`，Build `npm install`，Start `npm start`。
   設定環境變數 `CLIENT_ORIGIN=https://你的前端.vercel.app`（多個以逗號分隔）。
2. **前端**：Vercel → Import 專案，Root Directory 設為 `client`，Framework 選 Vite。
   設定環境變數 `VITE_SERVER_URL=https://你的後端.onrender.com`，然後 Deploy。
3. 打開 Vercel 網址即可遊玩。

## 規則說明（香港麻雀）

| 牌型 | 番數 | 牌型 | 番數 |
|---|---|---|---|
| 雞糊 | 0 | 自摸 / 門前清 / 平糊 | 各 1 |
| 番子（中發白刻）/ 門風 / 圈風 | 各 1 | 正花 / 無花 | 各 1 |
| 一台花 | 2 | 混么九 | 1 |
| 混一色 | 3 | 對對糊 | 3 |
| 小三元 | 5 | 清一色 | 7 |
| 大三元 | 8 | 槓上開花 / 海底撈月 / 搶槓 | 各 1 |
| 十三么、九子連環、大/小四喜、字一色、清么九、坑坑糊、十八羅漢、天糊、地糊、八仙過海 | 爆棚（=封頂） | | |

- 動作優先級：**食糊 > 碰/槓 > 上**；多人食糊時以出牌者下家起計，最近者截糊。
- 計分：`單位 = 底分 × 表[番]`。半辣上：1,2,4,8,16,24,32,48,64…；全辣上：2^番；自訂：底分 × 倍率^番。
- 自摸三家各付 1 單位；出銃包賠＝出銃者獨付 3 單位；三家齊賠＝三家各付 1 單位。
- 莊家食糊或流局則連莊，否則下家坐莊；東家再次坐莊時進入下一圈。
