/** Two-objective maximum weighted coverage; no attendance probabilities. */
import {slotParts,TYPES,evidence} from './data-model.js';
import {itemKey,bucketId,configErrors,validatePlan,tutorCanTake,tutorEligible} from './constraints.js';
import {prepare,evaluate,accessValue,EPS,MODEL_VERSION,objectiveSpec} from './coverage.js';
import {band,distributionSettings,distributionCounts,temporalRank,rankCompare,academicLoss,withinLoss} from './distribution.js';
export {accessValue,prepare};
export const CRITERIA=Object.freeze({
  balanced:{label:'Punto representativo de Pareto'},weekly:{label:'Alcance semanal'},daily:{label:'Oportunidad diaria'},
  'temporal-spread':{label:'Distribución por franjas'},'temporal-afternoon':{label:'Mayor presencia en la tarde'},
  'pareto-1':{label:'Alternativa Pareto 1'},'pareto-2':{label:'Alternativa Pareto 2'},manual:{label:'Edición manual'},
});
export const LOCAL_LIMITS=Object.freeze({iterations:8,unitVisits:25000000});
const lex=(a,b)=>a-b;
function compare(a,b,spec){
  if(!b)return 1;
  if(a.count!==b.count)return a.count-b.count;
  if(spec.floor!==null){
    const fa=a.weekly>=spec.floor-EPS,fb=b.weekly>=spec.floor-EPS;
    if(fa!==fb)return fa?1:-1;
    if(!fa&&Math.abs(a.weekly-b.weekly)>EPS)return a.weekly-b.weekly;
  }
  const p=spec.primary,q=p==='weekly'?'daily':'weekly';
  return Math.abs(a[p]-b[p])>EPS?a[p]-b[p]:
    Math.abs(a[q]-b[q])>EPS?a[q]-b[q]:0;
}
function empty(ctx){return {items:[],count:0,weekly:0,daily:0,covered:new Uint8Array(ctx.units.length),occupied:new Set(),counts:new Map()};}
function marginal(ctx,state,c,budget){
  let weekly=0,daily=0;
  if(budget)budget.visits+=c.units.length;
  for(const i of c.units)if(!state.covered[i]){weekly+=ctx.weightsW[i];daily+=ctx.weightsD[i];}
  return {weekly,daily};
}
function place(ctx,state,item){
  const c=ctx.byKey.get(itemKey(item));
  if(!c)throw new Error('Actividad no incluida en el dominio.');
  const g=marginal(ctx,state,c);state.weekly+=g.weekly;state.daily+=g.daily;
  for(const u of c.units)state.covered[u]=1;
  state.items.push({...item});state.count++;state.occupied.add(item.type+':'+item.slot);
  const b=bucketId(item);state.counts.set(b,(state.counts.get(b)||0)+1);return state;
}
function build(ctx,items){const s=empty(ctx);for(const item of items)place(ctx,s,item);return s;}
function eligible(ctx,state,c){return !state.occupied.has(c.item.type+':'+c.item.slot)&&(state.counts.get(bucketId(c.item))||0)<(ctx.quota.get(bucketId(c.item))||0);}
function chooseTutor(ctx,s,c,mode,preferred=null){
  if(mode==='academic')return null;
  const eligible=c.tutors.filter(t=>tutorCanTake(t,c.item,s.items));
  if(!eligible.length)return undefined;
  eligible.sort((a,b)=>Number(b.id===preferred)-Number(a.id===preferred)||
    ctx.flexibility.get(a.id)-ctx.flexibility.get(b.id)||
    s.items.filter(x=>x.tutor===a.id).length-s.items.filter(x=>x.tutor===b.id).length||
    a.id.localeCompare(b.id));
  return eligible[0].id;
}
/** Bounded simultaneous assignment, with MRV and original validator rules.
 * Reassign movable activities without altering any fixed activity or tutor.
 * Infeasibility is proven only when the tree is exhausted. */
export function assignTeam(items,tutors,maxNodes=2500){
  const fixed=items.filter(i=>i.pinned).map(i=>({...i})),todo=items.filter(i=>!i.pinned);
  const assigned=[];let visits=0,capped=false;
  for(const item of fixed){if(!tutorCanTake(tutors.find(t=>t.id===item.tutor),item,assigned))return {items:null,visits,capped:false};assigned.push(item);}
  function search(rest){
    if(!rest.length)return assigned.slice();
    if(++visits>maxNodes){capped=true;return null;}
    let best=-1,choices=null;
    for(let i=0;i<rest.length;i++){
      const options=tutors.filter(t=>tutorCanTake(t,rest[i],assigned));
      if(!options.length)return null;
      if(!choices||options.length<choices.length){best=i;choices=options;}
    }
    const item=rest[best],remaining=rest.filter((_,i)=>i!==best);
    choices.sort((a,b)=>Number(b.id===item.tutor)-Number(a.id===item.tutor)||a.id.localeCompare(b.id));
    for(const t of choices){
      assigned.push({...item,tutor:t.id});
      const result=search(remaining);if(result)return result;
      assigned.pop();if(capped)return null;
    }
    return null;
  }
  const result=search(todo);return {items:result,visits,capped};
}
function bestReassigned(ctx,state,mode,spec,budget,bucketIds=null,skip=null){
  if(mode!=='staffed'||budget.repairs>=96||budget.nodes>=20000)return null;
  const proposals=[];
  for(const c of ctx.candidates){
    if(c.key===skip||!c.tutors.length||!eligible(ctx,state,c)||bucketIds&&!bucketIds.includes(bucketId(c.item)))continue;
    const gain=marginal(ctx,state,c,budget);proposals.push({count:state.count+1,weekly:state.weekly+gain.weekly,daily:state.daily+gain.daily,item:c.item});
  }
  proposals.sort((a,b)=>-compare(a,b,spec)||itemKey(a.item).localeCompare(itemKey(b.item)));
  for(const p of proposals.slice(0,24)){
    if(++budget.repairs>96||budget.nodes>=20000)return null;
    const r=assignTeam([...state.items,p.item],ctx.tutors,Math.min(2500,20000-budget.nodes));
    budget.nodes+=r.visits;
    if(r.items)return build(ctx,r.items);
  }
  return null;
}
function bestAdd(ctx,s,mode,spec,budget,bucketIds=null,skip=null,preferred=null){
  let best=null;
  for(const bucket of ctx.buckets){
    if(bucketIds&&!bucketIds.includes(bucket.id))continue;
    if((s.counts.get(bucket.id)||0)>=bucket.qty)continue;
    for(const c of ctx.groups.get(bucket.id)){
      if(c.key===skip||!eligible(ctx,s,c))continue;
      const tutor=chooseTutor(ctx,s,c,mode,preferred);if(tutor===undefined)continue;
      const g=marginal(ctx,s,c,budget);
      const v={count:s.count+1,weekly:s.weekly+g.weekly,daily:s.daily+g.daily,item:{...c.item,tutor}};
      const cmp=compare(v,best,spec);
      if(cmp>EPS||(!cmp&&best&&(v.item.areas.length<best.item.areas.length||
        (v.item.areas.length===best.item.areas.length&&c.key<itemKey(best.item)))))best=v;
    }
  }
  return best;
}
function construct(ctx,mode,spec,locked,order,budget){
  let s=build(ctx,locked);
  for(;;){
    let v=null;
    if(order==='interleaved')v=bestAdd(ctx,s,mode,spec,budget);
    else for(const type of order){
      const ids=ctx.buckets.filter(b=>b.type===type);
      v=bestAdd(ctx,s,mode,spec,budget,ids.filter(b=>b.profile).map(b=>b.id))||
        bestAdd(ctx,s,mode,spec,budget,[type]);
      if(v)break;
    }
    if(!v){const repair=bestReassigned(ctx,s,mode,spec,budget);if(!repair)return s;s=repair;continue;}place(ctx,s,v.item);
  }
}
function improve(ctx,state,mode,spec,budget){
  for(let step=0;step<LOCAL_LIMITS.iterations&&budget.visits<LOCAL_LIMITS.unitVisits;step++){
    let best=state;
    // Relocate/replace one existing activity and repair pending resources.
    for(let i=0;i<state.items.length&&budget.visits<LOCAL_LIMITS.unitVisits;i++){
      const old=state.items[i];if(old.pinned)continue;
      const rem=state.items.filter((_,j)=>j!==i),r=build(ctx,rem);
      const v=bestAdd(ctx,r,mode,spec,budget,[bucketId(old)],null,old.tutor);
      if(v&&compare(v,best,spec)>EPS)best=place(ctx,build(ctx,rem),v.item);
      if(state.count<ctx.buckets.reduce((n,b)=>n+b.qty,0)){
        // Try alternate tutor assignment, plus another activity.
        const c=ctx.byKey.get(itemKey(old));
        const options=[];
        if(v)options.push(v.item);
        const other=bestAdd(ctx,r,mode,spec,budget,[bucketId(old)],itemKey(old));if(other)options.push(other.item);
        if(mode==='staffed')for(const t of c.tutors)if(t.id!==old.tutor&&tutorCanTake(t,old,rem))options.push({...old,tutor:t.id});
        for(const option of options){
          const n=place(ctx,build(ctx,rem),option),add=bestAdd(ctx,n,mode,spec,budget);
          if(add){place(ctx,n,add.item);if(compare(n,best,spec)>EPS)best=n;}
        }
      }
    }
    if(best===state){
      // Swap time slots (including cross-type swaps) while honoring original bucket and tutor constraints.
      for(let i=0;i<state.items.length&&budget.visits<LOCAL_LIMITS.unitVisits;i++)for(let j=i+1;j<state.items.length;j++){
        const a=state.items[i],b=state.items[j];if(a.pinned||b.pinned||a.slot===b.slot)continue;
        const ca=ctx.byKey.get(itemKey({...a,slot:b.slot})),cb=ctx.byKey.get(itemKey({...b,slot:a.slot}));
        if(!ca||!cb)continue;
        const rest=state.items.filter((_,k)=>k!==i&&k!==j);
        for(const order of [[ca,cb],[cb,ca]]){
          const n=build(ctx,rest);let ok=true;
          for(const c of order){
            if(!eligible(ctx,n,c)){ok=false;break;}
            const t=chooseTutor(ctx,n,c,mode);if(t===undefined){ok=false;break;}
            place(ctx,n,{...c.item,tutor:t});
          }
          if(ok&&compare(n,best,spec)>EPS)best=n;
        }
      }
    }
    // Joint reassignment plus replacement or insertion; bounded and optional.
    if(mode==='staffed'&&best===state){
      const add=bestReassigned(ctx,state,mode,spec,budget);if(add&&compare(add,best,spec)>EPS)best=add;
      if(best===state)for(let i=0;i<state.items.length&&budget.repairs<96&&budget.nodes<20000;i++){
        const old=state.items[i];if(old.pinned)continue;const rem=build(ctx,state.items.filter((_,j)=>j!==i));
        const r=bestReassigned(ctx,rem,mode,spec,budget,[bucketId(old)],itemKey(old));
        if(r&&compare(r,best,spec)>EPS)best=r;
      }
    }
    if(best===state)break;state=best;
  }
  return state;
}
function local(ctx,mode,spec,locked,seeds=[]){
  const budget={visits:0,repairs:0,nodes:0};
  let best=null;
  for(const order of ['interleaved',['consult','reinforce'],['reinforce','consult']]){
    const s=construct(ctx,mode,spec,locked,order,budget);
    if(compare(s,best,spec)>EPS)best=s;
    if(budget.visits>=LOCAL_LIMITS.unitVisits)break;
  }
  for(const s of seeds){const a=build(ctx,s);if(compare(a,best,spec)>EPS)best=a;}
  return improve(ctx,best,mode,spec,budget);
}
export function summarize(model,config,items,criterion='balanced'){
  const result=evaluate(model,config,items);
  // Compatibility with old export; score is not a combined objective.
  return {...result,score:criterion==='daily'?result.objectives.daily:result.objectives.weekly};
}
export function makeResult(ctx,mode,items,quality='local',proof=null,excluded=[]){
  const sorted=items.slice().sort((a,b)=>a.slot.localeCompare(b.slot)||a.type.localeCompare(b.type)||itemKey(a).localeCompare(itemKey(b)));
  return {mode,criterion:'balanced',items:sorted,errors:validatePlan(ctx.model,ctx.config,sorted,ctx.tutors,mode,excluded),
    quality,proof,...summarize(ctx.model,ctx.config,sorted)};
}
export function dominates(a,b){
  if(a.items.length!==b.items.length)return a.items.length>b.items.length;
  const x=a.objectives,y=b.objectives;
  return x.weekly>=y.weekly-EPS&&x.daily>=y.daily-EPS&&(x.weekly>y.weekly+EPS||x.daily>y.daily+EPS);
}
export function frontier(plans){
  const valid=plans.filter(p=>p?.objectives&&!p.errors?.length&&!p.operational);
  const unique=[];
  for(const p of valid){
    const existing=unique.findIndex(q=>q.items.length===p.items.length&&Math.abs(q.objectives.weekly-p.objectives.weekly)<EPS&&Math.abs(q.objectives.daily-p.objectives.daily)<EPS);
    if(existing<0)unique.push(p);
    else if(p.quality==='certified'&&unique[existing].quality!=='certified')unique[existing]=p;
  }
  return unique.filter(p=>!unique.some(q=>q!==p&&dominates(q,p))).sort((a,b)=>b.objectives.weekly-a.objectives.weekly||a.objectives.daily-b.objectives.daily);
}
export function labelFrontier(plans){
  const f=frontier(plans);if(!f.length)return {};
  const selected=Math.floor((f.length-1)/2),map={};
  const put=(key,p)=>map[key]={...p,criterion:key,score:key==='daily'?p.objectives.daily:p.objectives.weekly};
  put('weekly',f[0]);put('daily',f.at(-1));put('balanced',f[selected]);
  // At most five representatives. No weighted combination; indices by order on the frontier.
  const rest=f.filter((_,i)=>i!==0&&i!==f.length-1&&i!==selected);
  if(rest.length){put('pareto-1',rest[0]);if(rest.length>1)put('pareto-2',rest.at(-1));}
  return map;
}
export function solveLocalPlans(model,config,tutors,mode='academic',locked=[],excluded=[]){
  const errors=[...configErrors(model,config),...validatePlan(model,config,locked,tutors,mode,excluded)];
  if(errors.length)return {errors,ctx:null,plans:[]};
  const ctx=prepare(model,config,tutors,excluded,locked);
  const fixed=locked.map(x=>({...x,pinned:true}));
  const w=local(ctx,mode,objectiveSpec('weekly'),fixed),d=local(ctx,mode,objectiveSpec('daily'),fixed,[w.items]);
  const w2=local(ctx,mode,objectiveSpec('weekly'),fixed,[w.items,d.items]);
  const seeds=[w2.items,d.items];const plans=[makeResult(ctx,mode,w2.items,'local',null,excluded),makeResult(ctx,mode,d.items,'local',null,excluded)];
  const low=Math.min(w2.weekly,d.weekly),high=Math.max(w2.weekly,d.weekly);
  if(high-low>EPS)for(const f of [.25,.5,.75]){
    const r=local(ctx,mode,objectiveSpec('daily',low+(high-low)*f),fixed,seeds);
    plans.push(makeResult(ctx,mode,r.items,'local',null,excluded));
  }
  return {errors:[],ctx,plans};
}
/** Separate operational search. Academic objectives and Pareto labels are unchanged.
 * Every candidate retains the reference resource/bucket counts and passes both
 * per-service index floors; the final result is independently evaluated.
 * A time/visit limit bounds the additional worker work, not the allowed loss. */
export function withOperational(ctx,mode,plans,excluded=[]){
  const map=labelFrontier(plans),cfg=distributionSettings(ctx.config),ref=map[cfg.reference];
  if(cfg.mode==='off'||!ref||!ref.items.length)return map;
  const selected=TYPES.filter(t=>cfg.scope==='both'||t===cfg.scope);
  const unitType=ctx.units.map(u=>ctx.candidates[u.ids[0]].item.type);
  const totals=items=>{
    const covered=new Uint8Array(ctx.units.length),values=Object.fromEntries(TYPES.map(t=>[t,[0,0]]));
    for(const item of items)for(const u of ctx.byKey.get(itemKey(item)).units)if(!covered[u]){
      covered[u]=1;const v=values[unitType[u]];v[0]+=ctx.weightsW[u];v[1]+=ctx.weightsD[u];
    }
    return {covered,values};
  };
  const floor=Object.fromEntries(TYPES.map(t=>[t,['weekly','daily'].map(k=>
    Math.max(0,(ref.metrics[t][k+'Index']??0)-cfg.maxLoss)*ref.metrics[t].allCupos/100)]));
  const meets=(values,t)=>values[0]>=floor[t][0]-EPS&&values[1]>=floor[t][1]-EPS;
  const signature=items=>items.map(itemKey).sort().join(';');
  const countBuckets=items=>{const a=new Map();for(const i of items)a.set(bucketId(i),(a.get(bucketId(i))||0)+1);return JSON.stringify([...a].sort());};
  const refBuckets=countBuckets(ref.items);
  const seeds=[ref,...plans.filter(p=>p&&!p.errors?.length&&countBuckets(p.items)===refBuckets&&
    withinLoss(academicLoss(ref,p),cfg.maxLoss))];
  const uniqueSeeds=[...new Map(seeds.map(p=>[signature(p.items),p])).values()];
  const modes=cfg.mode==='both'?['spread','afternoon']:[cfg.mode];
  const report={...cfg,found:[],limited:false};
  for(const goal of modes){
    // Retain the best available feasible result even when the additional search is interrupted.
    const deadline=performance.now()+1400;
    let visits=0,repairs=0,stopped=false;
    const exhausted=()=>visits>=12000000||performance.now()>=deadline;
    const rank=items=>temporalRank(distributionCounts(items),cfg.scope,goal);
    const referenceRank=rank(ref.items);
    const sorted=uniqueSeeds.slice().sort((a,b)=>rankCompare(rank(b.items),rank(a.items)));
    let best=sorted[0].items;
    for(const seed of sorted.slice(0,5)){
      let items=seed.items;
      for(let step=0;step<12;step++){
        if(exhausted()){stopped=true;break;}
        const current=rank(items);
        let next=null,nextRank=current,nextScore=null;
        const counts=distributionCounts(items);
        for(let i=0;i<items.length&&!exhausted();i++){
          const old=items[i];if(old.pinned||!selected.includes(old.type))continue;
          const rest=items.filter((_,j)=>i!==j),r=totals(rest),existing=new Set(rest.map(x=>x.type+':'+x.slot));
          visits+=rest.reduce((n,x)=>n+ctx.byKey.get(itemKey(x)).units.length,0);
          const row=counts[old.type];row[band(old.slot)]--;
          for(const c of ctx.groups.get(bucketId(old))||[]){
            if(exhausted())break;
            if(c.key===itemKey(old)||existing.has(c.item.type+':'+c.item.slot)||band(c.item.slot)===band(old.slot))continue;
            row[band(c.item.slot)]++;
            const target=temporalRank(counts,cfg.scope,goal);
            row[band(c.item.slot)]--;
            const cmp=rankCompare(target,nextRank);
            if(rankCompare(target,current)<=0||cmp<0)continue;
            const value=r.values[old.type].slice();
            visits+=c.units.length;
            for(const u of c.units)if(!r.covered[u]){value[0]+=ctx.weightsW[u];value[1]+=ctx.weightsD[u];}
            if(!meets(value,old.type))continue;
            const other=TYPES.find(t=>t!==old.type),combined=value.map((v,k)=>v+r.values[other][k]);
            const score=cfg.reference==='daily'?[combined[1],combined[0]]:combined;
            if(cmp===0&&nextScore&&rankCompare(score,nextScore)<=EPS)continue;
            let proposal;
            if(mode==='academic')proposal=[...rest,{...c.item,tutor:null}];
            else{
              const tutor=c.tutors.find(t=>tutorCanTake(t,c.item,rest));
              if(tutor)proposal=[...rest,{...c.item,tutor:tutor.id}];
              else if(c.tutors.length&&repairs++<24)proposal=assignTeam([...rest,c.item],ctx.tutors,2500).items;
            }
            if(!proposal||validatePlan(ctx.model,ctx.config,proposal,ctx.tutors,mode,excluded).length)continue;
            next=proposal;nextRank=target;nextScore=score;
          }
          row[band(old.slot)]++;
        }
        if(!next)break;
        items=next;
        if(rankCompare(rank(items),rank(best))>0)best=items;
      }
      if(exhausted()){stopped=true;break;}
    }
    report.limited ||= stopped;
    if(rankCompare(rank(best),referenceRank)<=0)continue;
    const plan=makeResult(ctx,mode,best,'operational',null,excluded),loss=academicLoss(ref,plan);
    if(plan.errors.length||!withinLoss(loss,cfg.maxLoss)||countBuckets(plan.items)!==refBuckets)continue;
    if(Object.values(map).some(p=>p.operational&&signature(p.items)===signature(plan.items)))continue;
    const key='temporal-'+goal;
    map[key]={...plan,criterion:key,operational:{goal,scope:cfg.scope,reference:cfg.reference,maxLoss:cfg.maxLoss,loss,
      referenceDistribution:distributionCounts(ref.items),distribution:distributionCounts(plan.items),limited:stopped}};
    report.found.push(key);
  }
  for(const p of Object.values(map))p.distributionSearch=report;
  return map;
}
export function solveAlternatives(model,config,tutors,mode,locked=[],excluded=[]){
  const r=solveLocalPlans(model,config,tutors,mode,locked,excluded);
  if(r.errors.length)return Object.fromEntries(['balanced','weekly','daily'].map(criterion=>[criterion,{mode,criterion,items:locked,errors:r.errors}]));
  return withOperational(r.ctx,mode,r.plans,excluded);
}
export function solve(model,config,tutors,mode='academic',criterion='balanced',locked=[],excluded=[]){
  const r=solveAlternatives(model,config,tutors,mode,locked,excluded);return r[criterion]||r.balanced;
}
export function explain(model,config,items,item,tutors,mode,criterion,excluded=[]){
  const ctx=prepare(model,config,tutors,excluded,items);
  const rem=items.filter(x=>itemKey(x)!==itemKey(item)),state=build(ctx,rem);
  const gain=marginal(ctx,state,ctx.byKey.get(itemKey(item)));
  const candidates=[];
  for(const c of ctx.groups.get(bucketId(item))||[]){
    if(c.key===itemKey(item)||!eligible(ctx,state,c))continue;
    const tutor=chooseTutor(ctx,state,c,mode,item.tutor);if(tutor===undefined)continue;
    // A fixed activity may only be changed explicitly by the user; alternative
    // retains its pinned flag and is validated against the original constraints.
    const alternative={...c.item,tutor,pinned:item.pinned};
    if(validatePlan(model,config,[...rem,alternative],tutors,mode,excluded).length)continue;
    const v=marginal(ctx,state,c);
    candidates.push({item:alternative,contribution:v,delta:{weekly:v.weekly-gain.weekly,daily:v.daily-gain.daily}});
  }
  // Return the non-dominated one-replacement alternatives, with extremes and
  // representative interior points, not a weighted ranking.
  candidates.sort((a,b)=>b.contribution.weekly-a.contribution.weekly||b.contribution.daily-a.contribution.daily||itemKey(a.item).localeCompare(itemKey(b.item)));
  const alternatives=[];let bestD=-Infinity;
  for(const c of candidates){if(c.contribution.daily>bestD+EPS){alternatives.push(c);bestD=c.contribution.daily;}}
  const visible=alternatives.length<=5?alternatives:[0,.25,.5,.75,1].map(f=>alternatives[Math.round(f*(alternatives.length-1))]);
  const key=criterion==='daily'?'daily':'weekly';
  return {gain:gain[key],contribution:gain,alternatives:visible.map(a=>({...a,gain:a.contribution[key]})),alternativeCount:alternatives.length,
    rows:evidence(model,item).map(g=>({...g,...model.access[item.slot][g.index],access:accessValue(model,item,g.index)}))};
}
