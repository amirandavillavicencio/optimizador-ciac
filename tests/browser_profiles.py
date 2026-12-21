"""Browser regression for fixed consult profiles on both campuses."""
import os, threading, functools, json
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(SimpleHTTPRequestHandler,directory=os.getcwd()))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--disable-webgl','--in-process-gpu','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-zygote'])
    pg=b.new_page(); errors=[]; pg.on('pageerror',lambda e:errors.append(str(e)))
    pg.goto(os.environ.get('CIAC_URL',f'http://127.0.0.1:{server.server_port}/index.html'))
    assert pg.locator('#navigation a').all_text_contents()==['Planificación','Horarios recomendados','Tutores']
    for campus in ['Santiago Vitacura','Santiago San Joaquín']:
        expected=['Matemática|Física','Programación']+(['Química'] if 'San Joaquín' in campus else [])
        pg.locator('#campus').select_option(campus);pg.locator('#navigation a').first.click()
        for d in range(5):
            pg.locator(f'[data-change=open-start][data-day="{d}"]').select_option('3')
            pg.locator(f'[data-change=open-end][data-day="{d}"]').select_option('11' if d<3 else '9')
        count=pg.locator('[data-change=count][data-type=consult]')
        count.fill('10');count.dispatch_event('change')
        pg.locator('[data-action=add-reserve][data-type=consult]').click()
        reserve=pg.locator('[data-change=reserve-activity][data-type=consult]')
        assert reserve.locator('option').evaluate_all('(o)=>o.map(x=>x.value)')==expected
        assert reserve.input_value()=='Matemática|Física'
        assert pg.locator('#setup-pairs').count()==0
        pg.locator('[data-change=distribution-loss]').fill('2');pg.locator('[data-change=distribution-loss]').dispatch_event('change')
        pg.get_by_role('button',name='Generar horarios').click()
        pg.wait_for_selector('button[data-action=confirm]:not([disabled])',timeout=90000)
        # Read published plan from UI; every consult event has an allowed label.
        events=pg.locator('[data-action=event]').all()
        assert len(events)==10, len(events)
        names=[x.get_attribute('aria-label') for x in events]
        assert all(n.startswith(('Consultoría MAT + FIS,','Consultoría PROG,','Consultoría QUI,')) for n in names),names
        assert any(n.startswith('Consultoría MAT + FIS,') for n in names)
        found=False
        for event in events:
            event.click()
            select=pg.locator('#edit-activity')
            values=select.locator('option').evaluate_all('(o)=>o.map(x=>x.value)')
            assert all(v in expected for v in values)
            if values==expected: found=True
            pg.locator('[data-action=close-drawer]').first.click()
            if found: break
        assert found
        pg.locator('#navigation a').nth(2).click()
        pg.locator('[data-action=add-tutor]').click()
        assert pg.locator('input[name=areas]').evaluate_all('(o)=>o.map(x=>x.value)')==['Matemática|Física','Programación','Química']
        pg.locator('[data-action=close-tutor]').first.click()
        print(json.dumps({'campus':campus,'reservas':expected,'consultorias':names,'tutores':['MAT + FIS','PROG','QUI']},ensure_ascii=False),flush=True)
    assert not errors,errors
    b.close()
