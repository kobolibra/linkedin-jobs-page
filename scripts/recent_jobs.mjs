// Private first paint. The complete, versioned index remains authoritative
// for search, history, saved jobs and aggregate counts.
const day = value => Math.floor((Date.parse(value)+8*3600000)/86400000);
export function recentJobs(index, region='all') {
  const end=day(index.updatedAt);
  if(!Number.isFinite(end))return [];
  return index.jobs.filter(job=>{
    const age=end-day(job.pushTime||job.firstSeen);
    return (region==='all'||region===job.location)&&age>=0&&age<30;
  }).map(({title,company,location,jobStatus,employerType,pushTime,firstSeen,link})=>
    ({title,company,location,jobStatus,employerType,pushTime,firstSeen,link})
  ).sort((a,b)=>Date.parse(b.pushTime||b.firstSeen)-Date.parse(a.pushTime||a.firstSeen));
}
