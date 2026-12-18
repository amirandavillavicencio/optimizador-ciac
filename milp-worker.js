import loadHighs from './vendor/highs.mjs';
import {capWasmMemory,optimizeMILP,MILP_LIMITS} from './milp.js';
self.onmessage=async ({data})=>{
  try{
    const buffer=await fetch(new URL('./vendor/highs.wasm.gz',import.meta.url)).then(r=>{if(!r.ok)throw Error('WASM no disponible');return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();});
    const url=URL.createObjectURL(new Blob([capWasmMemory(buffer)],{type:'application/wasm'}));
    let highs;try{highs=await loadHighs({locateFile:()=>url});}finally{URL.revokeObjectURL(url);}
    const result=await optimizeMILP(highs,data.input,data.localPlans,MILP_LIMITS,(plans,trials)=>self.postMessage({partial:true,plans,trials}));
    self.postMessage({result});
  }catch(error){self.postMessage({error:error.message||String(error)});}
};
