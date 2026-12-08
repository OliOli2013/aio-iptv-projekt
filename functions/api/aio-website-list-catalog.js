import {HEADERS,listRows,deny} from '../_aio_catalog_downloads_v2.js';
export async function onRequestGet(){
  try{
    const items=(await listRows()).map(({row,item,key})=>({...row,filename:item.filename,url:'/api/aio-member-download?id='+key}));
    return new Response(JSON.stringify(items),{headers:{...HEADERS,'Content-Type':'application/json; charset=utf-8'}});
  }catch(error){console.error('[AIO website list catalog]',String(error?.message||error).slice(0,120));return deny(503,'Manifest chwilowo niedostępny.');}
}
export const onRequest=context=>context.request.method==='GET'?onRequestGet(context):deny(405,'Wymagany GET.');
