const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=process.cwd(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stardust-checkout-'));
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const file=path.resolve(root,name==='mock-firebase.mjs'?'scripts/checkout-firebase-mock.mjs':name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  try{
    let data=fs.readFileSync(file);
    if(name==='app.js')data=Buffer.from(data.toString().replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+/g,'/mock-firebase.mjs'));
    if(name==='mock-firebase.mjs')data=Buffer.from(data.toString().replace("colors:['午夜黑']","colors:['午夜黑','米白']") + "\nrecords.set('reviews/test-review',{productId:'test-tee',stars:5,body:'測試評價',visible:true,photo:'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22%20width=%221000%22%20height=%221000%22/%3E'});\nrecords.set('products/test-addon',{name:'加購外套',status:'published',price:1200,sizes:['M','L'],colors:['午夜黑','米白'],stock:{'M-午夜黑':3,'L-米白':2},category:'外套'});\nrecords.set('coupons/WELCOME10',{type:'percent',value:90,minSpend:0,active:true,usedCount:0,usageLimit:null});");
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
  const clickAt=async selector=>{const point=await evaluate("(()=>{const e=document.querySelector("+JSON.stringify(selector)+");if(!e)throw Error('missing element');e.scrollIntoView({behavior:'instant',block:'center'});const r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;return {x,y}})()");await send('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,x:point.x,y:point.y});await send('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,x:point.x,y:point.y})};
  for(const width of [390,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width===390});
    await clickAt('#menu-toggle');await wait("document.querySelector('#menu-panel.open') && !document.querySelector('#menu-backdrop').hidden");
    await clickAt('#menu-close');await wait("!document.querySelector('#menu-panel.open')");
    await clickAt('#products [data-product]');await wait("document.querySelector('#result-modal.product-page-modal.open')");
    for(const selector of ['#size-guide','#size-helper','#review-bottom']){await clickAt(selector);await wait("document.querySelector('#product-info-dialog')?.open");await clickAt('.product-info-close');await wait("!document.querySelector('#product-info-dialog').open")}
    await clickAt('.product-back');await wait("!document.querySelector('#result-modal.open')");
    for(const context of ['cart']){
      if(context==='checkout'){await send('Page.reload');await wait("document.querySelector('#products .product-card') && document.querySelector('#auth-state')?.textContent.includes('test@example.com')")}
      await evaluate("document.querySelector('#cart-open').click()");await wait("(()=>{const d=document.querySelector('#cart-drawer.open');return d&&d.getBoundingClientRect().right<=innerWidth+1&&d.getBoundingClientRect().left>=0})()");
      if(context==='checkout'){await evaluate("document.querySelector('#checkout-open').click()");await wait("document.querySelector('#checkout-modal.open')")}
      let root=context==='cart'?'#cart-recommendations':'#checkout-recommendations';
      if(context==='cart'){
        await wait("document.querySelector('#cart-recommendations .recommendation-compact')");
        const cartLayout=await evaluate("(()=>{const d=document.querySelector('#cart-drawer'),track=d.querySelector('.recommendation-track');return {drawerRight:d.getBoundingClientRect().right,trackDisplay:getComputedStyle(track).display,trackOverflow:getComputedStyle(track).overflowX,coupon:!!d.querySelector('.drawer-coupon'),item:!!d.querySelector('.cart-row .quantity'),hint:getComputedStyle(d.querySelector('#shipping-progress-copy')).display}})()");
        assert.ok(cartLayout.drawerRight<=width+1);assert.equal(cartLayout.trackDisplay,'flex');assert.equal(cartLayout.trackOverflow,'auto');assert.equal(cartLayout.coupon,false);assert.equal(cartLayout.item,true);assert.equal(cartLayout.hint,'none');
        const compact=await evaluate("(()=>{const d=document.querySelector('#cart-drawer');const rect=s=>d.querySelector(s).getBoundingClientRect();return {progress:rect('.shipping-progress').height,thumb:rect('.cart-thumb').width,qty:rect('.quantity button').width,checkout:rect('.drawer-checkout').height,scroll:d.scrollWidth,client:d.clientWidth}})()");
        assert.ok(compact.progress>0&&compact.progress<=4);assert.ok(compact.thumb<=52);assert.ok(compact.qty<=25);assert.ok(compact.checkout<=40);assert.ok(compact.scroll<=compact.client+1);
        const footer=await evaluate("(()=>{const d=document.querySelector('#cart-drawer'),b=d.querySelector('.drawer-checkout');return {payments:!!d.querySelector('.drawer-payments'),assurances:!!d.querySelector('.drawer-assurances'),buttonHeight:b.getBoundingClientRect().height,overflow:d.scrollWidth-d.clientWidth}})()");
        assert.equal(footer.payments,false);assert.equal(footer.assurances,false);assert.ok(footer.buttonHeight<=36);assert.ok(footer.overflow<=1);
        await clickAt('#cart-recommendations .recommendation-compact');
        await wait("document.querySelector('#product-info-dialog[open] .recommendation-card')");
        root='#product-info-dialog';
      }
      await wait("document.querySelector("+JSON.stringify(root+' .recommendation-card')+")");
      await evaluate("(()=>{const card=document.querySelector("+JSON.stringify(root+' .recommendation-card')+");const color=card.querySelector('.recommendation-color');color.value='米白';color.dispatchEvent(new Event('change'));const size=card.querySelector('.recommendation-size');if(size.value!=='L')throw Error('wrong available size');card.querySelector('.recommendation-add').click()})()");
      await wait("JSON.parse(localStorage.getItem('stardust_cart')).some(x=>x.productId==='test-addon'&&x.size==='L'&&x.color==='米白')");
      const total=await evaluate("document.querySelector('#subtotal').textContent");assert.ok(total.includes('2,080')||total.includes('2080'),total);
      if(context==='checkout'){assert.equal(await evaluate("document.querySelector('#checkout-totals .checkout-grand strong').textContent"),total);await evaluate("document.querySelector('#checkout-modal .modal-close').click()")}
      else await evaluate("document.querySelector('#cart-drawer .drawer-close').click()");
    }
    await evaluate("document.querySelector('#cart-open').click()");await wait("document.querySelector('#cart-drawer.open')");
    await evaluate("document.querySelector('#checkout-open').click()");await wait("document.querySelector('#checkout-modal.open')");
    assert.equal(await evaluate("!!document.querySelector('#checkout-modal .shipping-recommendations')"),false);
    assert.equal(await evaluate("!!document.querySelector('#checkout-modal #coupon-code')"),true);
    assert.equal(await evaluate("document.querySelector('#checkout-totals .checkout-grand strong').textContent"),await evaluate("document.querySelector('#subtotal').textContent"));
    await evaluate("document.querySelector('#checkout-modal .modal-close').click()");
    if(width===390){await send('Page.reload');await wait("document.querySelector('#products .product-card') && document.querySelector('#auth-state')?.textContent.includes('test@example.com')")}
    console.log(width+'px 選單、購物袋湊單與結帳無推薦測試通過');
  }
  if(errors.length)throw Error(errors.join('\n'));
  await send('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{ws?.close();edge?.kill();server.close();});
