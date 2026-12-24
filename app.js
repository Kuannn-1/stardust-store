// 使用 Firebase CDN ES module，免安裝套件。
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, FacebookAuthProvider, linkWithPopup, linkWithRedirect, signInWithCustomToken, reload, getRedirectResult, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, collection, collectionGroup, doc, getDoc, getDocs, getDocsFromServer, query, where, setDoc, updateDoc, deleteDoc, runTransaction, serverTimestamp, onSnapshot } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

const firebaseConfig={apiKey:'AIzaSyAfQnfq9KQIOwveCZB_YNk967s2286EaDE',authDomain:'stardust-store-b343e.firebaseapp.com',projectId:'stardust-store-b343e',storageBucket:'stardust-store-b343e.firebasestorage.app',messagingSenderId:'232207831255',appId:'1:232207831255:web:d4f98e008d7d38561a2092'};
// 管理員白名單需與 firestore.rules 的 isAdmin() 完全一致。
const ADMIN_EMAILS=['bearhsu1120@gmail.com','stardustbyh2@gmail.com','cynthia296844@gmail.com'];
function isAdminEmail(email){return ADMIN_EMAILS.includes(String(email||'').toLowerCase())}
const firebaseApp=initializeApp(firebaseConfig),auth=getAuth(firebaseApp),db=getFirestore(firebaseApp),googleProvider=new GoogleAuthProvider();
const Store={
 cart(){try{return JSON.parse(localStorage.getItem('stardust_cart')||'[]')}catch{return []}},
 saveCart(value){localStorage.setItem('stardust_cart',JSON.stringify(value))},
 async loadProducts(includeDrafts=false){
  const request=++productRequestVersion;
  productsLoaded=false;productLoadError=null;
  try{
    const base=collection(db,'products');
    const source=includeDrafts&&isAdminUser?base:query(base,where('status','==','published'));
    const snap=await getDocsFromServer(source);
    if(request!==productRequestVersion)return products;
    products=snap.docs.map(d=>({...d.data(),id:d.id}));
    productsLoaded=true;return products;
  }catch(error){
    if(request===productRequestVersion){products=[];productLoadError=error}
    throw error;
  }
},
 async loadSettings(){const snap=await getDoc(doc(db,'settings','store'));settings=snap.exists()?snap.data():{};settingsDocumentExists=snap.exists();return settings},
 async loadMember(){if(!currentUser){memberTotalSpent=0;memberPoints=0;selectedPoints=0;return 0}const snap=await getDoc(doc(db,'members',currentUser.uid));memberTotalSpent=snap.exists()?Number(snap.data().totalSpent)||0:0;memberPoints=snap.exists()?Math.max(0,Number(snap.data().pointsBalance)||0):0;return memberTotalSpent},
 async getCoupon(code){const snap=await getDoc(doc(db,'coupons',code));return snap.exists()?{...snap.data(),code:snap.id}:null},
 async coupons(){if(!isAdminUser)throw new Error('只有管理員可以列出優惠碼。');const snap=await getDocs(collection(db,'coupons'));return snap.docs.map(d=>({...d.data(),code:d.id}))},
 async saveCoupon(code,value){if(!isAdminUser)throw new Error('只有管理員可以修改優惠碼。');await setDoc(doc(db,'coupons',code),value)},
 async deleteCoupon(code){if(!isAdminUser)throw new Error('只有管理員可以刪除優惠碼。');await deleteDoc(doc(db,'coupons',code))},
 async loadFavorites(){if(!currentUser){favoriteIds=[];return favoriteIds}const snap=await getDocs(collection(db,'favorites',currentUser.uid,'items'));favoriteIds=snap.docs.map(d=>d.id);return favoriteIds},
 async allFavorites(){if(!isAdminUser)throw new Error('只有管理員可以查看所有收藏。');const snap=await getDocs(collectionGroup(db,'items'));return snap.docs.filter(d=>d.ref.parent.parent?.parent?.id==='favorites').map(d=>({...d.data(),id:d.id,uid:d.ref.parent.parent.id}))},
 async setFavorite(productId,active){if(!currentUser)throw new Error('請先登入收藏商品。');const ref=doc(db,'favorites',currentUser.uid,'items',productId);if(active)await setDoc(ref,{uid:currentUser.uid,productId,createdAt:serverTimestamp()});else await deleteDoc(ref);favoriteIds=active?[...new Set([...favoriteIds,productId])]:favoriteIds.filter(id=>id!==productId)},
 async registerRestock(productId){if(!currentUser)throw new Error('請先登入登記補貨通知。');if(!currentUser.email)throw new Error('請先綁定具有 Email 的登入方式，再登記補貨通知。');const id=`${currentUser.uid}_${productId}`,ref=doc(db,'stockNotifications',id);if((await getDoc(ref)).exists())return false;await setDoc(ref,{uid:currentUser.uid,productId,email:currentUser.email||'',createdAt:serverTimestamp()});return true},
 async profile(){if(!currentUser)return null;const snap=await getDoc(doc(db,'memberProfiles',currentUser.uid));return snap.exists()?snap.data():null},
 async memberProfiles(){if(!isAdminUser)throw new Error('只有管理員可以列出會員資料。');const snap=await getDocs(collection(db,'memberProfiles'));return snap.docs.map(d=>({...d.data(),id:d.id}))},
 async saveBirthday(month,day){if(!currentUser)throw new Error('請先登入。');await setDoc(doc(db,'memberProfiles',currentUser.uid),{uid:currentUser.uid,birthdayMonth:month,birthdayDay:day,createdAt:serverTimestamp()})},
 async ensureBirthdayCoupon(month){if(!currentUser)throw new Error('請先登入。');const now=taipeiYearMonth(),code=`BDAY-${currentUser.uid.toUpperCase()}-${now.year}`;if(Number(month)!==now.month)return null;const existing=await this.getCoupon(code);if(existing)return existing;let year=now.year,nextMonth=now.month+1;if(nextMonth===13){nextMonth=1;year++}const expiresAt=new Date(Date.UTC(year,nextMonth-1,1)-8*60*60*1000);const coupon={ownerUid:currentUser.uid,birthdayYear:now.year,type:'percent',value:90,minSpend:0,expiresAt,usageLimit:1,usedCount:0,active:true,createdAt:serverTimestamp(),lastOrderId:null};await setDoc(doc(db,'coupons',code),coupon);return {...coupon,code}},
 async reviews(productId,admin=false){const base=collection(db,'reviews'),snap=admin?await getDocs(query(base,where('productId','==',productId))):await getDocs(query(base,where('visible','==',true)));return snap.docs.map(d=>({...d.data(),id:d.id})).filter(review=>review.productId===productId)},
 async allReviews(){if(!isAdminUser)throw new Error('只有管理員可以查看全部評價。');const snap=await getDocs(collection(db,'reviews'));return snap.docs.map(d=>({...d.data(),id:d.id}))},
 async reviewExists(orderId,productId){const ref=doc(db,'reviews',`${currentUser.uid}_${orderId}_${productId}`);return (await getDoc(ref)).exists()},
 async submitReview(orderId,productId,stars,body,photo=null){const id=`${currentUser.uid}_${orderId}_${productId}`;await setDoc(doc(db,'reviews',id),{uid:currentUser.uid,orderId,productId,stars,body,...(photo?{photo}:{}),visible:true,createdAt:serverTimestamp()})},
 async hideReview(id,visible){if(!isAdminUser)throw new Error('只有管理員可以管理評價。');await updateDoc(doc(db,'reviews',id),{visible})},
 async subscribe(email){if(!currentUser)throw new Error('請先登入後訂閱新品通知。');const ref=doc(db,'subscriptions',currentUser.uid),snap=await getDoc(ref);if(snap.exists())await updateDoc(ref,{email,updatedAt:serverTimestamp()});else await setDoc(ref,{uid:currentUser.uid,email,createdAt:serverTimestamp(),updatedAt:serverTimestamp()})},
 async subscriptions(){if(!isAdminUser)throw new Error('只有管理員可以查看訂閱名單。');const snap=await getDocs(collection(db,'subscriptions'));return snap.docs.map(d=>({...d.data(),id:d.id}))},
 async stockNotifications(){if(!isAdminUser)throw new Error('只有管理員可以查看補貨通知。');const snap=await getDocs(collection(db,'stockNotifications'));return snap.docs.map(d=>({...d.data(),id:d.id}))},
 async orders(){const base=collection(db,'orders'),snap=isAdminUser?await getDocs(base):await getDocs(query(base,where('uid','==',currentUser.uid)));return snap.docs.map(d=>({...d.data(),id:d.id}))},
 async saveProduct(product){if(!isAdminUser)throw new Error('只有管理員可以修改商品。');const {id,checkoutOrderId,checkoutStockChanges,...data}=product;await setDoc(doc(db,'products',id),data)},
 async saveSettings(value){if(!isAdminUser)throw new Error('只有管理員可以修改設定。');await setDoc(doc(db,'settings','store'),value)},
  async updateOrderStatus(id,status){
    if(!isAdminUser)throw new Error('只有管理員可以更新訂單狀態。');
    const orderRef=doc(db,'orders',id);
    return runTransaction(db,async transaction=>{
      const snapshot=await transaction.get(orderRef);
      if(!snapshot.exists())throw new Error('找不到這筆訂單。');
      const order=snapshot.data(),wasCounted=order.countedInVip===true;
      if(order.status===status)return {...order,id,previousStatus:order.status,status};
      const paidStatuses=['已付款','備貨中','已出貨','已到貨','已完成'];
      const shouldCount=paidStatuses.includes(status);
      const wasRestored=order.stockRestored===true;
      const restore=status==='已取消'&&!wasRestored;
      const reserve=status!=='已取消'&&wasRestored;
      const memberRef=doc(db,'members',order.uid);
      const redeemed=Number(order.pointsRedeemed||0);
      const pointChange=(shouldCount?1:0)!==(wasCounted?1:0)||restore||reserve;
      const memberSnapshot=pointChange?await transaction.get(memberRef):null;
      const pointSettings=shouldCount&&!wasCounted?await transaction.get(doc(db,"settings","store")):null;
      // 所有讀取先完成，再寫入庫存、會員與訂單。
      const groups=new Map();
      if(restore||reserve){
        for(const item of order.stockItems||[]){
          if(!item.productId||!item.variantKey||!Number.isInteger(item.quantity)||item.quantity<=0)throw new Error('訂單庫存明細不完整，請人工核對。');
          if(order.items?.some(x=>x.productId===item.productId&&x.size+"-"+x.color===item.variantKey&&x.preorder))continue;
          if(!groups.has(item.productId))groups.set(item.productId,[]);
          groups.get(item.productId).push(item);
        }
        if(!order.stockItems?.length)throw new Error('訂單缺少庫存明細，請人工核對。');
      }
      const stocks=[];
      for(const [productId,items] of groups){
        const ref=doc(db,'products',productId),product=await transaction.get(ref);
        if(!product.exists())throw new Error('商品不存在，無法調整庫存。');
        const stock={...(product.data().stock||{})};
        for(const item of items){
          const current=Number(stock[item.variantKey]||0);
          const next=current+(restore?item.quantity:-item.quantity);
          if(next<0)throw new Error('庫存不足，無法恢復此訂單。');
          stock[item.variantKey]=next;
        }
        stocks.push({ref,stock});
      }
      for(const {ref,stock} of stocks)transaction.update(ref,{stock});
      if(memberSnapshot){
        const total=memberSnapshot.exists()?Number(memberSnapshot.data().totalSpent)||0:0;
        const amount=Math.max(0,Number(order.subtotal)-Number(order.discount||0)-Number(order.couponDiscount||0)-redeemed);
        const rate=pointSettings?.exists()?Math.max(0,Math.floor(Number(pointSettings.data().pointsPer100)||0)):0;
        const earned=shouldCount&&!wasCounted?Math.floor(amount/100)*rate:Number(order.pointsEarned||0);
        const earnDelta=shouldCount!==wasCounted?(shouldCount?earned:-earned):0;
        const returnDelta=restore?redeemed:reserve?-redeemed:0;
        const balance=memberSnapshot.exists()?Number(memberSnapshot.data().pointsBalance||0):0;
        if(reserve&&balance+earnDelta+returnDelta<0)throw new Error("會員點數不足，無法恢復訂單。");
        transaction.set(memberRef,{totalSpent:Math.max(0,total+(shouldCount!==wasCounted?(shouldCount?amount:-amount):0)),pointsBalance:balance+earnDelta+returnDelta,updatedAt:serverTimestamp()},{merge:true});
        if(earnDelta||returnDelta)transaction.set(doc(collection(db,"members",order.uid,"pointEvents")),{orderId:id,amount:earnDelta+returnDelta,reason:restore?"取消退還與扣回":reserve?"恢復訂單":shouldCount?"付款累點":"付款撤回",createdAt:serverTimestamp()});
        if(shouldCount&&!wasCounted)order.pointsEarned=earned;
      }
      const stockRestored=restore?true:reserve?false:wasRestored;
      transaction.update(orderRef,{status,statusUpdatedAt:serverTimestamp(),countedInVip:shouldCount,stockRestored,pointsEarned:Number(order.pointsEarned||0)});
      return {...order,id,previousStatus:order.status,status};
    });
  },
 async reportPayment(orderId,report){await updateDoc(doc(db,'orders',orderId),{payerAccountLast6:report.payerAccountLast6,reportedTransferAt:report.reportedTransferAt,paymentReportedAt:serverTimestamp(),paymentAmount:report.paymentAmount,paymentNote:report.paymentNote,status:'待確認收款'})},
 async placeOrder(lines,customer){if(!settingsDocumentExists||!Number.isFinite(Number(settings.shipping))||!Number.isFinite(Number(settings.freeShipping)))throw new Error('正式商店運費設定尚未載入，暫時無法結帳。');const id='SD'+taipeiDateParts()+'-'+Math.random().toString(36).slice(2,8).toUpperCase(),orderRef=doc(db,'orders',id),groups=new Map();for(const line of lines){if(!groups.has(line.productId))groups.set(line.productId,[]);const rows=groups.get(line.productId),variantKey=`${line.size}-${line.color}`,existing=rows.find(x=>x.variantKey===variantKey);if(existing)existing.quantity+=line.qty;else rows.push({variantKey,quantity:line.qty})}const stockItems=lines.map(line=>({productId:line.productId,variantKey:`${line.size}-${line.color}`,quantity:line.qty}));if(stockItems.length>4)throw new Error('單筆訂單最多 4 種商品規格，請分開下單。');return runTransaction(db,async transaction=>{const memberSnapshot=await transaction.get(doc(db,'members',currentUser.uid));memberTotalSpent=memberSnapshot.exists()?Number(memberSnapshot.data().totalSpent)||0:0;memberPoints=memberSnapshot.exists()?Math.max(0,Number(memberSnapshot.data().pointsBalance)||0):0;const couponCode=appliedCoupon?.code||null,couponRef=couponCode?doc(db,'coupons',couponCode):null,couponSnapshot=couponRef?await transaction.get(couponRef):null;const snapshots=new Map();for(const productId of groups.keys()){const ref=doc(db,'products',productId);snapshots.set(productId,{ref,snapshot:await transaction.get(ref)})}let subtotal=0;const savedItems=lines.map(line=>{const snapshot=snapshots.get(line.productId).snapshot;if(!snapshot.exists())throw new Error('商品已不存在，請重新整理商品列表。');const product=snapshot.data();if(product.status!=='published')throw new Error(`${product.name} 已下架，請移除後再結帳。`);const price=effectiveProductPrice(product);if(price!==line.price)throw new Error("商品特賣價格已變更，請重新確認金額後送出。");subtotal+=price*line.qty;return {productId:line.productId,name:product.name,size:line.size,color:line.color,qty:line.qty,price,...(canPreorder(product)?{preorder:true,preorderShipDate:product.preorderShipDate}:{})}});const isVip=memberTotalSpent>=10000,discount=isVip?Math.round(subtotal*0.05):0,discountedSubtotal=subtotal-discount;let couponDiscount=0;if(couponCode){if(!couponSnapshot?.exists())throw new Error('優惠碼不存在或已移除，請重新套用。');const coupon=couponSnapshot.data(),expiresAt=coupon.expiresAt?.toDate?coupon.expiresAt.toDate():coupon.expiresAt?new Date(coupon.expiresAt):null;if(coupon.ownerUid&&coupon.ownerUid!==currentUser.uid)throw new Error('此優惠碼專屬其他會員。');if(!coupon.active)throw new Error('此優惠碼目前未啟用。');if(expiresAt&&expiresAt.getTime()<=Date.now())throw new Error('此優惠碼已過期。');if(discountedSubtotal<Number(coupon.minSpend||0))throw new Error('未達此優惠碼最低消費。');if(coupon.usageLimit!=null&&Number(coupon.usedCount||0)>=Number(coupon.usageLimit))throw new Error('此優惠碼已達使用上限。');couponDiscount=coupon.type==='percent'?Math.round(discountedSubtotal*(100-Number(coupon.value))/100):Number(coupon.value);if(couponDiscount<=0||couponDiscount>discountedSubtotal)throw new Error('優惠碼折扣不可超過折扣後商品小計。');transaction.update(couponRef,{usedCount:Number(coupon.usedCount||0)+1,lastOrderId:id})}const finalSubtotal=discountedSubtotal-couponDiscount,shipping=finalSubtotal>=settings.freeShipping?0:Number(settings.shipping);const pointsRedeemed=selectedPoints;if(!Number.isInteger(pointsRedeemed)||pointsRedeemed<0||pointsRedeemed>memberPoints||pointsRedeemed>finalSubtotal)throw new Error("點數餘額或折抵金額已變更。");if(pointsRedeemed)transaction.update(doc(db,"members",currentUser.uid),{pointsBalance:memberPoints-pointsRedeemed,lastPointsOrderId:id,updatedAt:serverTimestamp()});for(const [productId,changes] of groups){const {ref,snapshot}=snapshots.get(productId),product=snapshot.data();if(canPreorder(product))continue;const stock={...(product.stock||{})};for(const change of changes){if((Number(stock[change.variantKey])||0)<change.quantity)throw new Error(`${product.name} ${change.variantKey.replace('-',' / ')} 庫存不足，請調整購物袋。`);stock[change.variantKey]-=change.quantity}transaction.update(ref,{stock,checkoutOrderId:orderRef.id,checkoutStockChanges:changes.map(change=>({productId,...change}))})}const order={uid:currentUser.uid,customer,items:savedItems,stockItems,subtotal,discount,isVip,countedInVip:false,couponCode,couponDiscount,pointsRedeemed,pointsDiscount:pointsRedeemed,shipping,total:finalSubtotal-pointsRedeemed+shipping,status:'待匯款',createdAt:serverTimestamp(),payerAccountLast6:null,reportedTransferAt:null,paymentReportedAt:null,paymentAmount:null,paymentNote:'',virtualAccount:null};transaction.set(orderRef,order);return {...order,id:orderRef.id,createdAt:new Date()}})}
};
let productRequestVersion=0,productLoadError=null,memberPoints=0,selectedPoints=0;
let products=[],productsLoaded=false,settings={},cart=Store.cart(),category='全部',editing=null,currentUser=null,isAdminUser=false,settingsDocumentExists=false,memberTotalSpent=0,appliedCoupon=null,couponAdminEditing=null,favoriteIds=[],memberProfile=null,deepLinkHandled=false,orderNotificationsUnsubscribe=null,recentViewIds=(()=>{try{return JSON.parse(localStorage.getItem('stardust_recent')||'[]')}catch{return []}})();
function isPublished(product){return product.status==='published'}
// 訂單編號與各頁日期共用台北時區。
function taipeiDateParts(date=new Date()){let parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'2-digit',month:'2-digit',day:'2-digit'}).formatToParts(date),get=t=>parts.find(x=>x.type===t).value;return `${get('year')}${get('month')}${get('day')}`}
// 訂單明細與回報時間供確認頁、查詢及會員頁共用。
function currentLocalDateTimeSeconds(){let d=new Date(),pad=n=>String(n).padStart(2,'0');return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`}
function orderLines(order){return order.items.map(i=>`<div class="checkout-item"><span>${esc(i.name)}${i.preorder?" · 預購 "+esc(i.preorderShipDate):""}・${esc(i.size)} / ${esc(i.color)} × ${i.qty}</span><strong>${money(i.price*i.qty)}</strong></div>`).join('')}
function pickupAdminDetails(customer){const [name,...address]=String(customer.store||'').split('｜');return esc(customer.storeBrand||'超商')+(name&&name!==customer.storeBrand?'・'+esc(name):'')+(address.length?'<br>地址：'+esc(address.join('｜')):'')}
function dateValue(value){return value?.toDate?value.toDate():new Date(value||Date.now())}
// 前台與獨立後台共用的日期格式化函式，必須放在頁面條件區塊之外。
function dateInTaipei(iso){return new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(dateValue(iso))}
function dateTimeInTaipei(iso){return new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(dateValue(iso))}
// 特賣顯示使用裝置時間，結帳單價由 Firestore request.time 再驗證。
const saleDisplayStates=new Map();
let checkoutPriceSignature='';
function saleEndMillis(product){
  const value=product?.saleEndsAt;
  const date=value?.toDate?value.toDate():value?new Date(value):null;
  return date&&Number.isFinite(date.getTime())?date.getTime():0;
}
function canPreorder(product){return product?.preorderEnabled===true&&Number.isInteger(product.preorderPrice)&&product.preorderPrice>0&&!!product.preorderShipDate}
function activeSale(product){
  return !canPreorder(product)&&Number.isInteger(product?.salePrice)&&product.salePrice>0&&product.salePrice<Number(product.price)&&saleEndMillis(product)>Date.now();
}
function effectiveProductPrice(product){return canPreorder(product)?product.preorderPrice:activeSale(product)?product.salePrice:Number(product.price)||0}
function salePriceMarkup(product){
  const price=effectiveProductPrice(product);
  return '<strong>'+money(price)+'</strong>'+(canPreorder(product)?'<span class="sale-badge">預購 · '+esc(product.preorderShipDate)+' 出貨</span>':'')+(activeSale(product)?'<del class="sale-original">'+money(product.price)+'</del><span class="sale-badge">特賣省 '+money(Number(product.price)-price)+'</span>':'');
}
function saleRemainingText(end){
  const seconds=Math.max(0,Math.ceil((end-Date.now())/1000)),days=Math.floor(seconds/86400),hours=Math.floor(seconds%86400/3600),minutes=Math.floor(seconds%3600/60),secs=seconds%60;
  return (days?days+' 天 ':'')+[hours,minutes,secs].map(n=>String(n).padStart(2,'0')).join(':');
}
function saleCountdownMarkup(product){
  if(!activeSale(product))return '';
  saleDisplayStates.set(product.id,true);
  const end=saleEndMillis(product);
  return '<span class="sale-countdown" data-sale-end="'+end+'">特賣倒數 '+saleRemainingText(end)+'</span>';
}
function saleInputValue(value){
  const date=value?.toDate?value.toDate():value?new Date(value):null;
  return date&&Number.isFinite(date.getTime())?new Date(date.getTime()+8*3600000).toISOString().slice(0,16):'';
}
function cartPriceSignature(data){return JSON.stringify(data.map(x=>[x.productId,x.size,x.color,x.qty,x.product.price]))}
function productStock(product){return Object.values(product.stock||{}).reduce((total,quantity)=>total+(Number(quantity)||0),0)}
function productStockText(product){const count=productStock(product);return !isPublished(product)?'尚未上架':canPreorder(product)?'預購中':count===0?'已售完':count<=3?`剩最後 ${count} 件`:'現貨'}
function recordRecent(productId){recentViewIds=[productId,...recentViewIds.filter(id=>id!==productId)].slice(0,8);try{localStorage.setItem('stardust_recent',JSON.stringify(recentViewIds))}catch{}}
function taipeiYearMonth(){const parts=new Intl.DateTimeFormat('en-US',{timeZone:'Asia/Taipei',year:'numeric',month:'numeric'}).formatToParts(new Date()),value=type=>Number(parts.find(part=>part.type===type).value);return{year:value('year'),month:value('month')}}
const money=n=>'NT$ '+Number(n).toLocaleString('en-US');
const ORDER_MAIL_WORKER='https://stardust-mail.stardustbyh2.workers.dev';
async function sendOrderEmail(orderId,event){
  try{
    if(!auth.currentUser)throw new Error('尚未登入');
    const token=await auth.currentUser.getIdToken();
    const response=await fetch(ORDER_MAIL_WORKER,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({orderId,event}),keepalive:true});
    if(!response.ok)throw new Error('Worker HTTP '+response.status+' '+(await response.text()).slice(0,300));
  }catch(error){console.error('訂單 Email 通知寄送失敗', {orderId,event,error})}
}
function orderMailItems(order){return (order.items||[]).map(item=>`- ${item.name}｜${item.color} / ${item.size} × ${item.qty}｜${money(Number(item.price)*Number(item.qty))}`).join('\n')||'（無商品明細）'}
function orderReceiptEmailText(order){return [`Stardust 已收到你的訂單。`,`訂單編號：${order.id}`,'','商品明細：',orderMailItems(order),'',`商品小計：${money(order.subtotal)}`,order.discount?`VIP 折扣：-${money(order.discount)}`:'',order.couponCode?`優惠碼 ${order.couponCode} 折抵：-${money(order.couponDiscount||0)}`:'',`運費：${Number(order.shipping)?money(order.shipping):'免運'}`,`應付金額：${money(order.total)}`,'',`取貨超商：${order.customer.storeBrand||''}`,`取貨門市：${order.customer.store||''}`,'','匯款資訊：',`銀行：${settings.bank||''}（${settings.bankCode||''}）`,`帳號：${settings.account||''}`,`戶名：${settings.holder||''}`,`匯款備註請填訂單編號：${order.id}`,'請於 3 日內完成匯款。匯款後請至訂單查詢回報匯款帳號末六碼與匯款金額。'].filter(Boolean).join('\n')}
function adminOrderEmailText(order){return [`收到新訂單：${order.id}`,`買家：${order.customer.name||''}`,`Email：${order.customer.email||''}`,`電話：${order.customer.phone||''}`,'','商品明細：',orderMailItems(order),'',`商品小計：${money(order.subtotal)}`,`折扣：${money(Number(order.discount||0)+Number(order.couponDiscount||0))}`,`運費：${Number(order.shipping)?money(order.shipping):'免運'}`,`應付金額：${money(order.total)}`,`取貨門市：${order.customer.storeBrand||''}・${order.customer.store||''}`].join('\n')}
function notifyOrderStatusEmail(order,status){
  if(order?.previousStatus===status)return;
  const event=({'已付款':'paid','已出貨':'shipped','已到貨':'arrived'})[status];
  if(event){void notifyLineOrder(order.id,event);void sendOrderEmail(order.id,event)}
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function productImageLegacy(p,className='product-photo'){return `<img class="${className}" src="${esc(p.imageUrl||'assets/product-tee.webp')}" alt="${esc(p.name)}" loading="lazy">`}
function renderFilters(){let cats=['全部','帽T・衛衣','T-SHIRT','外套','褲子','配件'].filter(c=>!['褲子','配件'].includes(c)||products.some(p=>isPublished(p)&&categoryMatches(p,c)));if(!cats.includes(category))category='全部';document.querySelector('#filters').innerHTML=cats.map(c=>`<button class="filter ${c===category?'active':''}" data-category="${esc(c)}">${esc(c)}</button>`).join('');document.querySelectorAll('.filter').forEach(b=>b.onclick=()=>{category=b.dataset.category;renderFilters();renderProducts()})}
function categoryMatches(product,selected){if(selected==='全部')return true;const name=product.name.toLowerCase(),stored=String(product.category||'');if(selected==='帽T・衛衣')return /帽|衛衣|hoodie/i.test(name)||stored==='帽T・衛衣';if(selected==='T-SHIRT')return /t\s*恤|t-shirt|tee/i.test(name)||stored==='T-SHIRT';if(selected==='外套')return /外套|jacket|coat/i.test(name)||stored==='外套';if(selected==='褲子')return /褲|pants/i.test(name)||stored==='褲子';if(selected==='配件')return /配件|帽子|襪|accessor/i.test(name)||stored==='配件';return stored===selected}
// 新品依建立時間排序，舊商品缺少欄位時使用 Firestore 文件建立時間。
let catalogMode='shop',creationTimes=null,creationLoad=null,creationError=false;
function productCreatedMillis(product){
  const value=product.createdAt;
  const date=value?.toDate?value.toDate():value?new Date(value):null;
  return date&&Number.isFinite(date.getTime())?date.getTime():(creationTimes?.get(product.id)||0);
}
function catalogProducts(queryText){
  const list=products.filter(p=>isPublished(p)&&categoryMatches(p,category)&&p.name.toLowerCase().includes(queryText));
  if(catalogMode!=='new')return list;
  return list.filter(p=>productCreatedMillis(p)>0).sort((a,b)=>productCreatedMillis(b)-productCreatedMillis(a)||a.id.localeCompare(b.id)).slice(0,10);
}
async function loadCreationTimes(){
  if(creationTimes||creationLoad)return creationLoad;
  creationError=false;
  creationLoad=(async()=>{
    try{
      const endpoint='https://firestore.googleapis.com/v1/projects/'+firebaseConfig.projectId+'/databases/(default)/documents:runQuery';
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({structuredQuery:{from:[{collectionId:'products'}],where:{fieldFilter:{field:{fieldPath:'status'},op:'EQUAL',value:{stringValue:'published'}}}}})});
      if(!response.ok)throw Error('HTTP '+response.status);
      const rows=await response.json();
      creationTimes=new Map(rows.filter(row=>row.document?.createTime).map(row=>[row.document.name.split('/').pop(),Date.parse(row.document.createTime)]));
    }catch(error){creationError=true;console.warn('新品建立時間載入失敗',error)}
    finally{creationLoad=null;if(catalogMode==='new'&&productsLoaded)renderProducts()}
  })();
  return creationLoad;
}
function renderProductsLegacy(){let q=document.querySelector('#search').value.trim().toLowerCase(),list=catalogProducts(q);document.querySelector('#products').innerHTML=list.map(p=>{const stock=productStock(p),vip=money(Math.round(effectiveProductPrice(p)*.95)),colors=p.colors||[];return `<article class="product-card ${list.length===1?'single-product':''}"><div class="card-image" data-product="${esc(p.id)}" role="button" aria-label="查看${esc(p.name)}">${productImage(p)}<span class="card-tag">NEW</span><span class="vip-card-tag">VIP 95折</span><button class="card-heart" data-favorite="${esc(p.id)}" aria-label="收藏商品">${favoriteIds.includes(p.id)?'♥':'♡'}</button>${isPublished(p)&&(stock||canPreorder(p))?`<button class="quick-plus" data-quick-add="${esc(p.id)}" aria-label="快速選擇尺寸並加入">＋</button>`:''}</div><div class="product-info"><h3>${esc(p.name)}</h3><p class="card-colors">${colors.map(esc).join(' / ')}</p><div class="color-dots">${colors.slice(0,4).map((color,index)=>`<i title="${esc(color)}" class="${index===0?'dark':''}"></i>`).join('')}</div><div class="card-price-row">${salePriceMarkup(p)}<span class="vip-price">✦ VIP ${vip}</span></div>${saleCountdownMarkup(p)}<p class="inventory-state ${stock===0&&isPublished(p)?'sold-out':''}">${productStockText(p)}</p>${isPublished(p)&&(stock||canPreorder(p))?`<div class="quick-pick" id="quick-pick-${esc(p.id)}"><select aria-label="選擇尺寸">${(p.sizes||[]).map(size=>`<option>${esc(size)}</option>`).join('')}</select><button data-quick-confirm="${esc(p.id)}">加入購物袋</button></div>`:''}</div></article>`}).join('')||'<p>目前沒有符合條件的商品。</p>';document.querySelector('#draft-note').textContent='';document.querySelectorAll('[data-product]').forEach(el=>el.onclick=()=>showProduct(el.dataset.product));document.querySelectorAll('[data-favorite]').forEach(button=>button.onclick=async event=>{event.stopPropagation();if(!await requireLogin())return;try{await Store.setFavorite(button.dataset.favorite,!favoriteIds.includes(button.dataset.favorite));renderProducts()}catch(error){alert('收藏更新失敗：'+error.message)}});document.querySelectorAll('[data-quick-add]').forEach(button=>button.onclick=event=>{event.stopPropagation();document.querySelector(`#quick-pick-${CSS.escape(button.dataset.quickAdd)}`).classList.toggle('open')});document.querySelectorAll('[data-quick-confirm]').forEach(button=>button.onclick=event=>{event.stopPropagation();const product=products.find(item=>item.id===button.dataset.quickConfirm),size=document.querySelector(`#quick-pick-${CSS.escape(product.id)} select`).value,color=product.colors[0],stock=product.stock[`${size}-${color}`]||0;if(!stock&&!canPreorder(product)){alert('此尺寸與顏色目前缺貨，請到商品頁選擇其他規格。');return}let found=cart.find(item=>item.productId===product.id&&item.size===size&&item.color===color);if(found)found.qty=Math.min(canPreorder(product)?99:stock,found.qty+1);else cart.push({productId:product.id,size,color,qty:1});Store.saveCart(cart);renderCart();openCart()})}
// 商品資訊使用獨立對話框，保留商品頁及目前選擇。
function openProductInfoDialog(title,content){
  let dialog=document.querySelector('#product-info-dialog');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='product-info-dialog';dialog.className='product-info-dialog';document.body.append(dialog);
    dialog.innerHTML='<button type="button" class="product-info-close" aria-label="關閉">×</button><h2></h2><div class="product-info-dialog-content"></div>';
    dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close()});}
  dialog.querySelector('h2').textContent=title;dialog.querySelector('.product-info-dialog-content').innerHTML=content;if(!dialog.open)dialog.showModal();return dialog;
}
// 選單的遮罩、關閉與鍵盤操作共用同一個狀態。
function setStoreMenu(open){
  const panel=document.querySelector('#menu-panel'),toggle=document.querySelector('#menu-toggle'),backdrop=document.querySelector('#menu-backdrop');if(!panel||!toggle||!backdrop)return;
  panel.classList.toggle('open',open);backdrop.hidden=!open;toggle.setAttribute('aria-expanded',String(open));document.body.classList.toggle('store-menu-open',open);
  if(open)panel.querySelector('#menu-close')?.focus();else if(panel.contains(document.activeElement))toggle.focus();
}
if(!document.body.classList.contains('admin-page')){
  document.querySelector('#menu-close')?.addEventListener('click',()=>setStoreMenu(false));
  document.querySelector('#menu-backdrop')?.addEventListener('click',()=>setStoreMenu(false));
  document.querySelector('#menu-panel')?.addEventListener('click',event=>{if(event.target.closest('a,button')&&!event.target.closest('#menu-close'))setStoreMenu(false)});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.querySelector('#menu-panel.open'))setStoreMenu(false)});
}
function showProductLegacy(id){const product=products.find(item=>item.id===id);if(!product||!isPublished(product))return;recordRecent(id);deepLinkHandled=true;const published=isPublished(product),stock=productStock(product),image=product.imageUrl||'assets/product-tee.webp',url=`${location.origin}${location.pathname}#product-${encodeURIComponent(id)}`,vipPrice=Math.round(product.price*.95);const productModal=document.querySelector('#result-modal');if(!location.hash.startsWith('#product-')){const previousRoute=location.hash||location.pathname+location.search;productModal.dataset.previousRoute=previousRoute;history.pushState({stardustRoute:'product',previousRoute},'',`#product-${encodeURIComponent(id)}`)}openModal(`<div class="product-page"><div class="product-page-head"><button class="product-back" data-close aria-label="返回">←</button><span>STARDUST</span><button id="product-share" aria-label="分享商品">↗</button></div><div class="detail-photo"><img src="${esc(image)}" alt="${esc(product.name)}"><span class="detail-new">NEW ✦</span><button class="detail-heart" id="favorite-detail">${favoriteIds.includes(id)?'♥':'♡'}</button><span class="photo-count">1 / 4　⤢</span></div><div class="detail-thumbs">${Array.from({length:4},(_,index)=>`<button class="${index===0?'selected':''}" data-thumb="${index}"><img src="${esc(image)}" alt="${esc(product.name)} 縮圖 ${index+1}"></button>`).join('')}</div><p class="detail-brand">STARDUST · 秋冬系列 2025</p><h1 class="detail-title">${esc(product.name)}</h1><p class="detail-english">ORBITAL COLLECTION</p><p class="detail-inventory">${productStockText(product)}</p><div class="detail-price"><strong>${money(product.price)}</strong><span class="detail-sale">${published&&(stock||canPreorder(product))?'限量選品':''}</span></div><div class="vip-banner"><img src="assets/logo-emblem.png" alt=""><div><strong>VIP 專屬價</strong><small>STARDUST CLUB</small></div><strong>${money(vipPrice)}</strong><span>95 折</span><b>›</b></div><div class="detail-option-head"><strong>顏色</strong><span id="selected-color">${esc(product.colors?.[0]||'')}</span></div><div class="detail-colors">${(product.colors||[]).map((color,index)=>`<button class="color-chip ${index===0?'selected':''}" data-color-index="${index}" aria-label="${esc(color)}"><i class="${index===0?'chip-black':'chip-gray'}"></i><small>${esc(color)}</small></button>`).join('')}</div><select id="pd-color" class="detail-hidden-select">${(product.colors||[]).map(color=>`<option>${esc(color)}</option>`).join('')}</select><div class="detail-option-head"><strong>尺寸</strong><button type="button" id="size-guide">尺寸指南 ›</button></div><div class="detail-sizes">${(product.sizes||[]).map((size,index)=>`<button class="${index===0?'selected':''}" data-size-index="${index}" ${published&&(stock||canPreorder(product))?'':'disabled'}>${esc(size)}</button>`).join('')}</div><select id="pd-size" class="detail-hidden-select">${(product.sizes||[]).map(size=>`<option>${esc(size)}</option>`).join('')}</select><div class="size-helper" id="size-helper"><span>♙</span><div><strong>建議尺碼 ✦</strong><small>填身高體重取得建議</small></div><b>›</b></div><div class="detail-benefits"><p><strong>免運費</strong><small>滿 NT$${Number(settings.freeShipping).toLocaleString()} 免運</small><b>›</b></p><p><strong>超商取貨</strong><small>7-ELEVEN／全家門市</small><b>›</b></p><p><strong>匯款付款</strong><small>成立訂單後人工對帳</small><b>›</b></p></div><div class="detail-accordions"><details open><summary>商品詳情 <span>＋</span></summary><p>${esc(product.description||'商品細節以實際商品為準。')}</p></details><details><summary>材質與洗護 <span>＋</span></summary><p>材質與洗護資訊請以商品標示為準；詳細內容請洽客服。</p></details><details><summary>運送與退換 <span>＋</span></summary><p>超商取貨，配送與退換方式請參閱購物說明。</p></details></div><div class="detail-review-link" id="product-reviews"></div><div class="product-bottom-bar"><button class="bottom-round" id="favorite-bottom" aria-label="收藏">${favoriteIds.includes(id)?'♥':'♡'}</button><button class="bottom-round" id="review-bottom" aria-label="查看留言">☰</button>${published&&(stock||canPreorder(product))?'<button class="bottom-add" id="add-cart">加入購物袋</button><button class="bottom-buy" id="buy-now">立即購買</button>':published?'<button class="bottom-add" id="restock-notify">登記補貨通知</button>':'<button class="bottom-add" disabled>尚未上架</button>'}</div></div>`);const modal=document.querySelector('#result-modal');modal.classList.add('product-page-modal');const favorite=async()=>{if(!await requireLogin())return;try{await Store.setFavorite(id,!favoriteIds.includes(id));showProduct(id)}catch(error){alert('收藏更新失敗：'+error.message)}};modal.querySelector('#favorite-detail').onclick=favorite;modal.querySelector('#favorite-bottom').onclick=favorite;modal.querySelector('#product-share').onclick=async()=>{const mobile=matchMedia('(pointer:coarse)').matches||/iPhone|iPad|Android/i.test(navigator.userAgent);if(mobile&&navigator.share){try{await navigator.share({title:product.name,text:product.description,url});return}catch(error){if(error.name==='AbortError')return;console.warn('分享選單失敗，改用複製',error.name)}}if(await copyStoreLink(url))showSiteNotice('已複製連結');else showManualStoreLink(url)};modal.querySelectorAll('[data-thumb]').forEach(button=>button.onclick=()=>{modal.querySelectorAll('[data-thumb]').forEach(item=>item.classList.remove('selected'));button.classList.add('selected')});modal.querySelectorAll('[data-color-index]').forEach(button=>button.onclick=()=>{modal.querySelectorAll('[data-color-index]').forEach(item=>item.classList.remove('selected'));button.classList.add('selected');modal.querySelector('#pd-color').selectedIndex=Number(button.dataset.colorIndex);modal.querySelector('#selected-color').textContent=product.colors[Number(button.dataset.colorIndex)]});modal.querySelectorAll('[data-size-index]').forEach(button=>button.onclick=()=>{modal.querySelectorAll('[data-size-index]').forEach(item=>item.classList.remove('selected'));button.classList.add('selected');modal.querySelector('#pd-size').selectedIndex=Number(button.dataset.sizeIndex)});modal.querySelector('#size-guide').onclick=()=>openProductInfoDialog('尺寸指南','<p>此商品提供尺寸 '+(product.sizes||[]).map(esc).join('／')+'。詳細尺寸表尚未提供，請依平常穿著選擇。</p>');
const helper=modal.querySelector('#size-helper');helper.setAttribute('role','button');helper.tabIndex=0;helper.onclick=()=>openProductInfoDialog('建議尺碼','<p>尺寸建議功能即將開放。詳細尺寸表尚未提供，請依平常穿著選擇。</p>');helper.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();helper.click()}};
modal.querySelector('#review-bottom').onclick=async()=>{const dialog=openProductInfoDialog('買家評價','<p>載入中…</p>');try{const reviews=await Store.reviews(id);if(!dialog.open)return;dialog.querySelector('.product-info-dialog-content').innerHTML=reviews.length?reviews.map(r=>'<article><strong>'+Number(r.stars||0)+' / 5</strong><p>'+esc(r.body||'')+'</p></article>').join(''):'<p>目前還沒有評價。</p>'}catch(error){if(dialog.open)dialog.querySelector('.product-info-dialog-content').textContent='評價暫時無法載入，請稍後重試。';console.error(error)}};modal.querySelector('#buy-now')?.addEventListener('click',()=>modal.querySelector('#add-cart').click());modal.querySelector('#add-cart')?.addEventListener('click',()=>{const size=modal.querySelector('#pd-size').value,color=modal.querySelector('#pd-color').value,variant=`${size}-${color}`,available=product.stock?.[variant]||0;if(!available&&!canPreorder(product)){alert('此規格目前缺貨，請改選其他尺寸或顏色。');return}const existing=cart.find(item=>item.productId===id&&item.size===size&&item.color===color);if(existing)existing.qty=Math.min(canPreorder(product)?99:available,existing.qty+1);else cart.push({productId:id,size,color,qty:1});Store.saveCart(cart);renderCart();closeModals();openCart()});modal.querySelector('#restock-notify')?.addEventListener('click',async()=>{if(!await requireLogin())return;try{const created=await Store.registerRestock(id);alert(created?`已登記補貨通知，Email：${currentUser.email||'未提供'}`:'你已登記補貨通知。')}catch(error){alert('登記失敗：'+error.message)}});modal.querySelectorAll('.detail-accordions details').forEach(item=>item.addEventListener('toggle',()=>item.querySelector('summary span').textContent=item.open?'−':'＋'));renderProductReviews(id).catch(error=>{modal.querySelector('#product-reviews').textContent='評價載入失敗。';console.error(error)})}
function openShoppingInfo(){const lines=String(settings.shoppingInfo||'商店尚未提供購物說明。').split('\n').map(line=>`<p>${esc(line)}</p>`).join('');const feeCopy=settingsDocumentExists?`目前超商運費 ${money(settings.shipping)}；折扣後商品小計滿 ${money(settings.freeShipping)} 免運。`:'商店運費設定尚未載入。';openModal(`<button class="close modal-close" data-close>×</button><p class="eyebrow">STORE INFORMATION</p><h2>購物說明</h2><p>${feeCopy}</p>${lines}`)}
function renderLineLinkLegacy(){const link=document.querySelector('#line-float');link.href=settings.lineUrl||''}
function renderHeroLegacy(){const heroTitle=document.querySelector('#hero-title'),heroSubtitle=document.querySelector('#hero-subtitle'),art=document.querySelector('#hero-art');heroTitle.textContent=settings.heroTitle||'星軌系列';heroSubtitle.textContent=settings.heroSubtitle||'以星辰為軌 · 自成宇宙';const image=settings.heroImage||'assets/hero.webp';art.style.backgroundImage=`linear-gradient(90deg,#070707c7 0%,#07070775 38%,#07070700 72%),url("${String(image).replace(/["\\]/g,'')}")`;art.classList.add('hero-has-image')}
function showSiteNotice(message){const notice=document.querySelector('#site-notice');notice.textContent=message;notice.classList.add('show');setTimeout(()=>notice.classList.remove('show'),6000)}
async function checkOrderStatusChanges(){if(!currentUser||isAdminUser)return;try{const key=`stardust_status_${currentUser.uid}`,orders=(await Store.orders()).filter(order=>order.uid===currentUser.uid),latest=Object.fromEntries(orders.map(order=>[order.id,order.status]));let previous={};try{previous=JSON.parse(localStorage.getItem(key)||'{}')}catch{}if(Object.keys(previous).length){const changed=orders.find(order=>previous[order.id]&&previous[order.id]!==order.status&&['已付款','已出貨','已完成'].includes(order.status));if(changed)showSiteNotice(`訂單 ${changed.id} 狀態更新為「${changed.status}」。`)}localStorage.setItem(key,JSON.stringify(latest))}catch(error){console.error('訂單通知載入失敗',error)}}
function watchOrderStatusChanges(){if(orderNotificationsUnsubscribe){orderNotificationsUnsubscribe();orderNotificationsUnsubscribe=null}if(!currentUser||isAdminUser)return;const uid=currentUser.uid,key=`stardust_status_${uid}`;orderNotificationsUnsubscribe=onSnapshot(query(collection(db,'orders'),where('uid','==',uid)),snapshot=>{const latest=Object.fromEntries(snapshot.docs.map(row=>[row.id,row.data().status]));let previous={};try{previous=JSON.parse(localStorage.getItem(key)||'{}')}catch{}const changed=snapshot.docs.map(row=>({id:row.id,status:row.data().status})).find(order=>previous[order.id]&&previous[order.id]!==order.status&&['已付款','已出貨','已完成'].includes(order.status));if(changed)showSiteNotice(`訂單 ${changed.id} 狀態更新為「${changed.status}」。`);try{localStorage.setItem(key,JSON.stringify(latest))}catch{}},error=>console.error('站內訂單通知監聽失敗',error))}
async function openMemberAreaLegacy(){if(!await requireLogin())return;await Store.loadMember();await Store.loadFavorites();memberProfile=await Store.profile();let birthdayCoupon=null,birthdayError='';if(memberProfile){try{birthdayCoupon=await Store.ensureBirthdayCoupon(memberProfile.birthdayMonth)}catch(error){birthdayError='生日優惠碼暫時無法建立。';console.error(error)}}const favoriteProducts=products.filter(product=>favoriteIds.includes(product.id)),recentProducts=recentViewIds.map(id=>products.find(product=>product.id===id)).filter(Boolean),memberOrders=(await Store.orders()).filter(order=>order.uid===currentUser.uid).sort((a,b)=>dateValue(b.createdAt)-dateValue(a.createdAt)),vipProgress=Math.min(100,memberTotalSpent/10000*100),birthdayStatus=birthdayCoupon?`<p>本月生日優惠碼：<strong>${esc(birthdayCoupon.code)}</strong>（9 折，限用一次，月底到期）${birthdayCoupon.usedCount?'・已使用':''}</p><button id="birthday-copy">複製生日優惠碼</button>`:birthdayError?`<p>${birthdayError}</p>`:memberProfile?'<p>生日優惠碼會在生日月份自動建立。</p>':'';openModal(`<button class="close modal-close" data-close>×</button><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>累積消費 ${money(memberTotalSpent)}　｜　${memberTotalSpent>=10000?'VIP 會員・永久 95 折':`再消費 ${money(Math.max(0,10000-memberTotalSpent))} 成為 VIP`}</p><div class="vip-progress"><span style="width:${vipProgress}%"></span></div><p class="vip-progress-copy">${memberTotalSpent>=10000?"VIP 95 折永久有效":`距離 VIP 還差 ${money(10000-memberTotalSpent)}`}</p><h3>我的訂單</h3><div class="member-order-list">${memberOrders.map(order=>`<p><strong>${esc(order.id)}</strong><span>${esc(order.status)}　${money(order.total)}</span>${order.status==="已完成"?`<button type="button" data-return-order="${esc(order.id)}">申請退換貨</button>`:""}${order.status==='待匯款'?`<button type="button" class="member-report-button" data-report-order="${esc(order.id)}">回報匯款</button>`:''}</p>`).join("")||"<p>尚無訂單。</p>"}</div><h3>生日優惠</h3>${memberProfile?`<p>生日：${memberProfile.birthdayMonth} 月 ${memberProfile.birthdayDay} 日</p>${birthdayStatus}`:`<form id="birthday-form"><label>生日月份<select name="month" required>${Array.from({length:12},(_,i)=>`<option value="${i+1}">${i+1} 月</option>`).join('')}</select></label><label>生日日期<select name="day" required>${Array.from({length:31},(_,i)=>`<option value="${i+1}">${i+1} 日</option>`).join('')}</select></label><button class="button light full">儲存生日</button></form>`}<h3>最近瀏覽</h3><div class="member-product-list">${recentProducts.map(product=>`<button data-member-product="${esc(product.id)}">${esc(product.name)}</button>`).join('')||'<p>尚無最近瀏覽商品。</p>'}</div><h3>我的收藏</h3><div class="member-product-list">${favoriteProducts.map(product=>`<button data-member-product="${esc(product.id)}">♥ ${esc(product.name)}</button>`).join('')||'<p>尚無收藏商品。</p>'}</div>`);document.querySelectorAll('[data-report-order]').forEach(button=>button.onclick=()=>{const order=memberOrders.find(item=>item.id===button.dataset.reportOrder);if(order)openPaymentReport(order)});document.querySelectorAll('[data-member-product]').forEach(button=>button.onclick=()=>showProduct(button.dataset.memberProduct));document.querySelector('#birthday-form')?.addEventListener('submit',async event=>{event.preventDefault();const form=event.currentTarget;try{await Store.saveBirthday(Number(form.elements.month.value),Number(form.elements.day.value));memberProfile=await Store.profile();await openMemberArea()}catch(error){alert('生日資料儲存失敗：'+error.message)}});document.querySelector('#birthday-copy')?.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(birthdayCoupon.code);showSiteNotice('生日優惠碼已複製。')}catch{showSiteNotice(`生日優惠碼：${birthdayCoupon.code}`)}})}
// 分享與照片檢視供前台共用。
async function copyStoreLink(url){
  try{if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);return true}}catch(error){console.warn('剪貼簿寫入失敗，改用複製備援',error.name)}
  const input=document.createElement('textarea');input.value=url;input.setAttribute('readonly','');input.style.position='fixed';input.style.opacity='0';
  (document.querySelector('#result-modal.open')||document.body).append(input);input.focus();input.select();
  let copied=false;try{copied=document.execCommand('copy')}catch{}finally{input.remove()}
  return copied;
}
function showManualStoreLink(url){
  const box=document.createElement('div');box.className='share-link-fallback';
  const label=document.createElement('label');label.textContent='請選取並複製商品連結';
  const input=document.createElement('input');input.value=url;input.readOnly=true;label.append(input);
  const close=document.createElement('button');close.type='button';close.textContent='關閉';close.onclick=()=>box.remove();
  box.append(label,close);document.querySelector('#result-modal.open .product-page')?.prepend(box);input.focus();input.select();
}
function storePhotoPreview(src,alt){return '<button type="button" class="store-photo-preview" aria-label="放大'+esc(alt)+'"><img src="'+esc(src)+'" alt="'+esc(alt)+'" loading="lazy"></button>'}
if(!document.body.classList.contains('admin-page'))document.addEventListener('click',event=>{const button=event.target.closest('.store-photo-preview');if(!button)return;let dialog=document.querySelector('#store-photo-dialog');if(!dialog){dialog=document.createElement('dialog');dialog.id='store-photo-dialog';dialog.className='store-photo-dialog';dialog.innerHTML='<button type="button" aria-label="關閉照片">×</button><img alt="照片放大檢視">';document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()})}dialog.querySelector('img').src=button.querySelector('img').src;dialog.showModal()});
async function renderProductReviews(productId){const target=document.querySelector('#product-reviews'),reviews=await Store.reviews(productId),average=reviews.length?reviews.reduce((n,review)=>n+Number(review.stars||0),0)/reviews.length:0;target.innerHTML=`<section class="review-section"><h3>買家評價</h3><p class="review-average">${reviews.length?`平均 ${average.toFixed(1)} / 5　${'★'.repeat(Math.round(average))}　（${reviews.length} 則）`:'目前還沒有評價。'}</p>${reviews.some(review=>review.photo)?'<div class="store-photo-wall">'+reviews.filter(review=>review.photo).map(review=>storePhotoPreview(review.photo,'買家評價照片')).join('')+'</div>':''}${reviews.map(review=>`<article class="review-card"><strong>${'★'.repeat(review.stars)}${'☆'.repeat(5-review.stars)}</strong><p>${esc(review.body)}</p><small>${dateInTaipei(review.createdAt)}</small></article>`).join('')}<div id="review-form-slot"></div></section>`;if(!currentUser)return;const orders=(await Store.orders()).filter(order=>order.uid===currentUser.uid),eligible=orders.filter(order=>order.status==='已完成'&&order.items?.some(item=>item.productId===productId)),unreviewed=[];for(const order of eligible)if(!await Store.reviewExists(order.id,productId))unreviewed.push(order);if(!unreviewed.length){if(eligible.length)document.querySelector('#review-form-slot').innerHTML='<p class="status">已完成訂單均已評價。</p>';return}const slot=document.querySelector('#review-form-slot');slot.innerHTML=`<form id="review-form"><h4>分享你的穿著心得</h4><label>已完成訂單<select name="orderId">${unreviewed.map(order=>`<option value="${esc(order.id)}">${esc(order.id)}</option>`).join('')}</select></label><label>星等<select name="stars"><option value="5">★★★★★</option><option value="4">★★★★☆</option><option value="3">★★★☆☆</option><option value="2">★★☆☆☆</option><option value="1">★☆☆☆☆</option></select></label><label>評價內容<textarea name="body" rows="3" maxlength="500" required></textarea></label><label>評價照片（選填）<input name="photo" type="file" accept="image/*"></label><button type="submit">送出評價</button></form>`;slot.querySelector('form').onsubmit=async event=>{event.preventDefault();const form=event.currentTarget;try{await Store.submitReview(form.elements.orderId.value,productId,Number(form.elements.stars.value),form.elements.body.value.trim(),await compressPhoto(form.elements.photo.files[0]));await renderProductReviews(productId)}catch(error){alert('評價送出失敗：每筆已完成訂單的每項商品限評價一次。')}}}
function cartData(){return cart.map(x=>{const product=products.find(p=>p.id===x.productId);return {...x,product:product?{...product,price:effectiveProductPrice(product)}:null}}).filter(x=>x.product)}
function totalQty(){return cartData().reduce((n,x)=>n+x.qty,0)}
function setCheckoutPresentation(open){
  document.documentElement.classList.toggle('checkout-open',open);
  document.body.classList.toggle('checkout-open',open);
  const header=document.querySelector('.topbar'),modal=document.querySelector('#checkout-modal');
  if(header){if(open){header.dataset.checkoutWasHidden=String(header.hidden);header.hidden=true}else if(header.dataset.checkoutWasHidden!==undefined){header.hidden=header.dataset.checkoutWasHidden==='true';delete header.dataset.checkoutWasHidden}}
  const floating=document.querySelectorAll('.quick-plus,.image-demo-tag,#line-float,.subscribe-form');
  floating.forEach(element=>{if(open){if(element.dataset.checkoutWasHidden===undefined){element.dataset.checkoutWasHidden=String(element.hidden);element.dataset.checkoutWasDisplay=element.style.getPropertyValue('display');element.dataset.checkoutWasDisplayPriority=element.style.getPropertyPriority('display')}element.hidden=true;element.style.setProperty('display','none','important')}else if(element.dataset.checkoutWasHidden!==undefined){element.hidden=element.dataset.checkoutWasHidden==='true';if(element.dataset.checkoutWasDisplay)element.style.setProperty('display',element.dataset.checkoutWasDisplay,element.dataset.checkoutWasDisplayPriority);else element.style.removeProperty('display');delete element.dataset.checkoutWasHidden;delete element.dataset.checkoutWasDisplay;delete element.dataset.checkoutWasDisplayPriority}});
  if(!modal)return;
  if(open){
    modal.style.setProperty('z-index','2147483600','important');
    modal.style.setProperty('color','#f4f4f5','important');
    // 清除舊的行內色彩，讓亮底與深底元件各自使用對應樣式。
    modal.querySelectorAll('*:not(input):not(textarea):not(button)').forEach(node=>node.style.removeProperty('color'));
    modal.querySelectorAll('input,select,textarea').forEach(node=>{node.style.setProperty('background-color','#1a1a1f','important');node.style.setProperty('color','#f5f5f6','important');node.style.setProperty('border-color','#9a9ca4','important')});
    modal.querySelectorAll('select option').forEach(node=>{node.style.setProperty('background-color','#1a1a1f','important');node.style.setProperty('color','#f5f5f6','important')});
    modal.querySelectorAll('.coupon-entry button,.finder-button').forEach(node=>{node.style.setProperty('background','linear-gradient(125deg,#eceef1,#c4c6cc)','important');node.style.setProperty('color','#151518','important')});
    const close=modal.querySelector('.modal-close');if(close){close.style.setProperty('position','absolute','important');close.style.setProperty('top','12px','important');close.style.setProperty('right','12px','important');close.style.setProperty('z-index','2147483601','important');close.style.setProperty('display','grid','important');close.style.setProperty('place-items','center','important');close.style.setProperty('width','42px','important');close.style.setProperty('height','42px','important');close.style.setProperty('background','#eceef1','important');close.style.setProperty('color','#111','important');close.style.setProperty('pointer-events','auto','important')}
  }else{
    modal.style.removeProperty('z-index');modal.style.removeProperty('color');
    modal.querySelectorAll('*').forEach(node=>node.style.removeProperty('color'));
    modal.querySelectorAll('input,select,textarea').forEach(node=>{node.style.removeProperty('background-color');node.style.removeProperty('color')});
    modal.querySelectorAll('.coupon-entry button,.finder-button').forEach(node=>{node.style.removeProperty('background');node.style.removeProperty('color')});
    const close=modal.querySelector('.modal-close');close?.removeAttribute('style');
  }
}
// 購物袋與結帳共用折扣及運費顯示計算。
function displayOrderTotals(data){
  const subtotal=data.reduce((n,item)=>n+item.qty*item.product.price,0);
  const vipDiscount=memberTotalSpent>=10000?Math.round(subtotal*.05):0,afterVip=subtotal-vipDiscount;
  const rawCoupon=appliedCoupon?(appliedCoupon.type==='percent'?Math.round(afterVip*(100-Number(appliedCoupon.value))/100):Number(appliedCoupon.value)):0;
  const couponDiscount=Math.max(0,Math.min(afterVip,rawCoupon)),discounted=afterVip-couponDiscount;
  const shippingConfigured=settingsDocumentExists&&Number.isFinite(Number(settings.shipping))&&Number.isFinite(Number(settings.freeShipping));
  const freeShipping=shippingConfigured?Number(settings.freeShipping):0,shipping=data.length&&shippingConfigured?(discounted>=freeShipping?0:Number(settings.shipping)):0;
  const points=Math.max(0,Math.min(selectedPoints,memberPoints,discounted)),total=discounted-points+shipping;
  const remaining=shippingConfigured?Math.max(0,freeShipping-discounted):0,progress=shippingConfigured?(freeShipping?Math.min(100,discounted/freeShipping*100):100):0;
  return {subtotal,vipDiscount,couponDiscount,discounted,shippingConfigured,freeShipping,shipping,points,total,remaining,progress};
}
function renderCartBase(){const data=cartData(),{subtotal,vipDiscount,couponDiscount,discounted,shippingConfigured,freeShipping,shipping,points,total,remaining,progress}=displayOrderTotals(data);document.querySelector('#cart-count').textContent=totalQty();document.querySelector('#mobile-cart-count').textContent=totalQty();document.querySelector('#drawer-count').textContent=totalQty();document.querySelector('#subtotal').textContent=shippingConfigured?money(total):'—';document.querySelector('#shipping-hint').textContent=!shippingConfigured?'運費設定尚未載入':remaining?`再買 ${money(remaining)} 免運`:'已達免運門檻，享超商免運';document.querySelector('#shipping-progress-copy').textContent=!shippingConfigured?'請稍後重新整理商店資料':remaining?`還差 ${money(remaining)} 即可享免運`:'已達免運門檻';document.querySelector('#shipping-progress-value').textContent=shippingConfigured?`✦ 已購 ${money(discounted)} / ${money(freeShipping)}`:'設定載入中';document.querySelector('#shipping-progress-fill').style.width=`${progress}%`;document.querySelector('#shipping-progress-fill').nextElementSibling.style.left=`${progress}%`;document.querySelector('#cart-items').innerHTML=data.length?data.map((item,index)=>`<article class="cart-row"><img class="cart-thumb" src="${esc(item.product.imageUrl||'assets/product-tee.webp')}" alt="${esc(item.product.name)}"><div class="cart-row-main"><h4>${esc(item.product.name)}</h4><p>STARDUST · ORBIT COLLECTION</p><small>${esc(item.color)} / ${esc(item.size)}</small><div class="quantity"><button data-qty="${index}" data-delta="-1">−</button><span>${item.qty}</span><button data-qty="${index}" data-delta="1">＋</button></div></div><div class="cart-row-end"><strong>${money(item.product.price*item.qty)}</strong><button class="remove" data-remove="${index}" aria-label="移除商品">⌫</button></div></article>`).join(''):'<p class="empty-cart">購物袋目前是空的，去挑選喜歡的商品吧。</p>';document.querySelector('#drawer-vip-card').innerHTML=vipDiscount?`<img src="assets/logo-emblem.png" alt=""><div><strong>VIP 會員折扣 <span>VIP</span></strong><small>已享 95 折優惠</small></div><b>− ${money(vipDiscount)}</b>`:'';document.querySelector('#drawer-total-lines').innerHTML=`<p><span>小計</span><b>${money(subtotal)}</b></p>${vipDiscount?`<p><span>VIP 折扣 ✦</span><b>− ${money(vipDiscount)}</b></p>`:''}${couponDiscount?`<p><span>優惠碼折扣</span><b>− ${money(couponDiscount)}</b></p>`:''}${points?`<p><span>點數折抵</span><b>− ${money(points)}</b></p>`:''}<p><span>運費 <small>${shippingConfigured?`滿 ${money(freeShipping)} 免運`:'設定載入中'}</small></span><b>${!data.length?money(0):shippingConfigured?(shipping?money(shipping):'免運'):'—'}</b></p>`;document.querySelector('#checkout-open').disabled=!data.length||!shippingConfigured||data.some(item=>!isPublished(item.product));document.querySelector('#checkout-open').title=!shippingConfigured?'正式商店設定尚未載入。':data.some(item=>!isPublished(item.product))?'購物袋含未上架商品，請先移除。':'';document.querySelectorAll('[data-qty]').forEach(button=>button.onclick=()=>{const item=cart[Number(button.dataset.qty)],product=products.find(row=>row.id===item.productId),max=canPreorder(product)?99:product.stock[`${item.size}-${item.color}`]||0;item.qty=Math.max(1,Math.min(max,item.qty+Number(button.dataset.delta)));Store.saveCart(cart);renderCart()});document.querySelectorAll('[data-remove]').forEach(button=>button.onclick=()=>{cart.splice(Number(button.dataset.remove),1);Store.saveCart(cart);renderCart()});document.querySelectorAll('.drawer-payments button').forEach(button=>button.onclick=()=>alert('此付款方式尚未開放，目前僅提供銀行匯款。'))}
const IS_ADMIN_PAGE=document.body.classList.contains('admin-page'),overlay=document.querySelector('#overlay');function showOverlay(){overlay?.classList.add('show')}function hideOverlay(){overlay?.classList.remove('show');document.querySelector('#cart-drawer')?.classList.remove('open');document.body.classList.remove('cart-open')}function openCart(){renderCart();showOverlay();document.body.classList.add('cart-open');document.querySelector('#cart-drawer')?.classList.add('open');syncFloatingChrome()}function closeModals(){const productModal=document.querySelector('#result-modal.product-page-modal');if(productModal&&location.hash.startsWith('#product-'))history.replaceState(history.state,'',history.state?.previousRoute||productModal.dataset.previousRoute||location.pathname+location.search);document.querySelectorAll('.modal.open').forEach(x=>x.classList.remove('open'));setCheckoutPresentation(false);hideOverlay();syncFloatingChrome()}function openModal(html){document.querySelectorAll('.modal').forEach(m=>m.classList.remove('open','product-page-modal'));let m=document.querySelector('#result-modal');if(!m)return;m.innerHTML=html;m.classList.add('open');m.style.setProperty('background','#141417','important');m.style.setProperty('color','#f2f3f5','important');m.querySelectorAll('h1,h2,h3,h4').forEach(node=>node.style.setProperty('color','#f2f3f5','important'));m.querySelectorAll('p,label,strong,span,small').forEach(node=>node.style.setProperty('color',node.classList.contains('eyebrow')?'#cbd0d7':'#e0e1e4','important'));showOverlay();syncFloatingChrome();m.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeModals)}
function renderCheckoutSummaryBase(){let data=cartData();checkoutPriceSignature=cartPriceSignature(data);const {subtotal,shipping,total,couponDiscount,discounted:finalSubtotal,vipDiscount:discount}=displayOrderTotals(data),isVip=memberTotalSpent>=10000;document.querySelector('#checkout-items').innerHTML=data.map(x=>`<div class="checkout-item"><span>${esc(x.product.name)}${canPreorder(x.product)?" · 預購":""}・${esc(x.size)} / ${esc(x.color)} × ${x.qty}</span><strong>${money(x.product.price*x.qty)}</strong></div>`).join('');document.querySelector('#coupon-code').value=appliedCoupon?.code||'';document.querySelector('#coupon-remove').hidden=!appliedCoupon;document.querySelector('#coupon-message').textContent=appliedCoupon?`已套用 ${appliedCoupon.code}，優惠碼折抵 ${money(couponDiscount)}。`:'';document.querySelector('#checkout-totals').innerHTML=`<div class="checkout-item"><span>商品小計</span><strong>${money(subtotal)}</strong></div>${isVip?`<div class="checkout-item vip-discount"><span>VIP 95 折</span><strong>− ${money(discount)}</strong></div>`:`<p class="vip-member-note">目前累積消費 ${money(memberTotalSpent)}；再消費 ${money(Math.max(0,10000-memberTotalSpent))} 成為 VIP，享 95 折。</p>`}${appliedCoupon?`<div class="checkout-item coupon-discount"><span>優惠碼 ${esc(appliedCoupon.code)}</span><strong>− ${money(couponDiscount)}</strong></div>`:''}<div class="checkout-item"><span>折扣後小計</span><strong>${money(finalSubtotal)}</strong></div><div class="checkout-item"><span>超商運費</span><strong>${shipping?money(shipping):'免運'}</strong></div><p class="shipping-hint">${finalSubtotal>=settings.freeShipping?`已達 ${money(settings.freeShipping)} 免運門檻。`:`免運門檻 ${money(settings.freeShipping)}，還差 ${money(settings.freeShipping-finalSubtotal)}。`}</p><div class="checkout-item checkout-grand"><span>總金額</span><strong>${money(total)}</strong></div>`;document.querySelector('#checkout-total').textContent=money(total)}
if(!IS_ADMIN_PAGE){
document.querySelector('#cart-open').onclick=openCart;document.querySelector('#mobile-cart-open').onclick=()=>{document.querySelectorAll('.mobile-nav .active').forEach(el=>el.classList.remove('active'));document.querySelector('#mobile-cart-open').classList.add('active');openCart()};document.querySelector('#mobile-member-open').onclick=()=>{document.querySelectorAll('.mobile-nav .active').forEach(el=>el.classList.remove('active'));document.querySelector('#mobile-member-open').classList.add('active');openMemberArea()};document.querySelectorAll('.mobile-nav a').forEach(link=>link.addEventListener('click',()=>{document.querySelectorAll('.mobile-nav .active').forEach(el=>el.classList.remove('active'));link.classList.add('active')}));document.querySelector('.mobile-nav a[href="#home"]').classList.add('active');document.querySelectorAll('[data-close]').forEach(b=>b.onclick=closeModals);overlay.onclick=closeModals;document.querySelector('#search').oninput=renderProducts;document.querySelector('#menu-toggle').onclick=()=>setStoreMenu(!document.querySelector('#menu-panel').classList.contains('open'));document.querySelector('#menu-login').onclick=()=>document.querySelector('#auth-button').click();document.querySelector('#menu-member').onclick=()=>{document.querySelector('#menu-panel').classList.remove('open');openMemberArea()};document.querySelector('#top-search').onclick=()=>{document.querySelector('#search').focus();document.querySelector('#shop').scrollIntoView({behavior:'smooth'})};
function couponError(coupon,base){if(!coupon)return '優惠碼不存在。';if(coupon.ownerUid&&coupon.ownerUid!==currentUser?.uid)return '此優惠碼專屬其他會員。';if(!coupon.active)return '此優惠碼目前未啟用。';let expiresAt=coupon.expiresAt?.toDate?coupon.expiresAt.toDate():coupon.expiresAt?new Date(coupon.expiresAt):null;if(expiresAt&&expiresAt.getTime()<=Date.now())return '此優惠碼已過期。';if(base<Number(coupon.minSpend||0))return `未達此優惠碼最低消費 ${money(coupon.minSpend||0)}。`;if(coupon.usageLimit!=null&&Number(coupon.usedCount||0)>=Number(coupon.usageLimit))return '此優惠碼已達使用上限。';if(coupon.type==='percent'&&(!(Number(coupon.value)>0)||Number(coupon.value)>=100))return '此優惠碼折數設定無效。';if(coupon.type==='amount'&&(!(Number(coupon.value)>0)||!Number.isInteger(Number(coupon.value))))return '此優惠碼折抵金額設定無效。';let amount=coupon.type==='percent'?Math.round(base*(100-Number(coupon.value))/100):Number(coupon.value);if(!['percent','amount'].includes(coupon.type))return '此優惠碼折扣類型無效。';if(amount<=0)return '優惠碼折扣金額不足 1 元，無法套用。';if(amount>base)return '優惠碼折扣不可超過折扣後商品小計。';return ''}
document.querySelector('#coupon-apply').onclick=async()=>{const input=document.querySelector('#coupon-code'),message=document.querySelector('#coupon-message'),code=input.value.trim().toUpperCase();if(!code){message.textContent='請輸入優惠碼。';return}try{const coupon=await Store.getCoupon(code),subtotal=cartData().reduce((n,x)=>n+x.qty*x.product.price,0),vipDiscount=memberTotalSpent>=10000?Math.round(subtotal*0.05):0,error=couponError(coupon,subtotal-vipDiscount);if(error){message.textContent=error;appliedCoupon=null;renderCart();renderCheckoutSummary();message.textContent=error;return}appliedCoupon=coupon;renderCart();renderCheckoutSummary()}catch(error){message.textContent='優惠碼查詢失敗，請稍後再試。';console.error('優惠碼查詢錯誤',error)}};
document.querySelector('#coupon-remove').onclick=()=>{appliedCoupon=null;document.querySelector('#coupon-code').value='';document.querySelector('#coupon-message').textContent='已移除優惠碼。';renderCart();renderCheckoutSummary()};
new MutationObserver(()=>{document.querySelector('#drawer-coupon-message').textContent=document.querySelector('#coupon-message').textContent;document.querySelector('#drawer-coupon-code').value=document.querySelector('#coupon-code').value}).observe(document.querySelector('#coupon-message'),{childList:true,subtree:true,characterData:true});document.querySelector('#drawer-coupon-apply').onclick=()=>{document.querySelector('#coupon-code').value=document.querySelector('#drawer-coupon-code').value;document.querySelector('#coupon-apply').click()};
document.querySelector('#checkout-open').onclick=async()=>{
  const button=document.querySelector('#checkout-open');if(button.dataset.busy)return;
  button.dataset.busy='1';button.disabled=true;
  try{
    if(!await requireLogin())return;
    await Store.loadMember();
    const data=cartData();
    if(!data.length||data.some(x=>!isPublished(x.product))){alert('購物袋沒有可結帳的商品，請重新確認。');return}
    renderCheckoutSummary();
    document.querySelector('#cart-drawer').classList.remove('open');document.body.classList.remove('cart-open');
    document.querySelector('#checkout-modal').classList.add('open');setCheckoutPresentation(true);syncFloatingChrome();
  }catch(error){console.error('開啟結帳失敗',error);alert('無法開啟結帳，請稍後重試。')}
  finally{delete button.dataset.busy;button.disabled=!cartData().length;}
};
// 門市座標依品牌按需載入，定位僅在本機用於距離計算。
const storeDirectoryPromises=new Map();
function loadStoreDirectory(brand){
  const file=brand==='7-ELEVEN'?'stores-711.json':brand==='全家'?'stores-familymart.json':null;
  if(!file)return Promise.resolve([]);
  if(!storeDirectoryPromises.has(brand)){
    const pending=fetch('./data/'+file+'?v=verified-stores-v24').then(response=>{
      if(!response.ok)throw new Error('HTTP '+response.status);
      return response.json();
    }).then(data=>{
      if(data.brand!==brand||!Array.isArray(data.stores))throw Error('門市品牌資料格式錯誤');
      return data.stores.filter(s=>s.name&&s.address&&(brand==='全家'?s.name.startsWith('全家'):!s.name.startsWith('全家'))).map(s=>({...s,brand}));
    }).catch(error=>{storeDirectoryPromises.delete(brand);throw error});
    storeDirectoryPromises.set(brand,pending);
  }
  return storeDirectoryPromises.get(brand);
}
function distanceMeters(aLat,aLon,bLat,bLon){
  const rad=n=>n*Math.PI/180,dl=rad(bLat-aLat),dn=rad(bLon-aLon);
  const v=Math.sin(dl/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dn/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(v),Math.sqrt(1-v));
}
function displayDistance(m){return m<1000?Math.round(m)+' 公尺':(m/1000).toFixed(1)+' 公里'}
let storeSearchVersion=0,storeSearchStarted=false,selectedGpsStore="";
async function findNearbyStores(){
  const button=document.querySelector('#find-stores'),brand=document.querySelector('#store-brand').value,message=document.querySelector('#store-finder-message'),results=document.querySelector('#store-results');
  if(!brand){message.textContent='請先選擇 7-ELEVEN 或全家。';return}
  if(!navigator.geolocation){message.textContent='此瀏覽器不支援定位，請手動輸入門市名稱。';return}
  const version=++storeSearchVersion;storeSearchStarted=true;
  button.disabled=true;button.textContent='正在定位與搜尋…';message.textContent='請允許位置存取，正在尋找附近門市。';results.innerHTML='';
  try{
    const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:false,timeout:12000,maximumAge:0}));
    const {latitude,longitude}=position.coords,stores=await loadStoreDirectory(brand);
    if(version!==storeSearchVersion||document.querySelector('#store-brand').value!==brand)return;
    const list=stores.filter(store=>store.brand===brand&&Number.isFinite(store.lat)&&Number.isFinite(store.lon)&&store.lat>=21&&store.lat<=27&&store.lon>=117&&store.lon<=123&&store.coordinateStatus!=='review').map(store=>({...store,distance:distanceMeters(latitude,longitude,store.lat,store.lon)})).sort((a,b)=>a.distance-b.distance).slice(0,10);
    if(!list.length){message.textContent='此品牌目前沒有可用座標，請手動輸入門市名稱。';return}
    message.textContent='找到 '+list.length+' 家附近門市，選擇後可帶入名稱。';
    results.innerHTML=list.map((s,i)=>'<button type="button" class="store-result" data-store-index="'+i+'"><strong>'+esc(s.name)+'</strong><span>'+esc(s.address)+'</span><small>'+displayDistance(s.distance)+'</small></button>').join('');
    results.querySelectorAll('[data-store-index]').forEach(btn=>btn.onclick=()=>{
      const store=list[Number(btn.dataset.storeIndex)];
      selectedGpsStore=store.name+'｜'+store.address;
      document.querySelector('#store-name').value=selectedGpsStore;
      message.textContent='已選擇 '+store.name+'。門市名稱已帶入，可直接修改。';
      results.querySelectorAll('.store-result').forEach(x=>x.classList.remove('selected'));btn.classList.add('selected');
    });
  }catch(error){
    if(version!==storeSearchVersion)return;
    message.textContent=error.code===1?'定位權限遭拒絕，請允許位置存取，或手動輸入門市名稱。':error.code===3?'定位逾時，請重試或手動輸入門市名稱。':error.code===2?'無法取得目前位置，請重試或手動輸入門市名稱。':'門市資料載入失敗，請重試或手動輸入門市名稱。';
    console.warn('附近門市搜尋失敗',error);
  }finally{if(version===storeSearchVersion){button.disabled=false;button.textContent='使用目前位置找附近門市'}}
}
document.querySelector('#find-stores').onclick=findNearbyStores;
document.querySelector('#store-brand').onchange=()=>{
  ++storeSearchVersion;
  document.querySelector('#store-results').innerHTML='';
  document.querySelector('#store-finder-message').textContent='品牌已切換。';
  const input=document.querySelector('#store-name'),button=document.querySelector('#find-stores');
  if(selectedGpsStore&&input.value===selectedGpsStore)input.value='';
  selectedGpsStore='';button.disabled=false;button.textContent='使用目前位置找附近門市';
  if(storeSearchStarted&&document.querySelector('#store-brand').value)void findNearbyStores();
};
// 門市名稱輸入依目前品牌提供建議，定位功能可獨立使用。
if(!document.body.classList.contains('admin-page')){
  const input=document.querySelector('#store-name'),brand=document.querySelector('#store-brand');
  if(input&&brand){
    const list=document.createElement('div');list.className='store-name-suggestions';list.hidden=true;input.parentElement.after(list);let request=0;
    const normalize=text=>String(text||'').normalize('NFKC').toLowerCase().replaceAll('臺','台').replace(/\s/g,'');
    const update=async()=>{const version=++request,selected=brand.value,term=normalize(input.value);list.replaceChildren();list.hidden=true;if(!selected)return;
      try{const stores=await loadStoreDirectory(selected);if(version!==request||selected!==brand.value)return;
        const matches=stores.filter(s=>s.brand===selected&&(!term||normalize(s.name+' '+s.address).includes(term))).slice(0,10);
        for(const store of matches){const button=document.createElement('button');button.type='button';button.textContent=store.name+'｜'+store.address;button.onclick=()=>{input.value=store.name+'｜'+store.address;selectedGpsStore=input.value;list.hidden=true};list.append(button)}list.hidden=!matches.length;
      }catch(error){console.warn('門市建議載入失敗',error)}
    };
    input.addEventListener('input',update);input.addEventListener('focus',update);brand.addEventListener('change',()=>void update());
    document.querySelector('#checkout-modal')?.addEventListener('click',event=>{if(!list.contains(event.target)&&event.target!==input)list.hidden=true});
  }
}
function showOrderConfirmation(order,form){
  closeModals();
  const modal=document.querySelector('#result-modal');
  modal.innerHTML=`<button class="close modal-close" data-close aria-label="關閉">×</button><p class="eyebrow">ORDER RECEIVED</p><h2>訂單已成立</h2><p>訂單編號</p><strong class="order-number">${esc(order.id)}</strong><h3>商品明細</h3>${orderLines(order)}<div class="checkout-item"><span>商品小計</span><strong>${money(order.subtotal)}</strong></div>${order.discount?`<div class="checkout-item vip-discount"><span>VIP 95 折</span><strong>− ${money(order.discount)}</strong></div>`:''}${order.couponCode?`<div class="checkout-item coupon-discount"><span>優惠碼 ${esc(order.couponCode)}</span><strong>− ${money(order.couponDiscount||0)}</strong></div>`:''}<div class="checkout-item"><span>運費</span><strong>${order.shipping?money(order.shipping):'免運'}</strong></div>${order.pointsRedeemed?`<div class="checkout-item"><span>點數折抵</span><strong>− ${money(order.pointsRedeemed)}</strong></div>`:""}<div class="checkout-item checkout-grand"><span>應付金額</span><strong>${money(order.total)}</strong></div><p>超商別：${esc(order.customer.storeBrand)}<br>取貨門市：${esc(order.customer.store)}</p><div class="remit-details"><p>匯款銀行<strong>${esc(settings.bank||'')}（${esc(settings.bankCode||'')}）</strong></p><p>帳號<strong>${esc(settings.account||'')}</strong></p><p>戶名<strong>${esc(settings.holder||'')}</strong></p></div><p>請於 3 日內完成匯款，<strong>匯款備註請填訂單編號 ${esc(order.id)}</strong>，方便人工對帳。匯款後可直接回報。</p><button class="button light full" id="confirm-report-payment">我已匯款</button><button class="button full" id="result-done">完成</button>`;
  modal.classList.add('open');
  showOverlay();
  modal.querySelectorAll('[data-close]').forEach(button=>button.onclick=closeModals);
  modal.querySelector('#confirm-report-payment').onclick=()=>{form.reset();document.querySelector('#store-results').innerHTML='';document.querySelector('#store-finder-message').textContent='';openPaymentReport(order)};
  modal.querySelector('#result-done').onclick=()=>{closeModals();form.reset();document.querySelector('#store-results').innerHTML='';document.querySelector('#store-finder-message').textContent='';renderCart()};
}
document.querySelector('#checkout-form').onsubmit=async e=>{
  e.preventDefault();
  let form=e.target,phone=form.elements.phone;
  if(!/^09\d{8}$/.test(phone.value.trim())){phone.setCustomValidity('請輸入台灣手機號碼格式，例如 0912345678。');phone.reportValidity();return}
  phone.setCustomValidity('');
  let data=cartData();
  if(!data.length||data.some(x=>!isPublished(x.product))){alert('購物袋包含尚未上架商品，請移除後再結帳。');return}
  if(checkoutPriceSignature!==cartPriceSignature(data)){renderCheckoutSummary();alert('商品價格已變更，請確認最新金額後再送出。');return}
  const f=new FormData(form),customer=Object.fromEntries(f);
  let order;
   try{order=await Store.placeOrder(data.map(x=>({productId:x.productId,name:x.product.name,size:x.size,color:x.color,qty:x.qty,price:x.product.price})),customer)}catch(error){alert(`訂單未建立：${error.message||error}`);await refreshStoreData();if(document.querySelector('#checkout-modal')?.classList.contains('open'))renderCheckoutSummary();return}
   void notifyLineOrder(order.id,'created');
   void sendOrderEmail(order.id,'created');
  cart=[];appliedCoupon=null;selectedPoints=0;Store.saveCart(cart);renderCart();
  showOrderConfirmation(order,form);
  void Store.loadProducts().then(()=>renderProducts()).catch(error=>{console.error('商品庫存重新載入失敗',error);renderProducts()});
};
for(const field of [document.querySelector('#checkout-form').elements.phone])field.addEventListener('input',()=>field.setCustomValidity(''));
}
function updateAuthUI(){const state=document.querySelector('#auth-state'),button=document.querySelector('#auth-button'),adminLink=document.querySelector('#admin-link');if(state)state.textContent=currentUser?(isAdminUser?'管理員已登入':currentUser.displayName||currentUser.email||'會員'): '未登入';if(button)button.textContent=currentUser?'登出':'Google 登入';if(adminLink)adminLink.hidden=!isAdminUser;for(const id of ['#menu-line-login','#menu-facebook-login']){const item=document.querySelector(id);if(item)item.hidden=!!currentUser||(id==='#menu-facebook-login'&&!FACEBOOK_LOGIN_ENABLED)}}
function googleLoginError(error){return 'Google 登入失敗：'+(error.code==='auth/unauthorized-domain'?'此網址尚未加入 Firebase Authentication 授權網域。':error.message)}
async function signInGoogle(){try{const credential=await signInWithPopup(auth,googleProvider);currentUser=credential.user;isAdminUser=isAdminEmail(currentUser.email);updateAuthUI();if(IS_ADMIN_PAGE){if(isAdminUser)await openAdminDashboard();else showAdminAccess('forbidden')}else await refreshStoreData();return true}catch(error){if(['auth/popup-blocked','auth/cancelled-popup-request','auth/popup-closed-by-user'].includes(error.code)){try{await signInWithRedirect(auth,googleProvider);return false}catch(redirectError){alert(googleLoginError(redirectError));return false}}alert(googleLoginError(error));return false}}
async function requireLogin(){if(currentUser)return true;alert('請先以 Google 登入，才能結帳或查詢訂單。');return signInGoogle()}
async function requireAdmin(){if(!await requireLogin())return false;if(!isAdminUser){alert('目前登入帳號不是管理員，請改用 Firebase 專案支援電子郵件對應的 Google 帳號。');return false}return true}
async function refreshStoreData(){
  const loading=Store.loadProducts();renderProducts();
  try{await loading}catch(error){renderProducts();throw error}
  renderFilters();renderProducts();
  try{await Store.loadSettings();await Store.loadMember();await Store.loadFavorites();memberProfile=await Store.profile()}catch(error){console.warn('商店設定或會員資料載入失敗',error)}
if(memberProfile&&Number(memberProfile.birthdayMonth)===taipeiYearMonth().month){try{await Store.ensureBirthdayCoupon(memberProfile.birthdayMonth)}catch(error){console.error('生日優惠碼建立失敗',error)}}renderFilters();renderProducts();renderCart();renderLineLink();renderHero();if(!deepLinkHandled&&location.hash.startsWith('#product-')){deepLinkHandled=true;showProduct(decodeURIComponent(location.hash.slice(9)))}}
onAuthStateChanged(auth,user=>{
  if(orderNotificationsUnsubscribe){orderNotificationsUnsubscribe();orderNotificationsUnsubscribe=null}
  if(currentUser?.uid!==user?.uid)appliedCoupon=null;
  currentUser=user;
  isAdminUser=!!user&&isAdminEmail(user.email);
  updateAuthUI();
  if(!IS_ADMIN_PAGE&&location.hash==='#account')void openMemberArea();
  const adminSection=document.querySelector('#admin');
  if(IS_ADMIN_PAGE){
    if(isAdminUser)openAdminDashboard();
    else showAdminAccess(currentUser?'forbidden':'login');
    return;
  }
  if(!isAdminUser){clearAdminPanels();if(adminSection?.classList.contains('open'))showAdminAccess(currentUser?'forbidden':'login')}
  refreshStoreData().then(async()=>{
    if(currentUser){await checkOrderStatusChanges();watchOrderStatusChanges()}
    if(isAdminUser&&adminSection?.classList.contains('open')&&!document.querySelector('#admin-access')?.hidden)await openAdminDashboard()
  }).catch(error=>{
    console.error('Firestore 商店資料載入失敗',error);
    renderFilters();renderProducts();
    // 商品載入錯誤由商品區顯示，其他資料錯誤不覆蓋商品。
  })
});
// Redirect 登入成功後由上方 auth 狀態監聽器更新畫面並載入商品與管理員資料。
getRedirectResult(auth).catch(error=>alert(googleLoginError(error)));
document.querySelector('#auth-button')?.addEventListener('click',async()=>{if(currentUser){try{await signOut(auth)}catch(error){alert('登出失敗：'+error.message)}}else await signInGoogle()});

function closeAdminPanel(){const admin=document.querySelector('#admin'),gate=document.querySelector('#admin-access'),content=document.querySelector('#admin-content');admin?.classList.remove('open','access-gate-open');document.body.classList.remove('admin-open');admin?.style.removeProperty('background');admin?.style.removeProperty('pointer-events');admin?.querySelector('#admin-close')?.style.removeProperty('visibility');if(gate){gate.hidden=true;gate.classList.add('hidden')}if(content)content.hidden=true;document.querySelector('#overlay')?.classList.remove('show');syncFloatingChrome()}
document.querySelector('#admin-close')?.addEventListener('click',closeAdminPanel);
document.querySelector('#admin')?.addEventListener('click',event=>{if(event.target===event.currentTarget&&!IS_ADMIN_PAGE)closeAdminPanel()});
document.querySelectorAll('.admin-tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('.admin-tabs button').forEach(x=>x.classList.remove('active'));b.classList.add('active');document.querySelectorAll('.admin-panel').forEach(x=>x.classList.add('hidden'));document.querySelector('#'+b.dataset.tab).classList.remove('hidden')});
async function renderAdmin(){
  if(!currentUser||!isAdminEmail(currentUser.email))throw new Error('只有管理員可以載入後台資料。');isAdminUser=true;
  const showPanelError=(selector,label,error)=>{const panel=document.querySelector(selector);if(panel)panel.innerHTML=`<h2>${label}載入失敗</h2><p class="status">${esc(error?.message||'請檢查網路與 Firestore Rules。')}</p>`;console.error(`${label}載入失敗`,error)};
  let productLoadError=null;
  try{await Store.loadProducts(true)}catch(error){productLoadError=error;products=[];showPanelError('#admin-products','商品管理',error)}
  let settingsLoadError=null;
  try{await Store.loadSettings()}catch(error){settingsLoadError=error;showPanelError('#admin-settings','商店設定',error)}
  if(!productLoadError){
    document.querySelector('#admin-products').innerHTML=`<h2>商品與庫存</h2><button id="new-product">＋ 新增商品</button>${products.map(p=>`<div class="admin-row"><div><strong>${esc(p.name)}</strong><small>${p.status==='draft'?'草稿・未上架':'已上架'}　${money(p.price)}　｜　${p.sizes.map(s=>`${s}:${p.colors.reduce((n,c)=>n+(p.stock[`${s}-${c}`]||0),0)}`).join(' / ')}</small></div><div class="admin-actions"><button data-edit="${p.id}">編輯</button><button data-publish="${p.id}">${p.status==='draft'?'上架':'下架'}</button></div></div>`).join('')}<div id="product-editor"></div>`;
    document.querySelector('#new-product').onclick=()=>editProduct();
    document.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editProduct(b.dataset.edit));
    document.querySelectorAll('[data-publish]').forEach(b=>b.onclick=async()=>{let p=products.find(x=>x.id===b.dataset.publish);p.status=isPublished(p)?'draft':'published';try{await Store.saveProduct(p);await renderAdmin()}catch(error){alert('商品更新失敗：'+error.message)}});
  }
  const panels=[
    ['#admin-orders','訂單管理',renderOrders],
    ['#admin-coupons','優惠碼',renderCoupons],
    ['#admin-reviews','評價',renderReviewsAdmin],
    ['#admin-shows','買家秀',renderShowsAdmin],
    ['#admin-abandoned','棄單提醒',renderAbandonedAdmin],
    ['#admin-returns','退換貨',renderReturnsAdmin],
    ['#admin-notifications','補貨通知',renderRestockAdmin],
    ['#admin-subscribers','新品訂閱',renderSubscribersAdmin],
    ['#admin-members','會員資料',renderMembersAdmin]
  ];
  await Promise.all(panels.map(async([selector,label,render])=>{try{await render()}catch(error){showPanelError(selector,label,error)}}));
  if(!settingsLoadError){try{renderSettings()}catch(error){showPanelError('#admin-settings','商店設定',error)}}
  document.querySelectorAll('#admin-content .admin-panel').forEach(panel=>panel.classList.toggle('hidden',panel.id!=='admin-products'));document.querySelectorAll('#admin-content .admin-tabs button').forEach(button=>button.classList.toggle('active',button.dataset.tab==='admin-products'));
}
function editProduct(id){
  let p=products.find(x=>x.id===id)||{id:'p'+Date.now(),createdAt:serverTimestamp(),name:'',category:'上衣',price:0,imageUrl:'',status:'draft',description:'',sizes:['S','M','L'],colors:['黑色'],stock:{'S-黑色':0,'M-黑色':0,'L-黑色':0}};
  editing=p;
  document.querySelector('#product-editor').innerHTML=`<h2>${id?'編輯商品':'新增商品'}</h2><div class="admin-form"><label>名稱<input id="ep-name" value="${esc(p.name)}"></label><label>分類<input id="ep-cat" value="${esc(p.category)}"></label><label>原價<input id="ep-price" type="number" min="0" step="1" value="${p.price}"></label><label>預購模式<input id="ep-preorder" type="checkbox" ${p.preorderEnabled?"checked":""} ></label><label>預購價<input id="ep-preorder-price" type="number" min="1" step="1" value="${p.preorderPrice||""}"></label><label>預計出貨日<input id="ep-preorder-date" type="date" value="${esc(p.preorderShipDate||"")}"></label><label>特賣價（選填）<input id="ep-sale-price" type="number" min="1" step="1" value="${p.salePrice||''}"></label><label>特賣結束時間（台北）<input id="ep-sale-end" type="datetime-local" value="${saleInputValue(p.saleEndsAt)}"></label><label>圖片網址<input id="ep-image" type="url" value="${esc(p.imageUrl||'')}"></label><label>尺寸（逗號分隔）<input id="ep-sizes" value="${p.sizes.join(',')}"></label><label>顏色（逗號分隔）<input id="ep-colors" value="${p.colors.join(',')}"></label><label class="wide">商品描述<input id="ep-desc" value="${esc(p.description)}"></label><label class="wide">各規格庫存（尺寸:顏色:數量，逗號分隔）<input id="ep-stock" value="${Object.entries(p.stock||{}).map(([k,v])=>`${k.replace('-',':')}:${v}`).join(',')}"></label></div><button id="save-product">儲存商品</button>`;
  document.querySelector('#save-product').onclick=async()=>{const saleRaw=document.querySelector('#ep-sale-price').value,endRaw=document.querySelector('#ep-sale-end').value,sale=Number(saleRaw),end=endRaw?new Date(endRaw+'+08:00'):null,base=Number(document.querySelector('#ep-price').value);if((saleRaw||endRaw)&&(!Number.isInteger(sale)||sale<=0||sale>=base||!end||!Number.isFinite(end.getTime()))){alert('請填寫低於原價的正整數特賣價與有效結束時間，或將兩欄清空。');return}const preorder=document.querySelector("#ep-preorder").checked,preorderPrice=Number(document.querySelector("#ep-preorder-price").value),preorderShipDate=document.querySelector("#ep-preorder-date").value;if(preorder&&(!Number.isInteger(preorderPrice)||preorderPrice<=0||!preorderShipDate)){alert("請填寫預購價與預計出貨日。");return}p.preorderEnabled=preorder;p.preorderPrice=preorder?preorderPrice:null;p.preorderShipDate=preorder?preorderShipDate:null;p.salePrice=saleRaw?sale:null;p.saleEndsAt=end;p.name=document.querySelector('#ep-name').value.trim();p.category=document.querySelector('#ep-cat').value.trim()||'其他';p.price=Number(document.querySelector('#ep-price').value)||0;p.imageUrl=document.querySelector('#ep-image').value.trim();p.sizes=document.querySelector('#ep-sizes').value.split(',').map(x=>x.trim()).filter(Boolean);p.colors=document.querySelector('#ep-colors').value.split(',').map(x=>x.trim()).filter(Boolean);p.description=document.querySelector('#ep-desc').value;p.stock={};document.querySelector('#ep-stock').value.split(',').forEach(row=>{let [s,c,n]=row.trim().split(':');if(s&&c)p.stock[`${s}-${c}`]=Number(n)||0});try{await Store.saveProduct(p);await renderAdmin()}catch(error){alert('商品儲存失敗：'+error.message)}};
}
async function renderOrders(){
  const orders=await Store.orders(),statuses=['待匯款','待確認收款','已付款','備貨中','已出貨','已到貨','已完成','已取消'];
  document.querySelector('#admin-orders').innerHTML=`<h2>訂單列表（${orders.length}）</h2>${orders.length?orders.map(o=>{const reportedAt=o.paymentReportedAt;return `<div class="admin-row"><div><strong>${esc(o.id)}</strong><small>${esc(o.customer.name)}　${esc(o.customer.phone)}　｜　狀態：${esc(o.status)}　｜　應付 ${money(o.total)}${o.discount?`　｜　VIP 折扣 −${money(o.discount)}`:''}${o.couponCode?`　｜　優惠碼 ${esc(o.couponCode)} 折抵 −${money(o.couponDiscount||0)}`:''}</small><small>${o.items.map(i=>`${esc(i.name)} ${esc(i.size)}/${esc(i.color)} ×${i.qty}`).join('、')}<br>${pickupAdminDetails(o.customer)}　｜　${dateInTaipei(o.createdAt)}</small>${o.status==='待確認收款'||o.paymentReportedAt?`<small class="payment-report">帳號末六碼：${esc(o.payerAccountLast6||'—')}　｜　買家填寫匯款時間：${o.reportedTransferAt?dateTimeInTaipei(o.reportedTransferAt):'未提供'}　｜　回報送出時間：${reportedAt?dateTimeInTaipei(reportedAt):'—'}　｜　匯款金額 ${money(o.paymentAmount||0)}${o.paymentNote?`　｜　備註：${esc(o.paymentNote)}`:''}</small>`:''}</div><div class="admin-actions"><select data-status="${esc(o.id)}">${statuses.map(s=>`<option ${s===o.status?'selected':''}>${s}</option>`).join('')}</select><button type="button" data-apply-status="${esc(o.id)}">更新狀態</button>${o.status==='待確認收款'?`<button data-confirm-payment="${esc(o.id)}">確認收款</button><button data-return-payment="${esc(o.id)}">退回待付款</button>`:''}</div></div>`}).join(''):'<p class="status">目前尚無訂單。</p>'}`;
  document.querySelectorAll('[data-apply-status]').forEach(button=>button.onclick=async()=>{
    const select=Array.from(document.querySelectorAll('[data-status]')).find(el=>el.dataset.status===button.dataset.applyStatus);
    if(!select)return;
    button.disabled=true;
    try{await setOrderStatus(button.dataset.applyStatus,select.value)}finally{button.disabled=false}
  });
  document.querySelectorAll('[data-confirm-payment]').forEach(el=>el.onclick=()=>setOrderStatus(el.dataset.confirmPayment,'已付款'));
  document.querySelectorAll('[data-return-payment]').forEach(el=>el.onclick=()=>setOrderStatus(el.dataset.returnPayment,'待匯款'));
}
async function setOrderStatus(id,status){try{const order=await Store.updateOrderStatus(id,status);notifyOrderStatusEmail(order,status);await renderOrders()}catch(error){alert('訂單狀態更新失敗：'+error.message)}}
function couponDateInput(value){if(!value)return '';let date=value?.toDate?value.toDate():new Date(value);if(Number.isNaN(date.getTime()))return '';return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`}
async function renderCoupons(){const coupons=await Store.coupons(),target=document.querySelector('#admin-coupons'),editingCoupon=couponAdminEditing?coupons.find(c=>c.code===couponAdminEditing):null;target.innerHTML=`<h2>優惠碼管理</h2>${coupons.length?coupons.map(c=>`<div class="admin-row"><div><strong>${esc(c.code)}</strong><small>${c.type==='percent'?`百分比折扣 ${Number(c.value)} 折`:`固定折抵 ${money(c.value)}`}　｜　最低消費 ${money(c.minSpend||0)}　｜　${c.active?'啟用中':'已停用'}　｜　已使用 ${Number(c.usedCount)||0}${c.usageLimit==null?' 次':` / ${c.usageLimit} 次`}${c.expiresAt?`　｜　到期 ${couponDateInput(c.expiresAt)}`:''}</small></div><div class="admin-actions"><button data-coupon-edit="${esc(c.code)}">編輯</button><button data-coupon-toggle="${esc(c.code)}">${c.active?'停用':'啟用'}</button><button data-coupon-delete="${esc(c.code)}">刪除</button></div></div>`).join(''):'<p class="status">目前沒有優惠碼。</p>'}<h3>${editingCoupon?'編輯優惠碼':'新增優惠碼'}</h3>${!coupons.some(c=>c.code==='WELCOME10')?'<button type="button" id="create-welcome-coupon">建立 WELCOME10（9 折）</button>':''}<div class="admin-form"><label>優惠碼（統一大寫）<input id="coupon-admin-code" value="${esc(editingCoupon?.code||'')}" ${editingCoupon?'disabled':''}></label><label>折扣類型<select id="coupon-admin-type"><option value="percent" ${editingCoupon?.type==='percent'?'selected':''}>百分比折扣（90＝9 折）</option><option value="amount" ${editingCoupon?.type==='amount'?'selected':''}>固定金額折抵</option></select></label><label>折數（90＝9 折）或折抵金額<input id="coupon-admin-value" type="number" min="1" step="1" value="${editingCoupon?.value??''}"></label><label>最低消費（0＝不限）<input id="coupon-admin-min" type="number" min="0" step="1" value="${editingCoupon?.minSpend??0}"></label><label>到期日（不填＝不限）<input id="coupon-admin-expires" type="date" value="${couponDateInput(editingCoupon?.expiresAt)}"></label><label>總使用上限（不填＝不限）<input id="coupon-admin-limit" type="number" min="1" step="1" value="${editingCoupon?.usageLimit??''}"></label><label><input id="coupon-admin-active" type="checkbox" ${editingCoupon?.active===false?'':'checked'}> 啟用中</label></div><button id="coupon-admin-save">${editingCoupon?'儲存修改':'新增優惠碼'}</button>${editingCoupon?'<button id="coupon-admin-cancel">取消編輯</button>':''}`;
  document.querySelectorAll('[data-coupon-edit]').forEach(button=>button.onclick=()=>{couponAdminEditing=button.dataset.couponEdit;renderCoupons()});
  document.querySelectorAll('[data-coupon-toggle]').forEach(button=>button.onclick=async()=>{const coupon=coupons.find(c=>c.code===button.dataset.couponToggle),{code,...data}=coupon;try{await Store.saveCoupon(code,{...data,active:!coupon.active});await renderCoupons()}catch(error){alert('優惠碼狀態更新失敗：'+error.message)}});
  document.querySelectorAll('[data-coupon-delete]').forEach(button=>button.onclick=async()=>{if(!confirm(`確定刪除優惠碼 ${button.dataset.couponDelete}？`))return;try{await Store.deleteCoupon(button.dataset.couponDelete);if(couponAdminEditing===button.dataset.couponDelete)couponAdminEditing=null;await renderCoupons()}catch(error){alert('優惠碼刪除失敗：'+error.message)}});
  document.querySelector('#create-welcome-coupon')?.addEventListener('click',async event=>{const button=event.currentTarget;button.disabled=true;try{await runTransaction(db,async transaction=>{const ref=doc(db,'coupons','WELCOME10');if((await transaction.get(ref)).exists())throw Error('優惠碼已存在');transaction.set(ref,{type:'percent',value:90,minSpend:0,expiresAt:null,usageLimit:null,usedCount:0,active:true,createdAt:serverTimestamp(),lastOrderId:null})});await renderCoupons()}catch(error){alert('建立優惠碼失敗：'+error.message);button.disabled=false}});
  document.querySelector('#coupon-admin-save').onclick=async()=>{const code=(editingCoupon?.code||document.querySelector('#coupon-admin-code').value).trim().toUpperCase(),type=document.querySelector('#coupon-admin-type').value,value=Number(document.querySelector('#coupon-admin-value').value),minSpend=Number(document.querySelector('#coupon-admin-min').value),limitText=document.querySelector('#coupon-admin-limit').value,usageLimit=limitText===''?null:Number(limitText),expiresText=document.querySelector('#coupon-admin-expires').value,expiresAt=expiresText?new Date(`${expiresText}T23:59:59`):null;if(!/^[A-Z0-9_-]{2,40}$/.test(code)){alert('優惠碼請使用 2 至 40 位英數字、底線或連字號。');return}if(!Number.isInteger(value)||value<1||(type==='percent'&&value>=100)){alert(type==='percent'?'百分比折扣請輸入 1 至 99（90 代表 9 折）。':'固定折抵金額請輸入正整數。');return}if(!Number.isInteger(minSpend)||minSpend<0){alert('最低消費需為 0 或正整數。');return}if(usageLimit!==null&&(!Number.isInteger(usageLimit)||usageLimit<1)){alert('使用上限需為正整數，或留空不限。');return}const existing=coupons.find(c=>c.code===code);if(!editingCoupon&&existing){alert('此優惠碼已存在。');return}const coupon={type,value,minSpend,expiresAt,usageLimit,usedCount:Number(existing?.usedCount)||0,active:document.querySelector('#coupon-admin-active').checked,createdAt:existing?.createdAt||serverTimestamp(),lastOrderId:existing?.lastOrderId||null,...(existing?.ownerUid?{ownerUid:existing.ownerUid,birthdayYear:existing.birthdayYear}:{})};try{await Store.saveCoupon(code,coupon);couponAdminEditing=null;await renderCoupons()}catch(error){alert('優惠碼儲存失敗：'+error.message)}};
  document.querySelector('#coupon-admin-cancel')?.addEventListener('click',()=>{couponAdminEditing=null;renderCoupons()});
}
// 後台照片使用縮圖，點擊後以獨立視窗檢視。
function adminPhotoPreview(src,alt){return '<button type="button" class="admin-photo-preview" aria-label="放大'+esc(alt)+'"><img src="'+esc(src)+'" alt="'+esc(alt)+'" loading="lazy"></button>'}
if(IS_ADMIN_PAGE)document.addEventListener('click',event=>{
  const preview=event.target.closest('.admin-photo-preview');if(!preview)return;
  let dialog=document.querySelector('#admin-photo-dialog');
  if(!dialog){dialog=document.createElement('dialog');dialog.id='admin-photo-dialog';dialog.className='admin-photo-dialog';
    dialog.innerHTML='<button type="button" class="admin-photo-close" aria-label="關閉照片">×</button><img alt="照片放大檢視">';
    document.body.append(dialog);dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});}
  dialog.querySelector('img').src=preview.querySelector('img').src;dialog.showModal();
});
async function renderReviewsAdmin(){const reviews=await Store.allReviews(),target=document.querySelector('#admin-reviews');target.innerHTML=`<h2>買家評價（${reviews.length}）</h2>${reviews.length?reviews.map(review=>`<div class="admin-row"><div><strong>${esc(products.find(product=>product.id===review.productId)?.name||review.productId)}　${'★'.repeat(review.stars)}</strong><small>訂單 ${esc(review.orderId)}　｜　會員 ${esc(review.uid)}　｜　${review.visible?'顯示中':'已隱藏'}</small><p>${esc(review.body)}</p>${review.photo?`${adminPhotoPreview(review.photo,'評價照片')}`:''}</div><button data-review-toggle="${esc(review.id)}">${review.visible?'隱藏':'恢復顯示'}</button></div>`).join(''):'<p class="status">目前沒有評價。</p>'}`;target.querySelectorAll('[data-review-toggle]').forEach(button=>button.onclick=async()=>{const review=reviews.find(item=>item.id===button.dataset.reviewToggle);try{await Store.hideReview(review.id,!review.visible);await renderReviewsAdmin()}catch(error){alert('評價狀態更新失敗：'+error.message)}})}
async function renderRestockAdmin(){const rows=await Store.stockNotifications(),target=document.querySelector('#admin-notifications');target.innerHTML=`<h2>補貨通知名單（${rows.length}）</h2>${rows.length?rows.map(row=>`<div class="admin-row"><div><strong>${esc(products.find(product=>product.id===row.productId)?.name||row.productId)}</strong><small>${esc(row.email)}　｜　會員 ${esc(row.uid)}　｜　${dateTimeInTaipei(row.createdAt)}</small></div></div>`).join(''):'<p class="status">目前沒有補貨通知登記。</p>'}`}
async function renderSubscribersAdmin(){const rows=await Store.subscriptions(),target=document.querySelector('#admin-subscribers');target.innerHTML=`<h2>新品通知訂閱（${rows.length}）</h2><button id="export-subscribers">匯出 CSV</button>${rows.length?rows.map(row=>`<div class="admin-row"><div><strong>${esc(row.email)}</strong><small>會員 ${esc(row.uid)}　｜　訂閱更新 ${row.updatedAt?dateTimeInTaipei(row.updatedAt):'—'}</small></div></div>`).join(''):'<p class="status">目前沒有訂閱者。</p>'}`;target.querySelector('#export-subscribers').onclick=()=>{const csv='\uFEFFEmail,UID\r\n'+rows.map(row=>`"${String(row.email||'').replaceAll('"','""')}","${String(row.uid||'').replaceAll('"','""')}"`).join('\r\n'),url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})),anchor=document.createElement('a');anchor.href=url;anchor.download='stardust-subscribers.csv';anchor.click();URL.revokeObjectURL(url)} }
async function renderMembersAdmin(){const [profiles,favorites]=await Promise.all([Store.memberProfiles(),Store.allFavorites()]),target=document.querySelector('#admin-members'),counts=new Map();for(const favorite of favorites)counts.set(favorite.uid,(counts.get(favorite.uid)||0)+1);target.innerHTML=`<h2>會員資料（${profiles.length}）</h2>${profiles.length?profiles.map(profile=>`<div class="admin-row"><div><strong>${esc(profile.id)}</strong><small>生日 ${profile.birthdayMonth} 月 ${profile.birthdayDay} 日　｜　收藏 ${counts.get(profile.id)||0} 項</small></div></div>`).join(''):'<p class="status">目前沒有會員資料。</p>'}`}
function renderSettings(){
  document.querySelector('#admin-settings').innerHTML=`<h2>商店設定</h2><div class="admin-form"><label>匯款銀行<input id="set-bank" value="${esc(settings.bank||'')}"></label><label>銀行代碼<input id="set-code" value="${esc(settings.bankCode||'')}"></label><label>匯款帳號<input id="set-account" value="${esc(settings.account||'')}"></label><label>戶名<input id="set-holder" value="${esc(settings.holder||'')}"></label><label>超商運費<input id="set-shipping" type="number" value="${settings.shipping??''}"></label><label>每 NT$100 累積點數<input id="set-points-rate" type="number" min="0" max="100" step="1" value="${settings.pointsPer100??0}"></label><label>免運門檻<input id="set-free" type="number" value="${settings.freeShipping??''}"></label><label>客服 LINE 顯示名稱<input id="set-line" value="${esc(settings.line||'')}"></label><label>客服 LINE 連結<input id="set-line-url" type="url" value="${esc(settings.lineUrl&&settings.lineUrl!=='https://line.me/'?settings.lineUrl:'https://lin.ee/6Xiu3WY')}"></label><label class="wide">首頁標題<input id="set-hero-title" value="${esc(settings.heroTitle||'')}"></label><label class="wide">首頁副標題<input id="set-hero-subtitle" value="${esc(settings.heroSubtitle||'')}"></label><label class="wide">首頁大圖網址（留空顯示星心漸層）<input id="set-hero-image" type="url" value="${esc(settings.heroImage||'')}"></label><label class="wide">購物說明（每行一段）<textarea id="set-shopping-info" rows="8">${esc(settings.shoppingInfo||'')}</textarea></label></div><button id="save-settings">儲存設定</button>`;
  document.querySelector('#save-settings').onclick=async()=>{const rate=Number(document.querySelector("#set-points-rate").value);if(!Number.isInteger(rate)||rate<0||rate>100){alert("點數比例需為 0 至 100 的整數。");return}settings={...settings,pointsPer100:rate,bank:document.querySelector('#set-bank').value,bankCode:document.querySelector('#set-code').value,account:document.querySelector('#set-account').value,holder:document.querySelector('#set-holder').value,shipping:Number(document.querySelector('#set-shipping').value)||0,freeShipping:Number(document.querySelector('#set-free').value)||0,line:document.querySelector('#set-line').value,lineUrl:document.querySelector('#set-line-url').value.trim(),shoppingInfo:document.querySelector('#set-shopping-info').value,heroTitle:document.querySelector('#set-hero-title').value,heroSubtitle:document.querySelector('#set-hero-subtitle').value,heroImage:document.querySelector('#set-hero-image').value.trim()};try{await Store.saveSettings(settings);renderCart();renderLineLink();renderHero();alert('設定已儲存')}catch(error){alert('設定儲存失敗：'+error.message)}};
}
async function bindLookup(){
  document.querySelector('#lookup-form').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target),target=document.querySelector('#lookup-result');
    try{const order=(await Store.orders()).find(x=>x.id===f.get('id').trim()&&x.customer.phone===f.get('phone').trim());if(!order){target.innerHTML='<div class="lookup-result">找不到符合的訂單，請確認訂單編號與電話。</div>';return}await renderFoundOrder(order,target,f.get('phone').trim())}catch(error){target.innerHTML=`<div class="lookup-result">訂單查詢失敗：${esc(error.message)}</div>`}
  };
}
function openPaymentReport(order){openModal('<button class="close modal-close" data-close aria-label="關閉">×</button><p class="eyebrow">PAYMENT REPORT</p><h2>回報匯款</h2><div id="payment-report-content"></div>');const target=document.querySelector('#payment-report-content');renderFoundOrder(order,target,order.customer.phone).catch(error=>{target.textContent='無法顯示匯款表單：'+error.message;console.error(error)})}
async function renderFoundOrder(o,target,phone){
  const hasRemittance=['待匯款','待確認收款'].includes(o.status);
  target.innerHTML=`<div class="lookup-result"><strong>${esc(o.id)}</strong><p>訂單狀態：${esc(o.status)}　｜　訂購日期：${dateInTaipei(o.createdAt)}</p><h3>商品明細</h3>${orderLines(o)}<div class="checkout-item"><span>商品小計</span><strong>${money(o.subtotal)}</strong></div>${o.discount?`<div class="checkout-item vip-discount"><span>VIP 95 折</span><strong>− ${money(o.discount)}</strong></div>`:''}${o.couponCode?`<div class="checkout-item coupon-discount"><span>優惠碼 ${esc(o.couponCode)}</span><strong>− ${money(o.couponDiscount||0)}</strong></div>`:''}<div class="checkout-item"><span>運費</span><strong>${o.shipping?money(o.shipping):'免運'}</strong></div><div class="checkout-item checkout-grand"><span>應付金額</span><strong>${money(o.total)}</strong></div><p>超商別：${esc(o.customer.storeBrand||'超商')}<br>取貨門市：${esc(o.customer.store)}</p>${hasRemittance?`<div class="remit-details"><p>匯款銀行<strong>${esc(settings.bank)}（${esc(settings.bankCode)}）</strong></p><p>帳號<strong>${esc(settings.account)}</strong></p><p>戶名<strong>${esc(settings.holder)}</strong></p><p>應付金額<strong>${money(o.total)}</strong></p></div><p><strong>匯款備註請填訂單編號 ${esc(o.id)}</strong>。匯款後請回報末六碼與匯款金額。</p>`:''}${o.paymentReportedAt?`<p>匯款帳號末六碼：${esc(o.payerAccountLast6||'—')}<br>買家填寫匯款時間：${o.reportedTransferAt?dateTimeInTaipei(o.reportedTransferAt):'未提供'}<br>回報送出時間：${dateTimeInTaipei(o.paymentReportedAt)}　匯款金額：${money(o.paymentAmount||0)}${o.paymentNote?`<br>備註：${esc(o.paymentNote)}`:''}</p>`:''}${o.status==='待確認收款'?'<p>商店正在人工核對匯款，確認後會更新訂單狀態。</p>':''}${o.status==='待匯款'?`<form id="payment-report-form" novalidate><h3>我已匯款</h3><label>匯款帳號末六碼<input name="payerAccountLast6" required inputmode="numeric" maxlength="6" placeholder="6 位數字"></label><label>匯款日期與時間（選填）<input name="reportedTransferAt" type="datetime-local" step="1"></label><label>匯款金額<input name="paymentAmount" type="number" min="1" step="1" required></label><label>備註（選填）<textarea name="paymentNote" rows="2"></textarea></label><button class="button light full" type="submit">送出匯款回報</button></form>`:''}</div>`;
  const reportForm=document.querySelector('#payment-report-form');
  if(reportForm){reportForm.elements.reportedTransferAt.value=currentLocalDateTimeSeconds();reportForm.elements.paymentAmount.value=Number(o.total)||'';for(const field of [reportForm.elements.payerAccountLast6,reportForm.elements.paymentAmount])field.addEventListener('input',()=>field.setCustomValidity(''));reportForm.onsubmit=async event=>{event.preventDefault();const values=new FormData(reportForm),last6=values.get('payerAccountLast6').trim(),amount=Number(values.get('paymentAmount')),last6Input=reportForm.elements.payerAccountLast6;if(!/^\d{6}$/.test(last6)){last6Input.setCustomValidity('請輸入 6 位數字的匯款帳號末六碼。');last6Input.reportValidity();return}last6Input.setCustomValidity('');if(!Number.isFinite(amount)||amount<=0){reportForm.elements.paymentAmount.setCustomValidity('請輸入有效的匯款金額。');reportForm.elements.paymentAmount.reportValidity();return}const reportedTransferAt=values.get('reportedTransferAt')?new Date(values.get('reportedTransferAt')):null;const paymentNote=values.get('paymentNote').trim();try{await Store.reportPayment(o.id,{payerAccountLast6:last6,reportedTransferAt,paymentAmount:amount,paymentNote})}catch(error){alert('匯款回報失敗：'+error.message);return}showSiteNotice('匯款回報已送出。');document.querySelectorAll('[data-report-order]').forEach(button=>{if(button.dataset.reportOrder===o.id){const status=button.parentElement.querySelector('span');if(status)status.textContent='待確認收款　'+money(o.total);button.remove()}});let latest={...o,status:'待確認收款',payerAccountLast6:last6,reportedTransferAt,paymentAmount:amount,paymentNote};try{latest=(await Store.orders()).find(x=>x.id===o.id&&x.customer.phone===phone)||latest}catch(error){console.error('匯款回報後重新載入失敗',error)}await renderFoundOrder(latest,target,phone)}}
}
if(!IS_ADMIN_PAGE){document.querySelector('#lookup-open').onclick=async()=>{if(!await requireLogin())return;openModal('<button class="close modal-close" data-close>×</button><p class="eyebrow">ORDER LOOKUP</p><h2>查詢訂單</h2><form id="lookup-form"><label>訂單編號<input name="id" required></label><label>訂購電話<input name="phone" required inputmode="tel"></label><button class="button light full">查詢狀態 →</button></form><div id="lookup-result"></div>');await bindLookup()};
document.querySelector('#member-open').onclick=openMemberArea;document.querySelector('#info-open').onclick=openShoppingInfo;document.querySelector('#checkout-info-link').onclick=openShoppingInfo;
document.querySelector('#subscription-form').onsubmit=async event=>{event.preventDefault();const email=document.querySelector('#subscription-email').value.trim(),message=document.querySelector('#subscription-message');if(!await requireLogin()){message.textContent='請先登入後訂閱新品通知。';return}try{await Store.subscribe(email);message.textContent='已訂閱新品通知。'}catch(error){message.textContent='訂閱失敗：'+error.message}};
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&document.querySelector('#checkout-modal.open'))closeModals()});
const announcements=['✦ 滿 NT$2,000 免運 · VIP 95折 ✦','✦ 累積滿 NT$10,000 享 VIP 95折 ✦','✦ 生日優惠 9 折 ✦'];let announcementIndex=0;setInterval(()=>{announcementIndex=(announcementIndex+1)%announcements.length;const el=document.querySelector('#announcement-text');el.classList.add('fade');setTimeout(()=>{el.textContent=announcements[announcementIndex];el.classList.remove('fade')},220)},3800);renderFilters();renderProducts();renderCart();renderHero();}




function isJacketProduct(product){return product.id==='jacket'||/太空棉連帽外套|jacket/i.test(product.name||'')}
function colorSwatchClassLegacy2(color){return /黑|black|炭/i.test(String(color||''))?'chip-black':'chip-gray'}
function productImageUrlLegacy(product,color){if(isJacketProduct(product))return /黑|black|炭/i.test(String(color||product.colors?.[0]||''))?'assets/product-jacket-m.webp':'assets/product-jacket-f.webp';return product.imageUrl||'assets/product-tee.webp'}
function productImageLegacy2(product,className='product-photo',color=product.colors?.[0]){return '<img class="'+className+'" src="'+esc(productImageUrl(product,color))+'" alt="'+esc(product.name)+'" loading="lazy">'}
function renderProductsLegacy2(){
  if(!productsLoaded){
    const grid=document.querySelector('#products'),note=document.querySelector('#draft-note');
    note.textContent='';
    grid.innerHTML=productLoadError?'<div class="product-load-state" role="alert"><p>商品暫時無法載入，請稍後重試。</p><button type="button" class="button" id="retry-products">重試</button></div>':'<p class="loading-state" role="status">商品載入中…</p>';
    grid.querySelector('#retry-products')?.addEventListener('click',()=>{void refreshStoreData().catch(error=>console.error('商品載入失敗',error))});
    return;
  }
  renderProductsLegacy();if(catalogMode==='new'&&!creationTimes){document.querySelector('#products').innerHTML=creationError?'<p>新品排序載入失敗，請稍後重新開啟新品頁。</p>':'<p>新品載入中…</p>';return}const grid=document.querySelector('#products');for(const card of grid.querySelectorAll('.product-card')){const product=products.find(item=>item.id===card.querySelector('[data-product]')?.dataset.product),dots=card.querySelector('.color-dots');if(!product||!dots)continue;dots.replaceChildren();for(const color of product.colors||[]){const swatch=document.createElement('button');swatch.type='button';swatch.className='card-color '+colorSwatchClass(color)+(color===(product.colors||[])[0]?' selected':'');swatch.title=color;swatch.setAttribute('aria-label',color);swatch.dataset.cardColor=product.id;swatch.dataset.color=color;swatch.onclick=event=>{event.stopPropagation();const image=card.querySelector('.product-photo');if(image)image.src=productImageUrl(product,color);dots.querySelectorAll('button').forEach(item=>item.classList.remove('selected'));swatch.classList.add('selected')};dots.append(swatch)}}}
function showProductOld(id){showProductLegacy(id);const product=products.find(item=>item.id===id),modal=document.querySelector('#result-modal');if(!product||!modal)return;const setImage=color=>{const image=productImageUrl(product,color);modal.querySelectorAll('.detail-photo img,.detail-thumbs img').forEach(item=>item.src=image)};setImage(product.colors?.[0]);modal.querySelectorAll('.color-chip').forEach((button,index)=>{const swatch=button.querySelector('i');if(swatch)swatch.className=colorSwatchClass(product.colors?.[index]);const original=button.onclick;button.onclick=event=>{original?.call(button,event);setImage(product.colors?.[index])}})}
async function openMemberAreaLoggedIn(){await openMemberAreaLegacy();const modal=document.querySelector('#result-modal'),page=document.querySelector('#member-page');if(!modal||!page)return;modal.querySelector('.modal-close')?.remove();page.replaceChildren(...Array.from(modal.childNodes));modal.classList.remove('open','product-page-modal');overlay.classList.remove('show');document.body.classList.remove('cart-open');document.querySelector('#home').hidden=true;document.querySelector('footer').hidden=true;page.classList.remove('hidden');document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('#mobile-member-open').classList.add('active');window.scrollTo(0,0)}
function returnToStoreOld(){const page=document.querySelector('#member-page');if(!page)return;page.classList.add('hidden');page.replaceChildren();document.querySelector('#home').hidden=false;document.querySelector('footer').hidden=false;document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('.mobile-nav a[href="#home"]').classList.add('active');window.scrollTo(0,0)}
document.querySelectorAll('.mobile-nav a').forEach(link=>link.addEventListener('click',()=>{if(link.hash==='#home'||link.hash==='#shop')returnToStore()}));
document.querySelectorAll('.topbar .brand,footer .brand').forEach(link=>link.addEventListener('click',returnToStore));

async function openMemberAreaCurrent(){const page=document.querySelector('#member-page');document.querySelector('#overlay').classList.remove('show');document.querySelector('#cart-drawer').classList.remove('open');document.body.classList.remove('cart-open');document.querySelectorAll('.modal.open').forEach(modal=>modal.classList.remove('open','product-page-modal'));document.querySelector('#home').hidden=true;document.querySelector('footer').hidden=true;page.classList.remove('hidden');document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('#mobile-member-open').classList.add('active');window.scrollTo(0,0);if(!currentUser){page.innerHTML='<div><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>登入後查看累積消費、VIP 進度、歷史訂單與收藏。</p><button id=member-page-login class="button light full">Google 登入</button></div>';page.querySelector('#member-page-login').onclick=async()=>{if(await signInGoogle()&&currentUser)await openMemberArea()};return}await openMemberAreaLoggedIn()}

function renderHeroLegacy3(){const title=document.querySelector('#hero-title'),subtitle=document.querySelector('#hero-subtitle'),art=document.querySelector('#hero-art'),hero=document.querySelector('.hero');title.textContent=settings.heroTitle||'星軌系列';subtitle.textContent=settings.heroSubtitle||'以星辰為軌 · 自成宇宙';const image=settings.heroImage||'assets/hero-light.webp',light=image.includes('hero-light.webp'),safe=String(image).replace(/["\\]/g,'');art.style.backgroundImage=(light?'linear-gradient(90deg,#ffffffef 0%,#ffffffc9 38%,#ffffff00 73%),':'linear-gradient(90deg,#070707c7 0%,#07070775 38%,#07070700 72%),')+'url("'+safe+'")';art.classList.add('hero-has-image');hero.classList.toggle('hero-light',light)}
function productKind(product){const text=String(product.id||'')+' '+String(product.name||'');if(/jacket|外套/i.test(text))return'jacket';if(/hoodie|連帽衛衣|帽T/i.test(text))return'hoodie';if(/tee|T\s*恤/i.test(text))return'tee';return'custom'}
function productImagePair(product){const kind=productKind(product);if(kind==='jacket')return['assets/product-jacket-m-light.webp','assets/product-jacket-f-light.webp'];if(kind==='hoodie')return['assets/product-hoodie-m.webp','assets/product-hoodie-f.webp'];if(kind==='tee')return['assets/product-tee-m.webp','assets/product-tee-f.webp'];if(product.imageUrl)return[product.imageUrl,product.imageUrl];return['assets/product-tee-m.webp','assets/product-tee-f.webp']}
function isMaleColorLegacy3(color){return /黑|black|炭|深空|午夜/i.test(String(color||''))}
function colorSwatchClassLegacy(color){return isMaleColor(color)?'chip-black':'chip-gray'}
function productImageUrl(product,color,variant){const pair=productImagePair(product),index=variant==='male'?0:variant==='female'?1:isMaleColor(color)?0:1;return pair[index]}
function productImage(product,className='product-photo',color){return '<img class="'+className+'" src="'+esc(productImageUrl(product,color,'male'))+'" alt="'+esc(product.name)+'" loading="lazy">'}
function renderProductsBeforePatch(){renderProductsLegacy2();for(const card of document.querySelectorAll('.product-card')){const product=products.find(item=>item.id===card.querySelector('[data-product]')?.dataset.product);if(!product)continue;const photo=card.querySelector('.product-photo'),pair=productImagePair(product);if(photo)photo.src=pair[0];const area=card.querySelector('.card-image');if(area&&!area.querySelector('.image-demo-tag')){const label=document.createElement('span');label.className='image-demo-tag';label.textContent='示意圖';area.append(label)}const dots=card.querySelector('.color-dots'),colors=product.colors||[],maleIndex=colors.findIndex(isMaleColor);if(dots)dots.querySelectorAll('button').forEach((button,index)=>{button.className='card-color '+colorSwatchClass(colors[index])+(index===(maleIndex>=0?maleIndex:0)?' selected':'');button.onclick=event=>{event.stopPropagation();if(photo)photo.src=productImageUrl(product,colors[index]);dots.querySelectorAll('button').forEach(item=>item.classList.remove('selected'));button.classList.add('selected')}})}}
function showProductOld3(id){showProductLegacy(id);const product=products.find(item=>item.id===id),modal=document.querySelector('#result-modal');if(!product||!modal)return;const pair=productImagePair(product),photo=modal.querySelector('.detail-photo');if(!photo)return;if(!photo.querySelector('.image-demo-tag')){const label=document.createElement('span');label.className='image-demo-tag detail-demo-tag';label.textContent='示意圖';photo.append(label)}const thumbs=Array.from(modal.querySelectorAll('[data-thumb]')),select=modal.querySelector('#pd-color'),label=modal.querySelector('#selected-color'),chips=Array.from(modal.querySelectorAll('[data-color-index]'));function setImage(index){const image=photo.querySelector('img');if(image)image.src=pair[index];thumbs.forEach((button,i)=>{button.hidden=i>1;button.classList.toggle('selected',i===index);if(i<2)button.querySelector('img').src=pair[i]});if(select&&product.colors?.length){select.selectedIndex=Math.min(index,product.colors.length-1);if(label)label.textContent=select.value;chips.forEach((button,i)=>button.classList.toggle('selected',i===select.selectedIndex))}const count=photo.querySelector('.photo-count');if(count)count.textContent=(index+1)+' / 2　⤢'}thumbs.forEach((button,index)=>{button.onclick=()=>setImage(index)});chips.forEach((button,index)=>{const swatch=button.querySelector('i');if(swatch)swatch.className=colorSwatchClass(product.colors?.[index]);const old=button.onclick;button.onclick=event=>{old?.call(button,event);setImage(isMaleColor(product.colors?.[index])?0:1)}});setImage(isMaleColor(product.colors?.[0])?0:1)}
function returnToStoreLegacy3(){document.querySelectorAll('.modal.open').forEach(modal=>modal.classList.remove('open','product-page-modal'));document.querySelector('#overlay').classList.remove('show');document.querySelector('#cart-drawer').classList.remove('open');document.body.classList.remove('cart-open');const page=document.querySelector('#member-page');page.classList.add('hidden');page.replaceChildren();document.querySelector('#home').hidden=false;document.querySelector('footer').hidden=false;document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('.mobile-nav a[href="#home"]').classList.add('active');window.scrollTo(0,0)}
async function openMemberAreaLegacy3(){const page=document.querySelector('#member-page');document.querySelectorAll('.modal.open').forEach(modal=>modal.classList.remove('open','product-page-modal'));document.querySelector('#overlay').classList.remove('show');document.querySelector('#cart-drawer').classList.remove('open');document.body.classList.remove('cart-open');document.querySelector('#home').hidden=true;document.querySelector('footer').hidden=true;page.classList.remove('hidden');document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('#mobile-member-open').classList.add('active');window.scrollTo(0,0);if(!currentUser){page.innerHTML='<div><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>登入後查看累積消費、VIP 進度、歷史訂單與收藏。</p><button id=member-page-login class="button light full">Google 登入</button></div>';page.querySelector('#member-page-login').onclick=async()=>{if(await signInGoogle()&&currentUser)await openMemberArea()};return}try{await openMemberAreaCurrent();if(!page.childElementCount)throw new Error('會員資料尚未載入。');if(currentUser&&!page.querySelector('#member-page-signout')){const logout=document.createElement('button');logout.id='member-page-signout';logout.className='button light full member-signout';logout.textContent='登出';page.append(logout);logout.onclick=async()=>{try{await signOut(auth);returnToStore()}catch(error){alert('登出失敗：'+error.message)}}}}catch(error){page.innerHTML='<div><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p class="member-load-error">會員資料暫時無法載入，請檢查網路後重試。</p><button id=member-page-retry class="button light full">重新載入</button></div>';page.querySelector('#member-page-retry').onclick=()=>openMemberArea()}}

// 公開站修正：只在商品本身讀取失敗時顯示商店資料警告。
const refreshStoreDataBeforePatch=refreshStoreData;
onAuthStateChanged(auth,()=>{});
function renderLineLink(){const link=document.querySelector('#line-float');if(!link)return;const configured=String(settings.lineUrl||'').trim();if(configured&&configured!=='https://line.me/'){link.href=configured;link.hidden=false}else{link.removeAttribute('href');link.hidden=true}}
function clearAdminPanels(){document.querySelectorAll('#admin .admin-panel').forEach(panel=>{panel.replaceChildren();panel.classList.add('hidden')});const content=document.querySelector('#admin-content');if(content)content.hidden=true}
function showAdminAccess(mode){const admin=document.querySelector('#admin'),gate=document.querySelector('#admin-access'),content=document.querySelector('#admin-content');if(!admin||!gate||!content)return;admin.classList.add('open','access-gate-open');document.body.classList.add('admin-open');admin.style.setProperty('background','transparent','important');admin.style.setProperty('pointer-events','none','important');syncFloatingChrome();clearAdminPanels();gate.classList.remove('hidden');gate.hidden=false;content.hidden=true;const isSignedIn=Boolean(currentUser),title=mode==='forbidden'?'目前帳號沒有管理員權限':'管理員登入',message=mode==='forbidden'?'請登出目前 Google 帳號，再使用管理員帳號登入。':'後台內容只會在管理員登入後載入。請使用管理員 Google 帳號繼續。';gate.innerHTML=`<div class="admin-access-card"><button type="button" id="admin-gate-x" class="admin-access-x" aria-label="關閉管理員面板">×</button><p class="eyebrow">ADMIN ACCESS</p><h1>${title}</h1><p>${message}</p>${isSignedIn?'<button type="button" id="admin-switch-account">登出目前帳號</button>':'<button type="button" id="admin-login-google">使用 Google 登入</button>'}<button type="button" id="admin-gate-close" class="admin-access-close">返回商店</button></div>`;gate.style.cssText="position:fixed;inset:0;z-index:2147483646;box-sizing:border-box;width:100%;height:100dvh;margin:0;padding:calc(env(safe-area-inset-top) + 12px) 12px calc(env(safe-area-inset-bottom) + 12px);display:flex;align-items:center;justify-content:center;overflow-y:auto;background:rgba(244,244,245,.96);pointer-events:auto";const accessCard=gate.querySelector(".admin-access-card");if(accessCard)accessCard.style.cssText="position:relative;z-index:2147483647;box-sizing:border-box;width:min(100%,520px);max-height:calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 24px);overflow:auto;margin:auto;padding:58px 22px 24px;border:1px solid #c5c7cd;border-radius:16px;background:#fff;color:#17181a;box-shadow:0 22px 70px #0007";accessCard?.querySelectorAll("h1,p").forEach(node=>node.style.setProperty("color",node.classList.contains("eyebrow")?"#55585f":"#17181a","important"));accessCard?.querySelectorAll("button").forEach(node=>{node.style.setProperty("color","#17181a","important");node.style.minHeight="46px"});const gateX=accessCard?.querySelector(".admin-access-x");if(gateX)gateX.style.cssText="position:absolute;top:12px;right:12px;z-index:2147483647;display:grid;place-items:center;width:42px;height:42px;min-width:42px;padding:0;margin:0;border:1px solid #aeb0b6;border-radius:50%;background:#f0f1f3;color:#111;font-size:27px;line-height:1;opacity:1;visibility:visible;pointer-events:auto";const headerClose=admin.querySelector("#admin-close");if(headerClose)headerClose.style.visibility="hidden";gate.onclick=event=>{if(event.target===gate){if(IS_ADMIN_PAGE)location.href='./index.html';else closeAdminPanel()}};gate.querySelector('#admin-gate-x')?.addEventListener('click',closeAdminPanel);gate.querySelector('#admin-login-google')?.addEventListener('click',()=>signInGoogle());gate.querySelector('#admin-switch-account')?.addEventListener('click',async()=>{try{await signOut(auth);showAdminAccess('login')}catch(error){alert('登出失敗：'+error.message)}});gate.querySelector('#admin-gate-close')?.addEventListener('click',()=>{if(IS_ADMIN_PAGE)location.href='./index.html';else closeAdminPanel()})}
async function openAdminDashboard(){
  const admin=document.querySelector('#admin'),gate=document.querySelector('#admin-access'),content=document.querySelector('#admin-content');
  if(!admin||!gate||!content)return;
  admin.classList.add('open');document.body.classList.add('admin-open');clearAdminPanels();
  isAdminUser=Boolean(currentUser&&isAdminEmail(currentUser.email));
  if(!currentUser){showAdminAccess('login');return}
  if(!isAdminUser){showAdminAccess('forbidden');return}
  gate.classList.remove('hidden');gate.hidden=false;
  gate.innerHTML='<div class="admin-access-card"><p class="eyebrow">ADMIN ACCESS</p><h1>載入管理資料</h1><p>正在讀取商品與後台內容…</p></div>';
  content.hidden=true;
  try{
    await renderAdmin();
    content.hidden=false;gate.hidden=true;gate.classList.add('hidden');
  }catch(error){
    console.error('後台資料載入失敗',error);
    clearAdminPanels();content.hidden=false;
    const panel=document.querySelector('#admin-products');
    if(panel){panel.classList.remove('hidden');panel.innerHTML=`<h2>後台資料載入失敗</h2><p class="status">無法讀取 Firestore 後台資料：${esc(error.message||'請檢查網路與安全規則。')}</p>`}
    gate.hidden=true;gate.classList.add('hidden');
  }
}
function syncFloatingChrome(){const page=document.querySelector('#member-page'),admin=document.querySelector('#admin'),hide=!!((page&&!page.hidden&&!page.classList.contains('hidden'))||document.querySelector('.modal.open')||document.querySelector('#overlay.show')||admin?.classList.contains('open'));for(const element of document.querySelectorAll('#line-float,.subscribe-form')){if(hide){element.style.setProperty('display','none','important');element.style.setProperty('visibility','hidden','important');element.style.setProperty('pointer-events','none','important')}else{element.style.removeProperty('display');element.style.removeProperty('visibility');element.style.removeProperty('pointer-events')}}}
function clearStoreNavigationOverlays(){setStoreMenu(false);document.querySelector('#overlay')?.classList.remove('show');document.querySelector('#cart-drawer')?.classList.remove('open');document.querySelectorAll('.modal.open').forEach(modal=>modal.classList.remove('open','product-page-modal'));document.body.classList.remove('cart-open','member-page-open');document.body.style.overflow=''}
function returnToStore(){const notifications=document.querySelector("#member-notifications-panel");if(notifications)notifications.hidden=true;clearStoreNavigationOverlays();const page=document.querySelector('#member-page');page?.classList.add('hidden');if(page)page.hidden=true;page?.replaceChildren();const home=document.querySelector('#home');if(home)home.hidden=false;const footer=document.querySelector('footer');if(footer)footer.hidden=false;document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('.mobile-nav a[href="#home"]')?.classList.add('active');syncFloatingChrome();window.scrollTo(0,0)}
async function openMemberAreaBase(){const page=document.querySelector('#member-page');clearStoreNavigationOverlays();document.body.classList.add('member-page-open');document.querySelector('#home').hidden=true;document.querySelector('footer').hidden=true;page.hidden=false;page.classList.remove('hidden');page.innerHTML='<div class="member-entry"><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>載入會員資料中…</p></div>';syncFloatingChrome();document.querySelectorAll('.mobile-nav .active').forEach(item=>item.classList.remove('active'));document.querySelector('#mobile-member-open')?.classList.add('active');window.scrollTo(0,0);if(!currentUser){page.innerHTML='<div class="member-entry"><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>登入後查看累積消費、VIP 進度、歷史訂單與收藏。</p><button id="member-page-login" class="button light full">Google 登入</button></div>';page.querySelector('#member-page-login').onclick=async()=>{if(await signInGoogle()&&currentUser)await openMemberArea()};return}try{await openMemberAreaCurrent();if(!page.childElementCount)throw new Error('會員資料尚未載入。');let logout=page.querySelector('#member-page-signout');if(!logout){logout=document.createElement('button');logout.id='member-page-signout';logout.type='button';logout.className='button light full member-signout';logout.textContent='登出';page.append(logout)}logout.onclick=async()=>{try{await signOut(auth);currentUser=null;isAdminUser=false;updateAuthUI();await openMemberArea()}catch(error){alert('登出失敗：'+error.message)}}}catch(error){page.innerHTML='<div class="member-entry"><p class="eyebrow">MEMBER ORBIT</p><h2>會員中心</h2><p>會員資料暫時無法載入，請檢查網路後重試。</p><button id="member-page-retry" class="button light full">重新載入</button></div>';page.querySelector('#member-page-retry').onclick=()=>openMemberArea()}}
function isMaleColor(color){return /黑|black|炭|午夜|midnight/i.test(String(color||''))}
function colorSwatchClass(color){return isMaleColor(color)?'chip-black':'chip-offwhite'}
function showProductBase(id){showProductLegacy(id);const product=products.find(item=>item.id===id),modal=document.querySelector('#result-modal');if(!product||!modal)return;const pair=productImagePair(product),photo=modal.querySelector('.detail-photo'),colors=product.colors||[],thumbs=Array.from(modal.querySelectorAll('[data-thumb]')),select=modal.querySelector('#pd-color'),selectedLabel=modal.querySelector('#selected-color'),chips=Array.from(modal.querySelectorAll('[data-color-index]')),maleIndex=colors.findIndex(isMaleColor),femaleIndex=colors.findIndex(color=>!isMaleColor(color));let shownIndex=0;if(!photo)return;modal.style.setProperty('background','#fff','important');modal.style.setProperty('color','#17181a','important');modal.querySelectorAll('.product-page [style]').forEach(node=>node.style.removeProperty('color'));let demo=photo.querySelector('.image-demo-tag');if(!demo){demo=document.createElement('span');demo.className='image-demo-tag detail-demo-tag';photo.append(demo)}demo.textContent='示意圖';Object.assign(demo.style,{display:'block',position:'absolute',left:'12px',right:'auto',bottom:'12px',zIndex:'8',padding:'5px 8px',background:'rgba(255,255,255,.94)',color:'#222',fontSize:'11px',fontWeight:'600'});function setImage(imageIndex,colorIndex){shownIndex=imageIndex;const image=photo.querySelector('img');if(image)image.src=pair[imageIndex];thumbs.forEach((button,index)=>{button.hidden=index>1;button.classList.toggle('selected',index===imageIndex);const thumb=button.querySelector('img');if(thumb&&index<2)thumb.src=pair[index]});const rawIndex=colorIndex??(imageIndex===0?(maleIndex>=0?maleIndex:0):(femaleIndex>=0?femaleIndex:Math.min(1,colors.length-1)));if(select&&colors.length){select.selectedIndex=Math.max(0,rawIndex);if(selectedLabel)selectedLabel.textContent=colors[rawIndex]||'';chips.forEach((chip,index)=>chip.classList.toggle('selected',index===rawIndex))}const count=photo.querySelector('.photo-count');if(count)count.textContent=(imageIndex+1)+' / 2　⤢'}thumbs.forEach((button,index)=>button.onclick=()=>setImage(index));chips.forEach((button,index)=>{const color=colors[index],swatch=button.querySelector('i'),small=button.querySelector('small');if(swatch)swatch.className=colorSwatchClass(color);if(small)small.textContent=color;button.setAttribute('aria-label',color);button.onclick=()=>setImage(isMaleColor(color)?0:1,index)});if(select)Array.from(select.options).forEach((option,index)=>{option.value=colors[index];option.textContent=colors[index]});setImage(maleIndex>=0?0:1,maleIndex>=0?maleIndex:(femaleIndex>=0?femaleIndex:0))}
// 商品卡圖片角落標籤固定壓在圖片上層，避免被圖檔覆蓋。

function renderProducts(){renderProductsBeforePatch();document.querySelectorAll('#products .card-image').forEach(area=>{const product=products.find(item=>item.id===area.dataset.product);if(!product)return;const colors=product.colors||[],card=area.closest('.product-card');card?.querySelector('.card-colors')?.replaceChildren(document.createTextNode(colors.join(' / ')));card?.querySelectorAll('.color-dots .card-color').forEach((swatch,index)=>{const label=colors[index]||'';swatch.className='card-color '+colorSwatchClass(colors[index])+(isMaleColor(colors[index])?' selected':'');swatch.title=label;swatch.setAttribute('aria-label',label)});let tag=area.querySelector('.image-demo-tag');if(!tag){tag=document.createElement('span');tag.className='image-demo-tag';tag.textContent='示意圖';area.append(tag)}Object.assign(tag.style,{display:'block',position:'absolute',right:'9px',bottom:'9px',zIndex:'12',padding:'4px 7px',background:'rgba(255,255,255,.96)',color:'#17181a',fontSize:'10px',fontWeight:'600',pointerEvents:'none',opacity:'1',visibility:'visible'});const vip=area.querySelector('.vip-card-tag');if(vip)Object.assign(vip.style,{display:'block',position:'absolute',left:'9px',bottom:'9px',zIndex:'11',padding:'5px 8px',background:'linear-gradient(135deg,#eceef1,#c4c6cc)',color:'#111',fontSize:'10px',fontWeight:'700',opacity:'1',visibility:'visible'});const quick=area.querySelector('.quick-plus');if(quick)Object.assign(quick.style,{position:'absolute',display:'grid',placeItems:'center',right:'10px',left:'auto',top:'auto',bottom:'42px',zIndex:'13',width:'36px',height:'36px',padding:'0',border:'1px solid #aeb0b7',borderRadius:'50%',background:'linear-gradient(135deg,#e4e5e8,#bfc1c7)',color:'#111',fontSize:'23px',lineHeight:'1',opacity:'1',visibility:'visible',pointerEvents:'auto'})})}
function renderHero(){const title=document.querySelector('#hero-title'),subtitle=document.querySelector('#hero-subtitle'),art=document.querySelector('#hero-art'),hero=document.querySelector('.hero');title.textContent=settings.heroTitle||'星軌系列';subtitle.textContent=settings.heroSubtitle||'以星辰為軌 · 自成宇宙';const image='assets/hero-light.webp';art.style.backgroundImage='linear-gradient(90deg,#ffffffef 0%,#ffffffc9 42%,#ffffff00 76%),url("'+image+'")';art.classList.add('hero-has-image');hero.classList.add('hero-light');['#hero-eyebrow','#hero-title','.hero-english','#hero-subtitle'].forEach(selector=>{const node=document.querySelector(selector);if(node)node.style.color='#242528'});const rule=hero.querySelector('.hero-rule');if(rule)rule.style.background='#73767c';const cta=hero.querySelector('.hero-cta');if(cta){cta.style.background='linear-gradient(125deg,#eef0f2,#bec0c6)';cta.style.color='#111'} }
// 導覽時同步收起選單、抽屜與遮罩，避免前一頁殘留狀態攔截點擊。
if(!IS_ADMIN_PAGE){document.querySelectorAll('.mobile-nav a').forEach(link=>link.addEventListener('click',()=>{clearStoreNavigationOverlays();if(link.hash==='#home'||link.hash==='#shop'||link.hash==='#story')returnToStore()}));document.querySelectorAll('#menu-panel a').forEach(link=>link.addEventListener('click',()=>{clearStoreNavigationOverlays();returnToStore()}));document.querySelector('#menu-member')?.addEventListener('click',()=>clearStoreNavigationOverlays())}
if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(error=>console.warn('Service Worker 註冊失敗',error)))}

// LINE 圖文選單與瀏覽器返回鍵共用網址導覽。
function applyStoreRoute(){
  const hash=location.hash||'#home';
  if(hash.startsWith('#product-')){const id=decodeURIComponent(hash.slice(9));if(products.some(p=>p.id===id&&isPublished(p)))showProduct(id);return}
  if(hash==='#account'){void openMemberArea();return}
  if(!['#new','#shop','#home','#story'].includes(hash))return;
  returnToStore();
  catalogMode=hash==='#new'?'new':'shop';
  category='全部';
  const search=document.querySelector('#search');if(search)search.value='';
  const heading=document.querySelector('#shop-heading');if(heading)heading.textContent=catalogMode==='new'?'新品':hash==='#shop'?'全部商品':'新品上市';
  if(!IS_ADMIN_PAGE){renderFilters();renderProducts()}
  if(catalogMode==='new'&&!creationTimes)void loadCreationTimes();
  if(hash==='#home')window.scrollTo(0,0);
  else requestAnimationFrame(()=>document.querySelector(hash==='#story'?'#story':'#shop')?.scrollIntoView());
}
if(!IS_ADMIN_PAGE){
  window.addEventListener('hashchange',applyStoreRoute);
  window.addEventListener('popstate',applyStoreRoute);
  document.addEventListener('click',event=>{
    const link=event.target.closest('a[href="#new"],a[href="#shop"],a[href="#home"]');
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    if(location.hash===link.hash)applyStoreRoute();else location.hash=link.hash;
  });
  for(const id of ['#mobile-member-open','#menu-member','#member-open']){
    document.querySelector(id)?.addEventListener('click',event=>{
      event.preventDefault();event.stopImmediatePropagation();
      if(location.hash==='#account')applyStoreRoute();else location.hash='account';
    },true);
  }
  applyStoreRoute();
}

// LINE 與 Firebase 供應商登入及綁定。
const LINE_WORKER_URL='https://stardust-line.stardustbyh2.workers.dev';
const FACEBOOK_LOGIN_ENABLED=false; // Meta 審核完成後改為 true。
document.documentElement.dataset.facebookEnabled=String(FACEBOOK_LOGIN_ENABLED);
const FACEBOOK_APP_ID='1725718785831015'; // Facebook 登入需在 Firebase Authentication 啟用。
const facebookProvider=new FacebookAuthProvider();
async function lineApi(path,options={}){
  const response=await fetch(LINE_WORKER_URL+path,options);
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'LINE 服務暫時無法使用');
  return data;
}
async function lineAuthHeaders(){
  if(!auth.currentUser)throw new Error('請先登入');
  return {Authorization:'Bearer '+await auth.currentUser.getIdToken(),'Content-Type':'application/json'};
}
let lineNavigationPending=false;
window.addEventListener('pageshow',()=>{lineNavigationPending=false});
async function startLineLogin(link=false){
  if(lineNavigationPending)return;
  lineNavigationPending=true;
  try{
    if(!link){location.assign(LINE_WORKER_URL+'/auth/start');return}
    const result=await lineApi('/auth/link',{method:'POST',headers:await lineAuthHeaders()});
    location.assign(result.url);
  }catch(error){lineNavigationPending=false;alert('LINE 操作失敗：'+error.message)}
}
async function firebaseProviderAction(provider,link=false){
  try{
    if(provider.providerId==='facebook.com'&&(!FACEBOOK_LOGIN_ENABLED||!FACEBOOK_APP_ID)){alert('Facebook 登入尚未設定。');return}
    if(link&&!auth.currentUser)throw new Error('請先登入');
    if(link)await linkWithPopup(auth.currentUser,provider);
    else await signInWithPopup(auth,provider);
    if(auth.currentUser)await reload(auth.currentUser);
    currentUser=auth.currentUser;isAdminUser=!!currentUser&&isAdminEmail(currentUser.email);updateAuthUI();
    if(!link)await refreshStoreData();
    if(location.hash==='#account')await openMemberArea();
  }catch(error){
    if(['auth/popup-blocked','auth/cancelled-popup-request','auth/popup-closed-by-user'].includes(error.code)){
      try{if(link&&auth.currentUser)await linkWithRedirect(auth.currentUser,provider);else if(!link)await signInWithRedirect(auth,provider);return}catch(redirectError){alert(googleLoginError(redirectError));return}
    }
    const message=error.code==='auth/credential-already-in-use'||error.code==='auth/account-exists-with-different-credential'?'此登入方式已屬於其他帳號，請先登入原帳號後綁定。':googleLoginError(error);
    alert(message);
  }
}
function addProviderButtons(container,link=false,linked=[]){
  // 每次重建登入與綁定區，避免保留舊的已綁定按鈕。
  container.replaceChildren();
  const visibleLinked=FACEBOOK_LOGIN_ENABLED?linked:linked.filter(id=>id!=='facebook.com');
  const add=(provider,text,action,disabled=false)=>{
    const button=document.createElement('button');button.type='button';button.className='button full auth-provider-button';
    button.dataset.authProvider=provider;button.textContent=text;button.disabled=disabled;if(action)button.onclick=action;container.append(button);
  };
  if(link)add('google.com',visibleLinked.includes('google.com')?'Google 已綁定':'綁定 Google',()=>firebaseProviderAction(new GoogleAuthProvider(),true),visibleLinked.includes('google.com'));
  if(FACEBOOK_LOGIN_ENABLED)add('facebook.com',link&&visibleLinked.includes('facebook.com')?'Facebook 已綁定':link?'綁定 Facebook':'使用 Facebook 登入',()=>firebaseProviderAction(facebookProvider,link),link&&visibleLinked.includes('facebook.com'));
  add('line',link&&visibleLinked.includes('line')?'LINE 已綁定':link?'綁定 LINE':'使用 LINE 登入',()=>startLineLogin(link),link&&visibleLinked.includes('line'));
}
async function renderAccountBindings(page){
  const user=auth.currentUser;if(!user||page.hidden)return;
  const section=document.createElement('section');section.className='member-bindings';
  section.innerHTML='<h3>登入帳號綁定</h3><p>綁定後可使用不同方式登入同一會員帳號。</p><div class="binding-buttons"></div><p class="binding-status" aria-live="polite"></p>';
  page.append(section);
  const status=section.querySelector('.binding-status'),buttons=section.querySelector('.binding-buttons');
  const linked=user.providerData.map(p=>p.providerId);
  try{const data=await lineApi('/account',{headers:await lineAuthHeaders()});if(data.lineLinked)linked.push('line')}
  catch(error){status.textContent='LINE 綁定狀態暫時無法讀取。';console.warn(error)}
  if(auth.currentUser?.uid!==user.uid||!section.isConnected)return;
  addProviderButtons(buttons,true,linked);
}
async function openMemberArea(){
  const notificationPanel=document.querySelector("#member-notifications-panel");
  if(notificationPanel){notificationPanel.hidden=!currentUser;if(currentUser)void renderMemberNotifications(notificationPanel)}
  await openMemberAreaBase();
  const page=document.querySelector('#member-page');
  if(page.hidden)return;
  if(!currentUser){
    const entry=page.querySelector('.member-entry');
    if(entry&&!entry.querySelector('.auth-provider-options')){
      const options=document.createElement('div');options.className='auth-provider-options';entry.append(options);addProviderButtons(options);
    }
  }else {await renderAccountBindings(page);await renderPointHistory(page)}
}
async function notifyLineOrder(orderId,event){
  if(!['created','paid','shipped','arrived'].includes(event)){console.warn('LINE 通知事件無效');return}
  try{await lineApi('/orders/notify',{method:'POST',headers:await lineAuthHeaders(),body:JSON.stringify({orderId,event})})}
  catch(error){console.warn('LINE 訂單通知失敗',error)}
}
async function finishLineCallback(){
  const hash=location.hash;
  if(!hash.startsWith('#line-callback=')&&!hash.startsWith('#line-error='))return;
  history.replaceState(null,'','#account');
  if(hash.startsWith('#line-error=')){alert(decodeURIComponent(hash.slice(12)));await openMemberArea();return}
  try{
    await auth.authStateReady();
    const headers=auth.currentUser?await lineAuthHeaders():{'Content-Type':'application/json'};
    const result=await lineApi('/auth/exchange',{method:'POST',headers,body:JSON.stringify({code:hash.slice(15)})});
    if(result.mode==='login'){await signInWithCustomToken(auth,result.token);currentUser=auth.currentUser;isAdminUser=!!currentUser&&isAdminEmail(currentUser.email);updateAuthUI();await refreshStoreData()}
    else if(auth.currentUser?.uid!==result.uid)throw new Error('目前登入帳號已變更，請重新確認綁定。');
    await openMemberArea();
  }catch(error){alert('LINE 登入或綁定失敗：'+error.message);await openMemberArea()}
}
if(!IS_ADMIN_PAGE)void finishLineCallback();
if(!IS_ADMIN_PAGE){
  document.querySelector('#menu-line-login')?.addEventListener('click',()=>startLineLogin());
  // 關閉 Facebook 時不建立任何登入或綁定按鈕。
  if(FACEBOOK_LOGIN_ENABLED){
    const template=document.querySelector('#facebook-login-template');
    if(template){
      const button=template.content.firstElementChild.cloneNode(true);
      template.after(button);
      button.addEventListener('click',()=>firebaseProviderAction(facebookProvider));
    }
  }
}

// 尺寸與顏色切換後，只顯示該規格的庫存。
function updateVariantStockHint(modal,product){
  const size=modal.querySelector('#pd-size')?.value,color=modal.querySelector('#pd-color')?.value;
  const hint=modal.querySelector('.variant-stock-hint');
  if(!hint)return;
  if(canPreorder(product)){hint.hidden=false;hint.textContent="預購 · 預計出貨 "+product.preorderShipDate;return}
  const count=Number(product.stock?.[size+'-'+color])||0;
  hint.hidden=count>5;
  hint.innerHTML=count===0?'<strong>此規格已售完</strong>':
    '<strong>剩最後 '+count+' 件</strong><span class="variant-stock-track"><i style="width:'+Math.min(100,count/5*100)+'%"></i></span>';
}
function updateDetailSalePrice(modal,product){
  const price=modal.querySelector('.detail-price');
  if(!price)return;
  price.innerHTML=salePriceMarkup(product);
  modal.querySelector('.detail-sale-countdown')?.remove();
  if(activeSale(product))price.insertAdjacentHTML('afterend','<div class="detail-sale-countdown">'+saleCountdownMarkup(product)+'</div>');
  const vip=modal.querySelector('.vip-banner>strong');
  if(vip)vip.textContent=money(Math.round(effectiveProductPrice(product)*.95));
}
function showProduct(id){
  showProductBase(id);
  const product=products.find(p=>p.id===id),modal=document.querySelector('#result-modal');
  if(!product||!isPublished(product)||!modal?.querySelector('#pd-size'))return;
  modal.dataset.saleProductId=id;
  const inventory=modal.querySelector('.detail-inventory');if(inventory)inventory.hidden=true;
  const sizes=modal.querySelector('.detail-sizes');
  if(sizes){
    const hint=document.createElement('div');hint.className='variant-stock-hint';hint.setAttribute('aria-live','polite');
    sizes.after(hint);updateVariantStockHint(modal,product);
    modal.addEventListener('click',event=>{
      if(event.target.closest('[data-size-index],[data-color-index],[data-thumb]'))
        queueMicrotask(()=>updateVariantStockHint(modal,product));
    },{signal:(modal._stockHintController?.abort(),(modal._stockHintController=new AbortController()).signal)});
  }
  updateDetailSalePrice(modal,product);
}
if(!IS_ADMIN_PAGE){
  const refreshSaleClocks=()=>{
    document.querySelectorAll('[data-sale-end]').forEach(node=>node.textContent='特賣倒數 '+saleRemainingText(Number(node.dataset.saleEnd)));
    let expired=false;
    for(const id of saleDisplayStates.keys()){
      const product=products.find(p=>p.id===id);
      if(!product||!activeSale(product)){saleDisplayStates.delete(id);expired=true}
    }
    if(!expired)return;
    renderProducts();renderCart();
    if(document.querySelector('#checkout-modal')?.classList.contains('open')){
      renderCheckoutSummary();
      document.querySelector('#coupon-message').textContent='特賣已結束，請確認更新後的金額。';
    }
    const modal=document.querySelector('#result-modal'),product=products.find(p=>p.id===modal?.dataset.saleProductId);
    if(product&&modal.classList.contains('open'))updateDetailSalePrice(modal,product);
  };
  setInterval(refreshSaleClocks,1000);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSaleClocks()});
}

/* 買家照片壓縮後以大小受限的 JPEG 儲存。 */
async function compressPhoto(file) {
  if (!file) return null;
  if (!file.type.startsWith('image/') || file.size > 20 * 1024 * 1024) throw new Error('請選擇 20MB 以下的圖片。');
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas'), context = canvas.getContext('2d');
    let scale = Math.min(1, 1200 / Math.max(bitmap.width, bitmap.height));
    for (let attempt = 0; attempt < 8; attempt++, scale *= .8) {
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const photo = canvas.toDataURL('image/jpeg', .72);
      if (photo.length <= 180000) return photo;
    }
    throw new Error('照片壓縮後仍太大，請換一張圖片。');
  } finally { bitmap.close(); }
}
async function openBuyerShows() {
  openModal('<button class="close modal-close" data-close>×</button><h2>買家秀</h2><div id="show-gallery">載入中…</div><div id="show-submit"></div>');
  const gallery = document.querySelector('#show-gallery'), submit = document.querySelector('#show-submit');
  try {
    const snap = await getDocs(query(collection(db, 'buyerShows'), where('visible', '==', true)));
    if (!gallery.isConnected) return;
    gallery.innerHTML = snap.docs.map(d => {
      const show = d.data();
      return '<article class="buyer-show">' + storePhotoPreview(show.photo,'買家實穿照') + '<p>' + esc(show.body) + '</p></article>';
    }).join('') || '<p>目前沒有公開的買家秀。</p>';
    if (!currentUser) {
      submit.innerHTML = '<button id="show-login">登入後投稿</button>';
      submit.querySelector('button').onclick = async () => { if (await signInGoogle()) await openBuyerShows(); };
      return;
    }
    const orders = (await Store.orders()).filter(o => o.uid === currentUser.uid && o.status === '已完成');
    if (!submit.isConnected) return;
    submit.innerHTML = orders.length ? '<form><h3>投稿實穿照</h3><label>已完成訂單<select name="orderId">' +
      orders.map(o => '<option value="' + esc(o.id) + '">' + esc(o.id) + '</option>').join('') +
      '</select></label><label>照片<input name="photo" type="file" accept="image/*" required></label><label>一句話<input name="body" maxlength="200" required></label><button>送交審核</button></form>' : '<p>完成訂單後即可投稿。</p>';
    const form = submit.querySelector('form');
    if (form) form.onsubmit = async event => {
      event.preventDefault();
      const button = form.querySelector('button'); button.disabled = true;
      try {
        const orderId = form.elements.orderId.value;
        await setDoc(doc(db, 'buyerShows', currentUser.uid + '_' + orderId), {
          uid: currentUser.uid, orderId, photo: await compressPhoto(form.elements.photo.files[0]),
          body: form.elements.body.value.trim(), visible: false, createdAt: serverTimestamp()
        });
        submit.innerHTML = '<p>已送交審核。</p>';
      } catch (error) { alert('投稿失敗，可能已投稿或照片無效。'); }
      finally { button.disabled = false; }
    };
  } catch (error) { if (gallery.isConnected) gallery.textContent = '買家秀載入失敗，請稍後重試。'; console.error(error); }
}
async function renderShowsAdmin() {
  const target = document.querySelector('#admin-shows');
  const snap = await getDocs(collection(db, 'buyerShows'));
  target.innerHTML = '<h2>買家秀審核</h2>' + (snap.docs.map(d => {
    const show = d.data();
    return ' <article class="admin-row"><div>' + adminPhotoPreview(show.photo,'投稿照片') + '<p>' +
      esc(show.body) + '</p><small>' + esc(show.orderId) + '</small></div><button data-show-id="' + esc(d.id) + '">' +
      (show.visible ? '隱藏' : '核准公開') + '</button></article>';
  }).join('') || '<p>目前沒有投稿。</p>');
  target.querySelectorAll('[data-show-id]').forEach(button => button.onclick = async () => {
    const row = snap.docs.find(d => d.id === button.dataset.showId);
    try { await updateDoc(row.ref, { visible: !row.data().visible }); await renderShowsAdmin(); }
    catch (error) { alert('審核更新失敗：' + error.message); }
  });
}
// 湊單推薦直接選擇規格，與一般購物袋共用庫存及金額更新。
function renderShippingRecommendations(target,subtotal){
  if(!target)return;
  const remaining=settingsDocumentExists?Math.max(0,Number(settings.freeShipping)-subtotal):0;
  const inCart=new Set(cart.map(item=>item.productId));
  const suggestions=products.filter(p=>isPublished(p)&&(productStock(p)>0||canPreorder(p))&&!inCart.has(p.id)).slice(0,3);
  target.replaceChildren();if(!remaining||!cart.length)return;
  const heading=document.createElement('p');heading.textContent='再買 '+money(remaining)+' 即可免運';target.append(heading);
  for(const product of suggestions){
    const card=document.createElement('div');card.className='recommendation-card';
    card.innerHTML='<strong>'+esc(product.name)+'</strong><span>'+money(effectiveProductPrice(product))+'</span><label>顏色<select class="recommendation-color"></select></label><label>尺寸<select class="recommendation-size"></select></label><button type="button" class="recommendation-add">加入購物袋</button><small class="recommendation-message" aria-live="polite"></small>';
    const color=card.querySelector('.recommendation-color'),size=card.querySelector('.recommendation-size'),add=card.querySelector('button'),message=card.querySelector('small');
    const available=(s,c)=>canPreorder(product)?99:Math.max(0,Number(product.stock?.[s+'-'+c])||0);
    const inBag=(s,c)=>cart.filter(x=>x.productId===product.id&&x.size===s&&x.color===c).reduce((n,x)=>n+x.qty,0);
    for(const c of product.colors||[]){const option=new Option(c,c);option.disabled=!(product.sizes||[]).some(s=>available(s,c)>inBag(s,c));color.add(option)}
    const firstColor=Array.from(color.options).findIndex(o=>!o.disabled);if(firstColor>=0)color.selectedIndex=firstColor;
    const updateSizes=()=>{const previous=size.value;size.replaceChildren();for(const s of product.sizes||[]){const option=new Option(s,s);option.disabled=available(s,color.value)<=inBag(s,color.value);size.add(option)}
      const index=Array.from(size.options).findIndex(o=>o.value===previous&&!o.disabled);size.selectedIndex=index>=0?index:Array.from(size.options).findIndex(o=>!o.disabled);add.disabled=!color.value||size.selectedIndex<0;message.textContent=add.disabled?'此規格庫存不足。':''};
    color.onchange=updateSizes;size.onchange=()=>{add.disabled=!size.value};updateSizes();
    add.onclick=()=>{const c=color.value,z=size.value;if(!isPublished(product)||!c||!z||available(z,c)<=inBag(z,c)){updateSizes();return}
      const existing=cart.find(x=>x.productId===product.id&&x.size===z&&x.color===c);if(existing)existing.qty++;else cart.push({productId:product.id,size:z,color:c,qty:1});
      card.closest('dialog')?.close();
      Store.saveCart(cart);renderCart();if(document.querySelector('#checkout-modal.open'))renderCheckoutSummary();
      const status=document.createElement('p');status.className='recommendation-added';status.setAttribute('role','status');status.textContent='已加入 '+product.name+'，金額與免運進度已更新。';target.prepend(status);
    };
    if(target.id==='cart-recommendations'){
      const compact=document.createElement('button');compact.type='button';compact.className='recommendation-compact';
      compact.innerHTML='<img src="'+esc(productImageUrl(product,null,'male'))+'" alt="" loading="lazy"><span><strong>'+esc(product.name)+'</strong><small>'+money(effectiveProductPrice(product))+'</small></span><b aria-hidden="true">＋</b>';
      compact.setAttribute('aria-label','選擇 '+product.name+' 的顏色與尺寸');
      compact.querySelector('img').onerror=event=>event.currentTarget.style.visibility='hidden';
      compact.onclick=()=>{const dialog=openProductInfoDialog('選擇加購規格','');dialog.querySelector('.product-info-dialog-content').append(card)};
      target.append(compact);
    }else target.append(card);
  }
}
function renderCart(){renderCartBase();renderShippingRecommendations(document.querySelector("#cart-recommendations"),shippingRecommendationSubtotal())}
function renderCheckoutSummary(){renderCheckoutSummaryBase();renderShippingRecommendations(document.querySelector("#checkout-recommendations"),shippingRecommendationSubtotal());renderPointCheckout()}
function shippingRecommendationSubtotal(){const subtotal=cartData().reduce((n,x)=>n+x.qty*x.product.price,0),vip=memberTotalSpent>=10000?Math.round(subtotal*.05):0,base=subtotal-vip,coupon=appliedCoupon?(appliedCoupon.type==="percent"?Math.round(base*(100-Number(appliedCoupon.value))/100):Number(appliedCoupon.value)):0;return Math.max(0,base-coupon)}

document.querySelector("#buyer-shows-open")?.addEventListener("click",()=>void openBuyerShows());
undefined
let cartSyncTimer=null,cartSyncVersion=0;
const saveCartWithPointsBase=Store.saveCart.bind(Store);
Store.saveCart=value=>{
  saveCartWithPointsBase(value);
  const version=++cartSyncVersion;
  clearTimeout(cartSyncTimer);
  cartSyncTimer=setTimeout(()=>void syncAbandonedCart(version),1200);
};
async function syncAbandonedCart(version){
  const user=auth.currentUser;
  if(!user||IS_ADMIN_PAGE)return;
  try{
    const account=await lineApi('/account',{headers:await lineAuthHeaders()});
    if(!account.lineLinked||version!==cartSyncVersion||auth.currentUser?.uid!==user.uid)return;
    const ref=doc(db,'abandonedCarts',user.uid);
    if(!cart.length){await deleteDoc(ref);return}
    await setDoc(ref,{uid:user.uid,items:cart.slice(0,4).map(x=>({productId:x.productId,qty:x.qty,size:x.size,color:x.color})),updatedAt:serverTimestamp()});
  }catch(error){console.warn('棄單資料同步失敗',error)}
}
onAuthStateChanged(auth,()=>{++cartSyncVersion;clearTimeout(cartSyncTimer);if(!IS_ADMIN_PAGE&&auth.currentUser)cartSyncTimer=setTimeout(()=>void syncAbandonedCart(cartSyncVersion),1200)});
function renderPointCheckout(){
  const input=document.querySelector('#points-redeem'),hint=document.querySelector('#points-hint');
  if(!input||!hint)return;
  const limit=Math.min(memberPoints,shippingRecommendationSubtotal());
  selectedPoints=Math.max(0,Math.min(selectedPoints,limit));
  input.max=String(limit);input.value=String(selectedPoints);
  hint.textContent='可用 '+memberPoints+' 點，1 點折 NT$1。';
  input.onchange=()=>{selectedPoints=Math.max(0,Math.min(limit,Math.floor(Number(input.value)||0)));renderCheckoutSummary()};
  if(!selectedPoints)return;
  const totals=document.querySelector('#checkout-totals'),grand=totals.querySelector('.checkout-grand');
  if(grand){
    const line=document.createElement('div');line.className='checkout-item';line.textContent='點數折抵 − '+money(selectedPoints);
    grand.before(line);
    const total=shippingRecommendationSubtotal(),shipping=total>=settings.freeShipping?0:Number(settings.shipping);
    grand.querySelector('strong').textContent=money(total-selectedPoints+shipping);
    document.querySelector('#checkout-total').textContent=money(total-selectedPoints+shipping);
  }
}
async function renderPointHistory(page){
  if(!currentUser||page.querySelector('.member-point-history'))return;
  const uid=currentUser.uid,section=document.createElement('section');section.className='member-point-history';
  section.innerHTML='<h3>會員點數</h3><p>可用點數：'+memberPoints+' 點</p><div>載入異動紀錄中…</div>';
  page.append(section);
  try{
    const [events,orders]=await Promise.all([getDocs(collection(db,'members',uid,'pointEvents')),getDocs(query(collection(db,'orders'),where('uid','==',uid)))]);
    const rows=events.docs.map(d=>d.data()).sort((a,b)=>dateValue(b.createdAt)-dateValue(a.createdAt));
    const redemptions=orders.docs.map(d=>({...d.data(),id:d.id})).filter(o=>o.pointsRedeemed>0);
    section.lastElementChild.innerHTML=rows.map(r=>'<p>'+esc(r.reason)+' '+(r.amount>0?'+':'')+r.amount+' 點 · '+esc(r.orderId)+'</p>').join('')+
      redemptions.map(o=>'<p>訂單折抵 −'+o.pointsRedeemed+' 點 · '+esc(o.id)+'</p>').join('')||'<p>尚無點數異動。</p>';
  }catch(error){section.lastElementChild.textContent='點數紀錄暫時無法載入。';console.warn(error)}
}
async function renderAbandonedAdmin(){
  const target=document.querySelector('#admin-abandoned');
  const snap=await getDocs(collection(db,'abandonedCarts'));
  target.innerHTML='<h2>棄單提醒</h2><p>僅列出已登入並綁定 LINE 的購物袋，請確認後手動提醒。</p>'+
    (snap.docs.map(d=>{const c=d.data();return '<div class="admin-row"><div><strong>'+esc(c.uid)+'</strong><small>'+dateTimeInTaipei(c.updatedAt)+' · '+c.items.reduce((n,x)=>n+Number(x.qty||0),0)+' 件</small></div><button data-remind="'+esc(d.id)+'">LINE 提醒</button></div>'}).join('')||'<p>目前沒有待提醒購物袋。</p>');
  target.querySelectorAll('[data-remind]').forEach(button=>button.onclick=async()=>{
    if(!confirm('確定傳送一次 LINE 購物袋提醒？'))return;
    button.disabled=true;
    try{const result=await lineApi('/cart/remind',{method:'POST',headers:await lineAuthHeaders(),body:JSON.stringify({uid:button.dataset.remind})});alert(result.skipped?'此購物袋已提醒或處理中。':'LINE 提醒已送出。')}
    catch(error){alert('提醒失敗：'+error.message)}finally{button.disabled=false}
  });
}

async function openReturnRequest(orderId){
  if(!currentUser)return;
  openModal('<button class="close modal-close" data-close>×</button><h2>申請退換貨</h2><p>訂單 '+esc(orderId)+'</p><div id="return-form-slot"></div>');
  const slot=document.querySelector('#return-form-slot');
  try{
    const ref=doc(db,'returnRequests',currentUser.uid+'_'+orderId),existing=await getDoc(ref);
    if(existing.exists()){slot.textContent='目前狀態：'+existing.data().status;return}
    slot.innerHTML='<form><label>申請類型<select name="type"><option>退貨</option><option>換貨</option></select></label><label>原因<textarea name="reason" maxlength="500" required></textarea></label><label>照片（選填）<input name="photo" type="file" accept="image/*"></label><button>送出申請</button></form>';
    const form=slot.querySelector('form');
    form.onsubmit=async event=>{
      event.preventDefault();const button=form.querySelector('button');button.disabled=true;
      try{
        const photo=await compressPhoto(form.elements.photo.files[0]);
        await setDoc(ref,{uid:currentUser.uid,orderId,type:form.elements.type.value,reason:form.elements.reason.value.trim(),...(photo?{photo}:{}),status:'待審核',createdAt:serverTimestamp()});
        slot.textContent='申請已送交審核。';
      }catch(error){alert('申請失敗：'+error.message)}finally{button.disabled=false}
    };
  }catch(error){slot.textContent='申請資料載入失敗。';console.error(error)}
}
document.addEventListener('click',event=>{
  const button=event.target.closest('[data-return-order]');
  if(button)void openReturnRequest(button.dataset.returnOrder);
});
async function renderReturnsAdmin(){
  const target=document.querySelector('#admin-returns'),snap=await getDocs(collection(db,'returnRequests'));
  const statuses=['待審核','已核准','處理中','已拒絕','已完成'];
  target.innerHTML='<h2>退換貨申請</h2>'+(snap.docs.map(d=>{
    const r=d.data();
    return '<article class="admin-row"><div><strong>'+esc(r.type)+' · '+esc(r.orderId)+'</strong><p>'+esc(r.reason)+'</p>'+
      (r.photo?adminPhotoPreview(r.photo,'申請照片'):'')+
      '</div><select data-return-status="'+esc(d.id)+'">'+statuses.map(status=>'<option '+(status===r.status?'selected':'')+'>'+status+'</option>').join('')+
      '</select><button data-return-save="'+esc(d.id)+'">更新審核狀態</button></article>';
  }).join('')||'<p>目前沒有申請。</p>');
  target.querySelectorAll('[data-return-save]').forEach(button=>button.onclick=async()=>{
    const id=button.dataset.returnSave,row=snap.docs.find(d=>d.id===id);
    const status=Array.from(target.querySelectorAll('[data-return-status]')).find(el=>el.dataset.returnStatus===id).value;
    if(status===row.data().status)return;
    button.disabled=true;
    try{
      await updateDoc(row.ref,{status,updatedAt:serverTimestamp()});
      void notifyReturnStatus(id,row.data().orderId);
      await renderReturnsAdmin();
    }catch(error){alert('更新失敗：'+error.message)}finally{button.disabled=false}
  });
}
async function notifyReturnStatus(requestId,orderId){
  const results=await Promise.allSettled([
    (async()=>lineApi('/returns/notify',{method:'POST',headers:await lineAuthHeaders(),body:JSON.stringify({requestId})}))(),
    (async()=>{
      const response=await fetch(ORDER_MAIL_WORKER,{method:'POST',headers:await lineAuthHeaders(),body:JSON.stringify({event:'return',requestId,orderId}),keepalive:true});
      if(!response.ok)throw Error('郵件 Worker HTTP '+response.status);
    })()
  ]);
  for(const result of results)if(result.status==='rejected')console.warn('退換貨通知失敗',result.reason);
}

let memberNotificationSubscriptions=[];
function notificationReadKey(uid){return 'stardust_read_notifications_'+uid}
function readNotificationKeys(uid){
  try{return new Set(JSON.parse(localStorage.getItem(notificationReadKey(uid))||'[]'))}catch{return new Set()}
}
async function renderMemberNotifications(page=document.querySelector('#member-notifications-panel')){
  const user=auth.currentUser;
  if(!user||!page||page.hidden)return;
  let section=page.querySelector('.member-notifications');
  if(!section){
    section=document.createElement('section');section.className='member-notifications';
    section.innerHTML='<h3>站內通知</h3><p>通知載入中…</p>';page.prepend(section);
  }
  const uid=user.uid;
  const results=await Promise.allSettled([
    getDocs(query(collection(db,'orders'),where('uid','==',uid))),
    getDocs(query(collection(db,'returnRequests'),where('uid','==',uid)))
  ]);
  if(auth.currentUser?.uid!==uid||!section.isConnected)return;
  const entries=[];
  if(results[0].status==='fulfilled')for(const d of results[0].value.docs){
    const o=d.data();
    if(['待確認收款','已付款','備貨中','已出貨','已到貨','已完成','已取消'].includes(o.status))
      entries.push({key:'order:'+d.id+':'+o.status,title:'訂單狀態',text:d.id+' · '+o.status,at:o.statusUpdatedAt||o.paymentReportedAt||o.createdAt});
  }
  if(results[1].status==='fulfilled')for(const d of results[1].value.docs){
    const r=d.data(),stamp=dateValue(r.updatedAt||r.createdAt);
    entries.push({key:'return:'+d.id+':'+r.status+':'+stamp,title:'退換貨通知',text:r.orderId+' · '+r.type+' · '+r.status,at:r.updatedAt||r.createdAt});
  }
  entries.sort((a,b)=>dateValue(b.at)-dateValue(a.at));
  const read=readNotificationKeys(uid),unread=entries.filter(x=>!read.has(x.key)).length;
  const failed=results.some(r=>r.status==='rejected');
  section.innerHTML='<h3>站內通知'+(unread?' · '+unread+' 則未讀':'')+'</h3>'+
    (failed?'<p>部分通知暫時無法載入。</p>':'')+
    (entries.map(x=>'<article class="member-notification"><strong>'+esc(x.title)+'</strong>'+
      (!read.has(x.key)?'<span class="notification-unread">未讀</span>':'')+
      '<p>'+esc(x.text)+'</p>'+(x.at?'<small>'+dateTimeInTaipei(x.at)+'</small>':'')+'</article>').join('')||(!failed?'<p>目前沒有通知。</p>':''))+
    (unread?'<button type="button" class="notification-mark-read">全部標為已讀</button>':'')+
    (failed?'<button type="button" class="notification-retry">重新載入</button>':'');
  section.querySelector('.notification-mark-read')?.addEventListener('click',()=>{
    try{localStorage.setItem(notificationReadKey(uid),JSON.stringify(entries.map(x=>x.key)))}catch{}
    void renderMemberNotifications(page);
  });
  section.querySelector('.notification-retry')?.addEventListener('click',()=>void renderMemberNotifications(page));
}
onAuthStateChanged(auth,user=>{
  for(const unsubscribe of memberNotificationSubscriptions)unsubscribe();
  memberNotificationSubscriptions=[];
  if(!user||IS_ADMIN_PAGE)return;
  const refresh=()=>{
    const panel=document.querySelector('#member-notifications-panel');
    if(panel&&!panel.hidden)void renderMemberNotifications(panel);
  };
  for(const name of ['orders','returnRequests']){
    memberNotificationSubscriptions.push(onSnapshot(query(collection(db,name),where('uid','==',user.uid)),refresh,
      error=>console.warn('站內通知監聽失敗',name,error)));
  }
});
