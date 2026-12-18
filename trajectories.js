/** Reconstruct only observed, compatible course schedules. Never infer enrollments. */
import {BLOCKS, DAYS, SLOTS, TIMES, slotParts} from './data-model.js';
export const TRAJECTORY_LIMITS = Object.freeze({states: 512, transitions: 65536,
  signatures: 24000, contextCount: 4096});
export const slotIndex = s => SLOTS.indexOf(s);
export const hasBit = (mask,i) => Math.floor(mask / (2 ** i)) % 2 === 1;
const hourRoles = {teoricas:'Cát',ayudantias:'Ayu',laboratorios:'Lab',practicas:'Prá'};
const usable = p => p.cupo > 0 && p.hours.length > 0 && p.invalidHours === 0;
const occupancy = p => p.hours.reduce((m,h)=>m|(1n<<BigInt(h.dia*16+h.bloque-1)),0n);
const time = s => {const [h,m]=s.split(':').map(Number);return h*60+m;};
const uniq = values => [...new Set(values)];
const codeList = value => Array.isArray(value) ? value.flatMap(x=>x?.sigla?[x.sigla]:[]) : [];
function rawEvidence(mask) {
  const free=[], clash=[], adjacent=[], between=[], sameDay=[], days=[];
  const proximity=Array(SLOTS.length).fill(null);
  let opportunity=0;
  for(let d=0;d<DAYS.length;d++){
    const busy=BLOCKS.map(b=>b!==0 && Boolean(mask & (3n<<BigInt(d*16+b-1))));
    if(busy.some(Boolean))days.push(d);
    for(let j=0;j<BLOCKS.length;j++){
      const i=d*BLOCKS.length+j;
      if(busy.some(Boolean))sameDay.push(i);
      if(busy[j]){clash.push(i);continue;}
      free.push(i);
      const prev=busy.findLastIndex((v,k)=>v&&k<j),next=busy.findIndex((v,k)=>v&&k>j);
      if(prev>=0&&next>=0)between.push(i);
      if((prev>=0&&prev===j-1)||(next>=0&&next===j+1))adjacent.push(i);
      if((prev>=0&&next>=0)||(prev>=0&&prev===j-1)||(next>=0&&next===j+1))
        opportunity+=2**i;
      const now=TIMES[BLOCKS[j]],before=prev>=0?TIMES[BLOCKS[prev]]:null,after=next>=0?TIMES[BLOCKS[next]]:null;
      if(now)proximity[i]=[before?Math.max(0,time(now[0])-time(before[1])):null,
        after?Math.max(0,time(after[0])-time(now[1])):null];
    }
  }
  return {opportunity,days:days.reduce((m,d)=>m+(1<<d),0),free,clash,adjacent,between,sameDay,proximity};
}
function enumerate(base,codes,domains,limits) {
  // Ordering is deterministic. If an entire domain would exceed the computational
  // budget, do not sample combinations; omit that domain and mark partial.
  let masks=new Set([base]),transitions=0;
  const omitted=[],added=[];
  const rest=codes.map(c=>[c,domains.get(c)||[]])
    .sort((a,b)=>a[1].length-b[1].length||a[0].localeCompare(b[0]));
  for(const [code,dom] of rest){
    if(!dom.length){omitted.push(code);continue;}
    if(transitions+masks.size*dom.length>limits.transitions){omitted.push(code);continue;}
    const next=new Set();let capped=false;
    outer:for(const a of masks)for(const b of dom){
      transitions++;
      if(!(a&b))next.add(a|b);
      if(next.size>limits.states){capped=true;break outer;}
    }
    if(capped){omitted.push(code);continue;}
    if(!next.size)return {masks:[],omitted,added,conflict:code};
    masks=next;added.push(code);
  }
  return {masks:[...masks],omitted,added,conflict:null};
}
function combineStats(list) {
  const fields=['free','clash','adjacent','between','sameDay'];
  const stats=Array.from({length:SLOTS.length},()=>({free:0,clash:0,adjacent:0,between:0,sameDay:0,before:null,after:null}));
  for(const e of list){
    for(const f of fields)for(const i of e[f])stats[i][f]++;
    e.proximity.forEach((p,i)=>{if(!p)return;for(const [k,v] of [['before',p[0]],['after',p[1]]]){
      if(v!==null)stats[i][k]=stats[i][k]===null?v:Math.min(stats[i][k],v);
    }});
  }
  return stats;
}
function resolveContexts(data,campus,all,domains){
  const byCode=new Map(all.map(c=>[c.sigla,c]));
  const children=code=>all.filter(c=>c.parent===code).map(c=>c.sigla);
  const out=[];
  for(const career of data.planes_carreras||[]){
    if(career.sede!==campus||career.jornada!=='Diurna')continue;
    for(const mention of Object.values(career['menciones/especialidades']||{}))
    for(const plan of Object.values(mention.planes||{})){
      for(const [si,semester] of (plan.malla||[]).entries()){
        if(!semester||typeof semester!=='object'||!Object.keys(semester).length)continue;
        const codes=new Set(),focal=new Set(),missing=[],discrepancies=[],equivalences=[];
        for(const [sigla,meta] of Object.entries(semester)){
          let resolved=[];
          if(domains.get(sigla)?.length)resolved=[sigla];
          else {
            const alternatives=uniq((meta?.equivalencias||[]).map(codeList).filter(c=>c.length&&c.every(s=>domains.get(s)?.length)).map(c=>c.sort().join('|')));
            if(alternatives.length===1){resolved=alternatives[0].split('|');equivalences.push(sigla+' → '+resolved.join(' + '));}
            else {missing.push(sigla+(alternatives.length?' (equivalencia ambigua)':''));continue;}
          }
          const forCourse=new Set();
          for(const s of resolved){
            focal.add(s);forCourse.add(s);
            children(s).forEach(x=>forCourse.add(x));
          }
          for(const req of (meta?.requisitos||[]).flat()){
            if(req?.tipo==='CO'&&req.sigla?.slice(0,-1)===sigla&&/[LYT]$/.test(req.sigla)){
              if(domains.get(req.sigla)?.length)forCourse.add(req.sigla);
              else missing.push(req.sigla);
            }
          }
          for(const s of forCourse){
            if(domains.get(s)?.length)codes.add(s);else missing.push(s);
          }
          for(const [role,expected] of Object.entries(meta?.horas||{})){
            if(!hourRoles[role]||!(Number(expected)>0))continue;
            let lo=0;
            for(const s of forCourse){
              const counts=(byCode.get(s)?.parallels||[]).filter(usable).map(p=>p.hours.filter(h=>h.tipo===hourRoles[role]).length);
              if(counts.length)lo+=Math.min(...counts);
            }
            if(lo<Number(expected))discrepancies.push(sigla+' '+role);
          }
        }
        out.push({label:[career.nombre,plan.plan,si+1].join(' · '),codes:[...codes].sort(),focal:[...focal],
          missing:uniq(missing),discrepancies:uniq(discrepancies),equivalences,
          // a 1-course curricular record cannot certify the student's complete semester
          complete:Object.keys(semester).length>1&&!missing.length&&!discrepancies.length});
      }
    }
  }
  return out;
}
export function buildTrajectories(data,campus,all,groups,limits=TRAJECTORY_LIMITS){
  const domains=new Map(all.map(c=>[c.sigla,uniq(c.parallels.filter(usable).map(occupancy))]));
  const curriculum=resolveContexts(data,campus,all,domains);
  const records=[];let signatureCount=0,contextCount=0;
  for(const g of groups){
    const matched=curriculum.filter(c=>c.focal.includes(g.sigla));
    const fallback={label:'Paralelo y componentes observados',codes:[g.sigla,...all.filter(c=>c.parent===g.sigla).map(c=>c.sigla)].sort(),
      missing:['Contexto curricular no resuelto'],discrepancies:[],equivalences:[],complete:false};
    const contexts=matched.length?[...matched,fallback]:[fallback];
    const groupBudget=Math.max(1,Math.floor(limits.signatures/Math.max(1,groups.length)));
    const domainCount=new Set(contexts.map(c=>uniq([g.sigla,...c.codes]).sort().join('|'))).size;
    const contextLimits={...limits,states:Math.min(limits.states,Math.max(1,Math.floor(groupBudget/domainCount)))};
    const bySignature=new Map(),unresolved=[];
    // Equivalent requests with identical domain sets are enumerated only once.
    const cache=new Map();
    for(const c of contexts){
      if(c===fallback&&matched.length&&bySignature.size)continue;
      if(!usable(g)){unresolved.push({label:c.label,reason:'Horario base incompleto'});continue;}
      const codes=uniq([g.sigla,...c.codes]).sort();const cacheKey=codes.join('|');
      let e=cache.get(cacheKey);
      if(!e){
        if(contextCount>=limits.contextCount){unresolved.push({label:c.label,reason:'Límite de contextos'});continue;}
        contextCount++;
        const result=enumerate(occupancy(g),codes.filter(x=>x!==g.sigla),domains,contextLimits);
        if(!result.masks.length){e={reason:'Sin combinación compatible de horarios observados: '+result.conflict};}
        else{
          const raw=result.masks.map(rawEvidence),map=new Map();
          for(const s of raw){const key=s.opportunity+':'+s.days;
            if(!map.has(key))map.set(key,{mask:s.opportunity,days:s.days});}
          const signatures=[...map.values()].sort((a,b)=>a.mask-b.mask||a.days-b.days);
          e={signatures,patterns:raw.length,stats:combineStats(raw),omitted:result.omitted};
        }
        cache.set(cacheKey,e);
      }
      if(e.reason){unresolved.push({label:c.label,reason:e.reason});continue;}
      const signatureKey=e.signatures.map(s=>s.mask+':'+s.days).join(',');
      const quality=c.complete&&!e.omitted.length?'verifiable':'partial';
      const details={label:c.label,missing:c.missing,discrepancies:c.discrepancies,
        equivalents:c.equivalences,omitted:e.omitted,quality};
      if(bySignature.has(signatureKey)){
        const previous=bySignature.get(signatureKey);previous.contexts.push(details);
        if(!previous.domainKeys.includes(cacheKey)){
          previous.domainKeys.push(cacheKey);previous.patterns+=e.patterns;
          previous.stats=previous.stats.map((a,i)=>{const b=e.stats[i],o={};
            for(const k of ['free','clash','adjacent','between','sameDay'])o[k]=a[k]+b[k];
            for(const k of ['before','after'])o[k]=a[k]===null?b[k]:b[k]===null?a[k]:Math.min(a[k],b[k]);return o;});
        }
        if(quality==='partial')previous.quality='partial';
      }else{
        if(signatureCount+e.signatures.length>limits.signatures){unresolved.push({label:c.label,reason:'Límite de firmas del modelo'});continue;}
        signatureCount+=e.signatures.length;
        bySignature.set(signatureKey,{...e,quality,contexts:[details],domainKeys:[cacheKey]});
      }
    }
    const resolved=[...bySignature.values()];
    const quality=!resolved.length?'indeterminate':unresolved.length||resolved.some(c=>c.quality==='partial')?'partial':'verifiable';
    records.push({quality,contexts:resolved,unresolved});
  }
  const summary={signatureCount,contextCount,curricula:curriculum.length,verifiedCurricula:curriculum.filter(c=>c.complete).length};
  for(const k of ['verifiable','partial','indeterminate']){summary[k]=records.filter(r=>r.quality===k).length;summary[k+'Cupos']=groups.reduce((s,g,i)=>s+(records[i].quality===k?g.cupo:0),0);}
  return {records,summary,limits};
}
export function slotEvidence(model,index,slot){
  const r=model.trajectories.records[index],si=slotIndex(slot);
  if(!r||si<0||!r.contexts.length)return {quality:'indeterminate',opportunity:0,observedFree:null,
    between:false,adjacent:false,sameDay:false,before:null,after:null,contexts:0};
  let opportunity=0,observedFree=0,between=false,adjacent=false,sameDay=false,before=null,after=null;
  for(const c of r.contexts){
    opportunity+=c.signatures.reduce((s,v)=>s+Number(hasBit(v.mask,si)),0)/c.signatures.length/r.contexts.length;
    const st=c.stats[si];observedFree+=st.free/c.patterns/r.contexts.length;
    between||=st.between>0;adjacent||=st.adjacent>0;sameDay||=st.sameDay>0;
    if(st.before!==null)before=before===null?st.before:Math.min(before,st.before);
    if(st.after!==null)after=after===null?st.after:Math.min(after,st.after);
  }
  return {quality:r.quality,opportunity,observedFree,between,adjacent,sameDay,before,after,
    contexts:r.contexts.length,unresolved:r.unresolved.length};
}
