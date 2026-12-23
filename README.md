# STARDUST STORE

繁體中文、手機優先的靜態商店，使用原生 HTML/CSS/JavaScript 與 Firebase CDN ES modules，不需安裝套件。產品、商店設定與訂單使用 Firestore；購物袋仍保存在目前瀏覽器的 localStorage。

## Firebase 初次設定

1. 在 Firebase Console 啟用 Authentication 的 Google provider，並將本機預覽網域（例如 `localhost`）加入 Authorized domains。
2. 建立 Cloud Firestore database。
3. `app.js` 與 `firestore.rules` 已填入 Firebase Authentication 專案支援電子郵件 `bearhsu1120@gmail.com` 作為管理員 email。
4. 將 `firestore.rules` 部署至該 Firebase 專案。規則預設拒絕所有未列出的讀寫；買家商品查詢只讀 `status == published`，訂單查詢按 `uid` 篩選。
5. 以管理員 Google 帳號登入後，首次空資料庫會建立三款未上架草稿與 `settings/store` 預設設定。設定管理員 email 前無法使用後台寫入。

Firebase Web config 中的 API key 是用於識別 Firebase 專案的前端設定，不是管理員密鑰。資料權限由 Authentication 與 Firestore Rules 控制。

## 本機預覽

在專案資料夾執行 `python -m http.server 8000`，開啟 <http://localhost:8000>。ES module 與 Google OAuth 不適合以 `file://` 直接開啟。

## 功能與資料

- 訪客可看已上架商品並加入購物袋；結帳與訂單查詢需要 Google 登入。
- 管理員 email 比對 `ADMIN_EMAIL`；只有管理員可看草稿、修改商品/庫存、設定與訂單狀態。
- 結帳使用 Firestore transaction 一次扣減最多四種商品規格庫存並建立訂單；商品價格與庫存以 transaction 讀到的 Firestore 資料為準。
- 7-ELEVEN/全家附近門市搜尋使用瀏覽器定位與本機門市資料座標計算距離。定位座標不保存。
- 人工匯款對帳保留六位末碼、選填匯款時間與伺服器回報時間；`virtualAccount` 固定為 `null`，不串接金流。
- Firestore collections：`products`（文件 id 為商品 id）、`settings/store`、`orders`。商品狀態使用 `draft` 或 `published`。

## 驗證建議

部署 firestore.rules 後，用管理員登入初始化資料、上架一款商品，再用買家帳號結帳。檢查訂單含買家 uid、交易後庫存減少且不為負數、只能查到自己的訂單；回報末六碼後應變成「待確認收款」。

## 部署

此為靜態網站，可在 GitHub Pages 部署。部署前需把正式 GitHub Pages 網域加入 Firebase Authorized domains，並確認 Firestore Rules 已部署到同一個專案。



## 門市名稱對照

結帳選擇品牌後按需載入對應的 `data/stores-711.json` 或 `data/stores-familymart.json`。資料整理自 [Cojad/Taiwan-Convenience-Stores-List](https://github.com/Cojad/Taiwan-Convenience-Stores-List)，僅保留品牌、店名與地址。地址無法唯一比對或資料載入失敗時，使用品牌與完整地址供買家修改。更新資料時請重新匯出並確認檔案格式及筆數。

## 門市座標更新

門市座標來自 [7-ELEVEN 電子地圖](https://emap.pcsc.com.tw/) 與 [全家店鋪地圖](https://family.map.com.tw/)，以正規化地址對照既有門市清單。無法唯一對照的門市保留原資料，不參與附近排序。

執行 `node scripts/update-store-coordinates.cjs` 可接續暫存的批次資料。需要重新下載時加上 `--refresh`。程式限制請求頻率，完整更新可能需要數分鐘。更新後請檢查筆數與來源服務使用條款。

同地址跨品牌座標相差超過 500 公尺時，稽核程式會標記 `coordinateStatus: review`，搜尋暫不使用這些座標。執行 `node scripts/test-store-search.cjs` 可測試品牌切換與新莊中平路的距離排序。

## LINE 與 Facebook 登入

Worker 部署、Firebase 與 LINE 設定方式請見 [worker/README.md](worker/README.md)。

## 限時特賣

啟用特賣前，請在 Firebase Console 重新發布本次的 `firestore.rules`。規則使用伺服器時間驗證有效特賣單價，逾期驗證原價。管理員可在商品編輯器填入特賣價與台北時間結束時間。清空兩欄可停用。
