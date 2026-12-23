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
