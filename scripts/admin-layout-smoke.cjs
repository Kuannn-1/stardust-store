const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),assert=require('node:assert/strict');
const root=process.cwd(),profile=fs.mkdtempSync(path.join(os.tmpdir(),'stardust-checkout-'));
const server=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://localhost'),name=url.pathname==='/'?'index.html':url.pathname.slice(1);
  const file=path.resolve(root,name==='mock-firebase.mjs'?'scripts/checkout-firebase-mock.mjs':name);
  if(!file.startsWith(root+path.sep)){res.writeHead(403).end();return}
  try{
    let data=fs.readFileSync(file);
    if(name==='app.js')data=Buffer.from(data.toString().replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^']+/g,'/mock-firebase.mjs'));
    if(name==='mock-firebase.mjs'){
      data=Buffer.from(data.toString().replace('test@example.com','stardustbyh2@gmail.com')+
        "\nconst largePhoto='data:image/svg+xml,'+encodeURIComponent('<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"3000\" height=\"1800\"><rect width=\"3000\" height=\"1800\" fill=\"#888\"/></svg>');"+
        "records.set('reviews/test-review',{uid:'member-'+('X'.repeat(180)),orderId:'order-'+('Y'.repeat(100)),productId:'test-tee',stars:5,body:'測試評價',photo:largePhoto,visible:true});"+
        "records.set('buyerShows/test-show',{uid:'test-user',orderId:'order-'+('Y'.repeat(100)),body:'測試買家秀',photo:largePhoto,visible:false});"+
        "records.set('returnRequests/test-return',{uid:'test-user',type:'退貨',orderId:'order-'+('Y'.repeat(100)),reason:'測試退貨原因',status:'待審核',photo:largePhoto});"+
        "records.set('memberProfiles/'+('X'.repeat(180)),{birthdayMonth:1,birthdayDay:1});");
    }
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
  await send('Page.navigate',{url:'http://127.0.0.1:'+server.address().port+'/admin.html'});
  await wait("!document.querySelector('#admin-content').hidden && document.querySelector('#admin-products h2')");
  const tabs=await evaluate("Array.from(document.querySelectorAll('.admin-tabs button')).map(b=>b.dataset.tab)");
  for(const tab of tabs){
    await evaluate("document.querySelector('[data-tab="+tab+"]').click()");
    await wait("document.querySelector('#"+tab+" h2')");
    const layout=await evaluate("(()=>{const p=document.querySelector('#"+tab+"');return {doc:document.documentElement.scrollWidth,viewport:innerWidth,overflow:Array.from(p.querySelectorAll('*')).filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&(r.right>innerWidth+1||r.left< -1)}).map(e=>e.tagName+'.'+e.className)}})()");
    assert.equal(layout.doc,layout.viewport,tab+' document overflow');assert.deepEqual(layout.overflow,[],tab+' element overflow');
    console.log(tab,'390px OK');
    if(tab==='admin-reviews'||tab==='admin-shows'){
      await evaluate("document.querySelector('#"+tab+" .admin-photo-preview').click()");
      await wait("document.querySelector('#admin-photo-dialog')?.open");
      const photoBounds=await evaluate("(()=>{const d=document.querySelector('#admin-photo-dialog'),i=d.querySelector('img');return [d.getBoundingClientRect().toJSON(),i.getBoundingClientRect().toJSON(),innerWidth,innerHeight]})()");
      for(const rect of photoBounds.slice(0,2)){assert.ok(rect.left>=0&&rect.right<=photoBounds[2]+1&&rect.top>=0&&rect.bottom<=photoBounds[3]+1,tab+' photo dialog overflow')}
      await evaluate("document.querySelector('.admin-photo-close').click()");
      await wait("!document.querySelector('#admin-photo-dialog').open");
    }
  }
  for(const width of [390,1280]){
    await send('Emulation.setDeviceMetricsOverride',{width,height:844,deviceScaleFactor:1,mobile:width===390});
    await evaluate("document.querySelector('[data-tab=admin-returns]').click()");await wait("document.querySelector('#admin-returns .admin-row select')");
    const bounds=await evaluate("(()=>{const row=document.querySelector('#admin-returns .admin-row');return {width:innerWidth,scroll:document.documentElement.scrollWidth,items:[...row.children].map(e=>e.getBoundingClientRect().toJSON())}})()");
    assert.equal(bounds.scroll,width);for(const item of bounds.items)assert.ok(item.left>=0&&item.right<=width+1,'return row overflow');
    console.log(width+'px 退換貨版面 OK');
  }
  if(errors.length)throw Error(errors.join('\n'));
  await evaluate("document.querySelector('[data-tab=admin-coupons]').click()");
  await wait("document.querySelector('#create-welcome-coupon')");
  await evaluate("document.querySelector('#create-welcome-coupon').click()");
  await wait("testRecords.has('coupons/WELCOME10')");
  assert.equal(await evaluate("testRecords.get('coupons/WELCOME10').value"),90);
  console.log('WELCOME10 管理員建立流程模擬 OK');
  await send('Browser.close').catch(()=>{});
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{ws?.close();edge?.kill();server.close();});
