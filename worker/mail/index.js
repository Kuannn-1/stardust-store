/* 郵件內容從 Firestore 訂單產生，避免前端成為任意寄信服務。 */
const decode = value => {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return value.doubleValue;
  if ('booleanValue' in value) return value.booleanValue;
  if ('mapValue' in value) return fields(value.mapValue.fields || {});
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decode);
  return null;
};
const fields = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, decode(value)]));
const money = n => 'NT$' + Number(n || 0).toLocaleString('zh-TW');
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const headers = { 'Vary': 'Origin', 'Cache-Control': 'no-store' };
    if (origin === env.APP_ORIGIN) Object.assign(headers, {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS'
    });
    const reply = (status, body) => Response.json(body, { status, headers });
    const reject = (status, reason, message, details = {}) => {
      console.warn('郵件請求遭拒', { status, reason, ...details });
      return reply(status, { error: message });
    };
    if (origin !== env.APP_ORIGIN) return reject(403, 'origin_not_allowed', '來源不允許');
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: '不支援的方法' });
    try {
      const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
      let body;
      try { body = await request.json(); } catch { return reject(400, 'invalid_json', 'JSON 格式無效'); }
      const { orderId, event } = body || {};
      // 日誌只記錄固定原因，不記錄 token、secret 或請求內容。
      if (!token) return reject(400, 'missing_bearer', '缺少登入憑證');
      if (typeof orderId !== 'string' || !/^SD[0-9]{6}-[A-Z0-9]{6}$/.test(orderId))
        return reject(400, 'invalid_order_id', '訂單編號格式無效');
      if (!['created', 'paid', 'shipped', 'arrived', 'return'].includes(event)) return reject(400, 'invalid_event', '通知類型無效');
      const base = 'https://firestore.googleapis.com/v1/projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents/';
      // Firestore 驗證 ID token 並依規則檢查訂單讀取權限。
      const response = await fetch(base + 'orders/' + orderId, { headers: { Authorization: 'Bearer ' + token } });
      if (!response.ok) return reject(403, 'firestore_order_read_failed', '無法讀取訂單', { upstreamStatus: response.status });
      const order = fields((await response.json()).fields || {});
      const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
      const admin = claims.email_verified === true && (env.ADMIN_EMAILS || '').split(',').includes(claims.email);
      let returnStatus = null;
      if (event === "return") {
        const requestId = body.requestId;
        if (!admin || typeof requestId !== "string" || !/^[A-Za-z0-9_-]{1,250}$/.test(requestId)) return reject(403, "return_access_denied", "申請權限不符");
        const result = await fetch(base + "returnRequests/" + requestId, { headers: { Authorization: "Bearer " + token } });
        if (!result.ok) return reject(403, "return_read_failed", "無法讀取申請");
        const row = fields((await result.json()).fields || {});
        if (row.orderId !== orderId || row.uid !== order.uid || !["待審核","已核准","處理中","已拒絕","已完成"].includes(row.status)) return reject(403, "return_status_invalid", "申請狀態不符");
        returnStatus = row.status;
      }
      if ((event === 'created' && (order.uid !== claims.sub || order.status !== '待匯款')) ||
        (event !== 'created' && event !== 'return' && (!admin || order.status !== ({ paid: '已付款', shipped: '已出貨', arrived: '已到貨' })[event])))
        return reject(403, 'order_status_or_access_denied', '訂單狀態或權限不符');
      const settingsResponse = await fetch(base + 'settings/store', { headers: { Authorization: 'Bearer ' + token } });
      if (!settingsResponse.ok) throw Error('讀取商店設定失敗');
      const settings = fields((await settingsResponse.json()).fields || {});
      const customer = order.customer || {};
      const items = (order.items || []).map(i => i.name + ' ' + i.size + '/' + i.color + ' ×' + i.qty).join('\n');
      const subject = ({ created: 'Stardust 訂單已收到', paid: 'Stardust 付款確認', shipped: 'Stardust 已出貨', arrived: 'Stardust 已到貨', return: 'Stardust 退換貨進度更新' })[event] + '｜訂單編號 ' + orderId;
      const text = [
        subject, event === 'return' ? '退換貨申請狀態：' + returnStatus : event === 'paid' ? '已確認收款，正在準備出貨。' : event === 'shipped' ? '訂單已出貨。' : event === 'arrived' ? '訂單已到貨，請留意超商取貨通知。' : '請依下列資料完成匯款。',
        items, '應付金額：' + money(order.total), '取貨門市：' + customer.storeBrand + '・' + customer.store,
        ...(event === 'created' ? ['匯款銀行：' + (settings.bank || settings.bankName || ''), '帳號：' + (settings.account || settings.bankAccount || ''),
          '戶名：' + (settings.holder || ''), '匯款備註請填訂單編號，匯款後請回報末六碼。'] : [])
      ].join('\n');
      const recipients = event === 'created' ? [...new Set([customer.email, env.BRAND_EMAIL])] : [customer.email];
      if (!env.RESEND_API_KEY || !recipients.every(email => typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) throw Error('寄信設定或收件人無效');
      for (const to of recipients) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(orderId + ':' + event + ':' + (returnStatus || '') + ':' + to));
        const key = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
        const result = await fetch('https://api.resend.com/emails', {
          method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json', 'Idempotency-Key': key },
          body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text })
        });
        if (!result.ok) throw Error('Resend HTTP ' + result.status);
      }
      return reply(200, { ok: true });
    } catch (error) {
      console.error('訂單郵件失敗', error.message);
      return reply(500, { error: '郵件寄送失敗' });
    }
  }
};
