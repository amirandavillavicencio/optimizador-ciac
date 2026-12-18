/** MILP formulation. constraints.js remains the final validation authority. */
import {BLOCKS,DAYS,SLOTS,TYPES} from './data-model.js';
import {itemKey,bucketId,validatePlan} from './constraints.js';
import {prepare,EPS} from './coverage.js';
import {makeResult,frontier} from './engine.js';
export const MILP_LIMITS=Object.freeze({milliseconds:12000,perSolveMs:2400,wasmPages:8192,
  maxVariables:40000,maxRows:45000,maxNonzeros:700000,maxLPChars:10000000});
function readLEB(bytes,p){let v=0,n=0;while(p<bytes.length&&n<35){const b=bytes[p++];v+=(b&127)*2**n;if(!(b&128))return [v,p];n+=7;}throw Error('LEB inválido');}
function leb(v){const a=[];do{let n=v%128;v=Math.floor(v/128);a.push(n+(v?128:0));}while(v);return a;}
/** Clamp the memory declaration in the pinned, locally vendored WASM module.
 * Refuse unknown layouts rather than silently load without the memory bound. */
export function capWasmMemory(buffer,maxPages=MILP_LIMITS.wasmPages){
  const bytes=new Uint8Array(buffer);if(bytes[0]!==0||bytes[1]!==97||bytes[2]!==115||bytes[3]!==109)throw Error('WASM inválido');
  let pos=8,changed=false;const parts=[bytes.slice(0,8)];
  while(pos<bytes.length){
    const start=pos,id=bytes[pos++];const [size,p]=readLEB(bytes,pos),end=p+size;
    if(end>bytes.length)throw Error('Sección WASM inválida');
    if(id===5){
      let [count,j]=readLEB(bytes,p);let flags,min,max;
      [flags,j]=readLEB(bytes,j);[min,j]=readLEB(bytes,j);
      if(count!==1||flags!==1)throw Error('Declaración de memoria WASM no reconocida');
      [max,j]=readLEB(bytes,j);
      if(j!==end||min>maxPages)throw Error('No se puede acotar memoria WASM');
      const payload=Uint8Array.from([1,1,...leb(min),...leb(Math.min(max,maxPages))]);
      parts.push(Uint8Array.from([5,...leb(payload.length)]),payload);changed=true;
    }else parts.push(bytes.slice(start,end));
    pos=end;
  }
  if(!changed)throw Error('No se encontró memoria WASM local');
  const capped=new Uint8Array(parts.reduce((s,p)=>s+p.length,0));let offset=0;
  for(const p of parts){capped.set(p,offset);offset+=p.length;}
  if(!WebAssembly.validate(capped))throw Error('WASM limitado no válido');
  return capped;
}
const x=id=>'x'+id,y=(id,t)=>'a'+id+'_'+t,z=id=>'u'+id;
function linear(terms){
  return terms.map(([name,value])=>(value<0?'- ':'+ ')+(Math.abs(value)===1?'1':Math.abs(value).toPrecision(16))+' '+name).join(' ')||'0';
}
function lpModel(ctx,mode,locked,limits=MILP_LIMITS){
  const cs=ctx.candidates,rows=[],assignments=[],binary=cs.map(c=>x(c.id));
  let nonzeros=0;
  const add=(t,op,value)=>{if(!t.length){if((op==='='&&value!==0)||(op==='>='&&value>0))throw Error('Restricción imposible');return;}
    nonzeros+=t.length;if(nonzeros>limits.maxNonzeros||rows.length>=limits.maxRows)throw Error('Modelo rebasa presupuesto MILP');rows.push(' c'+rows.length+': '+linear(t)+' '+op+' '+value);};
  const ids=(cands)=>cands.map(c=>[x(c.id),1]);
  for(const b of ctx.buckets)add(ids(cs.filter(c=>bucketId(c.item)===b.id)),'<=',b.qty);
  for(const typ of TYPES)for(const slot of SLOTS)add(ids(cs.filter(c=>c.item.type===typ&&c.item.slot===slot)),'<=',1);
  if(mode==='staffed'){
    for(const c of cs){
      const a=c.tutors.map(t=>({c,t,ti:ctx.tutors.indexOf(t),name:y(c.id,ctx.tutors.indexOf(t))}));
      assignments.push(...a);binary.push(...a.map(v=>v.name));
      add([[x(c.id),-1],...a.map(v=>[v.name,1])],'=',0);
    }
    for(const t of ctx.tutors){
      const own=assignments.filter(v=>v.t.id===t.id),a=pred=>own.filter(pred).map(v=>[v.name,1]);
      add(a(()=>true),'<=',t.max);
      for(const typ of TYPES)if(t.limits?.[typ]!=null)add(a(v=>v.c.item.type===typ),'<=',t.limits[typ]);
      for(const slot of SLOTS)add(a(v=>v.c.item.slot===slot),'<=',1);
      for(let d=0;d<DAYS.length;d++){
        if(t.daily!=null)add(a(v=>v.c.item.slot.startsWith(d+':')),'<=',t.daily);
        if(t.consecutive!=null)for(let i=0;i<BLOCKS.length-t.consecutive;i++){
          const window=new Set(BLOCKS.slice(i,i+t.consecutive+1).map(b=>d+':'+b));
          add(a(v=>window.has(v.c.item.slot)),'<=',t.consecutive);
        }
      }
    }
  }
  for(const p of locked){
    const c=ctx.byKey.get(itemKey(p));if(!c)throw Error('Fijación fuera de dominio');
    add([[x(c.id),1]],'=',1);
    if(mode==='staffed'){
      const a=assignments.find(a=>a.c===c&&a.t.id===p.tutor);if(!a)throw Error('Tutor fijado fuera de dominio');
      add([[a.name,1]],'=',1);
    }
  }
  ctx.units.forEach((u,i)=>add([[z(i),1],...u.ids.map(id=>[x(id),-1])],'<=',0));
  const count=ids(cs),weekly=ctx.units.flatMap((u,i)=>u.w>0?[[z(i),u.w]]:[]),daily=ctx.units.flatMap((u,i)=>u.d>0?[[z(i),u.d]]:[]);
  const bounds=ctx.units.map((_,i)=>' 0 <= '+z(i)+' <= 1').join('\n');
  const complexity={variables:binary.length+ctx.units.length,rows:rows.length,nonzeros};
  if(complexity.variables>limits.maxVariables||complexity.rows>limits.maxRows||complexity.nonzeros>limits.maxNonzeros)throw Error('Modelo rebasa el presupuesto MILP; se conserva búsqueda local');
  let base=rows.join('\n')+'\n',binaryText=binary.join('\n ');
  function lp(obj,conditions){
    const extra=conditions.map(([t,op,val],i)=>' e'+i+': '+linear(t)+' '+op+' '+val).join('\n');
    const text='Maximize\n obj: '+linear(obj)+'\nSubject To\n'+base+extra+'\nBounds\n'+bounds+'\nBinary\n '+binaryText+'\nEnd\n';
    if(text.length>limits.maxLPChars)throw Error('LP excede presupuesto de memoria');
    return text;
  }
  function selected(solution,native){
    const vals=solution.colValue,pinned=new Map(locked.map(i=>[itemKey(i),i])),out=[];
    for(const c of cs){
      if(!(vals[native.getColByName(x(c.id))]>.5))continue;
      let tutor=null;if(mode==='staffed'){
        const a=assignments.filter(a=>a.c===c&&vals[native.getColByName(a.name)]>.5);
        if(a.length!==1)throw Error('Asignación MILP no integral');tutor=a[0].t.id;
      }
      out.push({...c.item,tutor,pinned:pinned.has(c.key)});
    }return out;
  }
  function warm(native,items){
    const map=new Map(items.map(i=>[itemKey(i),i])),indices=[],values=[];
    for(const c of cs){indices.push(native.getColByName(x(c.id)));values.push(map.has(c.key)?1:0);}
    for(const a of assignments){indices.push(native.getColByName(a.name));values.push(map.get(a.c.key)?.tutor===a.t.id?1:0);}
    native.setSolution({indices,values});
  }
  return {lp,count,weekly,daily,selected,warm,complexity};
}
/** Academic service types have disjoint capacities, no shared tutor constraints.
 * Solve their coverage models separately and compose the found fronts exactly
 * by Cartesian product; do not certify a global front from partial fronts.
 * Staffed problems must stay joint. */
async function splitAcademic(highs,input,localPlans,limits,progress){
  const start=performance.now(),{model,config,tutors,locked=[],excluded=[]}=input;
  const ctx={model,config,tutors};const trials=[],found={},plans=localPlans.slice();
  const compose=()=>{
    if(!found.consult||!found.reinforce)return;
    for(const c of found.consult)for(const r of found.reinforce){
      const both=[c,r];const items=[...c.items,...r.items].sort((a,b)=>a.slot.localeCompare(b.slot)||a.type.localeCompare(b.type)||itemKey(a).localeCompare(itemKey(b)));
      const errors=validatePlan(model,config,items,tutors,'academic',excluded);
      const objectives={weekly:c.objectives.weekly+r.objectives.weekly,daily:c.objectives.daily+r.objectives.daily};
      const q={mode:'academic',criterion:'balanced',items,errors,quality:both.some(p=>p.quality!=='local')?'milp-feasible':'local',proof:null,modelVersion:c.modelVersion,objectives,score:objectives.weekly,metrics:{consult:c.metrics.consult,reinforce:r.metrics.reinforce}};
      if(!q.errors.length)plans.push(q);
    }
    progress(frontier(plans),trials.slice());
  };
  function sub(type){
    const other=type==='consult'?'reinforce':'consult',cfg={...config,counts:{...config.counts,[other]:0},
      profiles:type==='consult'?config.profiles:[],reinforceProfiles:type==='reinforce'?config.reinforceProfiles:[]};
    const filtered={...input,config:cfg,locked:locked.filter(i=>i.type===type),excluded:excluded.filter(k=>k.startsWith(type+'~'))};
    const subctx={model,config:cfg,tutors};const initial=frontier(localPlans.map(p=>makeResult(subctx,'academic',p.items.filter(i=>i.type===type),'local',null,filtered.excluded)));
    return {filtered,initial};
  }
  const subByType=Object.fromEntries(TYPES.map(type=>[type,sub(type)]));
  for(const type of TYPES)found[type]=subByType[type].initial;
  for(const [i,type] of ['reinforce','consult'].entries()){
    const {filtered,initial}=subByType[type],remaining=limits.milliseconds-(performance.now()-start);
    if(remaining<400)break;
    const budget=Math.min(remaining,Math.max(400,remaining/(TYPES.length-i)));
    try{
      const out=await optimizeMILP(highs,filtered,initial,{...limits,milliseconds:budget,perSolveMs:Math.min(1600,limits.perSolveMs),primaryOnly:true});
      found[type]=frontier([...initial,...out.plans]);trials.push(...out.trials.map(t=>({...t,service:type})));
      compose();
    }catch(error){trials.push({service:type,error:String(error)});}
  }
  return {plans:frontier(plans),trials,elapsed:performance.now()-start,split:true};
}
export async function optimizeMILP(highs,input,localPlans,limits=MILP_LIMITS,progress=()=>{}){
  if(input.mode==='academic'&&TYPES.every(type=>input.config.counts[type]>0))return splitAcademic(highs,input,localPlans,limits,progress);
  const start=performance.now(),{model,config,tutors,mode,locked=[],excluded=[]}=input;
  const ctx=prepare(model,config,tutors,excluded,locked);
  if(!ctx.candidates.length||!ctx.units.length)return {plans:frontier(localPlans),trials:[],elapsed:performance.now()-start};
  const form=lpModel(ctx,mode,locked,limits);
  const plans=localPlans.slice(),trials=[];const deadline=start+limits.milliseconds-400;
  const requested=config.counts.consult+config.counts.reinforce;
  let fatal=false;
  let bestCount=Math.max(0,...plans.map(p=>p.items.length)),countCertified=bestCount===requested;
  function best(primary){return frontier(plans).slice().sort((a,b)=>b.objectives[primary]-a.objectives[primary])[0];}
  const run=(name,objective,conditions,seed,metric,certifiable=false)=>{
    const remaining=deadline-performance.now();if(fatal||remaining<150)return null;
    const text=form.lp(objective,conditions),t=performance.now();
    let native;
    try{
      native=highs.createModel({format:'lp',data:text});
      native.options.set({output_flag:false,time_limit:Math.min(remaining,limits.perSolveMs)/1000,mip_rel_gap:0,mip_abs_gap:0});
      try{if(seed)form.warm(native,seed.items);}catch{/* local incumbent is retained outside WASM */}
      native.run();
      const status=native.getModelStatus(),bound=native.info.get('mip_dual_bound');
      const trial={name,status,ms:performance.now()-t,bound:Number.isFinite(bound)?bound:null,complexity:form.complexity};
      trials.push(trial);
      const feasible=native.info.get('primal_solution_status')===2;
      if(!feasible)return null;
      const items=form.selected(native.getSolution(),native);
      const errors=validatePlan(model,config,items,tutors,mode,excluded);
      if(errors.length||locked.some(p=>!items.some(i=>itemKey(i)===itemKey(p)&&i.tutor===p.tutor&&i.pinned)))return null;
      const r=makeResult(ctx,mode,items,'milp-feasible',null,excluded);
      // Validate independent recomputed count/coverage floors, not just WASM feasibility.
      for(const [terms,op,target] of conditions){
        const actual=terms===form.count?items.length:terms===form.weekly?r.objectives.weekly:terms===form.daily?r.objectives.daily:null;
        if(actual!==null&&(op==='='?Math.abs(actual-target)>1e-5:op==='>='?actual<target-1e-5:actual>target+1e-5))return null;
      }
      const v=metric==='count'?items.length:r.objectives[metric],objectiveValue=native.getObjectiveValue();
      if(Math.abs(v-objectiveValue)>Math.max(1e-5,Math.abs(v)*1e-7))return null;
      const optimal=status===7&&Number.isFinite(bound)&&Math.abs(bound-v)<=Math.max(1e-5,Math.abs(v)*1e-7);trial.value=v;trial.optimal=optimal;
      r.proof={subproblem:name,status:optimal?'optimal':'feasible',objective:metric,value:v,bound:trial.bound,
        countCertified,domain:'contextos modelados y límites de cálculo declarados'};
      if(optimal&&certifiable&&countCertified)r.quality='certified';
      plans.push(r);bestCount=Math.max(bestCount,items.length);progress(frontier(plans),trials);
      return {r,optimal};
    }catch(error){trials.push({name,error:String(error),ms:performance.now()-t});if(error instanceof WebAssembly.RuntimeError||String(error).includes('Aborted'))fatal=true;return null;}
    finally{try{native?.dispose();}catch{fatal=true;}}
  };
  if(!countCertified){
    const r=run('cantidad',form.count,[],frontier(plans)[0],'count');
    if(r?.optimal)countCertified=true;
    if(bestCount===requested)countCertified=true;
  }
  const minCount=()=>[[form.count,countCertified?'=':'>=',bestCount]];
  const primaryW=run('semanal',form.weekly,minCount(),best('weekly'),'weekly');
  const w=best('weekly');
  if(!limits.primaryOnly&&w&&primaryW?.optimal)run('semanal lexicográfico',form.daily,[...minCount(),[form.weekly,'>=',primaryW.r.objectives.weekly-EPS]],primaryW.r,'daily',true);
  const primaryD=run('diario',form.daily,minCount(),best('daily'),'daily');
  if(!limits.primaryOnly&&primaryD?.optimal)run('diario lexicográfico',form.weekly,[...minCount(),[form.daily,'>=',primaryD.r.objectives.daily-EPS]],primaryD.r,'weekly',true);
  const low=best('daily')?.objectives.weekly,high=best('weekly')?.objectives.weekly;
  if(!limits.primaryOnly&&Number.isFinite(low)&&high-low>EPS)for(const f of [.5,.25,.75]){
    const floor=low+(high-low)*f;
    const seed=frontier(plans).filter(p=>p.objectives.weekly>=floor-EPS).sort((a,b)=>b.objectives.daily-a.objectives.daily)[0];
    const r=run('épsilon '+f,form.daily,[...minCount(),[form.weekly,'>=',floor]],seed,'daily');
    if(r?.optimal)run('épsilon lexicográfico '+f,form.weekly,[...minCount(),[form.weekly,'>=',floor],[form.daily,'>=',r.r.objectives.daily-EPS]],r.r,'weekly',true);
  }
  return {plans:frontier(plans),trials,complexity:form.complexity,elapsed:performance.now()-start};
}
export {lpModel};
