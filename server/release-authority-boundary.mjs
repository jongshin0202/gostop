/* Release-only origin boundary. No changes to protected server/worker.mjs.
 * Applies explicit production web/admin origin lists before frozen routing,
 * preserving existing supported legacy public hosts until separately removed. */
const WEB=new Set(['https://gostoplive.com','https://www.gostoplive.com','https://gostop.vercel.app','https://jongshin0202.github.io']);
const ADMIN=new Set(['https://gostop-admin.vercel.app','https://admin.gostoplive.com']);
function canonicalHttps(origin){
 try{const url=new URL(origin);return url.protocol==='https:'&&url.origin===origin&&!url.port&&!/^(?:localhost|127\.|\[::1\])/.test(url.hostname)&&!/(?:^|[.-])dev(?:[.-]|$)/i.test(url.hostname);}
 catch{return false;}
}
function listed(value,origin){
 return String(value||'').split(',').map(x=>x.trim()).includes(origin);
}
export function allowedReleaseOrigin(origin,env={},admin=false){
 if(!origin)return admin; // token-protected admin command-line health requests retain existing behavior
 if(!canonicalHttps(origin))return false;
 const origins=admin?ADMIN:WEB;
 // Admin and public namespaces must not accidentally authorize each other.
 if(admin&&WEB.has(origin)||!admin&&ADMIN.has(origin))return false;
 return origins.has(origin)||listed(admin?env.ADMIN_ORIGINS:env.ALLOWED_ORIGINS,origin);
}
export function wrapProductionAuthority(frozenWorker){
 if(typeof frozenWorker?.fetch!=='function')throw Error('INVALID_AUTHORITY');
 return {async fetch(request,env,ctx){
  const {pathname}=new URL(request.url);
  if(/^\/api(?:\/|$)/.test(pathname)){
   const admin=/^\/api\/admin(?:\/|$)/.test(pathname),origin=request.headers.get('Origin');
   if(!allowedReleaseOrigin(origin,env,admin))return new Response(JSON.stringify({ok:false,error:{code:admin?'ADMIN_ORIGIN_NOT_ALLOWED':'ORIGIN_NOT_ALLOWED',message:'Request origin is not allowed.'}}),{status:403,headers:{'content-type':'application/json','cache-control':'no-store'}});
  }
  return frozenWorker.fetch(request,env,ctx);
 }};
}
