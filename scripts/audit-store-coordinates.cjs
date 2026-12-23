// 相同地址的兩品牌座標相差過大時，標記待確認，避免用於附近搜尋。
const fs = require('node:fs');
const path = require('node:path');
const files = ['stores-711.json', 'stores-familymart.json'].map(
  name => path.join(__dirname, '..', 'data', name)
);
const directories = files.map(file => JSON.parse(fs.readFileSync(file, 'utf8')));
function addressKey(address) {
  return String(address || '').normalize('NFKC').replace(/臺/g, '台').replace(/\s/g, '')
    .replace(/(?:地下|B)?[一二三四五六七八九十百\d]+(?:樓|F)(?:之[一二三四五六七八九十\d]+)?$/i, '');
}
function distance(a, b) {
  const rad = n => n * Math.PI / 180;
  const v = Math.sin(rad(b.lat-a.lat)/2)**2 + Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;
  return 12742000 * Math.atan2(Math.sqrt(v), Math.sqrt(1-v));
}
const index = new Map();
for (const directory of directories) {
  for (const store of directory.stores) {
    delete store.coordinateStatus;
    if (!Number.isFinite(store.lat) || !Number.isFinite(store.lon)) continue;
    const key = addressKey(store.address);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({ store, brand: directory.brand });
  }
}
for (const entries of index.values()) {
  for (const a of entries) for (const b of entries) {
    if (a.brand !== b.brand && distance(a.store, b.store) > 500) {
      a.store.coordinateStatus = 'review';
      b.store.coordinateStatus = 'review';
    }
  }
}
directories.forEach((directory, i) => {
  fs.writeFileSync(files[i], JSON.stringify(directory));
  console.log(directory.brand, '待確認座標', directory.stores.filter(s => s.coordinateStatus === 'review').length);
});
