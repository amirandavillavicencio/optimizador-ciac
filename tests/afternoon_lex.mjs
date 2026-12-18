import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import loadHighs from '../vendor/highs.mjs';import {parseAcademic,slotParts} from '../data-model.js';import {emptyConfig} from '../constraints.js';import {prepare} from '../coverage.js';import {makeResult} from '../engine.js';import {lpModel,capWasmMemory,MILP_LIMITS} from '../milp.js';
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json')),m=parseAcademic(raw,'Santiago Vitacura','2027-1'),cfg=emptyConfig();
cfg.opening=Object.fromEntries(Array.from({length:5},(_,day)=>[day,{start:3,end:day<3?11:9}]));cfg.counts={consult:10,reinforce:0};
const ctx=prepare(m,cfg,[]),form=lpModel(ctx,'academic',[],MILP_LIMITS),aft=ctx.candidates.filter(c=>slotParts(c.item.slot)[1]>=9).map(c=>['x'+c.id,1]);
const previous=process.argv[2]?fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(JSON.parse):[];
const highs=await loadHighs({instantiateWasm:(imports,success)=>{WebAssembly.instantiate(capWasmMemory(gunzipSync(fs.readFileSync('vendor/highs.wasm.gz'))),imports).then(r=>success(r.instance,r.module));return {};}});
for(const scenario of ['with','without']){
 const cond=[[form.count,'=',10],[aft,scenario==='with'?'>=':'=',scenario==='with'?1:0]];
 // First certify the primary objective rather than hardcoding the known result.
 const a=highs.createModel({format:'lp',data:form.lp(form.weekly,cond)});
 a.options.set({output_flag:false,time_limit:8,mip_rel_gap:0,mip_abs_gap:0});
 const seed=previous.find(p=>p.name==='afternoon'&&p.presence===scenario&&p.objective==='weekly'&&p.certified);if(seed)form.warm(a,seed.plan.items);a.run();
 const status=a.getModelStatus(),bound=a.info.get('mip_dual_bound'),primary=makeResult(ctx,'academic',form.selected(a.getSolution(),a));
 a.dispose();if(status!==7||primary.errors.length||Math.abs(primary.objectives.weekly-bound)>1e-5){console.log(JSON.stringify({scenario,status,bound,primary:primary.objectives,certified:false,reason:'Primario no certificado en esta ejecución'}));continue;}
 const b=highs.createModel({format:'lp',data:form.lp(form.daily,[...cond,[form.weekly,'>=',primary.objectives.weekly-1e-7]])});
 b.options.set({output_flag:false,time_limit:10,mip_rel_gap:0,mip_abs_gap:0});form.warm(b,primary.items);b.run();
 const code=b.getModelStatus(),dual=b.info.get('mip_dual_bound'),r=makeResult(ctx,'academic',form.selected(b.getSolution(),b));
 console.log(JSON.stringify({scenario,primary:primary.objectives,weeklyBound:bound,status:code,dailyBound:dual,objectives:r.objectives,errors:r.errors,items:r.items,certified:code===7&&Math.abs(dual-r.objectives.daily)<1e-5&&r.objectives.weekly>=bound-1e-5}));b.dispose();
}
