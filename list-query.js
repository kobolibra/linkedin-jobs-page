/* Shared by the page and its worker: filtering never reads layout or DOM. */
((scope)=>{
  // Compile once per query. User strings are literals, never regular expressions.
  const clean=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/[“”]/g,'"').replace(/[‐‑–—]/g,'-').replace(/\s+/gu,' ').trim();
  const cache=new WeakMap();
  function fields(r){
    let f=cache.get(r);
    if(!f){
      f={title:clean(r.title),firm:clean(r.comp),city:clean(r.locationLabel??r.city)};
      f.any=[f.title,f.firm,f.city];
      if(!r.comp&&!r.locationLabel&&!r.city&&r.search)f.any.push(clean(r.search));
      cache.set(r,f);
    }
    return f;
  }
  const word=/[\p{Script=Latin}\p{Number}_]/u;
  function literal(haystack,term,prefix){
    let at=haystack.indexOf(term);
    while(at!==-1){
      const end=at+term.length;
      if((!word.test(term[0])||!word.test(haystack[at-1]||''))&&
         (prefix||!word.test(term.at(-1))||!word.test(haystack[end]||'')))return true;
      at=haystack.indexOf(term,at+1);
    }
    return false;
  }
  function compile(raw){
    const s=clean(raw);
    if(!s)return {matches:()=>true};
    let i=0,n=0,current;
    const fail=key=>{throw new SyntaxError(key)};
    function next(){
      if(++n>128)fail('length');
      while(s[i]===' ')i++;
      if(i>=s.length)return current={kind:'end'};
      // A spaced dash in a pasted role (e.g. Analyst - Risk) separates
      // terms. Exclusion requires an attached operand, e.g. -intern.
      if(i>0&&s[i]==='-'&&s[i+1]===' ')i+=2;
      const c=s[i];
      if('()-'.includes(c)){i++;return current={kind:c==='-'?'not':c};}
      const scope=/^(title|firm|company|city):/.exec(s.slice(i));
      if(scope){i+=scope[0].length;while(s[i]===' ')i++;}
      const quoted=s[i]==='"';
      let term='';
      if(quoted){
        i++;
        while(i<s.length&&s[i]!=='"'){
          if(s[i]==='\\'&&(s[i+1]==='"'||s[i+1]==='\\'))i++;
          term+=s[i++];
        }
        if(s[i++]!=='"')fail('quote');
        term=term.trim();
      }else{
        while(i<s.length&&!' ()"'.includes(s[i]))term+=s[i++];
        if(!scope&&['and','or','not'].includes(term))return current={kind:term};
      }
      const prefix=!quoted&&term.endsWith('*');
      if(prefix)term=term.slice(0,-1);
      if(!term||(!quoted&&term.includes('*')))fail('term');
      const field=scope?.[1]==='company'?'firm':scope?.[1];
      const test=text=>literal(text,term,prefix);
      return current={kind:'word',test:field?f=>test(f[field]):f=>f.any.some(test)};
    }
    function atom(depth){
      if(depth>15)fail('length');
      const token=current;
      if(token.kind==='not'){next();const inner=atom(depth+1);return f=>!inner(f);}
      if(token.kind==='('){
        next();const inner=or(depth+1);
        if(current.kind!==')')fail('group');
        next();return inner;
      }
      if(token.kind!=='word')fail('term');
      next();return token.test;
    }
    function and(depth){
      const terms=[atom(depth)];
      while(!['or',')','end'].includes(current.kind)){
        if(current.kind==='and')next();
        terms.push(atom(depth));
      }
      return f=>terms.every(test=>test(f));
    }
    function or(depth){
      const options=[and(depth)];
      while(current.kind==='or'){next();options.push(and(depth));}
      return f=>options.some(test=>test(f));
    }
    try{
      if(s.length>400)fail('length');
      next();const test=or(0);
      if(current.kind!=='end')fail('group');
      return {matches:r=>test(fields(r))};
    }catch(error){
      if(!(error instanceof SyntaxError))throw error;
      return {matches:()=>false,error:error.message};
    }
  }
  function ageMatch(sel,age){if(sel==='all')return true;if(age==null)return false;if(sel.endsWith('+'))return age>=Number(sel.slice(0,-1));const [a,b]=sel.split('-').map(Number);return b==null?age===a:age>=a&&age<=b;}
  // Persistent blocks are title literals, not Boolean search expressions.
  // Only an explicit trailing star broadens the right-hand word boundary.
  function compileTitleBlocks(values=[]){
    const rules=Array.from(values,clean).filter(Boolean).map(value=>{
      const prefix=value.length>1&&value.endsWith('*')&&!value.slice(0,-1).includes('*');
      return [prefix?value.slice(0,-1):value,prefix];
    });
    if(!rules.length)return ()=>false;
    return title=>{const text=clean(title);return rules.some(([term,prefix])=>literal(text,term,prefix));};
  }
  function query(records,state){
    const favorites=new Set(state.favorites),blocked=new Set(state.blocked),titleBlocked=compileTitleBlocks(state.keywords),q=compile(state.q);
    const indices=[],company=[];let active=0;
    for(let i=0;i<records.length;i++){
      const r=records[i];
      if(blocked.has(r.comp)||titleBlocked(r.title)||(state.region!=='all'&&r.region!==state.region)||(state.city!=='all'&&r.city!==state.city&&!(state.city?.startsWith('map:')&&r.mapCities?.includes(state.city.slice(4))))||(state.company!=='all'&&r.comp!==state.company)||(state.favoriteOnly&&!favorites.has(r.id))||!q.matches(r))continue;
      // The company distribution intentionally excludes the selected age bucket.
      if(state.company!=='all')company.push(i);
      if((state.activeOnly&&r.status==='expired')||!ageMatch(state.age,r.age))continue;
      indices.push(i);if(r.status!=='expired')active++;
    }
    return {indices,company,active};
  }
  scope.JobListQuery={query,ageMatch,compile,compileTitleBlocks};
})(typeof self!=='undefined'?self:globalThis);
