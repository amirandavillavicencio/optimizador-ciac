// Run from repo root. The optional PREVIOUS_ENGINE points at the previous commit checkout.
import fs from 'node:fs';
import {parseAcademic,slotParts,SLOTS} from '../data-model.js';
import {emptyConfig,validatePlan,itemKey} from '../constraints.js';
import {solveLocalPlans,frontier,makeResult} from '../engine.js';
import {evaluate,prepare} from '../coverage.js';
import {capWasmMemory,lpModel,MILP_LIMITS,optimizeMILP} from '../milp.js';
import loadHighs from '../vendor/highs.mjs';
import {gunzipSync} from 'node:zlib';
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json'));
const cfg=emptyConfig();cfg.opening=Object.fromEntries(Array.from({length:5},(_,day)=>[day,{start:3,end:day<3?11:9}]));cfg.counts={consult:10,reinforce:0};
const camps=['Santiago Vitacura','Santiago San Joaquín'];
const summarize=(p)=>({n:p.items.length,w:p.objectives.weekly,d:p.objectives.daily,weekly:p.metrics.consult.weeklyIndex,daily:p.metrics.consult.dailyIndex,
  conditionalW:p.metrics.consult.weeklyConditional,conditionalD:p.metrics.consult.dailyConditional,quality:p.quality,
  morning:p.items.filter(i=>[1,3,5,7].includes(slotParts(i.slot)[1])).length,lunch:p.items.filter(i=>slotParts(i.slot)[1]===0).length,afternoon:p.items.filter(i=>slotParts(i.slot)[1]>=9).length,
  items:p.items});
const report=(m,config=cfg,locked=[])=>{const t=performance.now(),r=solveLocalPlans(m,config,[],'academic',locked);return {ms:performance.now()-t,plans:frontier(r.plans),ctx:r.ctx}};
const highs=await loadHighs({instantiateWasm:(imports,success)=>{WebAssembly.instantiate(capWasmMemory(gunzipSync(fs.readFileSync('vendor/highs.wasm.gz'))),imports).then(r=>success(r.instance,r.module));return {};}});
for(const campus of camps){
 const m=parseAcademic(raw,campus,'2027-1'),base=report(m);
 const scenarios=[['default',{}],['low',{limits:{states:256,signatures:8000,transitions:32768}}],['high',{limits:{states:8192,signatures:64000,transitions:1048576}}],['between',{presence:'between'}],['sameDay',{presence:'sameDay'}],['factor0.5',{share:.5}],['factor1',{share:1}],['uniformUnion',{weighting:'union'}]];
 const basePlans=base.plans;
 for(const [name,opts] of scenarios){
   const start=performance.now(),v=name==='default'?m:parseAcademic(raw,campus,'2027-1',opts),parseMs=performance.now()-start,r=name==='default'?base:report(v);
   const result={campus,name,parseMs,localMs:r.ms,summary:v.trajectories.summary,plans:r.plans.map(summarize),crossBase:basePlans.map(p=>evaluate(v,cfg,p.items).objectives)};
   if(name==='low'||name==='high'){
    let changed=0,disappeared=0,created=0;
    for(const slot of SLOTS)for(let i=0;i<m.groups.length;i++){
      const a=m.access[slot][i].opportunity,b=v.access[slot][i].opportunity;
      if(Math.abs(a-b)>1e-8)changed++;if(a>0&&!b)disappeared++;if(!a&&b>0)created++;
    }
    Object.assign(result,{changed,disappeared,created});
   }
   console.log(JSON.stringify(result));
 }
 if(process.env.PREVIOUS_ENGINE){
   const {parseAcademic:oldParse}=await import(process.env.PREVIOUS_ENGINE+'/data-model.js'),{solveLocalPlans:oldSolve,frontier:oldFrontier}=await import(process.env.PREVIOUS_ENGINE+'/engine.js');
   const old=oldParse(raw,campus,'2027-1'),ol=oldFrontier(oldSolve(old,cfg,[],'academic').plans);
   let oldOnly=0,newOnly=0,avgOld=0,avgNew=0,omitted=0;
   for(const slot of SLOTS)for(let i=0;i<m.groups.length;i++){const a=old.access[slot][i].opportunity,b=m.access[slot][i].opportunity;oldOnly+=Number(a>0&&!b);newOnly+=Number(b>0&&!a);avgOld+=a;avgNew+=b;}
   for(const rec of old.trajectories.records)for(const c of rec.contexts)for(const d of c.contexts)if(d.omitted?.length)omitted++;
   console.log(JSON.stringify({campus,name:'legacy',oldSummary:old.trajectories.summary,omitted,oldOnly,newOnly,avgOld,avgNew,oldPlans:ol.map(summarize),oldInNew:ol.map(p=>evaluate(m,cfg,p.items).objectives)}));
 }
 if(campus==='Santiago Vitacura'){
   const ctx=base.ctx,form=lpModel(ctx,'academic',[],MILP_LIMITS),aft=ctx.candidates.filter(c=>c.item.type==='consult'&&slotParts(c.item.slot)[1]>=9).map(c=>['x'+c.id,1]);
   // These rows are counterfactual audit constraints only, never applied in the planner.
   for(const presence of ['without','with'])for(const objective of ['weekly','daily']){
     const cond=[[form.count,'=',10],[aft,presence==='with'?'>=':'=',presence==='with'?1:0]];
     let incumbent;
     if(presence==='without'){
       const restricted=structuredClone(cfg);restricted.blockers=Array.from({length:5},(_,day)=>[9,11,13,15].map(block=>({type:'consult',day,block:String(block)}))).flat();
       incumbent=report(m,restricted).plans.sort((a,b)=>b.objectives[objective]-a.objectives[objective])[0];
     }else{
       // One valid witness with afternoon; exact solver may improve. Choose promising single pin by marginal.
       const rank=ctx.candidates.filter(c=>slotParts(c.item.slot)[1]>=9).map(c=>({c,v:c.units.reduce((s,i)=>s+(objective==='weekly'?ctx.weightsW[i]:ctx.weightsD[i]),0)})).sort((a,b)=>b.v-a.v);
       if(rank.length)incumbent=report(m,cfg,[{...rank[0].c.item,pinned:true}]).plans.sort((a,b)=>b.objectives[objective]-a.objectives[objective])[0];
     }
     const native=highs.createModel({format:'lp',data:form.lp(form[objective],cond)});
     native.options.set({output_flag:false,time_limit:8,mip_rel_gap:0,mip_abs_gap:0});
     if(incumbent)try{form.warm(native,incumbent.items)}catch{}
     const start=performance.now();native.run();const status=native.getModelStatus(),bound=native.info.get('mip_dual_bound'),feasible=native.info.get('primal_solution_status')===2;
     let p=incumbent;
     if(feasible){const items=form.selected(native.getSolution(),native);const q=makeResult(ctx,'academic',items,'milp-feasible');if(!q.errors.length&&items.length===10&&(presence==='with'?items.some(i=>slotParts(i.slot)[1]>=9):items.every(i=>slotParts(i.slot)[1]<9))&&(!p||q.objectives[objective]>=p.objectives[objective]-1e-6))p=q;}
     console.log(JSON.stringify({campus,name:'afternoon',presence,objective,status,bound,ms:performance.now()-start,plan:p?summarize(p):null,certified:status===7&&p&&Math.abs(bound-p.objectives[objective])<1e-5}));
     native.dispose();
   }
   for(const ms of [1000,5000,12000]){
    const out=await optimizeMILP(highs,{model:m,config:cfg,tutors:[],mode:'academic'},base.plans,{...MILP_LIMITS,milliseconds:ms});
    console.log(JSON.stringify({campus,name:'time',limit:ms,elapsed:out.elapsed,plans:out.plans.map(summarize),trials:out.trials}));
   }
 }
}
