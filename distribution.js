import {TYPES,slotParts} from './data-model.js';
export const DEFAULT_DISTRIBUTION=Object.freeze({mode:'both',scope:'both',reference:'weekly',maxLoss:0});
export const distributionSettings=config=>({...DEFAULT_DISTRIBUTION,...config.distribution});
export function distributionErrors(config){
  const d=distributionSettings(config);
  return ['both','off','spread','afternoon'].includes(d.mode)&&['both',...TYPES].includes(d.scope)&&
    ['weekly','daily','balanced'].includes(d.reference)&&typeof d.maxLoss==='number'&&
    Number.isFinite(d.maxLoss)&&d.maxLoss>=0&&d.maxLoss<=100?[]:
    ['Revisa la distribución horaria y el límite de pérdida (0 a 100 puntos porcentuales).'];
}
export const band=slot=>{const b=slotParts(slot)[1];return b===0?1:b>=9?2:0;};
export function distributionCounts(items){
  const r=Object.fromEntries(TYPES.map(t=>[t,[0,0,0]]));
  for(const i of items)r[i.type][band(i.slot)]++;
  return r;
}
export function temporalRank(counts,scope,mode){
  const rows=TYPES.filter(t=>scope==='both'||scope===t).map(t=>counts[t]);
  const occupied=rows.reduce((n,r)=>n+r.filter(Boolean).length,0);
  const squares=rows.reduce((n,r)=>n+r.reduce((s,x)=>s+x*x,0),0);
  const afternoon=rows.reduce((n,r)=>n+r[2],0);
  return mode==='afternoon'?[afternoon,occupied,-squares]:[occupied,-squares,afternoon];
}
export function rankCompare(a,b){
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return a[i]-b[i];
  return 0;
}
export function academicLoss(reference,plan){
  return Object.fromEntries(TYPES.filter(t=>reference.metrics[t].requested).map(t=>[t,
    Object.fromEntries(['weekly','daily'].map(k=>{
      const a=reference.metrics[t][k+'Index'],b=plan.metrics[t][k+'Index'];
      return [k,a==null||b==null?null:a-b];
    }))]));
}
export function withinLoss(loss,maxLoss){
  return Object.values(loss).every(x=>Object.values(x).every(v=>v===null||v<=maxLoss+1e-7));
}
