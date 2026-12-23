// 從品牌地圖批次取得座標，依地址與店名對照既有清單。
// 暫存於系統暫存目錄，重新執行可接續已下載的行政區。
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const cache = path.join(os.tmpdir(), 'stardust-store-coordinate-cache');
fs.mkdirSync(cache, { recursive: true });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
let lastRequest = 0;
async function request(key, url, options = {}) {
  const file = path.join(cache, key + '.json');
  if (!process.argv.includes('--refresh') && fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, 'utf8')).body;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await sleep(Math.max(0, 1000 - (Date.now() - lastRequest)));
      lastRequest = Date.now();
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(45000) });
      if (!response.ok) throw Error('HTTP ' + response.status);
      const body = await response.text();
      if (!body.trim()) throw Error('空白回應');
      fs.writeFileSync(file, JSON.stringify({ body }));
      return body;
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(3000 * (attempt + 1));
    }
  }
}
function xmlValue(xml, tag) {
  return (xml.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>'))?.[1] || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").trim();
}
function positions(xml) {
  return [...xml.matchAll(/<GeoPosition>([\s\S]*?)<\/GeoPosition>/g)].map(m => m[1]);
}
function normalize(address) {
  return String(address || '').normalize('NFKC').replace(/臺/g, '台')
    .replace(/^\s*\d{3,6}\s*(?=[\u3400-\u9fff])/u, '').replace(/[\s,，、]/g, '')
    .replace(/(區|鄉|鎮)(?:[\p{Script=Han}]{1,5}[村里])?(?:\d+鄰)?/gu, '$1')
    .replace(/(?:地下|B)?[一二三四五六七八九十百\d]+(?:樓|F)(?:之[一二三四五六七八九十\d]+)?$/i, '');
}
function valid(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) && lat >= 21 && lat <= 27 && lon >= 117 && lon <= 123;
}
async function pcsc() {
  const base = 'https://emap.pcsc.com.tw/EMapSDK.aspx';
  const post = (key, params) => request(key, base, {
    method: 'POST',
    headers: { Referer: 'https://emap.pcsc.com.tw/emap.aspx', 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8' },
    body: new URLSearchParams(params)
  });
  const cities = await request('cities', 'https://emap.pcsc.com.tw/lib/areacode.js');
  const result = [];
  for (const match of cities.matchAll(/new AreaNode\('([^']+)'[^\n]*?,\s*'(\d+)'\)/g)) {
    const [, city, id] = match;
    const towns = await post('towns-' + id, { commandid: 'GetTown', cityid: id, leftMenuChecked: '' });
    for (const town of positions(towns)) {
      const name = xmlValue(town, 'TownName'), townId = xmlValue(town, 'TownID');
      if (!name || !townId) continue;
      const xml = await post('stores-' + id + '-' + townId, { commandid: 'SearchStore', city, town: name });
      for (const row of positions(xml)) {
        const lat = Number(xmlValue(row, 'Y')) / 1e6, lon = Number(xmlValue(row, 'X')) / 1e6;
        if (valid(lat, lon)) result.push({ name: xmlValue(row, 'POIName'), address: xmlValue(row, 'Address'), lat, lon });
      }
    }
    console.log(city, result.length);
  }
  return result;
}
async function family() {
  const body = await request('family', 'https://family.map.com.tw/famiport/api/dropdownlist/Select_StoreName', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ store: '' })
  });
  return JSON.parse(body).map(x => ({ name: x.Name, address: x.addr, lat: Number(x.py_wgs84), lon: Number(x.px_wgs84) }))
    .filter(x => valid(x.lat, x.lon));
}
function merge(file, rows) {
  const directory = JSON.parse(fs.readFileSync(file, 'utf8'));
  const index = new Map();
  for (const row of rows) {
    const key = normalize(row.address);
    if (!key) continue;
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(row);
  }
  let count = 0;
  for (const store of directory.stores) {
    delete store.lat; delete store.lon;
    const matches = index.get(normalize(store.address)) || [];
    const name = s => String(s || '').normalize('NFKC').replace(/^全家/, '').replace(/店$/, '').trim();
    const named = matches.filter(x => name(x.name) === name(store.name));
    const candidates = named.length ? named : matches;
    const unique = new Set(candidates.map(x => x.lat + ',' + x.lon));
    if (unique.size === 1) {
      store.lat = candidates[0].lat; store.lon = candidates[0].lon; count++;
    }
  }
  fs.writeFileSync(file, JSON.stringify(directory));
  console.log(path.basename(file), count, '/', directory.stores.length);
}
(async () => {
  const familyRows = await family();
  const sevenRows = await pcsc();
  if (!familyRows.length || !sevenRows.length) throw Error('座標來源沒有回傳門市');
  merge(path.join(root, 'data/stores-711.json'), sevenRows);
  merge(path.join(root, 'data/stores-familymart.json'), familyRows);
  require('./audit-store-coordinates.cjs');
})().catch(error => { console.error(error); process.exitCode = 1; });
