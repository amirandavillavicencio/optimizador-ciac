"""Real Chromium: actual worker, eight cases, response heartbeat and process RSS."""
import json, os, threading, functools, time, subprocess
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import psutil
class Handler(SimpleHTTPRequestHandler):
 fail_wasm=False
 def do_GET(self):
  if self.fail_wasm and self.path.split('?')[0].endswith('/vendor/highs.wasm.gz'):
   self.send_error(503,'WASM intentionally unavailable for fault injection');return
  super().do_GET()
 def end_headers(self):
  self.send_header('Cache-Control','no-store');super().end_headers()
handler=functools.partial(Handler,directory=os.getcwd())
s=ThreadingHTTPServer(('127.0.0.1',0),handler);threading.Thread(target=s.serve_forever,daemon=True).start()
def browser_rss():
    # Chromium processes only; RSS sum includes shared pages (not a unique-memory estimate).
    total=0
    for p in psutil.Process().children(recursive=True):
        try:
            if 'chrom' in p.name().lower(): total+=p.memory_info().rss
        except (psutil.NoSuchProcess,psutil.AccessDenied): pass
    return total/1048576
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-zygote'])
 print('Chromium',b.version,flush=True)
 pg=b.new_page();errors=[];pg.on('pageerror',lambda e:errors.append(str(e)));pg.goto(f'http://127.0.0.1:{s.server_port}/index.html')
 assert pg.locator('#navigation a').all_text_contents()==['Planificación','Horarios recomendados','Tutores']
 js="""async ({campus,reinforce,mode,fault})=>{
 const D=await import('./data-model.js'),C=await import('./constraints.js'),E=await import('./engine.js');
 const raw=await fetch('./data/horarios-2027-1.json').then(r=>r.json());
 const t0=performance.now(),model=D.parseAcademic(raw,campus,'2027-1'),config=C.emptyConfig(),parseMs=performance.now()-t0;
 config.opening=Object.fromEntries(Array.from({length:5},(_,day)=>[day,{start:3,end:day<3?11:9}]));
 config.distribution.maxLoss=0.6;
 config.counts={consult:mode==='academic'?10:4,reinforce:mode==='academic'?reinforce:reinforce?3:0};
 let tutors=[],locked=[],excluded=[];
 if(mode==='staffed'){
 config.profiles=[{id:'r1',areas:['Matemática'],qty:1}];config.subjects=reinforce?['MAT070']:[];config.reinforceProfiles=reinforce?[{id:'r2',subject:'MAT070',qty:1}]:[];config.pairs=[];
 config.blockers=[{type:'both',day:4,block:'*'},{type:'consult',day:0,block:'3'}];
 tutors=['a','b'].map(id=>({id,name:'',career:'',campus,period:'2027-1',roles:['consult','reinforce'],areas:D.AREAS,subjects:model.courses.map(c=>c.sigla),slots:C.openSlots(config),max:3,daily:2,consecutive:2,limits:{consult:2,reinforce:1}}));
 const pre=E.solve(model,config,tutors,'staffed');const fixed=pre.items.find(i=>i.profile==='r1');if(fixed)locked=[{...fixed,pinned:true}];
 const removed=pre.items.find(i=>!i.profile);if(removed)excluded=[C.itemKey(removed)];
 }
 const start=performance.now();let previous=start,maxGap=0,beats=0;const id=setInterval(()=>{const now=performance.now();maxGap=Math.max(maxGap,now-previous);previous=now;beats++;},25);
 return await new Promise((resolve,reject)=>{
 const w=new Worker('./worker.js',{type:'module'});let local,localMs;
 const sum=p=>Object.values(p).map(v=>({criterion:v.criterion,n:v.items.length,objectives:v.objectives,quality:v.quality,operational:v.operational,proof:v.proof,errors:C.validatePlan(model,config,v.items,tutors,mode,excluded),pins:locked.every(x=>v.items.some(i=>C.itemKey(i)===C.itemKey(x)&&i.tutor===x.tutor&&i.pinned)),slots:v.items.filter(i=>i.type==='consult').map(i=>i.slot),search:v.search}));
 const timeout=setTimeout(()=>{clearInterval(id);w.terminate();reject(Error('timeout'))},30000);
 w.onmessage=({data})=>{if(data.error){clearInterval(id);clearTimeout(timeout);w.terminate();reject(Error(data.error));return;}
 if(data.partial){local=sum(data.proposals);localMs=performance.now()-start;return;}
 clearInterval(id);clearTimeout(timeout);w.terminate();const final=sum(data.proposals);
 const operationalOK=Object.values(data.proposals).filter(v=>v.operational).every(v=>{const ref=data.proposals[v.operational.reference];return D.TYPES.every(t=>!ref.metrics[t].requested||(v.metrics[t].assigned===ref.metrics[t].assigned&&['weekly','daily'].every(k=>(ref.metrics[t][k+'Index']??0)-(v.metrics[t][k+'Index']??0)<=config.distribution.maxLoss+1e-7)));});
 resolve({campus,reinforce,mode,fault,parseMs,localMs,elapsedMs:performance.now()-start,beats,maxGap,summary:model.trajectories.summary,local,final,errors:final.flatMap(v=>v.errors),operationalOK,nonDominated:final.filter(a=>!a.operational).every(a=>!final.filter(b=>!b.operational).some(b=>b.n>a.n||b.n===a.n&&b.objectives.weekly>=a.objectives.weekly-1e-7&&b.objectives.daily>=a.objectives.daily-1e-7&&(b.objectives.weekly>a.objectives.weekly+1e-7||b.objectives.daily>a.objectives.daily+1e-7)))});
 };w.onerror=e=>{clearInterval(id);clearTimeout(timeout);reject(Error(e.message))};
 w.postMessage({model,config,tutors,mode,locked,excluded});});
 }"""
 cases=[(c,r,m,False) for c in ['Santiago Vitacura','Santiago San Joaquín'] for r in [0,4] for m in ['academic','staffed']]
 cases.append(('Santiago Vitacura',0,'academic',True))
 if os.environ.get('CIAC_BROWSER_CASES')=='mixed': cases=[x for x in cases if x[1] and x[2]=='academic']
 if os.environ.get('CIAC_BROWSER_CASES')=='fault': cases=[x for x in cases if x[3]]
 for campus,r,mode,fault in cases:
  if fault: Handler.fail_wasm=True
  rss0=browser_rss(); samples=[];stop=threading.Event()
  def sample():
   while not stop.is_set():
    samples.append(browser_rss());stop.wait(.1)
  th=threading.Thread(target=sample,daemon=True);th.start()
  try: result=pg.evaluate(js,dict(campus=campus,reinforce=r,mode=mode,fault=fault))
  finally:stop.set();th.join()
  result.update(rssBaselineMiB=rss0,rssPeakMiB=max(samples+[rss0]),pageErrors=errors[:])
  assert not result['errors'] and result['nonDominated'] and result['operationalOK'] and all(v['pins'] for v in result['final']),result
  if fault: assert result['local'] and result['final'] and all(v['quality'] in ('local','operational') for v in result['final']),result
  else:
   expected=(10+r) if mode=='academic' else (6 if r else 4)
   assert all(v['n']==expected for v in result['final']),result
  print(json.dumps(result,ensure_ascii=False),flush=True)
 b.close()
