# LINE 登入與訂單推播

Worker 使用 Firebase custom token 保留同一個 UID。已登入會員可綁定 LINE、Google 或 Facebook。若供應商已綁定其他 Firebase 帳號，系統會拒絕綁定，需先登入原帳號，不會自動合併訂單。

## 設定

在 Cloudflare Worker 設定以下 secrets，切勿提交憑證。

| 名稱 | 用途 |
| --- | --- |
| `LINE_LOGIN_CHANNEL_SECRET` | LINE Login channel 2013392221 的 secret |
| `LINE_MESSAGING_ACCESS_TOKEN` | Messaging API channel 2013392224 的 channel access token |
| `FIREBASE_CLIENT_EMAIL` | 此 Firebase 專案服務帳戶的 client_email |
| `FIREBASE_PRIVATE_KEY` | 同一服務帳戶的 PKCS#8 private_key，支援換行或字面上的 `\n` |
| `STATE_SECRET` | 至少 32 字元的隨機秘密，用於加密 OAuth 狀態 |

一般變數與 Durable Object migration 已列於 `wrangler.toml`。確認 `APP_URL` 是正式網站網址，並在 `app.js` 的 `LINE_WORKER_URL` 填入實際 Worker 網址。Worker 只允許 APP_URL 的來源呼叫 API。LINE Login callback 設為 `https://<Worker 網址>/auth/callback`。兩個 LINE channel 必須屬於同一個 provider，且使用者需加入對應官方帳號才能收到推播。

Firebase Authentication 啟用 Google、Facebook，設定 Facebook App ID 與 App Secret，並將 Firebase 顯示的 OAuth redirect URI 加入 Facebook 設定。將 App ID 填入 `app.js` 的 `FACEBOOK_APP_ID`。Facebook App Secret 只填在 Firebase Console。

使用現有 Wrangler 或 Cloudflare 部署流程部署 `worker/wrangler.toml`。透過 Cloudflare secrets 設定上表秘密。部署需支援 Durable Objects 的 SQLite migration。服務帳戶需可存取 Firestore，例如授予必要的 Datastore IAM 權限。私鑰可簽發任意 UID 的 Firebase token，請嚴格限制存取並定期輪替。

## 資料與限制

Worker 以服務帳戶讀寫 `lineIdentities` 與 `lineAccounts`，以原子提交防止重複綁定。現有 Firestore Rules 預設拒絕用戶端存取這兩個集合，無需修改規則。服務帳戶依 IAM 授權，不經用戶端 Rules。

訂單成立由買家端呼叫 Worker，出貨與到貨由管理員更新狀態後呼叫。Worker 重新檢查訂單與身分，使用持久狀態及 LINE retry key 避免重複推播。瀏覽器離線或關閉可能造成通知未送出，目前沒有背景重試。沒有綁定 LINE 的訂單會略過推播。

純 LINE 登入通常沒有 Firebase email claim。現有補貨通知規則要求此欄位，因此需先綁定具有 Email 的登入方式才能登記補貨。若要支援純 LINE 帳號補貨通知，需另行設計驗證並確認 Rules 變更。

本機語法及基本測試可執行 `node --check worker/src/index.js` 和 `node worker/test.mjs`。實際登入與推播需完成外部平台設定後驗證。

