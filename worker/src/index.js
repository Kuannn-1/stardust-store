// LINE 登入、帳號綁定與訂單推播。所有憑證只存在 Worker secrets。
const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const unb64 = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json64 = value => b64(enc.encode(JSON.stringify(value)));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const now = () => Math.floor(Date.now() / 1000);
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
async function fetchJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    // 僅記錄 LINE 的錯誤代碼，不記錄回應全文或授權憑證。
    if (url.startsWith('https://api.line.me/oauth2/')) {
      let code = 'unknown';
      try {
        const data = await response.json();
        if (['invalid_request','invalid_client','invalid_grant','unauthorized_client','unsupported_grant_type','invalid_scope','access_denied','server_error','temporarily_unavailable'].includes(data.error)) code = data.error;
      } catch {}
      console.error('LINE OAuth upstream failure', { stage: url.endsWith('/token') ? 'token' : 'verify', status: response.status, error: code });
    }
    throw new HttpError(502, '上游服務請求失敗');
  }
  return response.json();
}
async function stateKey(env) {
  if (!env.STATE_SECRET || env.STATE_SECRET.length < 32) throw new Error('STATE_SECRET 未設定');
  return crypto.subtle.importKey('raw', await crypto.subtle.digest('SHA-256', enc.encode(env.STATE_SECRET)), 'AES-GCM', false, ['encrypt', 'decrypt']);
}
async function seal(value, env) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await stateKey(env), enc.encode(JSON.stringify(value)));
  return b64(iv) + '.' + b64(data);
}
async function unseal(value, env) {
  try {
    const [iv, data] = value.split('.');
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await stateKey(env), unb64(data));
    const result = JSON.parse(dec.decode(plain));
    if (result.exp <= now()) throw Error();
    return result;
  } catch { throw new HttpError(400, '登入狀態已失效，請重新登入'); }
}
async function signingKey(env) {
  const pem = env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!pem || !env.FIREBASE_CLIENT_EMAIL) throw new Error('Firebase 服務帳戶尚未設定');
  const bytes = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), c => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', bytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}
async function signedJwt(payload, env) {
  const input = json64({ alg: 'RS256', typ: 'JWT' }) + '.' + json64(payload);
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(env), enc.encode(input));
  return input + '.' + b64(signature);
}
async function customToken(uid, env) {
  return signedJwt({
    iss: env.FIREBASE_CLIENT_EMAIL, sub: env.FIREBASE_CLIENT_EMAIL,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: now(), exp: now() + 3600, uid
  }, env);
}
let accessCache;
async function googleAccess(env) {
  if (accessCache?.exp > now() + 60) return accessCache.token;
  const assertion = await signedJwt({
    iss: env.FIREBASE_CLIENT_EMAIL, scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token', iat: now(), exp: now() + 3600
  }, env);
  const result = await fetchJson('https://oauth2.googleapis.com/token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion })
  });
  accessCache = { token: result.access_token, exp: now() + Number(result.expires_in) };
  return accessCache.token;
}
let jwksCache;
async function firebaseUser(request, env) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  if (!token) throw new HttpError(401, '請先登入');
  try {
    const [head, body, sig, extra] = token.split('.');
    if (!head || !body || !sig || extra) throw Error();
    const header = JSON.parse(dec.decode(unb64(head))), claims = JSON.parse(dec.decode(unb64(body)));
    if (header.alg !== 'RS256' || !header.kid || claims.aud !== env.FIREBASE_PROJECT_ID ||
      claims.iss !== 'https://securetoken.google.com/' + env.FIREBASE_PROJECT_ID ||
      !Number.isFinite(claims.exp) || claims.exp <= now() || !Number.isFinite(claims.iat) || claims.iat > now() + 60 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now() + 60 ||
      typeof claims.sub !== 'string' || !claims.sub.length || claims.sub.length > 128) throw Error();
    if (!jwksCache || jwksCache.exp < now()) {
      const keys = await fetchJson('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
      jwksCache = { keys: keys.keys, exp: now() + 300 };
    }
    const jwk = jwksCache.keys.find(key => key.kid === header.kid);
    if (!jwk) { jwksCache = null; throw Error(); }
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64(sig), enc.encode(head + '.' + body))) throw Error();
    return claims;
  } catch { throw new HttpError(401, '登入憑證無效，請重新登入'); }
}
const docName = (env, collection, id) => 'projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents/' + collection + '/' + id;
async function getDocument(env, collection, id) {
  const token = await googleAccess(env);
  const response = await fetch('https://firestore.googleapis.com/v1/' + docName(env, collection, encodeURIComponent(id)), {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new HttpError(502, '資料庫讀取失敗');
  return response.json();
}
async function linkLine(env, lineId, requestedUid) {
  const identity = await getDocument(env, 'lineIdentities', lineId);
  const existingUid = identity?.fields?.uid?.stringValue;
  if (existingUid) {
    if (requestedUid && requestedUid !== existingUid) throw new HttpError(409, '此 LINE 已綁定其他帳號');
    return existingUid;
  }
  const uid = requestedUid || 'line_' + lineId;
  const account = await getDocument(env, 'lineAccounts', uid);
  if (account) {
    if (account.fields?.lineId?.stringValue !== lineId) throw new HttpError(409, '此帳號已綁定其他 LINE');
    throw new HttpError(409, '綁定狀態異常，請聯絡客服');
  }
  const token = await googleAccess(env);
  const writes = [
    { update: { name: docName(env, 'lineIdentities', lineId), fields: { uid: { stringValue: uid } } }, currentDocument: { exists: false } },
    { update: { name: docName(env, 'lineAccounts', uid), fields: { lineId: { stringValue: lineId } } }, currentDocument: { exists: false } }
  ];
  const response = await fetch('https://firestore.googleapis.com/v1/projects/' + env.FIREBASE_PROJECT_ID + '/databases/(default)/documents:commit', {
    method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes })
  });
  if (!response.ok) {
    const concurrent = await getDocument(env, 'lineIdentities', lineId);
    if (concurrent?.fields?.uid?.stringValue === uid) return uid;
    throw new HttpError(409, '帳號已綁定或綁定失敗，請重新操作');
  }
  return uid;
}
// 短效交接碼只能使用一次，推播也以持久狀態避免重複發送。
export class StateStore {
  constructor(state) { this.storage = state.storage; }
  async fetch(request) {
    const action = new URL(request.url).pathname;
    const body = await request.json();
    const response = await this.storage.transaction(async tx => {
      const current = await tx.get('value');
      if (action === '/put') {
        if (current) return json({}, 409);
        await tx.put('value', { ...body, expires: now() + 120 });
        return json({ ok: true });
      }
      if (action === '/begin') {
        if (!current?.uid || current.expires <= now()) return json({}, 404);
        const value = current.flow ? current : { ...current, flow: body };
        if (!current.flow) await tx.put('value', value);
        return json(value);
      }
      if (action === '/take') {
        if (!current || current.expires <= now()) return json({}, 404);
        await tx.delete('value');
        return json(current);
      }
      if (action === '/claim') {
        if (current?.sent || current?.lease > now()) return json({ claimed: false });
        const value = { retryKey: current?.retryKey || crypto.randomUUID(), lease: now() + 60 };
        await tx.put('value', value);
        return json({ claimed: true, retryKey: value.retryKey });
      }
      if (action === '/finish' && current?.retryKey === body.retryKey) {
        await tx.put('value', { retryKey: current.retryKey, sent: true });
        return json({ ok: true });
      }
      if (action === '/release' && current?.retryKey === body.retryKey) {
        await tx.put('value', { retryKey: current.retryKey, lease: 0 });
        return json({ ok: true });
      }
      return json({}, 404);
    });
    if (action === '/put' && response.ok) await this.storage.setAlarm((now() + 121) * 1000);
    return response;
  }
  async alarm() {
    const value = await this.storage.get('value');
    if (value?.expires && value.expires <= now()) await this.storage.deleteAll();
  }
}
async function stateCall(env, key, action, body = {}) {
  const stub = env.STATE_STORE.get(env.STATE_STORE.idFromName(key));
  const response = await stub.fetch('https://state.internal/' + action, { method: 'POST', body: JSON.stringify(body) });
  if (!response.ok) throw new HttpError(400, '操作已失效，請重新登入');
  return response.json();
}
async function startOAuth(url, env) {
  let uid = null, ticketId = null;
  let state = random(), nonce = random(), verifier = random();
  if (url.searchParams.has('ticket')) {
    ticketId = url.searchParams.get('ticket');
    if (!/^[A-Za-z0-9_-]{43}$/.test(ticketId)) throw new HttpError(400, '綁定連結已失效');
    // 重複開啟同一導向共用同一組 OAuth 狀態，直到 callback 才消費 ticket。
    const ticket = await stateCall(env, 'ticket:' + ticketId, 'begin', { state, nonce, verifier });
    uid = ticket.uid;
    ({ state, nonce, verifier } = ticket.flow);
  }
  const challenge = b64(await crypto.subtle.digest('SHA-256', enc.encode(verifier)));
  const redirect = url.origin + '/auth/callback';
  const target = new URL('https://access.line.me/oauth2/v2.1/authorize');
  target.search = new URLSearchParams({
    response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: redirect,
    state, nonce, scope: 'openid profile', code_challenge: challenge, code_challenge_method: 'S256'
  });
  const cookie = await seal({ state, nonce, verifier, uid, ticketId, exp: now() + 600 }, env);
  return new Response(null, { status: 302, headers: {
    Location: target.toString(), 'Cache-Control': 'no-store',
    'Set-Cookie': '__Secure-line-state=' + cookie + '; Path=/auth/callback; Max-Age=600; HttpOnly; Secure; SameSite=Lax'
  } });
}
async function callback(request, env, url) {
  const cookie = request.headers.get('Cookie')?.split(';').map(x => x.trim()).find(x => x.startsWith('__Secure-line-state='))?.slice('__Secure-line-state='.length);
  const state = await unseal(cookie || '', env);
  if (state.state !== url.searchParams.get('state') || !url.searchParams.get('code')) throw new HttpError(400, 'LINE 授權已取消或狀態不符');
  if (state.ticketId) {
    const ticket = await stateCall(env, 'ticket:' + state.ticketId, 'take');
    if (ticket.uid !== state.uid || ticket.flow?.state !== state.state) throw new HttpError(400, '綁定連結已失效');
  }
  const tokens = await fetchJson('https://api.line.me/oauth2/v2.1/token', {
    method: 'POST', body: new URLSearchParams({
      grant_type: 'authorization_code', code: url.searchParams.get('code'), redirect_uri: url.origin + '/auth/callback',
      client_id: env.LINE_LOGIN_CHANNEL_ID, client_secret: env.LINE_LOGIN_CHANNEL_SECRET, code_verifier: state.verifier
    })
  });
  const profile = await fetchJson('https://api.line.me/oauth2/v2.1/verify', {
    method: 'POST', body: new URLSearchParams({ id_token: tokens.id_token, client_id: env.LINE_LOGIN_CHANNEL_ID, nonce: state.nonce })
  });
  if (profile.iss !== 'https://access.line.me' || profile.aud !== env.LINE_LOGIN_CHANNEL_ID || !/^U[0-9a-f]{32}$/i.test(profile.sub)) {
    throw new HttpError(401, 'LINE 身分驗證失敗');
  }
  // 綁定必須回到原瀏覽器再次驗證 Firebase 使用者後才寫入。
  const uid = state.uid || await linkLine(env, profile.sub, null);
  const code = random();
  await stateCall(env, 'handoff:' + code, 'put', { uid, lineId: profile.sub, mode: state.uid ? 'link' : 'login' });
  const destination = new URL(env.APP_URL);
  destination.hash = 'line-callback=' + code;
  return new Response(null, { status: 302, headers: {
    Location: destination.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
    'Set-Cookie': '__Secure-line-state=; Path=/auth/callback; Max-Age=0; HttpOnly; Secure; SameSite=Lax'
  } });
}
// 前端以 JSON 傳送 orderId 與四種固定事件。
export const ORDER_EVENT_STATUSES = Object.freeze({
  created: '待匯款', paid: '已付款', shipped: '已出貨', arrived: '已到貨'
});
export function validateOrderNotification(body) {
  if (!body || typeof body.orderId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(body.orderId)) return 'invalid_order_id';
  if (typeof body.event !== 'string' || !Object.hasOwn(ORDER_EVENT_STATUSES, body.event)) return 'invalid_event';
  return null;
}
function logOrderRejection(event, reason) {
  console.warn('LINE 訂單通知遭拒', { event: typeof event === 'string' && Object.hasOwn(ORDER_EVENT_STATUSES, event) ? event : 'invalid', reason });
}
async function pushOrder(request, env) {
  const user = await firebaseUser(request, env);
  let body;
  try { body = await request.json(); } catch {
    logOrderRejection(null, 'invalid_json');
    throw new HttpError(400, '訂單通知格式錯誤');
  }
  const reason = validateOrderNotification(body);
  if (reason) {
    logOrderRejection(body?.event, reason);
    throw new HttpError(400, '訂單通知格式錯誤');
  }
  const { orderId, event } = body;
  const order = await getDocument(env, 'orders', orderId);
  if (!order) { logOrderRejection(event, 'order_not_found'); throw new HttpError(404, '找不到訂單'); }
  const uid = order.fields?.uid?.stringValue, status = order.fields?.status?.stringValue;
  const admin = user.email_verified === true && (env.ADMIN_EMAILS || '').split(',').map(x => x.trim().toLowerCase()).includes(String(user.email || '').toLowerCase());
  if (event === 'created' ? user.sub !== uid || status !== '待匯款' : !admin || status !== ORDER_EVENT_STATUSES[event]) {
    logOrderRejection(event, 'access_or_status_mismatch');
    throw new HttpError(403, '無權限或訂單狀態不符');
  }
  const account = await getDocument(env, 'lineAccounts', uid);
  const lineId = account?.fields?.lineId?.stringValue;
  if (!lineId) return json({ skipped: true });
  const key = 'push:' + orderId + ':' + event;
  const claim = await stateCall(env, key, 'claim');
  if (!claim.claimed) return json({ skipped: true });
  const text = { created: '訂單已收到，請依訂單頁資訊完成匯款。', paid: '已確認收款，正在準備出貨。', shipped: '訂單已出貨。', arrived: '訂單已到貨，請留意取貨通知。' }[event];
  try {
    const response = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST', headers: {
        Authorization: 'Bearer ' + env.LINE_MESSAGING_ACCESS_TOKEN, 'Content-Type': 'application/json', 'X-Line-Retry-Key': claim.retryKey
      },
      body: JSON.stringify({ to: lineId, messages: [{ type: 'text', text: 'Stardust 訂單 ' + orderId + '\n' + text }] })
    });
    const accepted = response.ok || (response.status === 409 && response.headers.get('x-line-accepted-request-id'));
    let errorCode = null;
    if (!accepted) {
      try {
        const data = await response.json();
        const code = data.code ?? data.error;
        errorCode = typeof code === 'number' ? code :
          ['invalid_request', 'invalid_token', 'unauthorized', 'forbidden', 'rate_limit_exceeded'].includes(code) ? code : 'unspecified';
      } catch { errorCode = 'unreadable_response'; }
    }
    // 僅記錄狀態與固定錯誤代碼，不記錄收件者、token 或回應全文。
    console.log('LINE push response', { event, status: response.status, errorCode, accepted: Boolean(accepted) });
    if (!accepted) throw new HttpError(502, 'LINE push HTTP ' + response.status);
    await stateCall(env, key, 'finish', { retryKey: claim.retryKey });
    return json({ ok: true });
  } catch (error) {
    await stateCall(env, key, 'release', { retryKey: claim.retryKey });
    throw error;
  }
}
// 棄單提醒僅由管理員手動觸發。
async function remindCart(request, env) {
  const user = await firebaseUser(request, env);
  const admin = user.email_verified === true && (env.ADMIN_EMAILS || "").split(",").map(x=>x.trim().toLowerCase()).includes(String(user.email || "").toLowerCase());
  if (!admin) throw new HttpError(403, "無管理員權限");
  const { uid } = await request.json();
  if (typeof uid !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(uid)) throw new HttpError(400, "會員格式錯誤");
  const cart = await getDocument(env, "abandonedCarts", uid);
  const account = await getDocument(env, "lineAccounts", uid);
  const lineId = account?.fields?.lineId?.stringValue;
  const revision = cart?.fields?.updatedAt?.timestampValue;
  if (!lineId || !revision || !cart?.fields?.items?.arrayValue?.values?.length) throw new HttpError(404, "沒有可提醒的購物袋");
  const key = "cart-reminder:" + uid + ":" + revision;
  const claim = await stateCall(env, key, "claim");
  if (!claim.claimed) return json({ skipped: true });
  try {
    const response = await fetch("https://api.line.me/v2/bot/message/push", { method: "POST", headers: {
      Authorization: "Bearer " + env.LINE_MESSAGING_ACCESS_TOKEN, "Content-Type": "application/json", "X-Line-Retry-Key": claim.retryKey
    }, body: JSON.stringify({ to: lineId, messages: [{ type: "text", text: "你的 Stardust 購物袋還有商品，歡迎回商店繼續結帳。 " + env.APP_URL }] }) });
    const accepted = response.ok || (response.status === 409 && response.headers.get("x-line-accepted-request-id"));
    console.log("LINE cart reminder response", { status: response.status, accepted: Boolean(accepted) });
    if (!accepted) throw new HttpError(502, "LINE 提醒失敗");
    await stateCall(env, key, "finish", { retryKey: claim.retryKey });
    return json({ ok: true });
  } catch (error) { await stateCall(env, key, "release", { retryKey: claim.retryKey }); throw error; }
}
async function notifyReturn(request, env) {
  const user = await firebaseUser(request, env);
  const admin = user.email_verified === true && (env.ADMIN_EMAILS || "").split(",").map(x=>x.trim().toLowerCase()).includes(String(user.email || "").toLowerCase());
  if (!admin) throw new HttpError(403, "無管理員權限");
  const { requestId } = await request.json();
  if (typeof requestId !== "string" || !/^[A-Za-z0-9_-]{1,250}$/.test(requestId)) throw new HttpError(400, "申請格式錯誤");
  const row = await getDocument(env, "returnRequests", requestId);
  const uid = row?.fields?.uid?.stringValue, status = row?.fields?.status?.stringValue;
  if (!uid || !["待審核","已核准","處理中","已拒絕","已完成"].includes(status)) throw new HttpError(400, "申請狀態無效");
  const account = await getDocument(env, "lineAccounts", uid), lineId = account?.fields?.lineId?.stringValue;
  if (!lineId) return json({ skipped: true });
  const key = "return:" + requestId + ":" + status, claim = await stateCall(env, key, "claim");
  if (!claim.claimed) return json({ skipped: true });
  try {
    const response = await fetch("https://api.line.me/v2/bot/message/push", { method:"POST", headers:{
      Authorization:"Bearer " + env.LINE_MESSAGING_ACCESS_TOKEN, "Content-Type":"application/json", "X-Line-Retry-Key":claim.retryKey
    }, body:JSON.stringify({to:lineId,messages:[{type:"text",text:"Stardust 退換貨申請狀態更新：" + status}]}) });
    const accepted = response.ok || (response.status === 409 && response.headers.get("x-line-accepted-request-id"));
    console.log("LINE return response", {status:response.status,accepted:Boolean(accepted)});
    if (!accepted) throw new HttpError(502,"LINE 通知失敗");
    await stateCall(env,key,"finish",{retryKey:claim.retryKey});return json({ok:true});
  } catch(error) { await stateCall(env,key,"release",{retryKey:claim.retryKey});throw error; }
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get('Origin');
    const allowed = new URL(env.APP_URL).origin;
    const cors = origin === allowed ? {
      'Access-Control-Allow-Origin': allowed, 'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin'
    } : {};
    let response;
    try {
      if (request.method === 'OPTIONS') response = new Response(null, { status: origin === allowed ? 204 : 403 });
      else if (url.pathname === '/auth/start' && request.method === 'GET') response = await startOAuth(url, env);
      else if (url.pathname === '/auth/callback' && request.method === 'GET') response = await callback(request, env, url);
      else {
        if (origin !== allowed) throw new HttpError(403, '來源不允許');
        if (url.pathname === '/auth/link' && request.method === 'POST') {
          const user = await firebaseUser(request, env), ticket = random();
          await stateCall(env, 'ticket:' + ticket, 'put', { uid: user.sub });
          response = json({ url: url.origin + '/auth/start?ticket=' + ticket });
        } else if (url.pathname === '/auth/exchange' && request.method === 'POST') {
          const { code } = await request.json();
          if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new HttpError(400, '交接碼無效');
          const handoff = await stateCall(env, 'handoff:' + code, 'take');
          if (handoff.mode === 'link') {
            const user = await firebaseUser(request, env);
            if (user.sub !== handoff.uid) throw new HttpError(403, '登入帳號已變更');
            await linkLine(env, handoff.lineId, user.sub);
            response = json({ mode: 'link', uid: user.sub });
          } else response = json({ mode: 'login', token: await customToken(handoff.uid, env) });
        } else if (url.pathname === '/account' && request.method === 'GET') {
          const user = await firebaseUser(request, env);
          response = json({ lineLinked: Boolean(await getDocument(env, 'lineAccounts', user.sub)) });
        } else if (url.pathname === "/cart/remind" && request.method === "POST") response = await remindCart(request, env);
        else if (url.pathname === "/returns/notify" && request.method === "POST") response = await notifyReturn(request, env);
        else if (url.pathname === '/orders/notify' && request.method === 'POST') response = await pushOrder(request, env);
        else throw new HttpError(404, '找不到端點');
      }
    } catch (error) {
      console.error('Worker request failed', error.message);
      if (url.pathname === '/auth/callback') {
        const target = new URL(env.APP_URL); target.hash = 'line-error=登入或綁定失敗，請重新操作';
        response = new Response(null, { status: 302, headers: { Location: target.toString(), 'Cache-Control': 'no-store' } });
      } else response = json({ error: error instanceof HttpError ? error.message : '服務暫時無法使用' }, error.status || 500);
    }
    const headers = new Headers(response.headers);
    for (const [key, value] of Object.entries(cors)) headers.set(key, value);
    headers.set('Referrer-Policy', 'no-referrer');
    return new Response(response.body, { status: response.status, headers });
  }
};
