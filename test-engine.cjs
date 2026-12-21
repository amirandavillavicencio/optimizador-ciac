const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const raw = JSON.parse(fs.readFileSync(
  process.argv[2] || 'data/horarios-2027-1.json', 'utf8'));
const modules = Promise.all([
  import('./data-model.js'), import('./constraints.js'),
  import('./engine.js'), import('./state.js'),
]);
const hours = Object.fromEntries(Array.from({length:5},(_,day)=>
  [day,{start:3,end:day<3?11:9}]));
const tutor = (id, model, slots, max) => ({
  id,name:'',career:'',campus:model.campus,period:model.period,
  roles:['consult','reinforce'],areas:['Matemática','Física','Química','Programación'],
  subjects:model.courses.map(c=>c.sigla),slots,max,daily:2,consecutive:2,
  limits:{consult:2,reinforce:1},
});
for (const campus of Object.keys(raw.horario_asignaturas)) {
  test(campus+' · criterios, horarios y restricciones', async () => {
    const [D,C,E]=await modules;
    const model=D.parseAcademic(raw,campus,'2027-1');
    assert.ok(model.groups.length>0);
    assert.equal(model.groups.length,campus.includes('Vitacura')?46:126);
    assert.ok(model.courses.every(c=>!c.parent));
    const config=C.emptyConfig();
    config.opening=hours;
    config.counts={consult:10,reinforce:4};
    config.blockers=[{type:'both',day:4,block:'*'},{type:'consult',day:0,block:'3'}];
    const results=E.solveAlternatives(model,config,[],'academic');
    for(const result of Object.values(results)){
      assert.equal(result.items.length,14);
      assert.deepEqual(result.errors,[]);
      assert.deepEqual(C.validatePlan(model,config,result.items,[],'academic'),[]);
      assert.ok(result.items.every(x=>x.tutor===null));
      for(const type of D.TYPES){
        const m=result.metrics[type];
        assert.ok(m.weeklyIndex>=0&&m.weeklyIndex<=100+1e-9);
        assert.ok(m.dailyIndex>=0&&m.dailyIndex<=100+1e-9);
        assert.ok(m.reached<=m.totalGroups);
        assert.ok(m.reachedDays<=m.totalDays);
      }
    }
    // No quota for weekdays, including a completely blocked Friday.
    assert.ok(results.balanced.items.every(x=>D.slotParts(x.slot)[0]!==4));
    assert.ok(results.balanced.items.every(x=>x.slot!=='0:3'||x.type!=='consult'));
    assert.notDeepEqual(results.weekly.items,results.daily.items);
    // The full-plan counterfactual is independent of original insertion order.
    const item=results.balanced.items[0];
    const x=E.explain(model,config,results.balanced.items,item,[],'academic','balanced');
    const y=E.explain(model,config,results.balanced.items.slice().reverse(),item,[],'academic','balanced');
    assert.ok(Math.abs(x.gain-y.gain)<1e-8);
    const without=results.balanced.items.filter(i=>C.itemKey(i)!==C.itemKey(item));
    const difference=results.balanced.score-E.summarize(model,config,without,'balanced').score;
    assert.ok(Math.abs(x.gain-difference)<1e-7);
    const locked={...item,pinned:true};
    const discarded=results.balanced.items.find(i=>C.itemKey(i)!==C.itemKey(item));
    const regenerated=E.solve(model,config,[],'academic','balanced',[locked],[C.itemKey(discarded)]);
    assert.ok(regenerated.items.some(i=>C.itemKey(i)===C.itemKey(locked)&&i.pinned));
    assert.ok(!regenerated.items.some(i=>C.itemKey(i)===C.itemKey(discarded)));
    assert.deepEqual(regenerated.errors,[]);
  });
  test(campus+' · tutores, reservas y carga', async()=>{
    const [D,C,E]=await modules;
    const model=D.parseAcademic(raw,campus,'2027-1');
    const config=C.emptyConfig(); config.opening=hours;
    config.counts={consult:4,reinforce:3};
    config.profiles=[{id:'r1',areas:['Matemática','Física'],qty:1}];
    config.subjects=['MAT070'];config.reinforceProfiles=[{id:'r2',subject:'MAT070',qty:1}];
    
    const academic=E.solve(model,config,[],'academic');
    assert.equal(academic.items.length,7);
    assert.equal(academic.items.filter(i=>i.profile==='r1').length,1);
    assert.equal(academic.items.filter(i=>i.profile==='r2').length,1);
    assert.ok(academic.items.filter(i=>i.type==='consult').every(i=>C.isConsultProfile(i.areas)));
    const noTeam=E.solve(model,config,[],'staffed');
    assert.equal(noTeam.items.length,0);
    assert.equal(noTeam.metrics.consult.pending,4);
    const team=[tutor('a',model,D.SLOTS,3),tutor('b',model,D.SLOTS,3)];
    const staffed=E.solve(model,config,team,'staffed');
    assert.deepEqual(staffed.errors,[]);
    assert.equal(staffed.items.length,6);
    assert.equal(staffed.metrics.reinforce.pending,1);
    for(const t of team){
      const assigned=staffed.items.filter(i=>i.tutor===t.id);
      assert.ok(assigned.length<=t.max);
      assert.equal(new Set(assigned.map(i=>i.slot)).size,assigned.length);
    }
    const sameSlot=academic.items.find(i=>i.type==='consult');
    const collision=[{...sameSlot,tutor:'a'},
      {type:'reinforce',slot:sameSlot.slot,subject:'MAT070',
       areas:['Matemática'],profile:'r2',tutor:'a'}];
    assert.ok(C.validatePlan(model,config,collision,team,'staffed').length);
  });
  test(campus+' · fórmula y evidencia',async()=>{
    const [D,C,E]=await modules;
    const model=D.parseAcademic(raw,campus,'2027-1');
    for(const [i,g] of model.groups.entries()){
      for(const slot of g.busy){
        const item={type:'consult',areas:[g.area],slot};
        assert.equal(E.accessValue(model,item,i),0);
      }
    }
    let found=false;
    for(const slot of D.SLOTS) {
      for(let i=0;i<model.groups.length;i++){
        const g=model.groups[i],a=E.accessValue(model,{type:'consult',areas:[g.area],slot},i);
        if(a>0){
          const other=D.activeAreas(model).find(x=>x!==g.area);
          const combined=E.accessValue(model,{type:'consult',areas:[g.area,other],slot},i);
          assert.ok(Math.abs(combined-a/Math.sqrt(2))<1e-9);
          found=true;break;
        }
      }
      if(found)break;
    }
    assert.ok(found);
    if(campus.includes('San Joaquín')){
      assert.ok(model.excluded.some(x=>x.sigla==='MAT051'));
      assert.ok(model.excluded.some(x=>x.sigla==='FIS103'));
    }
  });
}
test('persistencia por campus y período, migración sin duplicar reservas',async()=>{
  const [D,C,E,S]=await modules;
  const map=new Map();
  const storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
  storage.setItem('ciac-settings-v1',JSON.stringify({
    fields:{campus:'Santiago Vitacura',consult:'10',reinforce:'2'},
    openingHours:{'Santiago Vitacura':hours},
    profiles:[{id:'r',areas:['Matemática'],qty:1}],
  }));
  const state=S.readState(storage);
  const vit=S.workspaceFor(state,'Santiago Vitacura','2027-1');
  const sj=S.workspaceFor(state,'Santiago San Joaquín','2027-1');
  assert.equal(vit.config.counts.consult,10);
  assert.equal(sj.config.counts.consult,0);
  assert.equal(sj.config.profiles.length,0);
  assert.equal(vit.config.profiles.length,1);
  vit.confirmed={items:[],mode:'academic'};
  S.invalidateWorkspace(vit);
  assert.ok(vit.confirmed);
  assert.equal(vit.dirty,true);
  S.writeState(storage,state);
  const restored=S.readState(storage);
  assert.deepEqual(S.workspaceFor(restored,'Santiago Vitacura','2027-1'),vit);
  assert.equal(S.workspaceFor(restored,'Santiago Vitacura','2027-2').config.counts.consult,0);
});
