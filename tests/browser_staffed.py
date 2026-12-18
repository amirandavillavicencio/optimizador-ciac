import json, os, threading, functools
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
handler=functools.partial(SimpleHTTPRequestHandler,directory=os.getcwd());s=ThreadingHTTPServer(('127.0.0.1',0),handler);threading.Thread(target=s.serve_forever,daemon=True).start()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-zygote'])
 print('Chromium',b.version,flush=True)
 pg=b.new_page(); errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
 pg.goto(f'http://127.0.0.1:{s.server_port}/index.html')
 assert pg.locator('#navigation a').all_text_contents()==['Planificación','Horarios recomendados','Tutores']
 for campus in ['Santiago Vitacura','Santiago San Joaquín']:
  result=pg.evaluate('''async campus=>{
    const D=await import('./data-model.js'),C=await import('./constraints.js'),E=await import('./engine.js');
    const raw=await fetch('./data/horarios-2027-1.json').then(r=>r.json()),model=D.parseAcademic(raw,campus,'2027-1'),config=C.emptyConfig();
    config.opening=Object.fromEntries(Array.from({length:5},(_,d)=>[d,{start:3,end:d<3?11:9}]));
    config.counts={consult:4,reinforce:3};config.profiles=[{id:'r1',areas:['Matemática'],qty:1}];config.subjects=['MAT070'];config.reinforceProfiles=[{id:'r2',subject:'MAT070',qty:1}];config.pairs=[];
    config.blockers=[{type:'both',day:4,block:'*'},{type:'consult',day:0,block:'3'}];
    const tutors=['a','b'].map(id=>({id,name:'',career:'',campus,period:'2027-1',roles:['consult','reinforce'],areas:['Matemática','Física','Química','Programación'],subjects:model.courses.map(c=>c.sigla),slots:C.openSlots(config),max:3,daily:2,consecutive:2,limits:{consult:2,reinforce:1}}));
    const original=E.solve(model,config,tutors,'staffed');const fixed={...original.items.find(i=>i.profile==='r1'),pinned:true};const deleted=original.items.find(i=>C.itemKey(i)!==C.itemKey(fixed)&&!i.profile);const locked=[fixed],excluded=[C.itemKey(deleted)];
    const start=performance.now();let localMs;
    return await new Promise((resolve,reject)=>{const w=new Worker('./worker.js',{type:'module'});let local;const timeout=setTimeout(()=>{w.terminate();reject(Error('timeout'))},22000);
    w.onmessage=({data})=>{if(data.error){clearTimeout(timeout);reject(Error(data.error));return;}if(data.partial){local=data.proposals;localMs=performance.now()-start;return;}
    clearTimeout(timeout);w.terminate();const vals=Object.values(data.proposals);
    resolve({campus,localMs,elapsedMs:performance.now()-start,local:local.balanced.objectives,final:vals.map(v=>({criterion:v.criterion,n:v.items.length,errors:C.validatePlan(model,config,v.items,tutors,'staffed',excluded),pins:v.items.some(i=>i.pinned&&C.itemKey(i)===C.itemKey(fixed)&&i.tutor===fixed.tutor),excluded:v.items.some(i=>C.itemKey(i)===excluded[0]),metrics:v.metrics,quality:v.quality,objectives:v.objectives,search:v.search})),noTeam:E.solve(model,config,[],'staffed').items.length});
    };w.onerror=e=>{clearTimeout(timeout);reject(Error(e.message))};w.postMessage({model,config,tutors,mode:'staffed',locked,excluded});});
  }''',campus)
  assert result['noTeam']==0
  assert all(v['n']==6 and v['pins'] and not v['excluded'] and not v['errors'] for v in result['final']),result
  print(json.dumps(result,ensure_ascii=False),flush=True)
 # Real app workflow, short exact case.
 pg.locator('#campus').select_option('Santiago Vitacura')
 pg.locator('[data-change=open-start][data-day="0"]').select_option('3')
 pg.locator('[data-change=open-end][data-day="0"]').select_option('5')
 pg.locator('[data-change=count][data-type=consult]').fill('1')
 pg.locator('[data-change=count][data-type=consult]').dispatch_event('change')
 pg.get_by_role('button',name='Generar horarios').click()
 pg.wait_for_selector('button[data-action=confirm]:not([disabled])',timeout=22000)
 pg.get_by_role('button',name='Comparar',exact=True).click()
 assert pg.get_by_text('Comparar soluciones de Pareto').is_visible()
 pg.locator('#academic-analysis summary').click()
 assert pg.get_by_text('Integridad curricular',exact=True).is_visible()
 pg.locator('[data-action=analysis-slot]').first.click()
 assert pg.get_by_text('Contextos y limitaciones').first.is_visible()
 pg.locator('[data-action=event]').first.click(timeout=4000)
 assert pg.get_by_text('Aporte marginal al retirar el bloque:',exact=False).is_visible()
 print('UI success; browser errors',errors,flush=True)
 b.close()
