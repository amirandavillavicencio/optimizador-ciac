const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const raw=JSON.parse(fs.readFileSync('data/horarios-2027-1.json'));
const modules=Promise.all([import('./data-model.js'),import('./constraints.js'),import('./coverage.js'),import('./engine.js'),import('./views.js')]);
for(const campus of Object.keys(raw.horario_asignaturas)){
 test(campus+' · perfiles únicos en generación, reservas, edición y tutores',async()=>{
  const [D,C,V,E,U]=await modules,m=D.parseAcademic(raw,campus,'2027-1'),cfg=C.emptyConfig();
  cfg.opening=Object.fromEntries(D.DAYS.map((_,i)=>[i,{start:3,end:11}]));cfg.counts={consult:10,reinforce:2};
  // Legacy pair switches must never disable MAT+FIS or enable forbidden combinations.
  cfg.pairs=['Matemática|Programación']; const keys=C.consultProfiles(m).map(D.pairKey);
  assert.deepEqual(keys,campus.includes('Vitacura')?['Matemática|Física','Programación']:['Matemática|Física','Programación','Química']);
  assert.deepEqual(U.activityChoices(m,cfg).map(D.pairKey),keys);
  const context=V.prepare(m,cfg,[]);assert.deepEqual([...new Set(context.candidates.filter(c=>c.item.type==='consult').map(c=>D.pairKey(c.item.areas)))].sort(),keys.slice().sort());
  for(const areas of [['Matemática'],['Física'],['Programación','Química'],['Matemática','Programación'],['Física','Química'],['Matemática','Física','Programación'],['Matemática','Matemática'],[]]){
   const item={type:'consult',slot:'0:3',areas};assert.equal(C.activityAllowed(m,cfg,item),false);
   cfg.profiles=[{id:'r',qty:1,areas}];assert.ok(C.configErrors(m,cfg).length);assert.equal(C.tutorEligible({roles:['consult'],slots:['0:3'],areas:D.AREAS},item),false);
  }
  cfg.profiles=[{id:'r',qty:1,areas:['Matemática','Física']}];assert.deepEqual(C.configErrors(m,cfg),[]);
  const tutor={id:'a',name:'a',career:'a',roles:['consult'],slots:D.SLOTS,areas:['Matemática'],max:10,limits:{}};
  const item={type:'consult',slot:'0:3',areas:['Matemática','Física'],profile:'r',tutor:'a'};
  assert.equal(C.tutorEligible(tutor,item),false);assert.ok(C.tutorErrors(tutor).length);
  assert.equal(C.tutorEligible({...tutor,areas:['Física']},item),false);
  assert.equal(C.tutorEligible({...tutor,areas:['Matemática','Física']},item),true);
  assert.deepEqual(C.tutorErrors({...tutor,areas:['Matemática','Física']}),[]);
  assert.equal(C.tutorEligible({...tutor,roles:['reinforce'],subjects:['MAT070']},{type:'reinforce',slot:'0:3',areas:['Matemática'],subject:'MAT070'}),true);
  const result=E.solveLocalPlans(m,cfg,[]);assert.equal(result.errors.length,0);
  for(const p of result.plans){assert.ok(p.items.filter(x=>x.type==='consult').every(x=>keys.includes(D.pairKey(x.areas))));assert.ok(p.items.some(x=>x.profile==='r'));assert.deepEqual(C.validatePlan(m,cfg,p.items,[],'academic'),[]);}
  const p=result.plans[0],x=p.items.find(x=>x.type==='consult'&&!x.profile);assert.ok(x);
  assert.ok(E.explain(m,cfg,p.items,x,[],'academic','weekly').alternatives.every(a=>C.isConsultProfile(a.item.areas)));
  assert.ok(C.validatePlan(m,cfg,[{...x,areas:['Matemática']}],[],'academic').length);
  assert.equal(V.SHARE,1/Math.sqrt(2));
 });
}
