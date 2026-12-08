/* A public post projection has link slots, never link targets. The slot is
 * resolved from the current D1 post/comment only after access is checked. */
const WEB=/(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>"']+|\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:pl|com|net|org|eu|io|tv|dev|app|info|me|de|uk|fr|co|nl|cz|sk|it|es|be|ch|at)(?=\b)(?:\/[^\s<>"']*|[?#][^\s<>"']*)?/gi;
const RESERVED=/⟦AIO-LINK:\d{1,5}⟧/g;
const MASK='[link dla VIP / 7 dni]';
export function projectLinkText(value,{slots=false,targets=[]}={}){
  return String(value??'').replace(RESERVED,MASK).replace(WEB,raw=>{
    let clean=raw.replace(/[.,;:!?\)\]\}]+$/,'');
    if(!clean)return MASK;
    const i=targets.push(clean)-1;
    return (slots&&i<10000?'⟦AIO-LINK:'+i+'⟧':MASK)+raw.slice(clean.length);
  });
}
export function projectPostText(content,title){
  const targets=[];
  let text=projectLinkText(content,{slots:true,targets});
  const firstTitleIndex=targets.length;
  const heading=projectLinkText(title,{targets});
  const titleSlots=targets.slice(firstTitleIndex,10000).map((_,i)=>'⟦AIO-LINK:'+(firstTitleIndex+i)+'⟧');
  if(titleSlots.length)text+='\n\n'+titleSlots.join(' ');
  return {title:heading,content:text,targets};
}
export function projectPostRow(row){
  if(!row)return row;
  const {title,content}=projectPostText(row.content,row.title);
  return {...row,title,...(typeof row.content==='string'?{content}:{})};
}
export function canOpenPostLink(status){return status?.email_verified===true&&status?.active===true;}
