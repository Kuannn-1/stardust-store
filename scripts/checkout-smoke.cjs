const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=process.cwd(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stardust-checkout-'));
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const file=path.resolve(root,name==='mock-firebase.mjs'?'scripts/checkout-firebase-mock.mjs':name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  try{
    let data=fs.readFileSync(file);
    if(name==='app.js')data=Buffer.from(data.toString().replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+/g,'/mock-firebase.mjs'));
    const ext=path.extname(file),type={'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json'}[ext]||'application/octet-stream';
    res.writeHead(200,{'Content-Type':type});res.end(data);
  }catch{res.writeHead(404).end()}
});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let edge,ws;
(async()=>{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const edgePath=process.env.EDGE_PATH||'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  edge=cp.spawn(edgePath,['--headless=new','--disable-gpu','--no-first-run','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let portFile=path.join(profile,'DevToolsActivePort');
  for(let i=0;i<150&&!fs.existsSync(portFile);i++)await sleep(100);
  if(!fs.existsSync(portFile))throw Error('Edge debugging port unavailable');
  const port=fs.readFileSync(portFile,'utf8').split(/\r?\n/)[0];
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(pages.find(p=>p.type==='page').webSocketDebuggerUrl);
  await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});
  let seq=0;const pending=new Map(),errors=[];
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(m.error):p.resolve(m.result)}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text)};
  const send=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;pending.set(id,{resolve,reject});ws.send(JSON.stringify({id,method,params}))});
  const evaluate=async expression=>{const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
  const wait=async expression=>{for(let i=0;i<150;i++){try{if(await evaluate(expression))return}catch{}await sleep(100)}throw Error('Timeout: '+expression+'; '+errors.join('; '))};
  await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
  await send('Network.setBypassServiceWorker',{bypass:true});
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('stardust_cart',JSON.stringify([{productId:'test-tee',size:'M',color:'午夜黑',qty:1}])); const originalFetch=window.fetch;window.fetch=(url,opts)=>String(url).startsWith('https://')?Promise.resolve(new Response(JSON.stringify({lineLinked:false,ok:true}),{status:200,headers:{'Content-Type':'application/json'}})):originalFetch(url,opts);"});
  await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
  await wait("document.querySelector('#auth-state')?.textContent.includes('test@example.com') && document.querySelector('#products .product-card')");
  await evaluate("document.querySelector('#cart-open').click()");
  await wait("document.querySelector('#cart-drawer').classList.contains('open')");
  await evaluate("document.querySelector('#checkout-open').click()");
  await wait("document.querySelector('#checkout-modal').classList.contains('open')");
  await evaluate("(()=>{const f=document.querySelector('#checkout-form');f.elements.name.value='測試買家';f.elements.phone.value='0912345678';f.elements.email.value='test@example.com';f.elements.storeBrand.value='全家';f.elements.store.value='測試門市';f.requestSubmit()})()");
  await wait("document.querySelector('#result-modal').classList.contains('open') && [...window.testRecords.keys()].some(k=>k.startsWith('orders/'))");
  const result=await evaluate("({orders:[...testRecords.keys()].filter(k=>k.startsWith('orders/')).length,stock:testRecords.get('products/test-tee').stock['M-午夜黑'],cart:JSON.parse(localStorage.getItem('stardust_cart')).length,confirmation:document.querySelector('#result-modal').textContent.includes('訂單已成立')})");
  assert.deepEqual(result,{orders:1,stock:4,cart:0,confirmation:true});
  console.log('390px 結帳表單與模擬下單通過',result);
  if(errors.length)throw Error(errors.join('\n'));
  await evaluate("(()=>{const order=[...testRecords.keys()].find(k=>k.startsWith('orders/'));testRecords.get(order).status='已付款';testRecords.set('returnRequests/test-user_return',{uid:'test-user',orderId:order.split('/')[1],type:'退貨',status:'已核准',updatedAt:new Date()});document.querySelector('#result-done').click();document.querySelector('#mobile-member-open').click()})()");
  await wait("document.querySelector('.member-notifications')?.textContent.includes('已核准') && document.querySelector('.member-notifications')?.textContent.includes('已付款')");
  await evaluate("document.querySelector('.notification-mark-read').click()");
  await wait("!document.querySelector('.member-notifications .notification-unread')");
  console.log('會員中心訂單、退換貨通知與已讀模擬測試通過');
  await send('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{ws?.close();edge?.kill();server.close();});
