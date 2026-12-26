const KEY='shiomachi.1'
export const defaults=()=>({records:[],rescued:[],best:0,kit:'aid',escapes:0,runs:0,
  prefs:{assist:2,sensitivity:1,noise:.68,quality:'auto',motion:1}})
export function load(store){
  try{
    const data=JSON.parse(store.getItem(KEY))
    if(!data||!Array.isArray(data.records)||!Array.isArray(data.rescued))return defaults()
    const fresh=defaults()
    return {...fresh,...data,prefs:{...fresh.prefs,...data.prefs}}
  }catch{return defaults()}
}
export function save(profile,store){
  try{store.setItem(KEY,JSON.stringify(profile));return true}
  catch{return false}
}
export const lit = p=>['relay','pack','radio'].every(id=>p.rescued.includes(id))
export function settle(g,profile,id){
  if(!g.end||g.roam||g.settled||profile.records.some(r=>r.id===id))return null
  const won=g.end==='escaped',got=g.cases.filter(c=>c.got)
  const list=got.map(c=>c.id)
  const newItems=won?list.filter(item=>!profile.rescued.includes(item)):[]
  const oldBest=profile.best,first=profile.escapes===0,light=lit(profile)
  g.settled=true
  if(won){
    profile.escapes++
    profile.rescued.push(...newItems)
    profile.best=Math.max(profile.best,g.casePoints)
  }
  const record={id,phase:g.phase,kit:g.kit,won,end:g.cause,items:list,points:won?g.casePoints:0,
    seconds:+g.time.toFixed(2),downs:g.downs,hits:g.hits,shots:g.shots}
  profile.runs++
  profile.records.unshift(record)
  profile.records.length=Math.min(12,profile.records.length)
  return {record,newItems,newBest:profile.best>oldBest,unlock:first&&won,beacon:!light&&lit(profile)}
}
