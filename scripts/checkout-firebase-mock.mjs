// 僅供本機結帳測試使用，不連線正式 Firebase。
const records = new Map([
  ['products/test-tee',{name:'測試商品',status:'published',price:880,sizes:['M'],colors:['午夜黑'],stock:{'M-午夜黑':5},category:'T-SHIRT'}],
  ['settings/store',{shipping:60,freeShipping:2000,bank:'測試銀行',account:'000',holder:'測試'}],
  ['members/test-user',{totalSpent:0,pointsBalance:0}]
]);
window.testRecords=records;
const user={uid:'test-user',email:'test@example.com',providerData:[],getIdToken:async()=> 'test-token'};
export const getAuth=()=>({currentUser:user,authStateReady:async()=>{}});
export const initializeApp=()=>({});
export const getFirestore=()=>({});
export class GoogleAuthProvider {}
export class FacebookAuthProvider {}
export const onAuthStateChanged=(_,callback)=>{queueMicrotask(()=>callback(user));return ()=>{}};
export const getRedirectResult=async()=>null;
export const signInWithPopup=async()=>({user});
export const signInWithRedirect=async()=>{};
export const signOut=async()=>{};
export const linkWithPopup=async()=>({user});
export const linkWithRedirect=async()=>{};
export const signInWithCustomToken=async()=>({user});
export const reload=async()=>{};
export const serverTimestamp=()=>new Date();
export const collection=(_, ...parts)=>({path:parts.join('/')});
export const doc=(first,...parts)=>parts.length?{path:parts.join('/')}: {path:first.path+'/generated-'+Math.random()};
export const where=(field,op,value)=>({field,op,value});
export const query=(base,...filters)=>({...base,filters});
const snap=path=>({id:path.split('/').pop(),ref:{path},exists:()=>records.has(path),data:()=>structuredClone(records.get(path))});
export const getDoc=async ref=>snap(ref.path);
export const getDocs=async ref=>({docs:[...records.keys()].filter(path=>{
  if(!path.startsWith(ref.path+'/')||path.slice(ref.path.length+1).includes('/'))return false;
  return (ref.filters||[]).every(f=>records.get(path)[f.field]===f.value);
}).map(snap)});
export const getDocsFromServer=getDocs;
export const collectionGroup=()=>({path:'unused'});
export const setDoc=async(ref,data)=>records.set(ref.path,structuredClone(data));
export const updateDoc=async(ref,data)=>records.set(ref.path,{...records.get(ref.path),...structuredClone(data)});
export const deleteDoc=async ref=>records.delete(ref.path);
export const onSnapshot=()=>()=>{};
export async function runTransaction(_,callback){
  const writes=[];
  const result=await callback({
    get:async ref=>snap(ref.path),
    set:(ref,data,options)=>writes.push([ref.path,data,options?.merge]),
    update:(ref,data)=>writes.push([ref.path,data,true])
  });
  for(const [path,data,merge] of writes)records.set(path,{...(merge?records.get(path):{}),...structuredClone(data)});
  return result;
}
