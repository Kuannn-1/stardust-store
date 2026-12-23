const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const source = fs.readFileSync('app.js', 'utf8');
const start = source.indexOf('const storeDirectoryPromises=');
const end = source.indexOf('function showOrderConfirmation(', start);
assert(start >= 0 && end > start);
const nodes = Object.fromEntries(['#find-stores','#store-brand','#store-finder-message','#store-results','#store-name'].map(
  id => [id, { value: '', innerHTML: '', textContent: '', querySelectorAll: () => [] }]
));
const context = {
  document: { querySelector: id => nodes[id] },
  navigator: { geolocation: { getCurrentPosition: resolve => resolve({ coords: { latitude: 25.047465, longitude: 121.444921 } }) } },
  fetch: async url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(url.split('?')[0], 'utf8')) }),
  esc: s => s, console
};
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);
(async () => {
  nodes['#store-brand'].value = '7-ELEVEN';
  await context.findNearbyStores();
  assert(nodes['#store-results'].innerHTML.includes('宜增'));
  assert(nodes['#store-results'].innerHTML.includes('237 公尺'));
  assert(!nodes['#store-results'].innerHTML.includes('全家'));
  nodes['#store-brand'].value = '全家';
  nodes['#store-brand'].onchange();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert(nodes['#store-results'].innerHTML.includes('全家新莊狀元店'));
  assert(!nodes['#store-results'].innerHTML.includes('宜增'));
  console.log('品牌切換與新莊中平路測試通過');
})().catch(error => { console.error(error); process.exitCode = 1; });
