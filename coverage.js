/** Coverage model: weighted structural signatures, independent service types. */
import {SLOTS,BLOCKS,TYPES,slotParts,inScope,activeAreas,activeCourses,canonicalAreas} from './data-model.js';
import {hasBit,slotIndex,signatureWeights} from './trajectories.js';
import {openSlots,allowedSlots,allowedPairs,bucketId,itemKey,requests,activityAllowed,tutorEligible,hasAcademicEvidence} from './constraints.js';
export const SHARE=1/Math.sqrt(2);
export const MODEL_VERSION=5;
export const shareFor=model=>model.scenario?.share??SHARE;
export const EPS=1e-7;
export const objectiveSpec=(primary='weekly',floor=null)=>({primary,floor});
export function scopeFor(model,config,type){
  if(type==='reinforce'&&config.subjects.length)return model.groups.filter(g=>config.subjects.includes(g.sigla));
  if(type==='reinforce'&&(config.reinforceProfiles||[]).length&&(config.reinforceProfiles||[]).reduce((n,p)=>n+p.qty,0)===config.counts.reinforce)
    return model.groups.filter(g=>config.reinforceProfiles.some(p=>p.subject===g.sigla));
  if(type==='consult'&&config.profiles.length&&config.profiles.reduce((n,p)=>n+p.qty,0)===config.counts.consult)
    return model.groups.filter(g=>config.profiles.some(p=>p.areas.includes(g.area)));
  return model.groups;
}
export const accessValue=(model,item,index)=>inScope(model.groups[index],item)?
  (model.access[item.slot]?.[index]?.opportunity||0)*(item.type==='consult'&&item.areas.length===2?shareFor(model):1):0;
export function prepare(model,config,tutors,excluded=[],locked=[]){
  const share=shareFor(model);
  const buckets=requests(config),byKey=new Map(),groups=new Map(),candidates=[];
  const quota=new Map(buckets.map(b=>[b.id,b.qty])),ex=new Set(excluded);
  const choices=[...activeAreas(model).map(a=>[a]),...allowedPairs(model,config).map(p=>p.split('|'))];
  function add(item){
    const key=itemKey(item);if(byKey.has(key))return byKey.get(key);
    const c={id:candidates.length,item,key,units:[],si:slotIndex(item.slot),
      tutors:tutors.filter(t=>tutorEligible(t,item))};
    candidates.push(c);byKey.set(key,c);return c;
  }
  for(const b of buckets){
    let activities=b.type==='consult'?
      (b.profile?[config.profiles.find(p=>p.id===b.profile).areas]:choices).map(areas=>({areas:canonicalAreas(areas)})):
      activeCourses(model).filter(c=>b.profile?c.sigla===config.reinforceProfiles.find(p=>p.id===b.profile)?.subject:!config.subjects.length||config.subjects.includes(c.sigla)).map(c=>({subject:c.sigla,areas:[c.area]}));
    const list=[];
    for(const slot of allowedSlots(config,b.type))for(const a of activities){
      const item={...a,type:b.type,slot,profile:b.profile,tutor:null,pinned:false};
      if(ex.has(itemKey(item))||!activityAllowed(model,config,item)||!hasAcademicEvidence(model,item))continue;
      list.push(add(item));
    }
    groups.set(b.id,list);
  }
  // Fixed or manually edited activities can be valid operatively despite no evidence.
  for(const item of locked){const c=add(item);const list=groups.get(bucketId(item));if(list&&!list.includes(c))list.push(c);}
  const days=Array.from(new Set(openSlots(config).map(s=>slotParts(s)[0]))),daySet=new Set(days),J=days.length||1;
  const units=[],unitMap=new Map();
  // Identical candidate sets are exactly interchangeable for linear coverage; merge.
  function unit(ids,w,d){
    if(!ids.length||(!w&&!d))return;
    const key=ids.join(',');let i=unitMap.get(key);
    if(i===undefined){i=units.length;unitMap.set(key,i);units.push({ids,w:0,d:0});for(const id of ids)candidates[id].units.push(i);}
    units[i].w+=w;units[i].d+=d;
  }
  const gIndex=new Map(model.groups.map((g,i)=>[g.id,i]));
  for(const type of TYPES){
    if(!config.counts[type])continue;
    for(const g of scopeFor(model,config,type)){
      const record=model.trajectories.records[gIndex.get(g.id)];
      if(!record?.contexts.length)continue;
      const eligible=candidates.filter(c=>c.item.type===type&&inScope(g,c.item));
      if(!eligible.length)continue;
      // Accumulate equal signature weight within each distinct context; then equal contexts.
      const weights=new Map();
      for(const sig of signatureWeights(record,model.scenario?.weighting)){
        weights.set(sig.mask,(weights.get(sig.mask)||0)+g.cupo*sig.weight);
      }
      for(const [mask,weight] of weights){
        const all=eligible.filter(c=>hasBit(mask,c.si)),individual=all.filter(c=>c.item.type!=='consult'||c.item.areas.length===1);
        unit(all.map(c=>c.id),share*weight,0);unit(individual.map(c=>c.id),(1-share)*weight,0);
        for(const day of days){
          unit(all.filter(c=>slotParts(c.item.slot)[0]===day).map(c=>c.id),0,share*weight/J);
          unit(individual.filter(c=>slotParts(c.item.slot)[0]===day).map(c=>c.id),0,(1-share)*weight/J);
        }
      }
    }
  }
  const flexibility=new Map(tutors.map(t=>[t.id,candidates.reduce((n,c)=>n+Number(c.tutors.some(x=>x.id===t.id)),0)]));
  return {model,config,tutors,buckets,quota,byKey,groups,candidates,units,flexibility,days,
    daySet,weightsW:Float64Array.from(units,u=>u.w),weightsD:Float64Array.from(units,u=>u.d)};
}
const blankTotals=()=>({weekly:0,daily:0,activeDaily:0,activeWeight:0});
export function evaluate(model,config,items){
  const metrics={},days=Array.from(new Set(openSlots(config).map(s=>slotParts(s)[0]))),J=days.length||1;
  const indices=new Map(model.groups.map((g,i)=>[g.id,i]));
  let weekly=0,daily=0;
  for(const type of TYPES){
    const scope=scopeFor(model,config,type);let total=0,unknown=0,partial=0,verified=0;
    let W=0,D=0,WA=0,DA=0,AW=0,AD=0,activeQ=0,activeAdj=0;
    let minW=0,maxW=0,minD=0,maxD=0,reached=0,reachedDays=0,totalDays=0,unresolvedContexts=0;
    const current=items.filter(x=>x.type===type);
    for(const g of scope){
      const r=model.trajectories.records[indices.get(g.id)];unresolvedContexts+=r?.unresolved.length||0;if(!r?.contexts.length){unknown+=g.cupo;continue;}
      total+=g.cupo;
      if(r.quality==='verifiable')verified+=g.cupo;else partial+=g.cupo;
      const choices=current.filter(x=>inScope(g,x)).map(x=>({slot:slotIndex(x.slot),day:slotParts(x.slot)[0],value:type==='consult'&&x.areas.length===2?shareFor(model):1}));
      let pW=0,pD=0,pAW=0,pAD=0,pAct=0,pActAdj=0,pActWeight=0;
      let loW=1,hiW=0,loD=1,hiD=0,pDays=new Set();
      for(const sig of signatureWeights(r,model.scenario?.weighting)){
        const weight=sig.weight;
        {
          const dv=Array(5).fill(0);for(const x of choices)if(hasBit(sig.mask,x.slot))dv[x.day]=Math.max(dv[x.day],x.value);
          const v=Math.max(...dv),w=Number(v>0),d=days.reduce((s,j)=>s+Number(dv[j]>0),0)/J,
            ad=days.reduce((s,j)=>s+dv[j],0)/J;
          pW+=weight*w;pD+=weight*d;pAW+=weight*v;pAD+=weight*ad;
          loW=Math.min(loW,w);hiW=Math.max(hiW,w);loD=Math.min(loD,d);hiD=Math.max(hiD,d);
          const active=days.filter(j=>sig.days&(1<<j));
          if(active.length){pAct+=weight*active.reduce((s,j)=>s+Number(dv[j]>0),0)/active.length;
            pActAdj+=weight*active.reduce((s,j)=>s+dv[j],0)/active.length;pActWeight+=weight;}
          days.forEach(j=>{if(dv[j]>0)pDays.add(j);});
        }
      }
      W+=g.cupo*pW;D+=g.cupo*pD;WA+=g.cupo*pAW;DA+=g.cupo*pAD;
      minW+=g.cupo*loW;maxW+=g.cupo*hiW;minD+=g.cupo*loD;maxD+=g.cupo*hiD;
      if(pActWeight){AW+=g.cupo*pAct/pActWeight;activeAdj+=g.cupo*pActAdj/pActWeight;activeQ+=g.cupo;}
      if(hiW)reached++;reachedDays+=pDays.size;totalDays+=days.length;
    }
    if(config.counts[type]){weekly+=WA;daily+=DA;}
    const pct=(n,q=total)=>q?100*n/q:null;
    metrics[type]={assigned:current.length,requested:config.counts[type],pending:Math.max(0,config.counts[type]-current.length),
      weeklyIndex:pct(WA,total+unknown),dailyIndex:pct(DA,total+unknown),weeklyConditional:pct(WA),dailyConditional:pct(DA),weeklyMin:pct(minW,total+unknown),weeklyMean:pct(W,total+unknown),weeklyMax:pct(maxW,total+unknown),
      dailyMin:pct(minD,total+unknown),dailyMean:pct(D,total+unknown),dailyMax:pct(maxD,total+unknown),
      academicDayIndex:pct(AW,activeQ),academicDayAdjusted:pct(activeAdj,activeQ),academicDayCupos:activeQ,
      reached,totalGroups:scope.length,reachedDays,totalDays,associatedCupos:total,
      unknownCupos:unknown,allCupos:total+unknown,partialCupos:partial,verifiableCupos:verified,
      unresolvedContexts,openDays:days.length};
  }
  return {modelVersion:MODEL_VERSION,objectives:{weekly,daily},metrics};
}
