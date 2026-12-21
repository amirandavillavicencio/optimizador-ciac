const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json'));
const mods=Promise.all([import('./data-model.js'),import('./constraints.js'),import('./engine.js'),import('./distribution.js'),import('./coverage.js')]);
const opening=()=>Object.fromEntries(Array.from({length:5},(_,day)=>[day,{start:3,end:day<3?11:9}]));
function validate(D,C,E,O,V,m,config,tutors,mode,plans,locked=[],excluded=[]){
 const ref=plans[config.distribution.reference];
 const buckets=p=>p.items.map(C.bucketId).sort();
 for(const p of Object.values(plans)){
  assert.deepEqual(C.validatePlan(m,config,p.items,tutors,mode,excluded),[]);
  assert.ok(locked.every(x=>p.items.some(i=>i.pinned&&C.itemKey(i)===C.itemKey(x)&&i.tutor===x.tutor)));
  if(!p.operational)continue;
  assert.equal(p.quality,'operational');assert.equal(p.proof,null);assert.deepEqual(buckets(p),buckets(ref));
  const recomputed=V.evaluate(m,config,p.items),loss=O.academicLoss(ref,recomputed);
  assert.ok(O.withinLoss(loss,config.distribution.maxLoss));assert.deepEqual(loss,p.operational.loss);
  assert.ok(O.rankCompare(O.temporalRank(O.distributionCounts(p.items),config.distribution.scope,p.operational.goal),O.temporalRank(O.distributionCounts(ref.items),config.distribution.scope,p.operational.goal))>0);
  assert.ok(E.frontier(Object.values(plans)).every(x=>!x.operational));
 }
}
for(const campus of Object.keys(raw.horario_asignaturas)){
 test(campus+' · tolerancia configurable, 10 consultorías y conservación de Pareto',async()=>{
  const [D,C,E,O,V]=await mods,m=D.parseAcademic(raw,campus,'2027-1'),config=C.emptyConfig();
  config.opening=opening();config.counts.consult=10;
  const r=E.solveLocalPlans(m,config,[]),base=E.labelFrontier(r.plans);
  for(const maxLoss of [0,0.6,2,100]){
   config.distribution.maxLoss=maxLoss;
   const plans=E.withOperational(r.ctx,'academic',r.plans);
   validate(D,C,E,O,V,m,config,[],'academic',plans);
   for(const k of Object.keys(base))assert.deepEqual(plans[k].items,base[k].items);
   if(maxLoss===100){const p=plans['temporal-spread']||plans['temporal-afternoon'];assert.ok(p,'Debe existir una alternativa operativa con tolerancia amplia');assert.ok(O.distributionCounts(p.items).consult[2]>0);}
  }
  config.distribution.mode='off';assert.deepEqual(E.withOperational(r.ctx,'academic',r.plans),base);
  config.distribution.maxLoss=-1;assert.ok(C.configErrors(m,config).length);
 });
 test(campus+' · dos servicios, tutores limitados, reserva, fijación y bloqueo',async()=>{
  const [D,C,E,O,V]=await mods,m=D.parseAcademic(raw,campus,'2027-1'),config=C.emptyConfig();
  config.opening=opening();config.counts={consult:4,reinforce:3};
  config.profiles=[{id:'r1',areas:['Matemática','Física'],qty:1}];config.subjects=['MAT070'];config.reinforceProfiles=[{id:'r2',subject:'MAT070',qty:1}];config.blockers=[{type:'both',day:4,block:'*'}];
  config.distribution.maxLoss=2;
  const tutors=['a','b'].map(id=>({id,slots:C.openSlots(config),max:3,daily:2,consecutive:2,limits:{consult:2,reinforce:1},roles:['consult','reinforce'],areas:D.AREAS,subjects:['MAT070']}));
  const pre=E.solveLocalPlans(m,config,tutors,'staffed'),ref=E.labelFrontier(pre.plans).weekly;
  const locked=[{...ref.items.find(i=>i.profile==='r1'),pinned:true}],excluded=[C.itemKey(ref.items.find(i=>!i.profile))];
  const r=E.solveLocalPlans(m,config,tutors,'staffed',locked,excluded);
  assert.ok(r.plans.length);
  const plans=E.withOperational(r.ctx,'staffed',r.plans,excluded);
  validate(D,C,E,O,V,m,config,tutors,'staffed',plans,locked,excluded);
  assert.ok(Object.values(plans).every(x=>x.items.length===6));
 });
}
