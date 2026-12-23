const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=process.cwd(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stardust-checkout-'));
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const file=path.resolve(root,name==='mock-firebase.mjs'?'scripts/checkout-firebase-mock.mjs':name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  try{
    let data=fs.readFileSync(file);
    if(name==='app.js')data=Buffer.from(data.toString().replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+/g,'/mock-firebase.mjs'));
    if(name==='mock-firebase.mjs')data=Buffer.from(data.toString().replace("colors:['午夜黑']","colors:['午夜黑','米白']") + "\nrecords.set('reviews/test-review',{productId:'test-tee',stars:5,body:'測試評價',visible:true,photo:'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%221000%22%20height=%221000%22/%3E'});\nrecords.set('coupons/WELCOME10',{type:'percent',value:90,minSpend:0,active:true,usedCount:0,usageLimit:null});");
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
  await send('Page.addScriptToEvaluateOnNewDocument',{source:"localStorage.setItem('stardust_cart',JSON.stringify([{productId:'test-tee',size:'M',color:'午夜黑',qty:1}]));"});
  await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/'});
  await wait("document.querySelector('#products .product-card') && document.querySelector('#auth-state')?.textContent.includes('test@example.com')");
  const audit=async name=>{const result=await evaluate(`(()=>{
    const rgb=s=>{const m=s.match(/[0-9.]+/g);return m?m.map(Number):[]};
    const lum=c=>{const a=c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4});return .2126*a[0]+.7152*a[1]+.0722*a[2]};
    const found=[];for(const e of document.querySelectorAll('h1,h2,h3,h4,p,span,small,strong,label,button,a,summary')){
      if(e.matches('.story-star,[aria-hidden=true]')||!e.getClientRects().length||getComputedStyle(e).visibility==='hidden'||!e.textContent.trim()||e.children.length)continue;
      let bg=null;for(let p=e;p;p=p.parentElement){const style=getComputedStyle(p);if(style.backgroundImage.includes('gradient')){const stop=style.backgroundImage.match(/rgba?\([^)]+\)/);if(stop){bg=rgb(stop[0]);break}}const c=rgb(style.backgroundColor);if(c.length<4||c[3]>.95){if(c.length>=3){bg=c;break}}}
      if(!bg)continue;const fg=rgb(getComputedStyle(e).color);if(fg.length<3)continue;const a=lum(fg),b=lum(bg),ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
      if(ratio<3)found.push([e.tagName+'.'+e.className,e.textContent.trim().slice(0,28),fg.slice(0,3),bg.slice(0,3),Number(ratio.toFixed(2)),getComputedStyle(e).backgroundImage!=='none']);
    }return found.slice(0,35)})()`);assert.deepEqual(result,[],name+' 文字對比不足');console.log(name+' 390px 對比檢查通過')};
  await audit('首頁');
  await evaluate("document.querySelector('#products [data-product]').click()");await wait("document.querySelector('#result-modal.product-page-modal.open')");await audit('商品');
  await evaluate("document.querySelector('#result-modal .product-back').click()");
  await evaluate("document.querySelector('#cart-open').click()");await wait("document.querySelector('#cart-drawer.open')");await audit('購物袋');
  await evaluate("document.querySelector('#checkout-open').click()");await wait("document.querySelector('#checkout-modal.open')");await audit('結帳');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('#checkout-modal .checkout-steps .active')).color"),'rgb(23, 24, 26)');
  await evaluate("document.querySelector('#checkout-modal .modal-close').click()");
  await evaluate("document.querySelector('#mobile-member-open').click()");await wait("!document.querySelector('#member-page').hidden");await audit('會員');
  await evaluate("document.querySelector('.mobile-nav a[href=\"#home\"]').click()");await wait("!document.querySelector('#home').hidden");
  await evaluate("document.querySelector('#info-open').click()");await wait("document.querySelector('#result-modal.open h2')");await audit('購物說明');
  await evaluate("document.querySelector('#result-modal .modal-close').click()");
  await evaluate("document.querySelector('#lookup-open').click()");await wait("document.querySelector('#result-modal.open #lookup-form')");await audit('訂單查詢');
  if(errors.length)throw Error(errors.join('\n'));
  await send('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{ws?.close();edge?.kill();server.close();});
