import assert from 'node:assert/strict';
import worker, { StateStore } from './src/index.js';

const env = { APP_URL: 'https://stardustbyh2.com/' };
const request = (path, method, body, origin = 'https://stardustbyh2.com') => new Request(
  'https://worker.example' + path,
  { method, headers: { Origin: origin, 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) }
);
assert.equal((await worker.fetch(request('/account', 'GET'), env)).status, 401);
assert.equal((await worker.fetch(request('/account', 'GET', null, 'https://other.example'), env)).status, 403);
assert.equal((await worker.fetch(request('/auth/exchange', 'POST', { code: 'bad' }), env)).status, 400);
const preflight = await worker.fetch(request('/account', 'OPTIONS'), env);
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), 'https://stardustbyh2.com');
const values = new Map();
const storage = {
  async transaction(fn) {
    return fn({
      get: async key => values.get(key),
      put: async (key, value) => values.set(key, value),
      delete: async key => values.delete(key)
    });
  },
  async setAlarm() {}
};
const state = new StateStore({ storage });
const call = action => state.fetch(new Request('https://state.internal/' + action, {
  method: 'POST', body: JSON.stringify({ uid: 'test-user' })
}));
assert.equal((await call('put')).status, 200);
assert.equal((await (await call('take')).json()).uid, 'test-user');
assert.equal((await call('take')).status, 404);
assert.equal((await (await call('claim')).json()).claimed, true);
assert.equal((await (await call('claim')).json()).claimed, false);
console.log('Worker 基本授權與一次性交接測試通過');

const bindingValues = new Map();
const bindingStorage = {
  async transaction(fn) {
    return fn({
      get: async key => bindingValues.get(key),
      put: async (key, value) => bindingValues.set(key, value),
      delete: async key => bindingValues.delete(key)
    });
  },
  async setAlarm() {}
};
const binding = new StateStore({ storage: bindingStorage });
const bindingCall = (action, body = {}) => binding.fetch(new Request('https://state.internal/' + action, {
  method: 'POST', body: JSON.stringify(body)
}));
await bindingCall('put', { uid: 'test-user' });
const first = await (await bindingCall('begin', { state: 'first', nonce: 'n', verifier: 'v' })).json();
const second = await (await bindingCall('begin', { state: 'second' })).json();
assert.deepEqual(first.flow, second.flow);
assert.equal((await (await bindingCall('take')).json()).flow.state, 'first');
assert.equal((await bindingCall('take')).status, 404);
assert.equal((await bindingCall('begin')).status, 404);
console.log('重複 LINE 導向共用狀態且 ticket 僅能消費一次，測試通過');

const { validateOrderNotification } = await import('./src/index.js');
for (const event of ['created', 'paid', 'shipped', 'arrived']) {
  assert.equal(validateOrderNotification({ orderId: 'SD261221-ABC123', event }), null);
}
assert.equal(validateOrderNotification({ orderId: 'SD261221-ABC123', event: 'payment' }), 'invalid_event');
assert.equal(validateOrderNotification({ orderId: '', event: 'paid' }), 'invalid_order_id');
console.log('四種通知事件格式驗證通過');
