import json, os, threading, functools
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
root=os.getcwd(); handler=functools.partial(SimpleHTTPRequestHandler,directory=root)
server=ThreadingHTTPServer(('127.0.0.1',0),handler);threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-zygote'])
 print('Chromium',b.version,flush=True)
 pg=b.new_page();pg.on('pageerror',lambda e:print('PAGEERROR',e,flush=True))
 pg.goto(f'http://127.0.0.1:{server.server_port}/index.html')
 print('UI',pg.title(),pg.locator('body').inner_text()[:400],flush=True)
 for campus in ['Santiago Vitacura','Santiago San Joaquín']:
  for reinforce in [0,4]:
   out=pg.evaluate('''async ({campus,reinforce})=>{
    const D=await import('./data-model.js'),C=await import('./constraints.js'),E=await import('./engine.js');
    const raw=await fetch('./data/horarios-2027-1.json').then(r=>r.json());
    const start=performance.now(),model=D.parseAcademic(raw,campus,'2027-1'),config=C.emptyConfig();
    config.opening=Object.fromEntries(Array.from({length:5},(_,day)=>[day,{start:3,end:day<3?11:9}]));
    config.counts={consult:10,reinforce};
    return await new Promise((resolve,reject)=>{
    const worker=new Worker('./worker.js',{type:'module'});let local=null,localMs;
    const summarize=p=>Object.entries(p).map(([k,v])=>({k,n:v.items.length,objectives:v.objectives,quality:v.quality,metrics:v.metrics,errors:C.validatePlan(model,config,v.items,[],'academic'),slots:v.items.map(x=>x.slot),areas:v.items.map(x=>x.areas),search:v.search}));
    const timer=setTimeout(()=>{worker.terminate();reject(Error('Timeout'))},22000);
    worker.onmessage=({data})=>{if(data.error){clearTimeout(timer);worker.terminate();reject(Error(data.error));return;}
      if(data.partial){local=summarize(data.proposals);localMs=performance.now()-start;return;}
      clearTimeout(timer);worker.terminate();resolve({campus,reinforce,localMs,elapsedMs:performance.now()-start,summary:model.trajectories.summary,local,final:summarize(data.proposals)});};
    worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};
    worker.postMessage({model,config,tutors:[],mode:'academic',locked:[],excluded:[]});
    });
   }''',{'campus':campus,'reinforce':reinforce})
   print(json.dumps(out,ensure_ascii=False),flush=True)
 b.close()
