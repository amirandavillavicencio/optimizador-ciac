import {solveLocalPlans,labelFrontier,frontier,solveAlternatives,withOperational} from './engine.js';
import {MILP_LIMITS} from './milp.js';
self.onmessage=({data:input})=>{
  try{
    const r=solveLocalPlans(input.model,input.config,input.tutors,input.mode,input.locked,input.excluded);
    if(r.errors.length){self.postMessage({proposals:solveAlternatives(input.model,input.config,input.tutors,input.mode,input.locked,input.excluded)});return;}
    let plans=frontier(r.plans),trials=[];
    self.postMessage({partial:true,proposals:withOperational(r.ctx,input.mode,plans,input.excluded)});
    let solver,done=false;
    const finish=reason=>{
      if(done)return;done=true;clearTimeout(timer);solver?.terminate();
      const proposals=withOperational(r.ctx,input.mode,plans,input.excluded);
      for(const p of Object.values(proposals))p.search={method:'hybrid',reason,trials};
      self.postMessage({proposals});
    };
    const timer=setTimeout(()=>finish('Límite de tiempo del worker; se conservó la frontera factible.'),MILP_LIMITS.milliseconds+600);
    try{
      solver=new Worker(new URL('./milp-worker.js',import.meta.url),{type:'module'});
      solver.onmessage=({data})=>{
        if(data.partial){plans=frontier([...plans,...data.plans]);trials=data.trials;return;}
        if(data.result){plans=frontier([...plans,...data.result.plans]);trials=data.result.trials;finish(trials.some(t=>t.error)?'MILP con incidencias; se conservó la frontera factible.':'Búsqueda híbrida completada.');}
        else finish('MILP no disponible: '+data.error);
      };
      solver.onerror=()=>finish('Error del solucionador; se conservó la planificación factible local.');
      solver.postMessage({input,localPlans:plans});
    }catch(error){finish('MILP no disponible: '+error.message);}
  }catch(error){self.postMessage({error:error.message});}
};
