/* V6: block a signed-in, suspended account before returning an HTML page or API response. */
import {getSession} from './_community.js';
import {checkProtectedSessionNetwork} from './_aio_session_network_v1.js';
import {ACCOUNT_RESTRICTED} from './_aio_public_notices_v1.js';
import {PUBLIC_IPK_PATH,isAioPanelIpkAlias} from './_aio_panel_public_v1.js'; // AIO_PUBLIC_PANEL_V1
const notice=ACCOUNT_RESTRICTED;
const browserHeaders = {
  'X-Frame-Options':'SAMEORIGIN',
  'X-Content-Type-Options':'nosniff',
  'Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  'X-Permitted-Cross-Domain-Policies':'none',
};
const documentPolicy = "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'";
const readMethods = new Set(['GET','HEAD','OPTIONS']);

function protectResponse(response, url) {
  if (response.status < 200) return response;
  const next = new Response(response.body,response);
  for (const [name,value] of Object.entries(browserHeaders)) {
    if (next.headers.has(name)) continue;
    const denyFrames = name==='X-Frame-Options' && next.headers.get('content-security-policy')?.includes("frame-ancestors 'none'");
    next.headers.set(name,denyFrames?'DENY':value);
  }
  const type = next.headers.get('content-type') || '';
  if (type.startsWith('text/html') && !next.headers.has('content-security-policy')) {
    next.headers.set('content-security-policy',documentPolicy);
  }
  if (type.startsWith('application/json') && !next.headers.has('cache-control')) {
    next.headers.set('cache-control','private, no-store');
  }
  if (url.protocol==='https:' && !next.headers.has('strict-transport-security')) {
    next.headers.set('strict-transport-security','max-age=31536000');
  }
  return next;
}
const safe=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const html=()=>`<!doctype html><html lang="pl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AIO — dostęp wstrzymany</title><style>body{box-sizing:border-box;min-height:100vh;margin:0;padding:24px;display:grid;place-items:center;background:#13111e;color:#f6f1e9;font:16px/1.6 system-ui}main{width:min(600px,100%);border:1px solid #795b54;border-radius:18px;padding:clamp(20px,5vw,38px);background:#242031;box-shadow:0 20px 70px #0007}h1{font-size:1.6rem}a{color:#ffc091}p{overflow-wrap:anywhere}.note{background:#342a39;padding:12px;border-radius:8px}</style></head><body><main><h1>⛔ Dostęp do konta AIO został zablokowany</h1><p>${notice}</p><p><a href="/appeal.html">Formularz odwołania</a> · <a href="mailto:aio-iptv@wp.pl?subject=AIO%20%E2%80%94%20odwo%C5%82anie%20od%20blokady">Napisz e-mail</a></p><p>Podaj nazwę konta i przybliżoną godzinę zdarzenia. Nie wysyłaj haseł ani tokenów.</p></main></body></html>`;
/* AIO Pages Public Isolation V1: extra fail-closed gate for legacy root deployments.
 * Full asset isolation requires Cloudflare Pages output directory = dist.
 * No cookies, D1, R2, authorization logic or public website routing are changed.
 */
function isAioInternalRepoPath(path) {
  let decoded;
  try { decoded=decodeURIComponent(String(path||'/')); } catch (_) { return true; }
  const segments=decoded.replace(/\\/g,'/').toLowerCase().split('/').filter(Boolean);
  if(segments.some(s=>s==='.'||s==='..'||/[\x00-\x1f\x7f]/.test(s)))return true;
  const first=segments[0]||'';
  if(/^(?:scripts|tests|docs|integrity|supabase|worker|functions|archiwum|\.wrangler|\.github|\.git|node_modules|\.cache)$/.test(first))return true;
  if(segments.length===1 && /^(?:audyt_[^/]*\.md|apply_[^/]*\.sh|readme\.md|security\.md|license|\.gitignore|_headers|_redirects|_routes\.json|\.env(?:\..*)?|\.dev\.vars(?:\..*)?)$/.test(first))return true;
  return false;
}
export async function onRequest(context){
  const {request}=context;
  const url=new URL(request.url);
  const origin=request.headers.get('Origin');
  if(!readMethods.has(request.method) &&
      ((origin&&origin!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')){
    return protectResponse(new Response(JSON.stringify({ok:false,error:'Niedozwolone źródło żądania.'}),{
      status:403,headers:{'content-type':'application/json; charset=utf-8','cache-control':'private, no-store'},
    }),url);
  }
  return protectResponse(await authorizeRequest(context,url),url);
}
async function authorizeRequest(context,url){
  const {request,env}=context;const path=url.pathname;
  if(isAioInternalRepoPath(path))return new Response(request.method==='HEAD'?null:'Not Found',{status:404,headers:{'Cache-Control':'private, no-store','Content-Type':'text/plain; charset=utf-8','X-Robots-Tag':'noindex, nofollow','X-Content-Type-Options':'nosniff'}});
  // AIO_PUBLIC_PANEL_V1: a public author package stays available even to accounts with holds.
  // This does NOT exempt any other /api/, /pliki/, login, or admin route.
  if(path===PUBLIC_IPK_PATH||isAioPanelIpkAlias(path)||path==='/plugin-aio-panel.html'||path==='/plugin-aio-panel')return context.next();
  if(!request.headers.get('cookie')?.includes('aio_community_session='))return context.next();
  // This private endpoint independently authenticates the verified owner without invoking account-state writers.
  if(path==='/api/aio-account-owner-audit')return context.next();
  if(path==='/contact'||path==='/contact.html'||path==='/api/community-auth'||path==='/appeal.html'||path==='/api/aio-review-appeal'||path==='/api/aio-self-resolve')return context.next();
  const api=path.startsWith('/api/')||path.startsWith('/pliki/');
  const documentRequest=!api && (request.method==='GET'||request.method==='HEAD') && !/\.[a-z0-9]{2,8}$/i.test(path.replace(/\.html$/,''));
  if(!api&&!documentRequest)return context.next();
  try{
    const s=await getSession(request,env,{touch:false,allowUnverified:true});
    // AIO_USERNAME_RENAME_GATE_V1: a legacy duplicate may access only the public
    // account entry page and the server-verified rename API. All other APIs
    // remain guarded; unrelated profile/IP/Strict holds are never exempted.
    if(s?.rename_required && s.user && !s.blocked){
      if(path==='/api/aio-username-policy' || path==='/community.html' || path==='/community')
        return context.next();
      if(!api && documentRequest){
        const next=new URL('/community.html',request.url);
        next.searchParams.set('change_username','1');
        return Response.redirect(next.toString(),302);
      }
    }
    if(s&&!s.user?.is_owner&&(s.banned||s.blocked)){
      // Internal reason is intentionally never rendered in the public response.
      const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
      if(api)return new Response(JSON.stringify({ok:false,restricted:true,error:notice,contact:'/contact.html?topic=account-security'}),{status:403,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
      return new Response(request.method==='HEAD'?null:html(),{status:403,headers:{...headers,'content-type':'text/html; charset=utf-8'}});
    }
    if(s?.user && !s.user.is_owner && !s.banned && !s.blocked){
      const network=await checkProtectedSessionNetwork(env,request,s);
      if(!network.allowed){
        const headers={'cache-control':'private, no-store','x-content-type-options':'nosniff'};
        const code=network.status||503;
        if(api)return new Response(JSON.stringify({ok:false,code:network.code||'AIO_NETWORK_RETRY',
          error:network.error||'Nie można zweryfikować połączenia.'}),
          {status:code,headers:{...headers,'content-type':'application/json; charset=utf-8'}});
        return new Response(request.method==='HEAD'?null:
          '<!doctype html><html lang="pl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Kontrola połączenia</title><style>body{background:#151323;color:#f6f1e9;font:1rem/1.6 system-ui;padding:5vw}main{max-width:38rem;margin:10vh auto;border-block-start:3px solid #ffb382}a{color:#ffb382}</style><body><main><h1>Kontrola połączenia AIO</h1><p>'+
          safe(network.error||'Nie można zweryfikować połączenia.')+'</p><a href="/contact.html">Kontakt</a></main></body></html>',
          {status:code,headers:{...headers,'content-type':'text/html; charset=utf-8'}});
      }
    }
  }catch(e){
    console.error('[AIO V6 middleware]',String(e?.message||e).slice(0,140));
    // Fail CLOSED for a request carrying an AIO session cookie. Anonymous
    // public pages do not query D1, so transient D1 failure does not affect them.
    return new Response('Nie można teraz zweryfikować dostępu do konta AIO. Spróbuj ponownie później.',
      {status:503,headers:{'cache-control':'private, no-store','content-type':'text/plain; charset=utf-8'}});
  }
  return context.next();
}
