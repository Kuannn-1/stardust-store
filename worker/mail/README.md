# 訂單郵件 Worker

此目錄為獨立的 stardust-mail Worker。前端以 Firebase ID token 提交訂單編號與事件，Worker 透過 Firestore 驗證訂單存取權限並產生郵件內容。寄件地址設定於 wrangler.toml 的 MAIL_FROM，需使用 Resend 已驗證網域。

部署前請在 Cloudflare 設定 RESEND_API_KEY secret，並確認 APP_ORIGIN、寄件地址及管理員名單。使用既有 Cloudflare 部署流程部署此目錄的 wrangler.toml。網站更新後須同步部署此版本，舊版 Worker 的請求格式不同。

可在 Workers Logs 檢查 CORS、Firestore 或 Resend 錯誤。以測試訂單驗證買家與品牌收件、確認付款及出貨通知。Resend 冪等鍵可降低短時間重複寄送。前端關閉或離線時通知可能遺失，目前沒有背景重試佇列。
