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
 # Real app workflow, short exact case.
 for campus in ['Santiago Vitacura','Santiago San Joaquín']:
  pg.locator('#campus').select_option(campus)
  pg.locator('#navigation a').first.click()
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
  pg.locator('#drawer button').first.click() if pg.locator('#drawer button').first.is_visible() else pg.keyboard.press('Escape')
  print('UI success; browser errors',errors,flush=True)
 b.close()
