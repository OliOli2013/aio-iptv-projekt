/* AIO Audit Fix V1 — isolated behavioral regressions, Node >=18.
   Uses actual function bodies from the repository. No network or database calls. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

function testCommunityFeedFilters(){
  const s=read('functions/api/community.js');
  const section=s.split('if (action === "feed")')[1].split('if (action === "post")')[0];
  const start=section.indexOf('const params=[];');
  const end=section.indexOf('if (category) {');
  const searchStart=section.indexOf('if (search) {');
  const searchEnd=section.indexOf('let order=',searchStart);
  assert.ok(start>=0&&end>start,'Community mode filters should be present');
  assert.ok(searchStart>end&&searchEnd>searchStart,'Community search filters should be present');
  const filtersFor=new Function('mode','user','search',
    section.slice(start,end)+section.slice(searchStart,searchEnd)+'\nreturn {where,params};');
  const whereFor=(mode,user)=>filtersFor(mode,user,'').where;
  const official=whereFor('official',null).join(' ');
  assert.match(official,/p\.status='published'/);
  assert.match(official,/p\.kind='official'/);
  assert.doesNotMatch(whereFor('latest',null).join(' '),/kind='official'/);
  assert.match(whereFor('mine',null).join(' '),/1=0/);
  for(const user of [null,{id:'member'}]){
    assert.deepEqual(whereFor('solved',user),["p.status='published'","p.kind='community' AND p.solved=1"],
      'Every published solved community post should appear regardless of its original type');
    assert.ok(whereFor('questions',user).includes("p.post_type='problem'"));
    assert.ok(whereFor('unanswered',user).some(clause=>clause.includes('p.comment_count=0')));
  }

  const phrase='📺 Konfiguracja wtyczki oraz wznowienie poradnika po restarcie';
  const guest=filtersFor('solved',null,phrase);
  const member=filtersFor('solved',{id:'member'},phrase);
  assert.ok(Buffer.byteLength(phrase,'utf8')>50,'Use a phrase longer than the D1 LIKE limit');
  for(const [filters,expected] of [
    [guest,"(instr(lower(p.title), lower(?)) > 0 OR (p.kind='official' AND instr(lower(p.content), lower(?)) > 0))"],
    [member,'(instr(lower(p.title), lower(?)) > 0 OR instr(lower(p.content), lower(?)) > 0)'],
  ]){
    assert.equal(filters.where.at(-1),expected);
    assert.deepEqual(filters.params,[phrase,phrase]);
  }
}

async function testLatestResponseWins(){
  const s=read('assets/js/community-feed.js');
  const match=s.match(/  async function load\(reset\)\{[\s\S]*?\n  \}\n  function render\(\)\{/);
  assert.ok(match,'Community load function should be found');
  const source=match[0].replace(/\n  function render\(\)\{$/,'');
  const state={page:0,search:'',category:'',subcategory:'',brand:'',model:'',listingStatus:'',mode:'latest',loading:false,rows:[],pageSize:12,requestSeq:0,activeController:null};
  const appended=[];
  let pageError=false;
  const feed={
    innerHTML:'',
    querySelector(selector){
      assert.equal(selector,'[data-community-page-error]');
      return pageError?{remove(){pageError=false;}}:null;
    },
    insertAdjacentHTML(position,html){
      assert.equal(position,'beforeend');
      if(html.includes('data-community-page-error'))pageError=true;
      else appended.push(html);
    }
  },more={hidden:false,disabled:false};
  const q=key=>key==='[data-community-feed]'?feed:key==='[data-community-more]'?more:null;
  const pending=[];
  const AIOCommunity={apiGet:(type,params,options)=>new Promise((resolve,reject)=>pending.push({type,params,options,resolve,reject})),escape:x=>x,friendlyError:x=>String(x)};
  let renders=0;
  const fired=[];
  const document={dispatchEvent:event=>fired.push(event)};
  class CustomEvent {constructor(type,options={}){this.type=type;this.detail=options.detail;}}
  const card=post=>'<article data-post-id="'+post.id+'"></article>';
  const load=new Function('state','q','AIOCommunity','render','AbortController','document','CustomEvent','card',
    `return (${source});`)(state,q,AIOCommunity,()=>renders++,AbortController,document,CustomEvent,card);

  // The user switches category while the previous backend request is still running.
  const first=load(true);
  assert.equal(pending.length,1);
  state.category='wtyczki';
  const second=load(true);
  assert.equal(pending.length,2,'second query should start immediately');
  assert.equal(pending[0].options.signal.aborted,true,'previous request must be aborted');
  pending[1].resolve({rows:[{id:'newer',category:'wtyczki'}],hasMore:false});
  await second;
  pending[0].resolve({rows:[{id:'older',category:'porady'}],hasMore:true});
  await first;
  assert.equal(state.rows[0].id,'newer','stale result must not overwrite latest');
  assert.equal(state.loading,false);
  assert.equal(state.page,0);
  assert.equal(renders,1,'only the latest result may render');
  assert.equal(more.hidden,true);
  assert.equal(more.disabled,false);

  // Paging must not duplicate the same page when users click "more" twice.
  const third=load(true);
  pending[2].resolve({rows:[{id:'one',category:'wtyczki'}],hasMore:true});
  await third;
  assert.equal(state.page,1);
  const fourth=load(false);
  await load(false); // same page is in flight => ignored
  assert.equal(pending.length,4);
  pending[3].reject(new Error('temporary error'));
  await fourth;
  assert.equal(state.page,1,'failed page must remain retryable');
  assert.equal(pageError,true);
  assert.equal(more.disabled,false);
  assert.deepEqual(state.rows.map(x=>x.id),['one']);
  const retry=load(false);
  assert.equal(pending.length,5);
  assert.equal(pending[4].params.page,1);
  pending[4].resolve({rows:[{id:'one',category:'wtyczki'},{id:'two',category:'wtyczki'},{id:'two',category:'wtyczki'}],hasMore:false});
  await retry;
  assert.deepEqual(state.rows.map(x=>x.id),['one','two']);
  assert.deepEqual(appended,['<article data-post-id="two"></article>']);
  assert.equal(pageError,false);
  assert.equal(more.disabled,false);

  // V4.2 security guard: a category mismatch must never leak into the results.
  const guarded=load(true);
  assert.equal(pending.length,6);
  pending[5].resolve({rows:[
    {id:'wrong-category',category:'porady'},
    {id:'right-category',category:'wtyczki'}
  ],hasMore:true});
  await guarded;
  assert.deepEqual(state.rows.map(x=>x.id),['right-category']);
  assert.equal(more.hidden,true,'mismatched backend rows must stop pagination');
  assert.equal(fired.at(-1).type,'aio:topics-results');
  assert.equal(fired.at(-1).detail.hasMore,false);
}

(async()=>{
  testCommunityFeedFilters();
  await testLatestResponseWins();
  console.log('AIO AUDIT FIX V1: test trybu oficjalnego i wyścigów wyszukiwania: OK.');
})().catch(err=>{console.error(err);process.exitCode=1;});
