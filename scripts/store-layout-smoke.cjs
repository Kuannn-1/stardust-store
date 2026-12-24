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
  for(const width of [390,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width===390});
    await evaluate("document.querySelector('#products [data-product]').click()");
    await wait("document.querySelector('#result-modal.product-page-modal.open .detail-title')");
    const layout=await evaluate("(()=>{const m=document.querySelector('#result-modal'),bar=m.querySelector('.product-bottom-bar'),nav=document.querySelector('.mobile-nav'),title=m.querySelector('.detail-title');return {width:innerWidth,height:innerHeight,barBottom:bar.getBoundingClientRect().bottom,nav:getComputedStyle(nav).display,title:getComputedStyle(title).color,html:title.outerHTML,modal:m.className,styles:[...document.styleSheets].map(x=>x.href)}})()");
    assert.equal(layout.width,width);assert.equal(layout.barBottom,layout.height);assert.equal(layout.title,'rgb(23, 24, 26)');if(width===390)assert.equal(layout.nav,'none');
    const contrast=await evaluate("(()=>{const hint=document.querySelector('.variant-stock-hint strong'),count=document.querySelector('.photo-count');return [getComputedStyle(hint).color,getComputedStyle(count).color]})()");
    assert.deepEqual(contrast,['rgb(36, 38, 43)','rgb(23, 24, 26)']);
    await evaluate("document.querySelectorAll('.color-chip')[1].click()");
    await wait("document.querySelector('#selected-color').textContent==='米白'");
    await wait("document.querySelector('.store-photo-wall .store-photo-preview')");
    await evaluate("document.querySelector('.store-photo-wall .store-photo-preview').click()");
    await wait("document.querySelector('#store-photo-dialog')?.open");
    await evaluate("document.querySelector('#store-photo-dialog button').click()");
    await evaluate("(()=>{window.originalMedia=window.matchMedia.bind(window);window.matchMedia=q=>q==='(pointer:coarse)'?{matches:"+ (width===390) +"}:originalMedia(q);Object.defineProperty(navigator,'share',{configurable:true,value:async()=>{window.shareTest=true}});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.copied=text}}});document.querySelector('#product-share').click()})()");
    if(width===390)await wait("window.shareTest");
    else {await wait("window.copied && document.querySelector('#site-notice').textContent==='已複製連結'");assert.ok((await evaluate('window.copied')).includes('#product-test-tee'))}
    await evaluate("window.matchMedia=window.originalMedia");
    await send('Page.reload');await wait("document.querySelector('#result-modal.product-page-modal.open .detail-title')");
    await evaluate("document.querySelector('#result-modal .product-back').click()");
    await wait("!document.querySelector('#result-modal.open')");
    console.log(width+'px 商品頁、色票、重新整理與購買列 OK');
  }
  await evaluate("document.querySelector('#cart-open').click()");await wait("document.querySelector('#cart-drawer.open')");
  assert.equal(await evaluate("!!document.querySelector('#cart-drawer .drawer-coupon')"),false);
  const drawerTotal=await evaluate("document.querySelector('#subtotal').textContent");
  await evaluate("document.querySelector('#checkout-open').click()");await wait("document.querySelector('#checkout-modal.open')");
  assert.equal(await evaluate("document.querySelector('#checkout-totals .checkout-grand strong').textContent"),drawerTotal);
  await evaluate("(()=>{document.querySelector('#coupon-code').value='WELCOME10';document.querySelector('#coupon-apply').click()})()");
  await wait("document.querySelector('#coupon-message').textContent.includes('已套用 WELCOME10')");
  assert.ok((await evaluate("document.querySelector('#checkout-totals .checkout-grand strong').textContent")).includes('852'));
  await evaluate("(()=>{const b=document.querySelector('#store-brand');b.value='全家';b.dispatchEvent(new Event('change'))})()");
  await wait("document.querySelector('.store-name-suggestions button')");
  assert.ok(await evaluate("Array.from(document.querySelectorAll('.store-name-suggestions button')).every(b=>b.textContent.startsWith('全家'))"));
  await evaluate("(()=>{const i=document.querySelector('#store-name');i.value='全家';i.dispatchEvent(new Event('input'))})()");
  await wait("document.querySelector('.store-name-suggestions button')");
  console.log('品牌門市建議 OK');if(errors.length)throw Error(errors.join('\n'));
  await send('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{ws?.close();edge?.kill();server.close();});
