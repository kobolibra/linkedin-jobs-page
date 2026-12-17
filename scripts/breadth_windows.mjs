import dates from '../calendar-date.js';
import market from '../market-width.js';

// Only non-identifying counts leave the build. A missing history boundary
// cannot be inferred from the absence of a particular employer.
export function windows(index) {
  const end=dates.key(index.updatedAt);
  if(!end) return {};
  const keys=Array.from({length:59},(_,i)=>dates.addDays(end,i-58));
  const result={};
  const first=index.jobs.map(j=>dates.key(j.firstSeen)).filter(Boolean).sort()[0];
  for(const mode of ['full','direct','agency']){
    const rows=index.jobs.filter(j=>mode==='full'||(j.employerType==='direct_employer')===(mode==='direct'));
    const {counts}=market.aggregate(rows,keys);
    const periods=result[mode]={};
    for(let i=29;i<59;i++){
      const day=periods[keys[i]]={};
      for(const span of [7,30]){
        if(!first||first>keys[i-span+1])continue;
        day[span]=Object.fromEntries(Object.entries(counts).map(([region,days])=>[
          region,days.slice(i-span+1,i+1).reduce((a,b)=>a.map((n,k)=>n+b[k]))
        ]));
      }
    }
  }
  return result;
}
