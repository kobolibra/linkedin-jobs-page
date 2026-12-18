/* Secondary text tokens must meet WCAG AA (4.5:1) on the surfaces they are
   used on, in both themes. Values are read from the final override layer. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../home.css',import.meta.url),'utf8');
const lin=v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4};
const L=h=>{const c=h.replace('#','').match(/../g).map(x=>lin(parseInt(x,16)));return .2126*c[0]+.7152*c[1]+.0722*c[2]};
const ratio=(a,b)=>(Math.max(L(a),L(b))+.05)/(Math.min(L(a),L(b))+.05);
const pass=css.slice(css.indexOf('Site-wide legibility and touch pass'));
const block=sel=>pass.match(new RegExp(sel.replace(/[[\]"]/g,m=>'\\'+m)+'\\{([^}]*)\\}'))?.[1]||'';
const token=(text,name)=>text.match(new RegExp(name+':(#[0-9a-f]{6})','i'))?.[1];
test('light secondary text tokens reach AA on page and panel',()=>{
 const root=block(':root');
 for(const name of ['--ink-faint','--h-faint','--h-muted','--ink-soft']){
  const v=token(root,name);assert.ok(v,name);
  for(const bg of ['#f6f7f9','#ffffff'])if(!(name==='--h-faint'&&bg==='#f6f7f9'))assert.ok(ratio(v,bg)>=4.5,name+' on '+bg+' '+ratio(v,bg).toFixed(2));
 }
});
test('dark secondary text tokens reach AA on page and panel',()=>{
 const dark=block('[data-theme="dark"]');
 for(const name of ['--ink-faint','--h-faint','--h-muted','--ink-soft']){
  const v=token(dark,name);assert.ok(v,'dark '+name+' is restored after the light overrides');
  for(const bg of ['#132333','#1a2b3a'])assert.ok(ratio(v,bg)>=4.5,name+' on '+bg+' '+ratio(v,bg).toFixed(2));
 }
});
test('list metadata and badges stay at readable sizes',()=>{
 assert.match(pass,/\.age\{font-size:11px/);assert.match(pass,/\.co-count\{font-size:11px/);
 assert.match(pass,/\.tag,\.job \.tag\{font-size:10px/);assert.match(pass,/\.job \.salary-ref\{font-size:10\.5px/);
 for(const r of ['HK','SG','CN'])assert.match(pass,new RegExp('\\.job\\[data-region="'+r+'"\\] \\.tag\\{color:var\\(--r-'+r.toLowerCase()+'-ink\\)\\}'));
});

test('job desk uses theme-specific selection and salary contrast',()=>{
 const desk=css.slice(css.indexOf('/* Job desk:'),css.indexOf('/* Job search. Results'));
 for(const theme of [':root','[data-theme="dark"]']){
  const palette=desk.slice(desk.indexOf(theme)).split('}')[0];
  const salary=token(palette,'--desk-pay'),ink=token(palette,'--desk-pay-ink');
  assert.ok(salary&&ink);
  assert.ok(ratio(salary,ink)>=4.5,theme+' salary current');
  assert.ok(ratio(salary,token(palette,'--desk-pay-history'))>=4.5,theme+' salary history');
  const light=theme===':root', choice=light?'rgba(185,138,47,.10)':'rgba(176,199,255,.16)';
  assert.ok(palette.includes('--desk-choice:'+choice));
  assert.equal(token(palette,'--desk-choice-ink'),light?'#805b19':'#b0c7ff');
 }
});
