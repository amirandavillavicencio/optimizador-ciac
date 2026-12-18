const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),zlib=require('node:zlib');
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json'));
const mods=Promise.all([import('./data-model.js'),import('./constraints.js'),import('./engine.js'),import('./coverage.js'),import('./milp.js'),import('./vendor/highs.mjs')]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`);
for(const campus of Object.keys(raw.horario_asignaturas)){
 test(campus+' · cobertura independiente, deduplicación, Pareto y contrafactual',async()=>{
  const [D,C,E,V]=await mods,m=D.parseAcademic(raw,campus,'2027-1'),cfg=C.emptyConfig();
  cfg.opening=Object.fromEntries(Array.from({length:5},(_,d)=>[d,{start:3,end:d<3?11:9}]));
  cfg.counts={consult:10,reinforce:4};
  assert.equal(m.trajectories.records.length,m.groups.length);
  for(const rec of m.trajectories.records){
    const keys=rec.contexts.map(c=>c.signatures.map(s=>s.mask+':'+s.days).join(','));
    assert.equal(new Set(keys).size,keys.length);
    for(const c of rec.contexts)assert.equal(new Set(c.signatures.map(s=>s.mask+':'+s.days)).size,c.signatures.length);
    if(rec.quality==='verifiable')assert.ok(!rec.unresolved.length&&rec.contexts.every(c=>c.quality==='verifiable'));
  }
  const r=E.solveLocalPlans(m,cfg,[],'academic'),f=E.frontier(r.plans);
  assert.ok(f.length);assert.ok(f.every(p=>p.items.length===14));
  for(const p of f){
    assert.deepEqual(C.validatePlan(m,cfg,p.items,[],'academic'),[]);
    const ids=new Set(p.items.map(x=>r.ctx.byKey.get(C.itemKey(x)).id));
    const units=r.ctx.units.filter(u=>u.ids.some(id=>ids.has(id)));
    near(p.objectives.weekly,units.reduce((s,u)=>s+u.w,0));
    near(p.objectives.daily,units.reduce((s,u)=>s+u.d,0));
    assert.ok(f.every(q=>q===p||!E.dominates(q,p)));
    for(const t of D.TYPES){const x=p.metrics[t];
      assert.ok(x.weeklyMin<=x.weeklyMean+1e-7&&x.weeklyMean<=x.weeklyMax+1e-7);
      assert.ok(x.dailyMin<=x.dailyMean+1e-7&&x.dailyMean<=x.dailyMax+1e-7);
      assert.equal(x.openDays,5);assert.ok(x.academicDayIndex+1e-7>=x.dailyMean);
      assert.equal(x.associatedCupos,x.partialCupos+x.verifiableCupos);
      assert.equal(x.allCupos,x.associatedCupos+x.unknownCupos);
    }
    const x=p.items[0],ex=E.explain(m,cfg,p.items,x,[],'academic','weekly');
    const base=V.evaluate(m,cfg,p.items.slice(1)).objectives;
    for(const k of ['weekly','daily'])near(ex.contribution[k],p.objectives[k]-base[k]);
    for(const a of ex.alternatives){
      assert.deepEqual(C.validatePlan(m,cfg,[...p.items.slice(1),a.item],[],'academic'),[]);
      const actual=V.evaluate(m,cfg,[...p.items.slice(1),a.item]).objectives;
      for(const k of ['weekly','daily'])near(a.delta[k],actual[k]-p.objectives[k]);
    }
  }
 });
 test(campus+' · MILP frente a enumeración exacta de un bloque',async()=>{
  const [D,C,E,V,M,H]=await mods,m=D.parseAcademic(raw,campus,'2027-1'),cfg=C.emptyConfig();
  cfg.opening={0:{start:3,end:5}};cfg.counts={consult:1,reinforce:0};cfg.pairs=[];
  const input={model:m,config:cfg,tutors:[],mode:'academic',locked:[],excluded:[]};
  const local=E.solveLocalPlans(m,cfg,[],'academic'),ctx=local.ctx;
  const exact=E.frontier(ctx.candidates.map(c=>E.makeResult(ctx,'academic',[c.item])));
  assert.ok(exact.length);
  const binary=zlib.gunzipSync(fs.readFileSync('vendor/highs.wasm.gz'));
  const capped=M.capWasmMemory(binary);
  const highs=await H.default({instantiateWasm:(imports,success)=>{WebAssembly.instantiate(capped,imports).then(r=>success(r.instance,r.module));return {};}});
  const result=await M.optimizeMILP(highs,input,E.frontier(local.plans),{...M.MILP_LIMITS,milliseconds:5000,perSolveMs:1000});
  assert.ok(result.trials.some(t=>t.optimal),'Sin certificado de solucionador');
  assert.ok(result.plans.some(p=>p.quality==='certified'),'Sin certificado lexicográfico');
  for(const p of result.plans){
    assert.ok(exact.some(q=>Math.abs(p.objectives.weekly-q.objectives.weekly)<1e-5&&Math.abs(p.objectives.daily-q.objectives.daily)<1e-5));
    assert.deepEqual(C.validatePlan(m,cfg,p.items,[],'academic'),[]);
  }
 });
}
