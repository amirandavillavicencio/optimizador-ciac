const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib');
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json'));
test('Enumeración acotada solo retorna testigos completos; sin omitir dominios',async()=>{
 const {enumerate}=await import('./trajectories.js');
 const domains=new Map([['a',[2n,4n]],['b',[2n,8n]],['c',[16n,32n]]]);
 const exact=enumerate(1n,['a','b','c'],domains,{states:100,transitions:1000});
 const brute=new Set();for(const a of domains.get('a'))for(const b of domains.get('b'))for(const c of domains.get('c'))if(!(a&b)&&!(a&c)&&!(b&c))brute.add(1n|a|b|c);
 assert.deepEqual(new Set(exact.masks),brute);assert.equal(exact.truncated,false);
 const capped=enumerate(1n,['a','b','c'],domains,{states:1,transitions:1000});
 assert.equal(capped.truncated,true);assert.equal(capped.masks.length,1);assert.ok(brute.has(capped.masks[0]));
 const contradiction=enumerate(1n,['a','b'],new Map([['a',[2n]],['b',[2n]]]),{states:100,transitions:1000});
 assert.equal(contradiction.masks.length,0);assert.ok(contradiction.conflict);
});
test('Cadena simultánea de dos reasignaciones resuelve bloqueo inicial, respeta fijaciones y carga',async()=>{
 const {assignTeam}=await import('./engine.js'),{tutorCanTake}=await import('./constraints.js');
 // Abstract constraint fixture, not academic/employment records.
 const act=(slot,tutor,pinned=false)=>({type:'consult',slot,areas:['Matemática','Física'],tutor,pinned});
 const tutor=(id,slots)=>({id,slots,max:1,daily:1,consecutive:1,limits:{consult:1},roles:['consult'],areas:['Matemática','Física']});
 const team=[tutor('a',['0:3','0:7']),tutor('b',['0:3','0:5']),tutor('c',['0:5'])];
 const initial=[act('0:3','a'),act('0:5','b')],pending=act('0:7',null);
 assert.ok(!team.some(t=>tutorCanTake(t,pending,initial)));
 const repaired=assignTeam([...initial,pending],team);
 assert.ok(repaired.items&&!repaired.capped);assert.equal(repaired.items.length,3);
 assert.deepEqual(Object.fromEntries(repaired.items.map(i=>[i.slot,i.tutor])),{'0:3':'b','0:5':'c','0:7':'a'});
 assert.equal(assignTeam([{...initial[0],pinned:true},initial[1],pending],team).items,null);
 assert.equal(assignTeam([...initial,pending],team,0).capped,true);
});
for(const campus of Object.keys(raw.horario_asignaturas)){
 test(campus+' · MILP con tutores contra exhaustivo: restricciones compartidas',async()=>{
  const [D,C,E,V,M,H]=await Promise.all([import('./data-model.js'),import('./constraints.js'),import('./engine.js'),import('./coverage.js'),import('./milp.js'),import('./vendor/highs.mjs')]);
  const m=D.parseAcademic(raw,campus,'2027-1'),cfg=C.emptyConfig();cfg.opening={0:{start:3,end:5}};cfg.counts={consult:1,reinforce:1};cfg.subjects=['MAT070'];
  const slots=C.openSlots(cfg);const tutors=['a','b'].map(id=>({id,slots,max:1,daily:1,consecutive:1,limits:{consult:1,reinforce:1},roles:['consult','reinforce'],areas:D.AREAS,subjects:['MAT070']}));
  const ctx=V.prepare(m,cfg,tutors);const candidates=ctx.candidates.flatMap(c=>c.tutors.map(t=>({...c.item,tutor:t.id})));
  const all=[];for(const a of candidates)for(const b of candidates){const item=[a,b];if(!C.validatePlan(m,cfg,item,tutors,'staffed').length)all.push(E.makeResult(ctx,'staffed',item));}
  const exact=E.frontier(all);assert.ok(exact.length);
  const binary=M.capWasmMemory(zlib.gunzipSync(fs.readFileSync('vendor/highs.wasm.gz')));
  const highs=await H.default({instantiateWasm:(imports,success)=>{WebAssembly.instantiate(binary,imports).then(r=>success(r.instance,r.module));return {};}});
  const seed=E.solveLocalPlans(m,cfg,tutors,'staffed');const result=await M.optimizeMILP(highs,{model:m,config:cfg,mode:'staffed',tutors},E.frontier(seed.plans),{...M.MILP_LIMITS,milliseconds:5000,perSolveMs:1000});
  assert.ok(result.trials.some(t=>t.optimal));assert.ok(result.plans.every(p=>!C.validatePlan(m,cfg,p.items,tutors,'staffed').length));
  assert.ok(result.plans.every(p=>exact.some(q=>Math.abs(p.objectives.weekly-q.objectives.weekly)<1e-5&&Math.abs(p.objectives.daily-q.objectives.daily)<1e-5)));
  const academic=E.solveLocalPlans(m,cfg,[],'academic');
  const joined=await M.optimizeMILP(highs,{model:m,config:cfg,mode:'academic',tutors:[]},E.frontier(academic.plans),{...M.MILP_LIMITS,milliseconds:5000,perSolveMs:1000});
  assert.ok(joined.split);assert.ok(joined.trials.some(t=>t.service==='consult')&&joined.trials.some(t=>t.service==='reinforce'));
  for(const p of joined.plans){
   const recomputed=V.evaluate(m,cfg,p.items);
   assert.ok(Math.abs(recomputed.objectives.weekly-p.objectives.weekly)<1e-5&&Math.abs(recomputed.objectives.daily-p.objectives.daily)<1e-5);
   assert.deepEqual(C.validatePlan(m,cfg,p.items,[],'academic'),[]);
   assert.notEqual(p.quality,'certified');
  }

 });
}
