"""Interactive workflow in Chromium, without modifying academic records."""
import os, threading, functools, time, json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=os.getcwd()))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-zygote'])
    pg=b.new_page()
    errors=[];pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.goto(os.environ.get('CIAC_URL',f'http://127.0.0.1:{server.server_port}/index.html'))
    assert pg.locator('#navigation a').all_text_contents()==['Planificación','Horarios recomendados','Tutores']
    for campus in ['Santiago Vitacura','Santiago San Joaquín']:
        pg.locator('#campus').select_option(campus);pg.locator('#navigation a').first.click()
        for d in range(5):
            pg.locator(f'[data-change=open-start][data-day="{d}"]').select_option('3')
            pg.locator(f'[data-change=open-end][data-day="{d}"]').select_option('11' if d<3 else '9')
        pg.locator('[data-change=count][data-type=consult]').fill('10')
        pg.locator('[data-change=count][data-type=consult]').dispatch_event('change')
        pg.locator('[data-change=distribution-loss]').fill('2')
        pg.locator('[data-change=distribution-loss]').dispatch_event('change')
        start=time.monotonic();pg.get_by_role('button',name='Generar horarios').click()
        pg.wait_for_selector('button[data-action=confirm]:not([disabled])',timeout=35000)
        pg.get_by_role('button',name='Comparar',exact=True).click()
        select=pg.locator('[data-change=criterion]')
        options=select.locator('option').evaluate_all('(o)=>o.map(x=>x.value)')
        keys=[k for k in options if k.startswith('temporal-')]
        assert keys,(campus,options,pg.locator('body').inner_text())
        select.select_option(keys[0]);assert pg.get_by_text('Alternativa operativa factible, aproximada',exact=False).first.is_visible()
        assert pg.get_by_text('pérdida semanal',exact=False).first.is_visible()
        pg.locator('#academic-analysis summary').click()
        assert pg.get_by_text('Integridad curricular',exact=True).is_visible()
        print(json.dumps({'campus':campus,'seconds':round(time.monotonic()-start,2),'criteria':options,'selected':keys[0],'comparison':pg.locator('.comparison .comparison-table').inner_text()},ensure_ascii=False),flush=True)
        pg.reload()
        assert pg.locator('[data-change=criterion]').input_value()==keys[0]
        pg.locator('#navigation a').first.click()
        assert pg.locator('[data-change=distribution-loss]').input_value()=='2'
    assert not errors,errors
    b.close()
