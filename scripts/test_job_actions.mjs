import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const app=fs.readFileSync(new URL('../app.js',import.meta.url),'utf8');
const source=app.split('// A single delegated gesture handler keeps large lists inexpensive.')[1];
const helperStart=app.indexOf('function requestListFavorite(');
const helperEnd=app.indexOf('jobsEl.addEventListener("click"',helperStart);
assert.ok(helperStart>=0&&helperEnd>helperStart,'favorite helper must end before delegated list clicks');
const helper=app.slice(helperStart,helperEnd);
function setup(){
  const events={}, fields={},favs=new Set(),blocked=new Set();let modal=null,selection='',mobile=true,pendingRemoval=null;
  const node=()=>({textContent:'',children:[],setAttribute(k,v){this[k]=v;},append(...n){this.children.push(...n);},replaceChildren(...n){this.children=n;this.textContent=n.map(x=>x.textContent||'').join('');}});
  // The optional application control is appended only for saved roles, just
  // as JobApplications.sheet does; model real siblings instead of inventing
  // an element for every querySelector, which masked the destructive ordering.
  const options=['[data-original]','[data-action="favorite"]','[data-action=history]','[data-action="block"]'].map(key=>(fields[key]=node()));
  const block=fields['[data-action="block"]'];let application=null;
  block.before=item=>{const old=options.indexOf(item);if(old>=0)options.splice(old,1);options.splice(options.indexOf(block),0,item);};
  function sheetOptions(sheet,card,favorite){
    if(!favorite){if(application)options.splice(options.indexOf(application),1);application=null;return;}
    if(!application){application=node();options.push(application);Object.defineProperty(application,'nextElementSibling',{get:()=>options[options.indexOf(application)+1]??null});}
    application.textContent='申请进展 · 已收藏';
  }
  const card={isConnected:true,style:{setProperty(k,v){this[k]=v;},removeProperty(k){delete this[k];}},classList:{values:new Set(),add(v){this.values.add(v);},remove(v){this.values.delete(v);},toggle(v,on){if(on)this.values.add(v);else this.values.delete(v);}},dataset:{id:'job1',comp:'Bank'},closest(){return null},querySelectorAll(){return []},querySelector(s){if(s==='.job-title')return {textContent:'Analyst'};return {click(){const set=s==='.star'?favs:blocked,key=s==='.star'?'job1':'Bank';set.has(key)?set.delete(key):set.add(key);}};}};
  const target={closest(s){return s==='.job'?card:null;}};
  const context={scopeHistoryUi:null,roleIsSaved:id=>favs.has(id),confirmSavedRoleRemoval:(id,title,origin,remove)=>{pendingRemoval=remove;},saveFavs(){},favOnly:false,requestAnimationFrame:fn=>{fn();return 1;},cancelAnimationFrame(){},jobsEl:{addEventListener(k,fn){events[k]=fn;}},favs,blocked,performance:{now:()=>100},document:{documentElement:{lang:'zh-CN'},activeElement:null,body:{appendChild(){}},createElementNS(){return node();},createElement(tag){if(tag!=='dialog')return node();modal={open:false,events:{},setAttribute(){},querySelector(s){if(s==='.job-history-list')return null;if(s==='[data-action=application]')return application;return fields[s]??=node();},addEventListener(k,fn){this.events[k]=fn;},showModal(){this.open=true;},close(){this.open=false;this.events.close?.();}};return modal;}},window:{JobApplications:{sheet:sheetOptions},setTimeout:fn=>fn(),matchMedia:()=>({matches:mobile}),getSelection:()=>({toString:()=>selection}),addEventListener(){}}};
  vm.runInNewContext(helper+'\n'+source,context);
  const send=(kind,overrides={})=>events[kind]({target,pointerId:1,pointerType:'touch',isPrimary:true,clientX:200,clientY:50,timeStamp:100,...overrides});
  return {send,card,blocked,favs,options,get application(){return application},resolveRemoval:accepted=>{const remove=pendingRemoval;pendingRemoval=null;if(accepted)remove?.();},get modal(){return modal;},fields,setMobile:v=>mobile=v,setSelection:v=>selection=v};
}
test('left swipe opens actions, updates the save action and closes after blocking',()=>{
 const h=setup();h.send('pointerdown');h.send('pointerup',{clientX:100,timeStamp:300});assert.equal(h.modal.open,true);
 assert.equal(h.application,null,'unsaved roles have no application action');
 const click=action=>h.modal.events.click({target:{closest:s=>s==='[data-action]'?{dataset:{action}}:null}});
 click('favorite');assert.equal(h.fields['[data-action="favorite"]'].children.find(n=>n.className==='job-sheet-label').textContent,'取消收藏');
 assert.deepEqual(h.options.slice(-2),[h.application,h.fields['[data-action="block"]']],'tracking precedes the destructive block action');
 click('favorite');assert.equal(h.favs.has('job1'),true,'removal waits for an affirmative response');h.resolveRemoval(false);
 assert.equal(h.fields['[data-action="favorite"]'].children.find(n=>n.className==='job-sheet-label').textContent,'取消收藏');
 click('favorite');h.resolveRemoval(true);assert.equal(h.fields['[data-action="favorite"]'].children.find(n=>n.className==='job-sheet-label').textContent,'收藏此职位');
 assert.equal(h.application,null,'confirmed removal also removes the saved-only application action');
 click('block');assert.equal(h.modal.open,true);assert.equal(h.blocked.size,0);click('block');assert.equal(h.modal.open,false);assert.deepEqual([...h.blocked],['Bank']);
 click('block');assert.deepEqual([...h.blocked],['Bank'],'a closed sheet cannot act on a stale row');
});
test('vertical scroll, right swipe, mouse, cancelled touches and selected text do not open actions',()=>{
 for(const mode of ['vertical','right','mouse','cancel','selection','slow','desktop','short']){
  const h=setup();if(mode==='selection')h.setSelection('selected');if(mode==='desktop')h.setMobile(false);
  h.send('pointerdown',{pointerType:mode==='mouse'?'mouse':'touch'});if(mode==='cancel')h.send('pointercancel');
  h.send('pointerup',{clientX:mode==='right'?300:mode==='short'?170:100,clientY:mode==='vertical'?250:50,timeStamp:mode==='slow'?2000:300});assert.equal(h.modal,null,mode);
 }
});

test('drag feedback follows only the active row and cancellation clears displacement',()=>{
 const h=setup();h.send('pointerdown');h.send('pointermove',{clientX:120});
 assert.equal(h.card.style['--job-swipe-size'],'80px');assert.equal(h.card.classList.values.has('is-swiping'),true);
 h.send('pointercancel');assert.equal(h.card.style['--job-swipe-size'],undefined);assert.equal(h.card.classList.values.has('is-swiping'),false);assert.equal(h.modal,null);
});
